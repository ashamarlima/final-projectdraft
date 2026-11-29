const mongoose = require('mongoose');

const User = require('../models/userModels');
const GradePaper = require('../models/GradePaper');
const ClassModel = require('../models/Class');
const Subject = require('../../subjects/models/Subject');

const {
    paperDataUri,
    imageForAi
} = require('../../../shared/images');

const {
    gradeTestPaper
} = require('../../../shared/ai');

const {
    normalizePaperGrade
} = require('../paperGrade');

const {
    assignedStudentIds
} = require('./userControllers');

//A teacher may only grade, or attach evidence to, a student on their own
//class rosters or approved into one of their courses. Admins are not
//narrowed.
async function canGradeStudent(req, studentId) {
    if (req.user?.role !== 'teacher') {
        return true;
    }

    const ids = await assignedStudentIds(req.user._id);

    return ids.includes(String(studentId));
}

//The two terms a paper can belong to, matching the grade fields term1 and
//term2 on the account.
const PAPER_TERMS = ['term1', 'term2'];

//A term can hold a few pages -- the front and the back, or a retake -- but
//not an unbounded pile: every paper is read back with the student's grade
//page, so the set stays deliberately small.
const MAX_PAPERS_PER_TERM = 10;

function isValidId(value) {
    return mongoose.Types.ObjectId.isValid(value);
}

//What the client receives for one paper. The image is a data-uri, so the
//student's browser can draw it straight from the response.
function paperJson(paper) {
    return {
        id: String(paper._id),
        subject: paper.subject,
        term: paper.term,
        image: paper.image,
        createdAt: paper.createdAt
    };
}

//The signed-in student's own marked papers, oldest first, so a term's pages
//read in the order they were attached.
exports.listMyPapers = async (req, res) => {
    try {
        const papers = await GradePaper.find({
            student: req.user?._id || req.user?.id
        }).sort({ createdAt: 1 });

        return res.status(200).json({
            papers: papers.map(paperJson)
        });
    } catch (error) {
        console.error('List grade papers error:', error);

        return res.status(500).json({
            message: 'Unable to load the marked papers'
        });
    }
};

//One student's papers, for the grade editor's attachments. Staff only, as
//the route enforces.
exports.listStudentPapers = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({
                message: 'That student id is not valid'
            });
        }

        if (
            !(await canGradeStudent(req, req.params.id))
        ) {
            return res.status(403).json({
                message:
                    'You can only view the papers of your own students'
            });
        }

        const papers = await GradePaper.find({
            student: req.params.id
        }).sort({ createdAt: 1 });

        return res.status(200).json({
            papers: papers.map(paperJson)
        });
    } catch (error) {
        console.error(
            'List student grade papers error:',
            error
        );

        return res.status(500).json({
            message: 'Unable to load the marked papers'
        });
    }
};

//Attach one photographed, marked test paper to a term.
//
//The mark itself is still the number on the account; this picture is the
//evidence behind it. Both are kept because a student revising wants to read
//the teacher's comments, not only the score.
exports.addPaper = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({
                message: 'That student id is not valid'
            });
        }

        const student = await User.findById(req.params.id);

        if (!student) {
            return res.status(404).json({
                message: 'Student not found'
            });
        }

        if (student.role !== 'student') {
            return res.status(400).json({
                message:
                    'A test paper can only be attached to a student'
            });
        }

        if (!(await canGradeStudent(req, student._id))) {
            return res.status(403).json({
                message:
                    'You can only attach papers for your own students'
            });
        }

        const subject = String(
            req.body?.subject || ''
        ).trim();

        const term = String(req.body?.term || '').trim();

        if (!subject) {
            return res.status(400).json({
                message:
                    'Choose the subject this paper belongs to'
            });
        }

        if (!PAPER_TERMS.includes(term)) {
            return res.status(400).json({
                message:
                    'Choose Term 1 or Term 2 for this paper'
            });
        }

        if (!req.file?.buffer) {
            return res.status(400).json({
                message: 'Choose an image of the marked paper'
            });
        }

        const attached = await GradePaper.countDocuments({
            student: student._id,
            subject,
            term
        });

        if (attached >= MAX_PAPERS_PER_TERM) {
            return res.status(400).json({
                message: `That term already holds ${MAX_PAPERS_PER_TERM} papers. Remove one before attaching another.`
            });
        }

        //the same pipeline as a profile picture: the bytes decide whether it
        //is an image at all, then it becomes one compact JPEG
        const image = await paperDataUri(req.file.buffer);

        const paper = await GradePaper.create({
            student: student._id,
            subject,
            term,
            image,
            addedBy: req.user?._id || req.user?.id
        });

        return res.status(201).json({
            message: 'Marked paper attached',
            paper: paperJson(paper)
        });
    } catch (error) {
        //an unreadable image is a 400 the teacher can act on
        if (error?.status && error.status < 500) {
            return res.status(error.status).json({
                message: error.message
            });
        }

        console.error('Add grade paper error:', error);

        return res.status(500).json({
            message: 'Unable to attach that marked paper'
        });
    }
};

//Remove one paper, scoped to the student in the URL so a stray id cannot
//reach someone else's page.
exports.removePaper = async (req, res) => {
    try {
        if (
            !isValidId(req.params.id) ||
            !isValidId(req.params.paperId)
        ) {
            return res.status(400).json({
                message: 'That paper id is not valid'
            });
        }

        if (
            !(await canGradeStudent(req, req.params.id))
        ) {
            return res.status(403).json({
                message:
                    'You can only remove papers for your own students'
            });
        }

        const removed = await GradePaper.findOneAndDelete({
            _id: req.params.paperId,
            student: req.params.id
        });

        if (!removed) {
            return res.status(404).json({
                message: 'That paper could not be found'
            });
        }

        return res.status(200).json({
            message: 'Marked paper removed'
        });
    } catch (error) {
        console.error(
            'Remove grade paper error:',
            error
        );

        return res.status(500).json({
            message: 'Unable to remove that marked paper'
        });
    }
};

//The teacher's grading workspace: every student they are responsible for,
//with the classes and courses that brought each one in. The client filters
//on those two lists, so one request answers the whole page instead of a
//request per class or course.
//
//A student is on this list because a class roster holds them or because a
//course they registered for was approved; a pending request is not yet a
//student of the course and is left out.
exports.listGradableStudents = async (req, res) => {
    try {
        const teacherId =
            req.user?._id || req.user?.id;

        const [classes, courses] = await Promise.all([
            ClassModel.find({ teachers: teacherId })
                .select('name grade students')
                .lean(),

            Subject.find({ teacher: teacherId })
                .select('name enrollments term1 term2')
                .lean()
        ]);

        const classByStudent = new Map();
        const courseByStudent = new Map();
        const studentIds = new Set();

        const addTo = (map, studentId, entry) => {
            const key = String(studentId);

            if (!map.has(key)) {
                map.set(key, []);
            }

            map.get(key).push(entry);
            studentIds.add(key);
        };

        for (const classDoc of classes) {
            const entry = {
                id: String(classDoc._id),
                name: classDoc.name,
                grade: classDoc.grade
            };

            for (const student of classDoc.students || []) {
                addTo(classByStudent, student, entry);
            }
        }

        for (const course of courses) {
            const entry = {
                id: String(course._id),
                name: course.name
            };

            for (const enrollment of course.enrollments || []) {
                if (enrollment.status === 'approved') {
                    addTo(
                        courseByStudent,
                        enrollment.student,
                        entry
                    );
                }
            }
        }

        const students = await User.find({
            _id: { $in: [...studentIds] },
            role: 'student'
        })
            .select(
                'name email avatar classroom grades xp'
            )
            .sort({ name: 1 })
            .lean();

        return res.status(200).json({
            students: students.map((student) => ({
                id: String(student._id),
                name: student.name,
                email: student.email,
                avatar: student.avatar || '',
                classroom: student.classroom,
                grades: student.grades || [],
                xp: student.xp || 0,
                classes:
                    classByStudent.get(
                        String(student._id)
                    ) || [],
                courses:
                    courseByStudent.get(
                        String(student._id)
                    ) || []
            })),

            classes: classes
                .map((classDoc) => ({
                    id: String(classDoc._id),
                    name: classDoc.name,
                    grade: classDoc.grade
                }))
                .sort((a, b) =>
                    a.name.localeCompare(b.name)
                ),

            //each course carries its term outlines: the grading window
            //shows the outline of the term being marked, so the teacher can
            //check the test against the course it was written for
            courses: courses
                .map((course) => ({
                    id: String(course._id),
                    name: course.name,
                    terms: [
                        {
                            key: 'term1',
                            label: 'Term 1',
                            description:
                                course.term1?.description || ''
                        },
                        {
                            key: 'term2',
                            label: 'Term 2',
                            description:
                                course.term2?.description || ''
                        }
                    ]
                }))
                .sort((a, b) =>
                    a.name.localeCompare(b.name)
                )
        });
    } catch (error) {
        console.error(
            'List gradable students error:',
            error
        );

        return res.status(500).json({
            message:
                'Unable to load your students for grading'
        });
    }
};

//Read one photographed paper with the AI and return a per-question
//breakdown plus the mark those points add up to. The teacher sees the
//working before saving, because a photograph can be misread -- the
//suggested score is never written to the student on its own.
//
//The upload travels to Gemini as a compact JPEG and is not stored here;
//the client attaches it to the term when the teacher saves.
exports.analyzePaper = async (req, res) => {
    try {
        if (!isValidId(req.params.id)) {
            return res.status(400).json({
                message: 'That student id is not valid'
            });
        }

        const student = await User.findById(req.params.id);

        if (!student) {
            return res.status(404).json({
                message: 'Student not found'
            });
        }

        if (student.role !== 'student') {
            return res.status(400).json({
                message:
                    'Only a student can be graded'
            });
        }

        if (!(await canGradeStudent(req, student._id))) {
            return res.status(403).json({
                message:
                    'You can only grade students in your own classes or courses'
            });
        }

        const subject = String(
            req.body?.subject || ''
        ).trim();

        if (!subject) {
            return res.status(400).json({
                message:
                    'Choose the course this paper belongs to'
            });
        }

        if (!req.file?.buffer) {
            return res.status(400).json({
                message:
                    'Choose an image of the paper to read'
            });
        }

        const term =
            req.body?.term === 'term2'
                ? 'term2'
                : 'term1';

        //the model reads a JPEG it knows, whatever the browser uploaded
        const image = await imageForAi(req.file.buffer);

        const raw = await gradeTestPaper({
            image,
            subject,
            term,
            studentName: student.name
        });

        const analysis = normalizePaperGrade(raw);

        return res.status(200).json({
            subject,
            term,
            analysis
        });
    } catch (error) {
        //a bad image or an unreadable paper is something the teacher can
        //act on; the provider being down is a 502
        if (error?.status && error.status < 500) {
            return res.status(error.status).json({
                message: error.message
            });
        }

        console.error('Analyze grade paper error:', error);

        return res.status(502).json({
            message:
                'The AI could not read that paper. Try a clearer photo.'
        });
    }
};
