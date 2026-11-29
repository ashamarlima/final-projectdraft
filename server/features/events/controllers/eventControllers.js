const Event = require('../models/Event');

const {
    summarizeNotice
} = require('../../../shared/ai');

const MODES = ['online', 'offline'];

function isWebUrl(value) {
    try {
        const url = new URL(value);

        return (
            url.protocol === 'http:' ||
            url.protocol === 'https:'
        );
    } catch {
        return false;
    }
}

//Every signed-in account reads the same noticeboard. The feed is ordered
//by start time so the nearest upcoming event leads; the posting teacher's
//display fields travel with each card so it can say who posted it.
//
//The board only carries what has not finished yet: an event shows from the
//moment it is posted (before or during its window) and leaves once its end
//time has passed. An older record with no end stays until its start is
//behind it, which is how the board read before events had a window.
exports.listEvents = async (req, res) => {
    try {
        const now = new Date();

        const events = await Event.find({
            $or: [
                { endsAt: { $gte: now } },
                {
                    endsAt: null,
                    startsAt: { $gte: now }
                }
            ]
        })
            .populate('teacher', 'name avatar role email')
            .sort({ startsAt: 1, createdAt: -1 })
            .limit(100)
            .lean();

        return res.status(200).json({ events });
    } catch (error) {
        console.error('Event list error:', error);

        return res.status(500).json({
            message: 'Unable to load the events'
        });
    }
};

//The signed-in teacher's own events, finished ones included.
//
//This is the activity page's management list, not the noticeboard: a
//teacher still needs to see and remove what they posted last term, while
//the board above drops an event as soon as its window closes.
exports.listMyEvents = async (req, res) => {
    try {
        const events = await Event.find({
            teacher: req.user._id
        })
            .populate('teacher', 'name avatar role email')
            .sort({ startsAt: -1, createdAt: -1 })
            .limit(100)
            .lean();

        return res.status(200).json({ events });
    } catch (error) {
        console.error('Event mine error:', error);

        return res.status(500).json({
            message: 'Unable to load your events'
        });
    }
};

//A teacher posts one event. The owner is always the signed-in account.
exports.createEvent = async (req, res) => {
    try {
        const title = String(
            req.body?.title ?? ''
        ).trim();

        const description = String(
            req.body?.description ?? ''
        ).trim();

        const rawStartsAt = String(
            req.body?.startsAt ?? ''
        ).trim();

        const startsAt = new Date(rawStartsAt);

        const rawEndsAt = String(
            req.body?.endsAt ?? ''
        ).trim();

        const endsAt = new Date(rawEndsAt);

        const mode = String(
            req.body?.mode ?? 'offline'
        ).trim();

        const location = String(
            req.body?.location ?? ''
        ).trim();

        const rawMeetingUrl = String(
            req.body?.meetingUrl ?? ''
        ).trim();

        if (!title) {
            return res.status(400).json({
                message: 'Event title is required'
            });
        }

        if (!description) {
            return res.status(400).json({
                message: 'Event description is required'
            });
        }

        if (
            !rawStartsAt ||
            Number.isNaN(startsAt.getTime())
        ) {
            return res.status(400).json({
                message: 'Event date and time is required'
            });
        }

        //An event runs from its start to its end, so both ends of the
        //window are required and the end cannot come before the start.
        if (
            !rawEndsAt ||
            Number.isNaN(endsAt.getTime())
        ) {
            return res.status(400).json({
                message: 'Event end date and time is required'
            });
        }

        if (endsAt.getTime() < startsAt.getTime()) {
            return res.status(400).json({
                message: 'An event must end after it starts'
            });
        }

        if (!MODES.includes(mode)) {
            return res.status(400).json({
                message: 'Event mode must be online or offline'
            });
        }

        //Each mode has exactly one address: the venue for a campus event,
        //the meeting link for an online one. Neither can stand in for the
        //other, so the missing one is refused rather than stored empty.
        if (mode === 'online' && !isWebUrl(rawMeetingUrl)) {
            return res.status(400).json({
                message:
                    'An online event needs a valid http(s) meeting URL'
            });
        }

        if (mode === 'offline' && !location) {
            return res.status(400).json({
                message:
                    'An on-campus event needs a location'
            });
        }

        const event = await Event.create({
            title,
            description,
            startsAt,
            endsAt,
            mode,
            location: mode === 'offline' ? location : '',
            meetingUrl:
                mode === 'online'
                    ? rawMeetingUrl
                    : '',
            teacher: req.user._id
        });

        const populated = await event.populate(
            'teacher',
            'name avatar role email'
        );

        //the bell's one-liner is written after the answer, so posting an
        //event never waits on the model
        writeAiSummary(populated);

        return res.status(201).json({
            event: populated
        });
    } catch (error) {
        console.error('Event create error:', error);

        return res.status(500).json({
            message: 'Unable to post that event'
        });
    }
};

//A teacher removes one event they posted.
//
//The owner is part of the query rather than checked afterwards, so an id
//that belongs to somebody else fails the same way a missing one does: the
//answer is 404, because a teacher has no business knowing that another
//account's event exists.
exports.deleteEvent = async (req, res) => {
    try {
        const removed = await Event.findOneAndDelete({
            _id: req.params.id,
            teacher: req.user._id
        });

        if (!removed) {
            return res.status(404).json({
                message: 'That event was not found'
            });
        }

        return res.status(200).json({
            message: 'Event deleted'
        });
    } catch (error) {
        if (error?.name === 'CastError') {
            return res.status(400).json({
                message: 'That event id is not valid'
            });
        }

        console.error('Event delete error:', error);

        return res.status(500).json({
            message: 'Unable to delete that event'
        });
    }
};

//Best effort: the event is already saved and answered. A missing key or a
//model outage leaves aiSummary empty and the notification card falls back
//to the description, which is the same bargain the chat extraction makes.
async function writeAiSummary(event) {
    if (!process.env.GEMINI_API_KEY) {
        return;
    }

    try {
        const aiSummary = await summarizeNotice({
            kind: 'school event',
            title: event.title,
            body:
                `${event.description}\n` +
                `${
                    event.mode === 'online'
                        ? 'Online event'
                        : `At ${event.location}`
                }\n` +
                `Starts: ${event.startsAt.toISOString()}\n` +
                `Ends: ${event.endsAt.toISOString()}`
        });

        if (aiSummary) {
            await Event.updateOne(
                { _id: event._id },
                { aiSummary }
            );
        }
    } catch (error) {
        console.error(
            'Event summary write failed:',
            error
        );
    }
}
