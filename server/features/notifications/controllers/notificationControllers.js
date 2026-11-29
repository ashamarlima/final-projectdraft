const ClassNotification =
    require("../models/ClassNotification");

const meetingDateLabel =
    require("../meetingLabel");

//The requester's rooms are the same rosters the chat itself uses (see
//roomsForUser in the class chat controller), so the bell can never show
//a meeting from a class the reader does not belong to.
const Class = require("../../users/models/Class");

//Every assigned room's online-class announcements, soonest first.
//
//A student gets only the classes they are on the roster of; a teacher
//the ones they co-teach; an admin all classes. An optional ?classId=
//narrows to one room, and it must still be one of the rooms the
//requester may see.
exports.getNotifications = async (req, res) => {
    try {
        const membership =
            req.user.role === "admin"
                ? {}
                : req.user.role === "teacher"
                    ? { teachers: req.user._id }
                    : { students: req.user._id };

        const rooms = await Class.find(membership)
            .select("_id name grade")
            .lean();

        if (rooms.length === 0) {
            return res.status(200).json({
                rooms: [],

                notifications: []
            });
        }

        const requested =
            String(req.query.classId || "").trim();

        //a classId the requester is not on the roster of names nothing;
        //ignore it rather than leak the rooms beyond it
        const classIds = requested
            ? rooms
                .filter((room) =>
                    String(room._id) === requested
                )
                .map((room) => room._id)
            : rooms.map((room) => room._id);

        if (classIds.length === 0) {
            return res.status(200).json({
                rooms,

                notifications: []
            });
        }

        //populated so every card can show the class's own name, and the
        //reverse of the "soonest first" reads the same in both queries
        const baseQuery = { classId: { $in: classIds } };

        const dated = await ClassNotification
            .find({ ...baseQuery, meetingDate: { $ne: null } })
            .sort({ meetingDate: 1 })
            .limit(50)
            .populate("classId", "name grade")
            .lean();

        const undated = await ClassNotification
            .find({ ...baseQuery, meetingDate: null })
            .sort({ createdAt: -1 })
            .limit(50)
            .populate("classId", "name grade")
            .lean();

        return res.status(200).json({
            rooms,

            //the badge is rebuilt here, from the same resolved moment,
            //so "Tomorrow" is read as tomorrow when the card is opened,
            //not as whatever the day was when the model ran
            notifications: [...dated, ...undated].map(
                (notification) => ({
                    ...notification,

                    dateLabel:
                        meetingDateLabel(
                            notification.meetingDate
                        ) ||
                        notification.dateLabel
                })
            )
        });

    } catch (error) {
        console.error("Notification read error:", error);

        return res.status(500).json({
            message: "Could not load your class notifications"
        });
    }
};
