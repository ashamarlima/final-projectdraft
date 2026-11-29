const mongoose = require('mongoose');

const { levelForXp } = require('../../../shared/xp');

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
    },
    password: {
        type: String,
        required: true,
        trim: true,
        select: false,
    },
    email: {
        type: String,
        required: true,
        trim: true,
        unique: true,

        //An address is the same account however it was typed, so emails
        //are stored lowercased. Mongoose runs this setter when a query
        //filter is cast as well as when a document is written, so the
        //login lookup matches 'Admin@Gmail.com' against 'admin@gmail.com'
        //without every caller remembering to lowercase it first.
        //
        //Rows written before this was set still hold whatever case the
        //admin typed; scripts/normalizeUserEmails.js lowercases those.
        lowercase: true,
    },
    phone: {
        type: String,
        required: true,
        trim: true,
    },
    status: {
        type: String,
        default: "active",
        enum: ["active", "inactive"]
    },
    createdAt: {
        type: Date,
        default: Date.now,
    },
    classroom: {
        type: String,
        default: "9",
        enum: ["12", "11", "10", "9"]
    },
    role: {
        type: String,
        default: "student",
        enum: ["student", "teacher", "admin"]
    },
    //A student's marks, one entry per subject, holding that subject's two
    //term scores.
    //
    //The subjects are the ones the school created in the subject catalogue,
    //so an account is not wired to a fixed list: a subject named 'Math'
    //appears here because an admin created it, not because the schema says
    //so. This replaced three fixed columns (Math, Literature, Science),
    //which is what used to make any other subject impossible to grade.
    //scripts/migrateSubjects.js moves the old columns into this list.
    //
    //The mark is per term because the school grades twice a year, and the
    //subject catalogue stores no score of its own: a mark only ever
    //describes one student. A term that has not been marked yet stores null
    //rather than 0, so an ungraded term is left out of the average and
    //earns no XP.
    grades: {
        type: [
            new mongoose.Schema(
                {
                    subject: {
                        type: String,
                        required: true,
                        trim: true
                    },
                    term1: {
                        type: Number,
                        default: null,
                        min: 0,
                        max: 100
                    },
                    term2: {
                        type: Number,
                        default: null,
                        min: 0,
                        max: 100
                    }
                },
                { _id: false }
            )
        ],
        default: []
    },
    xp: {
        type: Number,
        default: 0,
        min: 0
    },
    //A data-uri JPEG produced by shared/images.js when a picture is
    //uploaded, so the image travels with the account and needs no file
    //route of its own. Empty means "no picture", which the client draws
    //as the user's initial.
    avatar: {
        type: String,
        default: ""
    },
    //A data-uri JPEG of the profile background, cropped wide by
    //shared/images.js. It is owned by the account it belongs to: only
    //that user may post a new one. Empty means "no background", which
    //the client draws as the theme's plain cover.
    cover: {
        type: String,
        default: ""
    }
});

//the level is derived from the stored xp rather than kept in its own
//column, so the two can never disagree
userSchema.virtual('level').get(function () {
    return levelForXp(this.xp);
});

//expose the level to every JSON response (req.user, /users/me, ...)
userSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Student_management', userSchema);