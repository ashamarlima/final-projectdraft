const mongoose = require('mongoose');

//A school event posted by a teacher.
//
//An event always carries a start time, because the noticeboard is read as
//a calendar: the nearest upcoming event is featured, and the rest follow
//in date order. The record holds the fields a teacher actually fills in --
//a title, a description, when it starts, how it is attended and where --
//plus the teacher who posted it, which is taken from the session.
const eventSchema = new mongoose.Schema(
    {
        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 160
        },
        description: {
            type: String,
            required: true,
            trim: true,
            maxlength: 2000
        },
        //the notification bell's one-line AI summary. Empty when the
        //model was unavailable at posting time; the bell then trims the
        //description instead of showing nothing.
        aiSummary: {
            type: String,
            default: '',
            trim: true,
            maxlength: 240
        },
        //the moment the event starts; past events stay readable but are
        //never featured as upcoming
        startsAt: {
            type: Date,
            required: true,
            index: true
        },
        //the moment the event finishes. An event is posted as a window,
        //not a point: the noticeboard keeps it from the moment it is
        //posted until this passes, then drops it.
        endsAt: {
            type: Date,
            default: null,
            index: true
        },
        mode: {
            type: String,
            enum: ['online', 'offline'],
            default: 'offline'
        },
        //the campus venue; empty for an online event, and required by the
        //controller whenever mode is offline
        location: {
            type: String,
            default: '',
            trim: true,
            maxlength: 200
        },
        //empty for an offline event; the controller requires a usable
        //http(s) address whenever mode is online
        meetingUrl: {
            type: String,
            default: '',
            trim: true,
            maxlength: 1000
        },
        teacher: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Student_management',
            required: true,
            index: true
        }
    },
    { timestamps: true }
);

//the noticeboard read: soonest start first
eventSchema.index({ startsAt: 1, createdAt: -1 });

module.exports = mongoose.model('Event', eventSchema);
