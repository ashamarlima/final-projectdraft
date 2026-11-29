const mongoose = require('mongoose');

//An online class / meeting announcement, extracted from a class's chat
//by Gemini (see extractMeetingNotification in shared/ai.js).
//
//A student reads these from the bell on their shell instead of having to
//scroll "the Meet link" out of the chat, which is the point of the
//extraction: the message stays a plain chat message, and the announced
//meeting becomes its own row here, scoped to the same Class document the
//message was posted to.
const classNotificationSchema = new mongoose.Schema({
    //the roster (class) whose chat produced this announcement. The card
    //shows the class's own name, read back by the populate.
    classId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Class',
        required: true,
        index: true,
    },

    //the teacher (or meeting host) to show on the card. Taken from the
    //sender's own name; a message that names a different host keeps that
    //name instead, which is why the column defaults from the caller.
    teacherName: {
        type: String,
        required: true,
        trim: true,
    },

    //what the card shows in its date badge: "Today, 3:00 PM",
    //"Tomorrow, 9:00 AM", "Friday, Oct 30" -- whatever the model phrased.
    dateLabel: {
        type: String,
        required: true,
        trim: true,
    },

    //the same moment in ISO, when the model could parse one. Used for
    //sorting (soonest first) and for the frontend to decide whether a
    //meeting is overdue; absent when the message only said "tomorrow".
    meetingDate: {
        type: Date,
        default: null,
    },

    //a short, AI-rephrased (3-7 word) meeting title
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 120,
    },

    //one or two sentences on what the online class is about
    description: {
        type: String,
        required: true,
        trim: true,
        maxlength: 600,
    },

    //the raw chat message it came from, quoted on the card so the reader
    //can still see the teacher's own words
    originalMessage: {
        type: String,
        required: true,
    },

    //the extracted Google Meet / Zoom / Teams url, empty when the message
    //named no link (the Join button is hidden then)
    meetingUrl: {
        type: String,
        default: "",
        trim: true,
    },

    //which chat message produced this row, so duplicates can be traced
    //and a message's announcements audited
    sourceMessageId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'ClassMessage',
        default: null,
    },

    createdAt: {
        type: Date,
        default: Date.now,
    },
});

//the list the bell shows: populates carry the class name, the sort puts
//soonest first
classNotificationSchema.index({ classId: 1, meetingDate: -1 });

module.exports = mongoose.model(
    'ClassNotification',
    classNotificationSchema
);
