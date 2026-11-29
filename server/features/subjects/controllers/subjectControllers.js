const mongoose = require('mongoose');

const Subject = require('../models/Subject');

const {
    summarizeNotice
} = require('../../../shared/ai');

//CRUD for the subject catalogue: one record per subject, holding the
//course description for Term 1 and for Term 2.
//
//The same record serves two kinds of subject:
//
//  * a general subject, which an admin creates and which every student
//    learns from, and
//  * a teacher's own course, which that teacher posts and a student asks
//    to join.
//
//A subject with no `teacher` is general; one with a teacher belongs to
//that teacher. Keeping both in one collection means the lesson library,
//the grade editor and the student subject list do not need a second model,
//while `listSubjects` filters to the general catalogue so a teacher's
//course never leaks into the admin pages.
//
//No mark is stored here. A term score belongs to a student, not to the
//subject -- the subject is the same for everyone in the school -- so marks
//live on the student's own grade list and are written by the grade editor
//(see updateGrades in userControllers.js).

//Turn one term from the request into { description }, or a message
//explaining why it cannot be stored.
//
//The three return shapes mean three different things to the caller:
//
//  * { error }     -- the request is wrong and is refused
//  * { value }     -- a term to store
//  * { missing:true } -- the field was absent, which on an update means
//                       "leave this term alone"
function readTerm(input, label) {
    if (input === undefined) {
        return { missing: true };
    }

    //A term is an object, so a bare string or number here is a client bug
    //worth reporting instead of quietly storing an empty term.
    if (
        input === null ||
        typeof input !== 'object' ||
        Array.isArray(input)
    ) {
        return {
            error: `${label} must include a description`
        };
    }

    const description =
        input.description === undefined ||
        input.description === null
            ? ''
            : String(input.description).trim();

    return {
        value: { description }
    };
}

//The term fields a request actually carries, or the message to refuse it
//with. Whichever of term1/term2 is absent is simply left out, which lets
//create fill in the model defaults and update leave the stored term in
//place.
function readTerms(body = {}) {
    const terms = {};

    for (const [field, label] of [
        ['term1', 'Term 1'],
        ['term2', 'Term 2']
    ]) {
        const term = readTerm(body?.[field], label);

        if (term.error) {
            return { error: term.error };
        }

        if (term.value) {
            terms[field] = term.value;
        }
    }

    return { terms };
}

//a malformed id is a client error, anything else is not
function idError(error) {
    return error?.name === 'CastError';
}

//Populated documents are read as plain objects before they are reshaped
//for a response; a plain fixture in a test is already one.
function toPlain(document) {
    return typeof document?.toObject === 'function'
        ? document.toObject()
        : document;
}

function sameId(first, second) {
    return String(first) === String(second);
}

//A duplicate name means something different to each role: a teacher can
//post "Mathematics" beside the school's general "Mathematics", so the
//only duplicate that reaches this message is their own second copy.
function duplicateMessage(user) {
    return user.role === 'teacher'
        ? 'You have already posted a subject with that name'
        : 'A subject with that name already exists';
}

//Only the teacher who posted a course may change it or answer its
//requests. An admin keeps access to every record, because the general
//catalogue is still theirs to repair.
function ownsCourse(subject, user) {
    if (user.role === 'admin') {
        return true;
    }

    return (
        subject.teacher &&
        sameId(subject.teacher, user._id)
    );
}

//The catalogue, sorted by name so the list reads the same on every load.
//Only general subjects are returned: teacher courses live on the teacher
//and student course pages, separate from the school-wide catalogue.
exports.listSubjects = async (req, res) => {
    try {
        const subjects = await Subject.find({
            teacher: null
        }).sort({
            name: 1
        });

        return res.status(200).json({ subjects });
    } catch (error) {
        console.error(
            'Error in listSubjects:',
            error
        );

        return res.status(500).json({
            message: 'Unable to load the subjects'
        });
    }
};

//Every teacher's course, for a student deciding what to join. The
//enrolment list is not sent: only how many students are in the course and
//where this caller stands in it.
exports.listCourses = async (req, res) => {
    try {
        const courses = await Subject.find({
            teacher: { $ne: null }
        })
            .populate(
                'teacher',
                'name email phone avatar classroom role'
            )
            .sort({ name: 1 });

        const viewerId = req.user._id;

        const shaped = courses.map((course) => {
            const {
                enrollments = [],
                ...rest
            } = toPlain(course);

            const mine = enrollments.find((enrollment) =>
                sameId(
                    enrollment.student?._id ||
                        enrollment.student,
                    viewerId
                )
            );

            const approvedCount = enrollments.filter(
                (enrollment) =>
                    enrollment.status === 'approved'
            ).length;

            return {
                ...rest,
                enrollmentCount: enrollments.length,
                approvedCount,
                myEnrollment: mine?.status || null
            };
        });

        return res.status(200).json({
            courses: shaped
        });
    } catch (error) {
        console.error(
            'Error in listCourses:',
            error
        );

        return res.status(500).json({
            message: 'Unable to load the teacher courses'
        });
    }
};

//One teacher's own courses, with the students who asked to join them.
//This is the page a teacher posts a subject from and approves requests on.
//
//An admin reads the same shape over every teacher's courses: the course
//management page shows the same cards and rosters to whoever opens it, and
//the owner is named on each card.
exports.listTeachingSubjects = async (req, res) => {
    try {
        const subjects = await Subject.find(
            req.user.role === 'admin'
                ? { teacher: { $ne: null } }
                : { teacher: req.user._id }
        )
            .populate(
                'teacher',
                'name email phone avatar classroom role'
            )
            .populate(
                'enrollments.student',
                'name email phone avatar classroom'
            )
            .sort({ name: 1 });

        return res.status(200).json({ subjects });
    } catch (error) {
        console.error(
            'Error in listTeachingSubjects:',
            error
        );

        return res.status(500).json({
            message: 'Unable to load the courses'
        });
    }
};

exports.getSubjectById = async (req, res) => {
    try {
        const subject = await Subject.findById(
            req.params.id
        );

        if (!subject) {
            return res.status(404).json({
                message: 'Subject not found'
            });
        }

        return res.status(200).json({ subject });
    } catch (error) {
        if (idError(error)) {
            return res.status(400).json({
                message: 'That subject id is not valid'
            });
        }

        console.error(
            'Error in getSubjectById:',
            error
        );

        return res.status(500).json({
            message: 'Unable to load that subject'
        });
    }
};

exports.createSubject = async (req, res) => {
    try {
        const name = String(
            req.body?.name ?? ''
        ).trim();

        if (!name) {
            return res.status(400).json({
                message: 'Subject name is required'
            });
        }

        const { terms, error } = readTerms(
            req.body
        );

        if (error) {
            return res.status(400).json({
                message: error
            });
        }

        //A teacher posting from their teaching page creates their own
        //course; an admin creates a general subject. The role decides the
        //owner, never the request body, so a teacher cannot post on another
        //teacher's behalf.
        const teacher =
            req.user.role === 'teacher'
                ? req.user._id
                : null;

        const subject = await Subject.create({
            name,
            teacher,
            ...terms
        });

        //a teacher's course is newsworthy for the bell; the general
        //catalogue is not. Written after the answer, best effort.
        if (teacher) {
            writeCourseSummary(subject);
        }

        return res.status(201).json({ subject });
    } catch (error) {
        //the owner-scoped unique index on name, reported as a client error
        //rather than an internal one
        if (error?.code === 11000) {
            return res.status(400).json({
                message: duplicateMessage(req.user)
            });
        }

        console.error(
            'Error in createSubject:',
            error
        );

        return res.status(500).json({
            message: 'Unable to create the subject'
        });
    }
};

exports.updateSubject = async (req, res) => {
    try {
        const existing = await Subject.findById(
            req.params.id
        );

        if (!existing) {
            return res.status(404).json({
                message: 'Subject not found'
            });
        }

        if (!ownsCourse(existing, req.user)) {
            return res.status(403).json({
                message:
                    'You can only edit your own courses'
            });
        }

        const update = {};

        //A name, when sent, has to be usable: it is the subject's identity,
        //so an empty one is refused rather than treated as "leave it alone".
        if (req.body?.name !== undefined) {
            const name = String(req.body.name).trim();

            if (!name) {
                return res.status(400).json({
                    message: 'Subject name is required'
                });
            }

            update.name = name;
        }

        const { terms, error } = readTerms(
            req.body
        );

        if (error) {
            return res.status(400).json({
                message: error
            });
        }

        Object.assign(update, terms);

        if (Object.keys(update).length === 0) {
            return res.status(400).json({
                message: 'Nothing to update'
            });
        }

        const subject = await Subject.findByIdAndUpdate(
            req.params.id,
            update,
            {
                new: true,
                runValidators: true
            }
        );

        return res.status(200).json({ subject });
    } catch (error) {
        if (idError(error)) {
            return res.status(400).json({
                message: 'That subject id is not valid'
            });
        }

        if (error?.code === 11000) {
            return res.status(400).json({
                message: duplicateMessage(req.user)
            });
        }

        console.error(
            'Error in updateSubject:',
            error
        );

        return res.status(500).json({
            message: 'Unable to update the subject'
        });
    }
};

exports.deleteSubject = async (req, res) => {
    try {
        const existing = await Subject.findById(
            req.params.id
        );

        if (!existing) {
            return res.status(404).json({
                message: 'Subject not found'
            });
        }

        if (!ownsCourse(existing, req.user)) {
            return res.status(403).json({
                message:
                    'You can only delete your own courses'
            });
        }

        await Subject.findByIdAndDelete(
            req.params.id
        );

        return res.status(200).json({
            message: 'Subject deleted successfully'
        });
    } catch (error) {
        if (idError(error)) {
            return res.status(400).json({
                message: 'That subject id is not valid'
            });
        }

        console.error(
            'Error in deleteSubject:',
            error
        );

        return res.status(500).json({
            message: 'Unable to delete the subject'
        });
    }
};

//A student asks to join a teacher's course. The request starts as
//`pending` and waits for the teacher; a student who was denied before may
//ask again, which reuses their one enrolment entry rather than adding a
//second.
exports.enrollInSubject = async (req, res) => {
    try {
        const subject = await Subject.findById(
            req.params.id
        );

        if (!subject) {
            return res.status(404).json({
                message: 'Subject not found'
            });
        }

        if (!subject.teacher) {
            return res.status(400).json({
                message:
                    'General subjects do not take registrations'
            });
        }

        const enrollments = Array.isArray(
            subject.enrollments
        )
            ? subject.enrollments
            : [];

        const existing = enrollments.find(
            (enrollment) =>
                sameId(enrollment.student, req.user._id)
        );

        if (existing?.status === 'approved') {
            return res.status(400).json({
                message:
                    'You are already enrolled in this course'
            });
        }

        if (existing?.status === 'pending') {
            return res.status(400).json({
                message:
                    'Your registration is already waiting for approval'
            });
        }

        if (existing) {
            existing.status = 'pending';
            existing.requestedAt = new Date();
            existing.decidedAt = null;
        } else {
            enrollments.push({
                student: req.user._id,
                status: 'pending'
            });
        }

        subject.enrollments = enrollments;

        await subject.save();

        return res.status(201).json({
            message:
                'Registration sent. Your teacher will approve it.',
            status: 'pending'
        });
    } catch (error) {
        if (idError(error)) {
            return res.status(400).json({
                message: 'That subject id is not valid'
            });
        }

        console.error(
            'Error in enrollInSubject:',
            error
        );

        return res.status(500).json({
            message: 'Unable to register for that course'
        });
    }
};

//The teacher's answer to one request: approved or denied. Only the teacher
//who posted the course can answer, and only a request that exists can be
//answered, so a stray id cannot create an enrolment.
exports.decideEnrollment = async (req, res) => {
    try {
        const status = String(
            req.body?.status || ''
        ).trim();

        if (
            status !== 'approved' &&
            status !== 'denied'
        ) {
            return res.status(400).json({
                message:
                    'Status must be approved or denied'
            });
        }

        const subject = await Subject.findById(
            req.params.id
        );

        if (!subject) {
            return res.status(404).json({
                message: 'Subject not found'
            });
        }

        if (!subject.teacher) {
            return res.status(400).json({
                message:
                    'Only a teacher course has registration requests'
            });
        }

        if (!ownsCourse(subject, req.user)) {
            return res.status(403).json({
                message:
                    'You can only manage your own courses'
            });
        }

        const enrollment = (
            Array.isArray(subject.enrollments)
                ? subject.enrollments
                : []
        ).find((entry) =>
            sameId(
                entry.student,
                req.params.studentId
            )
        );

        if (!enrollment) {
            return res.status(404).json({
                message: 'That student has not registered'
            });
        }

        enrollment.status = status;
        enrollment.decidedAt = new Date();

        await subject.save();

        return res.status(200).json({
            message:
                status === 'approved'
                    ? 'Student approved'
                    : 'Student denied',
            status,
            student: req.params.studentId
        });
    } catch (error) {
        if (idError(error)) {
            return res.status(400).json({
                message:
                    'That course or student id is not valid'
            });
        }

        console.error(
            'Error in decideEnrollment:',
            error
        );

        return res.status(500).json({
            message:
                'Unable to update that registration'
        });
    }
};

//Best effort: the course is already saved and answered. A missing key or
//a model outage leaves aiSummary empty, and the notification bell clips
//the term description instead.
async function writeCourseSummary(subject) {
    if (!process.env.GEMINI_API_KEY) {
        return;
    }

    try {
        const aiSummary = await summarizeNotice({
            kind: 'teacher course',
            title: subject.name,
            body:
                subject.term1?.description ||
                subject.term2?.description ||
                ''
        });

        if (aiSummary) {
            await Subject.updateOne(
                { _id: subject._id },
                { aiSummary }
            );
        }
    } catch (error) {
        console.error(
            'Course summary write failed:',
            error
        );
    }
}
