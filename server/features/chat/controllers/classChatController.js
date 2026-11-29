const ClassMessage = require("../models/ClassMessage");

const Class = require("../../users/models/Class");

const extractMeetingNotification =
    require("../../../shared/ai").extractMeetingNotification;

const ClassNotification =
    require("../../notifications/models/ClassNotification");

const meetingDateLabel =
    require("../../notifications/meetingLabel");

//The rooms a requester may enter, straight off the rosters the Class
//model already holds.
//
//A student sits in the classes they are on the roster of; a teacher in
//the ones they co-teach. An admin takes every class, because the admin
//already manages all of them. Nothing here can be widened by a query
//parameter -- the client's list of rooms comes from the same lookup, so
//"pick a chat" and "may enter it" cannot disagree.
//
//Returns an awaitable list of Class documents (id, name, grade).
function roomsForUser(req) {
    if (req.user.role === "admin") {
        return Class.find().select("name grade").lean();
    }

    const membership =
        req.user.role === "teacher"
            ? { teachers: req.user._id }
            : { students: req.user._id };

    return Class.find(membership).select("name grade").lean();
}

//Find the room a request refers to, and prove the user belongs in it.
//
//`classId` (query or body) names the room when the user has more than
//one; when it is missing, a one-room member defaults into it and a
//multi-room member gets null so the client reads the room list first.
//Returns the Class document or null.
async function resolveRoom(req, classId) {
    const rooms = await roomsForUser(req);

    if (rooms.length === 0) {
        return { rooms, room: null };
    }

    let target = classId ? String(classId) : "";

    if (!target && rooms.length === 1) {
        target = String(rooms[0]._id);
    }

    const room =
        rooms.find((candidate) =>
            String(candidate._id) === target
        ) || null;

    return { rooms, room };
}

//read one class's chat: the latest 50 messages, oldest first, with the
//sender's display fields attached. Only the display fields of the sender
//are populated; nothing else about anybody's account travels with a
//chat message.
exports.getClassMessages = async (req, res) => {
    try {
        const { rooms, room } =
            await resolveRoom(req, req.query.classId);

        if (rooms.length === 0) {
            return res.status(200).json({
                rooms: [],
                room: null,
                messages: []
            });
        }

        if (!room) {
            return res.status(400).json({
                message:
                    "Which class? Pass classId from your room list"
            });
        }

        //latest first for the cheap slice, then flipped, because MongoDB
        //has no "last N ascending" read
        const latest = await ClassMessage
            .find({ classId: room._id })
            .sort({ createdAt: -1 })
            .limit(50)
            .populate("sender", "name role avatar")
            .lean();

        return res.status(200).json({
            rooms,

            room: {
                _id: room._id,
                name: room.name,
                grade: room.grade
            },

            messages: latest.reverse()
        });

    } catch (error) {
        console.error("Class chat read error:", error);

        return res.status(500).json({
            message: "Could not load the class chat"
        });
    }
};

//post one message to one of the sender's own classes, then let Gemini
//decide whether the message announces an online class (see the
//notification slice).
//
//The extraction is deliberately not awaited on the path held open for
//the response: a chat send is interactive and an extraction can take
//seconds, so the message is confirmed at once and the extraction runs on
//afterwards, logging its own failures. A POST that Gemini is slow on
//must never feel like a chat that failed.
exports.postClassMessage = async (req, res) => {
    try {
        const sender =
            req.user._id || req.user.id;

        const content =
            String(req.body?.content ?? "").trim();

        if (!content) {
            return res.status(400).json({
                message: "A message cannot be empty"
            });
        }

        if (content.length > 1000) {
            return res.status(400).json({
                message:
                    "Your message must be less than 1000 characters"
            });
        }

        //staff name any room they are on the roster of (admins: any
        //room); a student can only name their own
        const { rooms, room } = await resolveRoom(
            req,
            req.body?.classId
        );

        if (rooms.length === 0) {
            return res.status(400).json({
                message:
                    "Your account is not on a class roster yet"
            });
        }

        if (!room) {
            return res.status(400).json({
                message:
                    "Which class? Pass classId from your room list"
            });
        }

        const saved = await ClassMessage.create({
            classId: room._id,

            sender,

            content
        });

        //the same shape the GET answers with, so an optimistic client
        //can append the response straight onto its list
        const message =
            await saved.populate("sender", "name role avatar");

        //one message, one extraction attempt -- but only when the author
        //is a teacher: announcements are the teachers' to make, so a
        //student's or admin's message never costs a Gemini call or lands
        //in the bell. Fired without awaiting so the response above is not
        //held for the extraction; every failure is a log line, never a
        //failed chat.
        if (req.user.role !== "teacher") {
            return res.status(201).json({
                message
            });
        }

        detectMeetingNotification({
            message: content,

            sender: req.user,

            classRoom: room,

            messageId: saved._id,

            postedAt: saved.createdAt
        });

        return res.status(201).json({
            message
        });

    } catch (error) {
        console.error("Class chat post error:", error);

        return res.status(500).json({
            message: "Could not send your message"
        });
    }
};

//run the meeting extraction for one posted message and, when Gemini
//recognises an online class announcement, store it for the bell to show.
//Never throws: the caller has already answered the chat request.
async function detectMeetingNotification({
    message,
    sender,
    classRoom,
    messageId,

    //when the message was actually posted, so "tomorrow at 9" resolves
    //against that day rather than against the moment the AI ran
    postedAt
}) {
    if (!process.env.GEMINI_API_KEY) {
        return;
    }

    try {
        const notification =
            await extractMeetingNotification({
                message,

                senderName: sender.name,

                senderRole: sender.role,

                //the room's own name ("12A3"), so the prompt and any
                //host label stay in the terms the roster uses
                classLabel: classRoom.name
                    ? `${classRoom.name}`
                    : String(classRoom.grade || ""),

                currentDate: (
                    postedAt instanceof Date &&
                    !Number.isNaN(postedAt.getTime())
                        ? postedAt
                        : new Date()
                ).toISOString()
            });

        if (!notification) {
            return;
        }

        await ClassNotification.create({
            classId: classRoom._id,

            teacherName: notification.teacherName,

            //the badge is rebuilt from the resolved moment, so a label
            //the model dated from "now" cannot drift from the real day;
            //its own wording is only used when no date was parsed
            dateLabel:
                meetingDateLabel(
                    notification.meetingDate
                ) || notification.dateLabel,

            meetingDate: notification.meetingDate,

            title: notification.title,

            description: notification.description,

            originalMessage: notification.message || message,

            meetingUrl: notification.meetingUrl || "",

            sourceMessageId: messageId
        });

    } catch (error) {
        //an announcement the AI could not read is simply not extracted:
        //the raw message is still in the chat for anyone scrolling
        console.error(
            "Meeting notification extraction failed:",
            error
        );
    }
}
