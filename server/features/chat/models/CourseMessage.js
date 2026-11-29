const mongoose = require('mongoose');

//One message in a teacher course's group chat.
//
//The room is the Subject row whose `teacher` is set. Membership is proved
//in the controller against the same course rows the room list uses: the
//course owner, an approved student, or an admin. Keeping this separate
//from ClassMessage means a class roster and a teacher course can never
//mistake one another's messages for their own.
const courseMessageSchema = new mongoose.Schema(
    {
        courseId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Subject',
            required: true,
            index: true
        },

        sender: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Student_management',
            required: true,
            index: true
        },

        content: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000
        }
    },
    { timestamps: true }
);

courseMessageSchema.index({
    courseId: 1,
    createdAt: -1
});

module.exports = mongoose.model(
    'CourseMessage',
    courseMessageSchema
);
