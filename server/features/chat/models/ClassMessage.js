const mongoose = require('mongoose');

//One message in a class's group chat.
//
//The room is the Class document itself, not a grade level: a class such
//as "12A3" or "12A4" has its own thread, visible only to the teacher(s)
//on that class's roster and the students on it (enforced in the
//controller, never by a query the client composes). Two classes in the
//same grade are therefore two separate chats, which is the point.
const classMessageSchema = new mongoose.Schema(
    {
        //the roster whose room the message belongs to. Required: a chat
        //message without a class could never be scoped to anybody.
        classId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Class',
            required: true,
            index: true,
        },

        //who wrote it. Same collection as the AI chat history, so the
        //populate shape (name, role, avatar) is identical everywhere.
        sender: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Student_management',
            required: true,
            index: true,
        },

        content: {
            type: String,
            required: true,
            trim: true,
            maxlength: 1000,
        },
    },
    //timestamps gives the chat its createdAt, which is what keeps the
    //poll sorted and new messages in order
    { timestamps: true }
);

//the read is always "last 50 of one class", so the compound keeps that
//slice cheap
classMessageSchema.index({ classId: 1, createdAt: -1 });

module.exports = mongoose.model('ClassMessage', classMessageSchema);
