const mongoose = require('mongoose');

const classSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
    },
    grade: {
        type: String,
        required: true,
        enum: ["12", "11", "10", "9"],
    },
    //the co-teachers who run this class. Originally one teacher per class;
    //co-taught classes made it a list, so validation lives in the
    //controllers (create/updateClass) -- an empty or student-filled array
    //must not pass there.
    teachers: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student_management',
    }],
    students: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Student_management',
    }],
    createdAt: {
        type: Date,
        default: Date.now,
    },
}, { timestamps: true });

module.exports = mongoose.model('Class', classSchema);