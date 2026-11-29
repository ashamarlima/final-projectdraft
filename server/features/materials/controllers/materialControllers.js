const crypto = require('node:crypto');

const mongoose = require('mongoose');

const LessonMaterial = require('../models/LessonMaterial');

const LessonSection = require('../models/LessonSection');

//The subject catalogue is the source of truth for which subjects exist, so
//a library is validated against it rather than against a list baked into
//this feature.
const Subject = require('../../subjects/models/Subject');

const {
    getStorageDriver,
    readObjectBuffer
} = require('../../../shared/storage');

const { verifySignature } = require('../../../shared/storage/signUrl');

const { extractPdfText } = require('../../../shared/pdf');

const {
    detectRasterImage,
    imageToPdf,
    imageForAi
} = require('../../../shared/images');

const ai = require('../../../shared/ai');

const {
    scheduleSectionExtraction
} = require('../sectionExtraction');

const {
    ensureMaterialText
} = require('../materialText');

const MAX_TITLE_LENGTH = 200;
const MAX_LESSON = 99;
const MAX_UNIT = 99;

//The lesson text kept for the AI assistant is capped, so one enormous PDF
//cannot push the document towards MongoDB's size limit. The AI is sent a
//much smaller slice than this (see shared/ai.js); this ceiling is only
//about what is stored.
const MAX_LESSON_TEXT = 200000;

//How large a stored PDF may be for the model to read it inline (the
//re-read path). Base64 adds a third on the way out, and an inline request
//has a hard ceiling, so a page-sized file passes easily and an outsized one
//is refused with a message instead of failing upstream.
const MAX_AI_DOCUMENT_BYTES = 12 * 1024 * 1024;

//where a PDF lands when no unit is named. Uploads made before units
//existed (and their stored rows) belong here.
const DEFAULT_UNIT = 1;

//how long a viewer link stays valid
const VIEW_EXPIRES_IN = 600;

const PDF_MAGIC = '%PDF-';

//how far into the file the header may sit; real-world PDFs sometimes have
//a little junk before it
const PDF_HEADER_SEARCH = 1024;

function currentUserId(req) {
    return req.user?._id || req.user?.id;
}

//The subjects this account may upload into: a teacher's own courses, or
//the general catalogue an admin manages. A teacher's course can share a
//name with the school's general subject, which is why the filter is by
//owner and not just by name.
function subjectFilterFor(req) {
    return req.user?.role === 'teacher'
        ? { teacher: req.user._id }
        : { teacher: null };
}

async function subjectsForUser(req) {
    return Subject.find(subjectFilterFor(req))
        .select('name')
        .sort({ name: 1 });
}

//The subjects the library accepts, sorted so the error message reads
//consistently. There is no list here -- adding a subject to the catalogue
//(or posting a course, for a teacher) is all it takes for its library to
//become uploadable.
async function subjectValues(req) {
    const subjects = await subjectsForUser(req);

    return subjects.map((subject) => subject.name);
}

//Match a requested subject ignoring case, so 'math' is accepted but a typo
//such as 'Matths' is refused rather than silently creating a second library
//that no student page ever asks for. The catalogue's own spelling is
//returned, so a grade and a library cannot disagree on case.
async function normalizeSubject(req, value) {
    const wanted = String(value ?? '')
        .trim()
        .toLowerCase();

    if (!wanted) {
        return '';
    }

    const subjects = await subjectValues(req);

    return (
        subjects.find(
            (subject) =>
                subject.toLowerCase() === wanted
        ) || ''
    );
}

//Resolve the subject row a material belongs to. For a teacher that is one
//of their own courses; for an admin it is a general subject. The row's id
//is what the material stores, so two teachers (or a teacher and the
//admin) can run separate libraries under the same subject name.
async function resolveCourse(req, value) {
    const wanted = String(value ?? '')
        .trim()
        .toLowerCase();

    if (!wanted) {
        return null;
    }

    const subjects = await subjectsForUser(req);

    return (
        subjects.find(
            (subject) =>
                subject.name.toLowerCase() === wanted
        ) || null
    );
}

//What this account may see.
//
//  * a student is pinned to their own grade, and a lesson either belongs to
//    the general library or to a course they were approved into;
//  * a teacher sees only the files they uploaded to their own courses;
//  * an admin is not narrowed here -- the list route additionally keeps the
//    admin library to general subjects.
async function scopeToUser(req, filter) {
    if (req.user?.role === 'student') {
        filter.grade = String(
            req.user.classroom || ''
        );

        const approvedCourses = await Subject.find({
            enrollments: {
                $elemMatch: {
                    student: req.user._id,
                    status: 'approved'
                }
            }
        })
            .select('_id')
            .lean();

        filter.$or = [
            { course: null },
            {
                course: {
                    $in: approvedCourses.map(
                        (course) => course._id
                    )
                }
            }
        ];
    } else if (req.user?.role === 'teacher') {
        filter.owner = req.user._id;
    }

    return filter;
}

//A course's own shelf.
//
//`?course=<id>` is how the course learn page reads a teacher's uploads and
//nothing else: the filter is the course itself, so a school library PDF for
//a subject that happens to share the course's name never appears. Who may
//read it is decided here, before anything is listed -- a student only a
//course they were approved into, a teacher only one they own, an admin any.
//
//Returns whether a course scope was asked for, so the admin branch further
//down does not pin the list back to the general library.
async function scopeToCourse(req, filter) {
    const wanted = String(req.query.course || '').trim();

    if (!wanted) {
        return { scoped: false };
    }

    if (!mongoose.Types.ObjectId.isValid(wanted)) {
        const error = new Error('That course id is not valid');

        error.status = 400;

        throw error;
    }

    const course = await Subject.findById(wanted);

    if (!course || !course.teacher) {
        const error = new Error('Course not found');

        error.status = 404;

        throw error;
    }

    if (req.user?.role === 'student') {
        const enrollment = (course.enrollments || []).find(
            (entry) =>
                String(
                    entry.student?._id || entry.student
                ) === String(req.user._id)
        );

        if (enrollment?.status !== 'approved') {
            const error = new Error(
                'You were not approved for that course'
            );

            error.status = 403;

            throw error;
        }
    } else if (req.user?.role === 'teacher') {
        if (
            String(course.teacher) !==
            String(req.user._id)
        ) {
            const error = new Error(
                'That course is not yours'
            );

            error.status = 403;

            throw error;
        }
    }

    filter.course = course._id;

    return { scoped: true };
}

//the storage key is internal: it never needs to reach the browser, because
//read access is handed out as a signed url instead
function toMaterialSummary(material) {
    return {
        _id: material._id,
        subject: material.subject,
        grade: material.grade,
        unit: material.unit,
        lesson: material.lesson,
        title: material.title,
        mimeType: material.mimeType,
        sizeBytes: material.sizeBytes,
        originalName: material.originalName,
        publicUrl: material.publicUrl,
        createdAt: material.createdAt,

        //who owns the library this file belongs to: empty for a general
        //subject, the teacher for their course
        course: material.course || null,
        owner: material.owner || null,

        //whether the AI assistant can work with this lesson. The text
        //itself never reaches the browser; it stays on the server and the
        //assistant endpoints read it there.
        hasText: Boolean(
            String(material.extractedText || '').trim()
        ),

        //how far the AI has got with recognising this lesson's sections
        //and questions, so the admin library can show a scan in progress
        sectionsStatus: material.sectionsStatus || 'none'
    };
}

function stripExtension(fileName) {
    return String(fileName || '').replace(
        /\.[^./\\]+$/,
        ''
    );
}

//a header value must not be able to inject extra headers
function safeFileName(title) {
    return (
        String(title || 'material')
            .replace(/[^\w.\- ]+/g, '_')
            .slice(0, 100)
            .trim() || 'material'
    );
}

//A PDF always begins with %PDF-. file.mimetype is only the client's
//claim, so the bytes decide whether we accept the upload. These files are
//served back to students as PDFs, so this is worth checking.
function looksLikePdf(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
        return false;
    }

    return buffer
        .subarray(0, PDF_HEADER_SEARCH)
        .toString('latin1')
        .includes(PDF_MAGIC);
}

//What an upload actually is, decided by its bytes rather than by the type
//the client declared, and turned into the one format the library stores.
//
//A PDF is kept exactly as it arrived. An image (a photographed page, a
//screenshot, a phone photo) becomes a one-page PDF here, so storage, the
//viewer, the signed url and the download naming are identical for both --
//nothing downstream has to know the file started as a picture.
//
async function prepareUpload(file) {
    if (looksLikePdf(file.buffer)) {
        return {
            kind: 'pdf',

            //the bytes that get stored
            buffer: file.buffer,

            mimeType: 'application/pdf',
            originalName: file.originalname,

            //only an image needs to be handed to the vision model
            imageBuffer: null
        };
    }

    if (!detectRasterImage(file.buffer)) {
        const error = new Error(
            'That file is not a valid PDF or image. It may be corrupt, or renamed from another format.'
        );

        error.status = 400;

        throw error;
    }

    const baseName =
        stripExtension(file.originalname) || 'material';

    return {
        kind: 'image',

        buffer: await imageToPdf(file.buffer),

        mimeType: 'application/pdf',

        //The stored object is a PDF whatever arrived, so the name says
        //so ("IMG_1234.HEIC" is stored and downloaded as
        //"IMG_1234.pdf").
        originalName: `${baseName}.pdf`,

        //The photo itself. The PDF built above it holds no text layer,
        //so this is what the assistant reads.
        imageBuffer: file.buffer
    };
}

//Read an upload for the AI assistant: a PDF is parsed for its text layer,
//while a photo is read by the vision model.
async function readUploadForAi(upload) {
    if (upload.kind !== 'image') {
        return extractPdfText(upload.buffer);
    }

    return ai.transcribeImage(
        await imageForAi(upload.imageBuffer)
    );
}

//validate and normalise the upload/update fields. Returns either the
//clean values or { error }.
async function parseMaterialFields(req, body, fallback = {}) {
    //A subject that *is* sent has to name a subject this account may upload
    //into (a teacher's own course, or a general subject for an admin). When
    //it is absent, an update keeps the material's current subject; an
    //upload has nothing to fall back to, so it is refused below rather than
    //filed under some built-in default library.
    const requestedSubject =
        body.subject ?? fallback.subject;

    const course =
        requestedSubject === undefined ||
        requestedSubject === null
            ? null
            : await resolveCourse(req, requestedSubject);

    const subject = course?.name || '';

    const grade = String(
        body.grade ?? fallback.grade ?? ''
    ).trim();

    //Like the subject above, an absent unit falls back (to the material's
    //current one when updating, 1 when uploading), while a unit that *is*
    //sent has to be a whole number: '' is an error rather than a silent 1.
    const requestedUnit =
        body.unit ?? fallback.unit;

    const unit =
        requestedUnit === undefined ||
        requestedUnit === null
            ? DEFAULT_UNIT
            : Number(requestedUnit);

    const lesson = Number(
        body.lesson ?? fallback.lesson
    );

    const title = String(
        body.title ?? fallback.title ?? ''
    ).trim();

    const grades =
        LessonMaterial.schema.path('grade').enumValues;

    if (!grades.includes(grade)) {
        return {
            error: `Grade must be one of: ${grades.join(', ')}`
        };
    }

    if (!subject) {
        const subjects = await subjectValues(req);

        return {
            error: subjects.length
                ? `Subject must be one of: ${subjects.join(', ')}`
                : req.user?.role === 'teacher'
                  ? 'Post a subject on My Activity before uploading lessons'
                  : 'Create a subject before uploading lessons'
        };
    }

    if (
        !Number.isInteger(unit) ||
        unit < 1 ||
        unit > MAX_UNIT
    ) {
        return {
            error: `Unit must be a whole number between 1 and ${MAX_UNIT}`
        };
    }

    if (
        !Number.isInteger(lesson) ||
        lesson < 1 ||
        lesson > MAX_LESSON
    ) {
        return {
            error: `Lesson must be a whole number between 1 and ${MAX_LESSON}`
        };
    }

    if (title.length > MAX_TITLE_LENGTH) {
        return {
            error: `The title must be at most ${MAX_TITLE_LENGTH} characters`
        };
    }

    return {
        subject,

        //Only a teacher's upload is tied to a course row. A general
        //subject stays in the admin library even though its Subject
        //record was resolved to validate the name.
        course:
            req.user?.role === 'teacher'
                ? course._id
                : null,

        grade,
        unit,
        lesson,
        title
    };
}

//a readable, collision-free object path
function buildStorageKey({
    subject,
    grade,
    unit,
    lesson,
    originalName
}) {
    const safeName =
        String(originalName || 'material.pdf')
            .toLowerCase()
            .replace(/[^a-z0-9.]+/g, '-')
            .replace(/^[-.]+|[-.]+$/g, '')
            .slice(-80) || 'material.pdf';

    const safeSubject =
        subject
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-') || 'subject';

    //A unit is part of the path for the same reason a subject is: two
    //units can each hold a lesson 1, and they should not look like the
    //same location.
    return [
        'materials',
        safeSubject,
        `grade-${grade}`,
        `unit-${String(unit).padStart(2, '0')}`,
        `lesson-${String(lesson).padStart(2, '0')}`,
        `${crypto.randomUUID()}-${safeName}`
    ].join('/');
}

//where a file belongs when it arrives in a lesson: after everything
//already there, so an upload never reorders the existing PDFs. The
//lesson is identified by subject + grade + unit + lesson, because a
//lesson number only means something inside its unit.
async function nextPositionFor({
    course,
    subject,
    grade,
    unit,
    lesson
}) {
    const lastInLesson = await LessonMaterial.findOne({
        course,
        subject,
        grade,
        unit,
        lesson
    }).sort({ position: -1 });

    return lastInLesson
        ? Number(lastInLesson.position || 0) + 1
        : 0;
}

//How many times a create will look for a free position before giving up. A
//clash means another upload took the slot in the moment between reading
//the last position and writing the new row, which is rare, so a handful of
//attempts is far more than enough.
const MAX_POSITION_ATTEMPTS = 5;

//MongoDB's duplicate-key error. The position index is the only unique one
//on this collection that an insert can trip, so an insert that hits it is a
//racing upload rather than a bad payload.
function isDuplicateKeyError(error) {
    return error?.code === 11000;
}

//Create a material at the end of its lesson.
//
//The position is read and then written, so two uploads arriving together
//can compute the same one. The unique index on the group turns that into a
//duplicate-key error instead of a silent clash, and the position is
//recomputed and tried again. Anything else -- a validation failure, a
//dropped connection -- is not a race and is thrown straight out.
async function createAtNextPosition(payload) {
    const group = {
        course: payload.course,
        subject: payload.subject,
        grade: payload.grade,
        unit: payload.unit,
        lesson: payload.lesson
    };

    let lastRaceError;

    for (
        let attempt = 1;
        attempt <= MAX_POSITION_ATTEMPTS;
        attempt++
    ) {
        try {
            return await LessonMaterial.create({
                ...payload,

                position: await nextPositionFor(group)
            });

        } catch (error) {
            if (!isDuplicateKeyError(error)) {
                throw error;
            }

            lastRaceError = error;

            console.warn(
                'Another upload reached that lesson first; ' +
                    `trying again (attempt ${attempt} of ${MAX_POSITION_ATTEMPTS})`
            );
        }
    }

    //every attempt lost the race: report the last one rather than inventing
    //a message, so the log shows what MongoDB actually said
    throw lastRaceError;
}

//upload a file for a lesson: a PDF as it arrived, or an image that is
//turned into one first (see prepareUpload)
exports.createMaterial = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                message: 'Please upload a PDF or image file'
            });
        }

        //A PDF is stored as it arrived; an image becomes a PDF first, so
        //everything below works the same for both. A file that is neither
        //(or is corrupt) throws with a 400, which the catch below turns
        //into the response.
        const upload = await prepareUpload(req.file);

        const fields = await parseMaterialFields(
            req,
            req.body
        );

        if (fields.error) {
            return res.status(400).json({
                message: fields.error
            });
        }

        const {
            subject,
            course,
            grade,
            unit,
            lesson
        } = fields;

        const title =
            fields.title ||
            stripExtension(upload.originalName) ||
            'Untitled material';

        const driver = getStorageDriver();

        const key = buildStorageKey({
            subject,
            grade,
            unit,
            lesson,
            originalName: upload.originalName
        });

        const { sizeBytes } = await driver.putObject({
            key,
            body: upload.buffer,
            contentType: upload.mimeType
        });

        //Read the lesson's text once here, so the AI assistant can answer
        //questions about it without re-parsing the PDF on every request.
        //A photo is read by the vision model instead, which is what makes
        //an image upload usable by the assistant at all.
        //
        //This is deliberately not fatal: an image-only or unreadable PDF
        //still uploads and previews, it simply has no AI assistant. The
        //same now applies to a photo the vision model could not read.
        let extractedText = '';

        //Only stamped once the read actually finished. An image-only PDF
        //finishes with no text and is stamped (there is nothing to retry),
        //while a thrown error leaves it null so the backfill script can try
        //again later. A photo is the exception: the original is not kept,
        //so a failed vision read can only be fixed by re-uploading, which
        //the backfill script reports rather than silently stamping over.
        let textExtractedAt = null;

        try {
            extractedText = (
                await readUploadForAi(upload)
            ).slice(0, MAX_LESSON_TEXT);

            textExtractedAt = new Date();
        } catch (error) {
            console.warn(
                'Unable to read the lesson text for the AI assistant:',
                error.message
            );
        }

        let material;

        try {
            //the placement is read-then-written, so this retries against
            //the unique index rather than trusting that it won (see
            //createAtNextPosition)
            material = await createAtNextPosition({
                subject,
                course,
                owner:
                    req.user.role === 'teacher'
                        ? req.user._id
                        : null,
                grade,
                unit,
                lesson,
                title,

                storageKey: key,
                storageProvider: driver.provider,
                bucket: driver.bucket || '',

                mimeType: upload.mimeType,

                sizeBytes,
                originalName: upload.originalName,

                extractedText,
                textExtractedAt,

                //A lesson with text is scanned for its sections and
                //questions in the background below. Marking it pending
                //here means a restart between the two cannot leave the
                //lesson looking unscanned forever.
                sectionsStatus: extractedText.trim()
                    ? 'pending'
                    : 'none',

                //how the text above was read: a PDF is parsed, a photo is
                //read by the vision model
                sourceKind: upload.kind,

                uploadedBy: currentUserId(req)
            });
        } catch (error) {
            //never leave an orphaned object behind when the metadata
            //write fails
            await driver
                .deleteObject({ key })
                .catch((cleanupError) => {
                    console.error(
                        'Unable to clean up an orphaned object:',
                        cleanupError
                    );
                });

            throw error;
        }

        //Recognise the lesson's sections and questions without making the
        //upload wait for the model: the PDF is usable the moment this
        //responds, and its click targets appear when the scan finishes.
        if (extractedText.trim()) {
            scheduleSectionExtraction(material._id);
        }

        return res.status(201).json({
            message: 'PDF uploaded successfully',
            material: toMaterialSummary(material)
        });
    } catch (error) {
        console.error('Upload material error:', error);

        return res
            .status(error.status || 500)
            .json({
                message: error.status
                    ? error.message
                    : 'Unable to store that PDF'
            });
    }
};

//list materials. Students are pinned to their own grade, everyone else can
//filter by subject, grade and lesson.
exports.listMaterials = async (req, res) => {
    try {
        const filter = {};

        //A course's own shelf is read first, so naming one a viewer may
        //not see is refused instead of answered with an empty list.
        const { scoped: courseScoped } =
            await scopeToCourse(req, filter);

        if (req.query.subject) {
            //A student may open a teacher course that is not in the general
            //catalogue, so their subject name is used as sent. Staff names
            //are matched against the subjects they actually own.
            if (req.user.role === 'student') {
                filter.subject = String(
                    req.query.subject
                ).trim();
            } else {
                const subject = await normalizeSubject(
                    req,
                    req.query.subject
                );

                //an unknown subject is a client bug, and answering it with
                //an empty library would hide it
                if (!subject) {
                    const subjects = await subjectValues(req);

                    return res.status(400).json({
                        message: subjects.length
                            ? `Subject must be one of: ${subjects.join(', ')}`
                            : req.user.role === 'teacher'
                              ? 'Post a subject on My Activity before loading lessons'
                              : 'Create a subject before loading lessons'
                    });
                }

                filter.subject = subject;
            }
        }

        if (req.query.grade) {
            filter.grade = String(
                req.query.grade
            ).trim();
        }

        if (req.query.unit) {
            const unit = Number(req.query.unit);

            if (Number.isInteger(unit)) {
                filter.unit = unit;
            }
        }

        if (req.query.lesson) {
            const lesson = Number(req.query.lesson);

            if (Number.isInteger(lesson)) {
                filter.lesson = lesson;
            }
        }

        await scopeToUser(req, filter);

        //The admin library is the general one. Teacher uploads are their
        //own pages, so they never appear here -- unless the request named
        //one course on purpose.
        if (req.user.role === 'admin' && !courseScoped) {
            filter.course = null;
        }

        const materials = await LessonMaterial.find(
            filter
        ).sort({ unit: 1, lesson: 1, position: 1, createdAt: 1 });

        return res.status(200).json({
            materials: materials.map(
                toMaterialSummary
            )
        });
    } catch (error) {
        console.error('List materials error:', error);

        //a refused course scope carries its own status, so the page can
        //say why the shelf is closed rather than showing it empty
        if (error.status) {
            return res.status(error.status).json({
                message: error.message
            });
        }

        return res.status(500).json({
            message: 'Unable to load materials'
        });
    }
};

//a material the requester is allowed to see, or null. The id is a
//parameter rather than being read from req.params, so the quizzes
//controller can reuse the same grade scoping when the lesson id arrives
//in a request body instead of the URL.
async function findAccessibleMaterialById(req, id) {
    const filter = { _id: id };

    await scopeToUser(req, filter);

    return LessonMaterial.findOne(filter);
}

async function findAccessibleMaterial(req) {
    return findAccessibleMaterialById(
        req,
        req.params.id
    );
}

//Read a lesson again for the AI assistant (admin only).
//
//A photo is read by the vision model at upload time, and that call can
//fail: the provider answers a burst of traffic with a 503, and a burst
//lasts longer than an upload can sit there. The photo itself is not kept,
//so without this the lesson would be stuck with no assistant until someone
//re-uploaded the page.
//
//It does not need the photo. The page was stored as a PDF, and Gemini reads
//a PDF directly, so the bytes are fetched back out of storage and sent as
//they are. That also means a lesson whose text was never read for any other
//reason can be picked up here, which is the same path the backfill script
//uses in bulk.
exports.rereadMaterialText = async (req, res) => {
    try {
        const material =
            await findAccessibleMaterial(req);

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        const buffer = await readObjectBuffer(
            material.storageKey,
            getStorageDriver()
        );

        //Base64 inflates the payload by a third on top of the file, and
        //the model takes the document inline, so a file far beyond the
        //usual page cannot be read this way. Saying so beats passing a
        //provider failure on to the admin.
        if (buffer.length > MAX_AI_DOCUMENT_BYTES) {
            return res.status(400).json({
                message:
                    'That PDF is too large for the AI assistant to read'
            });
        }

        let text;

        try {
            text = await ai.transcribeDocument({
                data: buffer.toString('base64'),
                mimeType: 'application/pdf'
            });

        } catch (error) {
            console.error(
                'Re-read lesson error:',
                error
            );

            //a missing API key is our misconfiguration (500); anything
            //else is the provider being unavailable, which the other AI
            //endpoints report as a 502
            return res
                .status(error.status || 502)
                .json({
                    message:
                        error.status === 500
                            ? 'Unable to read that lesson'
                            : 'The AI assistant is currently unavailable',

                    error: error.message
                });
        }

        material.extractedText = text.slice(
            0,
            MAX_LESSON_TEXT
        );

        //stamped now that a read has finished, so the backfill script
        //leaves the row alone
        material.textExtractedAt = new Date();

        //The old click targets were found from the old text, so they are
        //cleared and the lesson is scanned again from the new read.
        await LessonSection.deleteMany({
            material: material._id
        });

        material.sectionsStatus = text.trim()
            ? 'pending'
            : 'none';
        material.sectionsExtractedAt = null;

        await material.save();

        if (material.sectionsStatus === 'pending') {
            scheduleSectionExtraction(material._id);
        }

        return res.status(200).json({
            message: 'The AI assistant can read this lesson now',
            material: toMaterialSummary(material)
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That material id is not valid'
            });
        }

        console.error('Re-read material error:', error);

        return res.status(500).json({
            message: 'Unable to read that lesson'
        });
    }
};

//the metadata for one lesson, so a lesson page reached by a deep link (or
//a refresh) does not have to download the whole subject's library
exports.getMaterialById = async (req, res) => {
    try {
        const material =
            await findAccessibleMaterial(req);

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        //A lesson that was never read is read now, before the page decides
        //whether to offer the assistant: otherwise its tabs say the PDF is
        //scanned when nobody has ever looked (see materialText.js). A file
        //that cannot be read answers '' and the page carries on.
        //
        //The stamp is what keeps the fallback below to once per file: a
        //read that finished with no text is stamped, so an image-only PDF
        //is not sent to the model again on every visit.
        await ensureMaterialText(material);

        if (
            !material.textExtractedAt &&
            material.sourceKind !== 'image'
        ) {
            //the read never finished (a provider failure leaves it
            //unstamped). Try one pass with the document transcription, which
            //sometimes reads a page whose local text layer was empty.
            try {
                const buffer = await readObjectBuffer(
                    material.storageKey,
                    getStorageDriver()
                );

                if (buffer.length <= MAX_AI_DOCUMENT_BYTES) {
                    const fallbackText = await ai.transcribeDocument({
                        data: buffer.toString('base64'),
                        mimeType: 'application/pdf'
                    });

                    material.extractedText = String(
                        fallbackText || ''
                    ).slice(0, MAX_LESSON_TEXT);

                    material.textExtractedAt = new Date();

                    await material.save();
                }
            } catch (fallbackError) {
                console.warn(
                    'Fallback text extraction failed:',
                    fallbackError.message
                );
            }
        }

        return res.status(200).json({
            material: toMaterialSummary(material)
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That material id is not valid'
            });
        }

        console.error('Get material error:', error);

        return res.status(500).json({
            message: 'Unable to load that material'
        });
    }
};

//hand out a short-lived url the browser can load directly
exports.getMaterialViewUrl = async (req, res) => {
    try {
        const material =
            await findAccessibleMaterial(req);

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        const driver = getStorageDriver();

        const { url, expiresIn, provider } =
            await driver.createViewUrl({
                key: material.storageKey,
                expiresIn: VIEW_EXPIRES_IN,
                contentType: material.mimeType,
                fileName: material.title
            });

        return res.status(200).json({
            url,
            expiresIn,
            provider,
            material: toMaterialSummary(material)
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That material id is not valid'
            });
        }

        console.error('Material view url error:', error);

        return res.status(500).json({
            message: 'Unable to open that PDF'
        });
    }
};

//metadata updates; replacing the file itself is a delete and re-upload
exports.updateMaterial = async (req, res) => {
    try {
        const material =
            await findAccessibleMaterial(req);

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        const fields = await parseMaterialFields(
            req,
            req.body,
            {
                subject: material.subject,
                grade: material.grade,
                unit: material.unit,
                lesson: material.lesson,
                title: material.title
            }
        );

        if (fields.error) {
            return res.status(400).json({
                message: fields.error
            });
        }

        //The general library never holds a course's files (the admin list
        //keeps them out), so an edit by id must not move one into it: that
        //would publish a teacher's course PDF to every student in the
        //grade. Only the teacher's own upload decides the course.
        if (
            req.user.role !== 'teacher' &&
            material.course
        ) {
            fields.course = material.course;
            fields.subject = material.subject;
        }

        //the group a file belongs to is subject + grade + unit + lesson,
        //and position is only meaningful inside it
        const groupChanged =
            String(fields.lesson) !==
                String(material.lesson) ||
            Number(fields.unit) !==
                Number(material.unit) ||
            fields.subject !== material.subject ||
            fields.grade !== material.grade ||
            String(fields.course || '') !==
                String(material.course || '');

        material.subject = fields.subject;
        material.course = fields.course;
        material.grade = fields.grade;
        material.unit = fields.unit;
        material.lesson = fields.lesson;
        material.title = fields.title || material.title;

        //a file moved into another unit or lesson (or another subject)
        //joins the end of that group, so it cannot land on a position the
        //group is already using
        if (groupChanged) {
            material.position = await nextPositionFor({
                course: fields.course,
                subject: fields.subject,
                grade: fields.grade,
                unit: fields.unit,
                lesson: fields.lesson
            });
        }

        await material.save();

        return res.status(200).json({
            message: 'Material updated successfully',
            material: toMaterialSummary(material)
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That material id is not valid'
            });
        }

        console.error('Update material error:', error);

        return res.status(500).json({
            message: 'Unable to update that material'
        });
    }
};

exports.deleteMaterial = async (req, res) => {
    try {
        const material =
            await findAccessibleMaterial(req);

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        //delete the object first: if that fails the record survives, so
        //the admin can retry instead of losing the pointer to the file
        await getStorageDriver().deleteObject({
            key: material.storageKey
        });

        await material.deleteOne();

        //the file and its row are gone; the recognised sections must not
        //outlive them. A cleanup failure is logged rather than turning a
        //successful delete into an error.
        await LessonSection.deleteMany({
            material: material._id
        }).catch((cleanupError) => {
            console.error(
                'Unable to delete the lesson sections:',
                cleanupError
            );
        });

        return res.status(200).json({
            message: 'Material deleted successfully'
        });
    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: 'That material id is not valid'
            });
        }

        console.error('Delete material error:', error);

        return res.status(500).json({
            message: 'Unable to delete that material'
        });
    }
};

//Deliver a file for the local driver's signed urls.
//
//This route deliberately has no Bearer check: the browser loads it from an
//iframe, which cannot send headers, so the signature in the query string is
//the credential. A driver with its own presigning would play the same role
//and never reaches this handler.
exports.serveMaterialFile = async (req, res) => {
    try {
        const { key, expires, signature } = req.query;

        if (!key || !expires || !signature) {
            return res.status(400).json({
                message: 'This file link is not valid'
            });
        }

        if (Number(expires) * 1000 < Date.now()) {
            return res.status(410).json({
                message:
                    'This file link has expired. Reload the lesson to get a new one.'
            });
        }

        if (!verifySignature({ key, expires, signature })) {
            return res.status(403).json({
                message: 'This file link is not valid'
            });
        }

        //the key must belong to a real material, so a signed url cannot be
        //used to read arbitrary files out of the storage directory
        const material = await LessonMaterial.findOne({
            storageKey: key
        });

        if (!material) {
            return res.status(404).json({
                message: 'Material not found'
            });
        }

        const { stream, sizeBytes } =
            await getStorageDriver().createReadStream({
                key
            });

        res.setHeader(
            'Content-Type',
            material.mimeType || 'application/pdf'
        );

        res.setHeader(
            'Content-Disposition',
            `inline; filename="${safeFileName(
                material.title
            )}.pdf"`
        );

        //the url is short-lived, so nothing should cache it
        res.setHeader(
            'Cache-Control',
            'private, max-age=0, no-store'
        );

        if (Number.isFinite(sizeBytes)) {
            res.setHeader('Content-Length', sizeBytes);
        }

        stream.on('error', (error) => {
            console.error('Material stream error:', error);

            if (res.headersSent) {
                res.destroy(error);

                return;
            }

            res.status(500).json({
                message: 'Unable to read that file'
            });
        });

        stream.pipe(res);
    } catch (error) {
        console.error('Serve material error:', error);

        return res
            .status(error.status || 500)
            .json({
                message: error.status
                    ? error.message
                    : 'Unable to read that file'
            });
    }
};

//Set the order of the PDFs inside one lesson.
//
//The client sends that lesson's ids in their new order, so the stored
//positions are always a clean 0..n-1 sequence: the order the admin sees
//is exactly the order students get, with no duplicates and no gaps.
exports.reorderMaterials = async (req, res) => {
    try {
        const { order } = req.body;

        //reuses the upload validation, so subject/grade/lesson are
        //checked the same way here as anywhere else
        const fields = await parseMaterialFields(
            req,
            req.body
        );

        if (fields.error) {
            return res.status(400).json({
                message: fields.error
            });
        }

        if (!Array.isArray(order) || order.length === 0) {
            return res.status(400).json({
                message: 'An ordered list of PDF ids is required'
            });
        }

        const {
            subject,
            course,
            grade,
            unit,
            lesson
        } = fields;

        //the group being reordered is one lesson inside one unit of one
        //library -- the admin's general one or a teacher's course
        const materials = await LessonMaterial.find({
            course,
            subject,
            grade,
            unit,
            lesson
        });

        const byId = new Map(
            materials.map((material) => [
                String(material._id),
                material
            ])
        );

        const requested = order.map(String);

        //The list has to name every file in the lesson exactly once. A
        //partial list would leave unlisted files sharing a position with
        //the ones that were moved.
        const isComplete =
            requested.length === materials.length &&
            new Set(requested).size === requested.length &&
            requested.every((id) => byId.has(id));

        if (!isComplete) {
            return res.status(400).json({
                message:
                    'The order must list every PDF in this lesson exactly once'
            });
        }

        //Two phases, because the unique index on the lesson makes the
        //direct write fail: the new positions would collide with the
        //documents still holding them, and swapping two files is exactly
        //that. Every file in the lesson is moved above the group's current
        //range first, which no held value can clash with, and the real
        //positions are written once that is done.
        const offset =
            Math.max(
                ...materials.map((material) =>
                    Number(material.position) || 0
                )
            ) + 1;

        await Promise.all(
            materials.map((material, index) => {
                material.position = offset + index;

                return material.save();
            })
        );

        await Promise.all(
            requested.map((id, index) => {
                const material = byId.get(id);

                material.position = index;

                return material.save();
            })
        );

        return res.status(200).json({
            message: 'Lesson order updated successfully',

            materials: requested.map((id) =>
                toMaterialSummary(byId.get(id))
            )
        });
    } catch (error) {
        console.error('Reorder materials error:', error);

        return res.status(500).json({
            message: 'Unable to reorder those PDFs'
        });
    }
};

//Shared with the lesson AI and lesson quiz controllers, which have to
//resolve a lesson the same grade-scoped way.
exports.findAccessibleMaterialById =
    findAccessibleMaterialById;
