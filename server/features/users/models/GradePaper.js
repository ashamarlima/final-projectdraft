const mongoose = require('mongoose');

//A photographed, marked test paper, kept apart from the account.
//
//The grade itself is two numbers on the user (see userModels.js), which is
//all the averages and the XP award need. The paper behind those numbers is
//a picture and can weigh a few hundred kilobytes, so it lives in its own
//collection: the user list, the dashboards and the leaderboard read the
//marks without carrying every image with them.
//
//A paper belongs to one student, one subject and one term, which is exactly
//where the term's mark lives, so the two meet without a mapping.
//One question the student got wrong, as read off the page by the vision
//model. Kept beside the paper so the study assistant can explain a mistake
//without paying to read the same photograph again on every message.
const paperMistakeSchema = new mongoose.Schema(
    {
        number: { type: String, default: '' },
        question: { type: String, default: '' },
        yourAnswer: { type: String, default: '' },
        correctAnswer: { type: String, default: '' },
        note: { type: String, default: '' }
    },
    { _id: false }
);

const paperReviewSchema = new mongoose.Schema(
    {
        reviewedAt: { type: Date, default: Date.now },
        mistakes: { type: [paperMistakeSchema], default: [] },
        topics: { type: [String], default: [] },
        summary: { type: String, default: '' }
    },
    { _id: false }
);

const gradePaperSchema = new mongoose.Schema({
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student_management',
        required: true,
        index: true
    },
    subject: {
        type: String,
        required: true,
        trim: true
    },
    //the same two terms the grade fields use
    term: {
        type: String,
        required: true,
        enum: ['term1', 'term2']
    },
    //A JPEG data-uri produced by shared/images.js. Same choice as the
    //avatar: the picture travels with the record and needs no file route.
    image: {
        type: String,
        required: true
    },
    //The reading of this page for the student's study assistant: the
    //questions marked wrong and the topics they test. Null until the page
    //has been read, which is what makes a paper eligible for scanning.
    aiReview: {
        type: paperReviewSchema,
        default: null
    },
    //the staff account that attached it, so a wrong page can be traced
    addedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student_management'
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('GradePaper', gradePaperSchema);
