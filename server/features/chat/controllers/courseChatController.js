const CourseMessage = require('../models/CourseMessage');

const Subject = require('../../subjects/models/Subject');

function sameId(first, second) {
    return String(first) === String(second);
}

//The teacher courses this account may open.
//
//  * a teacher owns the courses where `teacher` is their id,
//  * a student needs an approved enrollment on the course,
//  * an admin may read every teacher course.
//
//The same list is used for the inbox and for access checks, so a room
//offered by the list can always be entered and one that is not cannot.
function courseFilterFor(req) {
    if (req.user.role === 'admin') {
        return { teacher: { $ne: null } };
    }

    if (req.user.role === 'teacher') {
        return { teacher: req.user._id };
    }

    return {
        enrollments: {
            $elemMatch: {
                student: req.user._id,
                status: 'approved'
            }
        }
    };
}

async function roomsForUser(req) {
    const courses = await Subject.find(
        courseFilterFor(req)
    )
        .select('name teacher enrollments')
        .populate('teacher', 'name avatar role')
        .populate(
            'enrollments.student',
            'name avatar role'
        )
        .sort({ name: 1 })
        .lean();

    return courses.map((course) => ({
        _id: course._id,
        name: course.name,
        kind: 'course',
        teacher: course.teacher || null,
        students: (course.enrollments || [])
            .filter(
                (enrollment) =>
                    enrollment.status === 'approved' &&
                    enrollment.student
            )
            .map((enrollment) => enrollment.student)
    }));
}

async function resolveRoom(req, courseId) {
    const rooms = await roomsForUser(req);

    if (rooms.length === 0) {
        return { rooms, room: null };
    }

    let target = courseId ? String(courseId) : '';

    //one course is the default, just like one class roster is
    if (!target && rooms.length === 1) {
        target = String(rooms[0]._id);
    }

    const room =
        rooms.find((candidate) =>
            sameId(candidate._id, target)
        ) || null;

    return { rooms, room };
}

exports.getCourseMessages = async (req, res) => {
    try {
        const { rooms, room } = await resolveRoom(
            req,
            req.query.courseId
        );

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
                    'Which course? Pass courseId from your course list'
            });
        }

        const latest = await CourseMessage.find({
            courseId: room._id
        })
            .sort({ createdAt: -1 })
            .limit(50)
            .populate('sender', 'name role avatar')
            .lean();

        return res.status(200).json({
            rooms,
            room,
            messages: latest.reverse()
        });
    } catch (error) {
        console.error('Course chat read error:', error);

        return res.status(500).json({
            message: 'Could not load the course chat'
        });
    }
};

exports.postCourseMessage = async (req, res) => {
    try {
        const sender = req.user._id || req.user.id;

        const content = String(
            req.body?.content ?? ''
        ).trim();

        if (!content) {
            return res.status(400).json({
                message: 'A message cannot be empty'
            });
        }

        if (content.length > 1000) {
            return res.status(400).json({
                message:
                    'Your message must be less than 1000 characters'
            });
        }

        const { rooms, room } = await resolveRoom(
            req,
            req.body?.courseId
        );

        if (rooms.length === 0) {
            return res.status(400).json({
                message:
                    'You are not a member of a teacher course yet'
            });
        }

        if (!room) {
            return res.status(400).json({
                message:
                    'Which course? Pass courseId from your course list'
            });
        }

        const saved = await CourseMessage.create({
            courseId: room._id,
            sender,
            content
        });

        const message = await saved.populate(
            'sender',
            'name role avatar'
        );

        return res.status(201).json({ message });
    } catch (error) {
        console.error('Course chat post error:', error);

        return res.status(500).json({
            message: 'Could not send your message'
        });
    }
};
