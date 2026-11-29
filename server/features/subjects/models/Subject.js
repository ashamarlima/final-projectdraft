const mongoose = require('mongoose');

//One half of a subject: what the term's course covers.
//
//A term carries no score. A mark belongs to a student, not to the subject --
//the subject is the same for everyone in the school, so one figure stored
//here could never say what any particular student scored. Term marks live
//on the student's own grade list instead (see userModels.js) and are
//recorded from the grade editor, one per subject per term. What the
//catalogue keeps per term is the curriculum wording, which is the same
//whoever is being graded.
//
//`_id: false` because a term is a value that belongs to its subject, not an
//addressable record of its own: nothing links to a term directly, and two
//terms share the subject's id. Keeping the name in a sub-document rather
//than two flat columns (`term1Description`, `term2Description`, ...) means
//the shape of a term is declared once, so Term 1 and Term 2 cannot drift
//apart.
const termSchema = new mongoose.Schema(
    {
        //The term's course description. Empty is a valid state for a term
        //whose outline has not been written.
        description: {
            type: String,
            default: '',
            trim: true,
            maxlength: 2000
        }
    },
    { _id: false }
);

//One student asking to join a teacher's course. The request is stored on
//the course itself, alongside the subject it belongs to, so approving it
//touches one document. A student appears at most once; a denied request is
//kept rather than deleted, which is what lets the student ask again.
const enrollmentSchema = new mongoose.Schema(
    {
        student: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Student_management',
            required: true
        },
        status: {
            type: String,
            enum: ['pending', 'approved', 'denied'],
            default: 'pending'
        },
        requestedAt: {
            type: Date,
            default: Date.now
        },
        decidedAt: {
            type: Date,
            default: null
        }
    },
    { _id: false }
);

const subjectSchema = new mongoose.Schema(
    {
        //A subject is unique per owner, not globally: the school's general
        //"Mathematics" and a teacher's own "Mathematics" course are
        //separate records, and two teachers may teach the same subject. The
        //compound index is what enforces that, turning a second insert for
        //the same owner into a duplicate-key error the controller reports
        //as a 400.
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 120
        },
        //The notification bell's one-line AI summary. Empty when the
        //model was unavailable when the course was posted; the bell then
        //clips the term description instead.
        aiSummary: {
            type: String,
            default: '',
            trim: true,
            maxlength: 240
        },
        //The teacher who posted this subject as their own course. Empty (or
        //missing, for rows written before this field existed) means the
        //general catalogue an admin manages, which is separate from the
        //teacher's course list.
        teacher: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Student_management',
            default: null,
            index: true
        },
        //The students who asked to join this course, and the teacher's
        //answer. Empty for a general subject, because only a teacher's
        //course accepts registrations.
        enrollments: {
            type: [enrollmentSchema],
            default: []
        },
        term1: {
            type: termSchema,
            default: () => ({})
        },
        term2: {
            type: termSchema,
            default: () => ({})
        }
    },
    { timestamps: true }
);

//the owner-scoped name: one name per teacher, and one general subject per
//name. `syncIndexes` drops the old global name index (see
//scripts/syncSubjectIndexes.js).
subjectSchema.index(
    { name: 1, teacher: 1 },
    { unique: true }
);

module.exports = mongoose.model(
    'Subject',
    subjectSchema
);
