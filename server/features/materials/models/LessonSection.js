const mongoose = require('mongoose');

//One printed answer choice on a multiple-choice question. The label is the
//letter as printed on the page (A, B, C...) and the text is the option
//without that letter, so the chat can show a clean chooser and send the
//exact choice back to the AI.
const lessonSectionOptionSchema = new mongoose.Schema(
    {
        label: {
            type: String,
            trim: true,
            maxlength: 4,
            default: ''
        },

        text: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000
        }
    },
    { _id: false }
);

//One part of a lesson PDF that the AI recognised: either a teaching
//section (a heading and the text under it) or a question printed in the
//lesson. The page is what lets the reader put a click target on the text
//in the PDF itself; it is deliberately not a bounding box, because the
//model cannot be trusted to invent coordinates.
const lessonSectionSchema = new mongoose.Schema(
    {
        material: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'LessonMaterial',
            required: true,
            index: true
        },

        //reading order across the whole lesson, not just one page
        order: {
            type: Number,
            required: true,
            min: 0
        },

        kind: {
            type: String,
            enum: ['section', 'question'],
            default: 'section',
            index: true
        },

        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 200
        },

        //A concise excerpt, not the whole page: the chat sends the clicked
        //excerpt plus the lesson's own stored text, so this only has to
        //name what the student clicked.
        text: {
            type: String,
            default: '',
            trim: true,
            maxlength: 4000
        },

        //1-based page number in the PDF, or null when the model could not
        //place it. A section without a page still appears in the rail; it
        //just cannot be anchored to the page itself.
        page: {
            type: Number,
            default: null,
            min: 1
        },

        //Only populated for a printed multiple-choice question. A question
        //without options (short answer, essay, fill in the blank) keeps an
        //empty list, and the chat shows no chooser.
        options: {
            type: [lessonSectionOptionSchema],
            default: []
        }
    },
    { timestamps: true }
);

lessonSectionSchema.index({ material: 1, order: 1 });
lessonSectionSchema.index({ material: 1, page: 1 });

module.exports = mongoose.model(
    'LessonSection',
    lessonSectionSchema
);
