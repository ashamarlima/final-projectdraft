const mongoose = require('mongoose');
const User = require('../models/userModels');
const ClassModel = require('../models/Class');
const Subject = require('../../subjects/models/Subject');
const Event = require('../../events/models/Event');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const {
    gradeXp,
    levelForXp
} = require('../../../shared/xp');

const {
    setAuthCookie,
    clearAuthCookie,
    tokenExpiresIn
} = require('../../../shared/authMiddleware');

const {
    avatarDataUri,
    coverDataUri
} = require('../../../shared/images');

//The students this teacher is responsible for: the rosters of the classes
//they run, plus the students approved into the courses they posted. A
//student may sit in several classes and courses, so the set is deduped:
//the teacher sees each student once, whichever brought them in.
async function assignedStudentIds(teacherId) {
    const [classes, courses] = await Promise.all([
        ClassModel.find({
            teachers: teacherId
        })
            .select('students')
            .lean(),

        Subject.find({
            teacher: teacherId
        })
            .select('enrollments')
            .lean()
    ]);

    const ids = new Set();

    for (const classDoc of classes) {
        for (const student of classDoc.students || []) {
            ids.add(String(student));
        }
    }

    for (const course of courses) {
        for (const enrollment of course.enrollments || []) {
            if (enrollment.status === 'approved') {
                ids.add(String(enrollment.student));
            }
        }
    }

    return [...ids];
}

//The grading workspace and the marked-paper routes need the same scope,
//and so does the permission check on a mark.
exports.assignedStudentIds = assignedStudentIds;

//A teacher may only read or change a student who is on one of their own
//class rosters or approved into one of their courses. Admins are not
//narrowed.
async function teacherCanSeeStudent(req, studentId) {
    if (req.user?.role !== 'teacher') {
        return true;
    }

    const ids = await assignedStudentIds(
        req.user._id
    );

    return ids.includes(String(studentId));
}

//A teacher may only touch a class they co-teach.
function teacherOwnsClass(req, classDoc) {
    if (req.user?.role !== 'teacher') {
        return true;
    }

    return (classDoc.teachers || []).some(
        (teacher) =>
            String(teacher?._id || teacher) ===
            String(req.user._id)
    );
}

//A teacher's overview counts only the classes and students assigned to
//them. The admin answer below counts the whole school, which is not the
//teacher's view to have.
async function teacherStatus(req, res) {
    const [classes, studentIds] = await Promise.all([
        ClassModel.find({
            teachers: req.user._id
        })
            .select('grade students')
            .lean(),

        assignedStudentIds(req.user._id)
    ]);

    const [active, inactive] = await Promise.all([
        User.countDocuments({
            _id: { $in: studentIds },
            status: 'active'
        }),

        User.countDocuments({
            _id: { $in: studentIds },
            status: 'inactive'
        })
    ]);

    const classrooms = [
        ...User.schema.path('classroom').enumValues
    ].sort(
        (first, second) =>
            Number(first) - Number(second)
    );

    const byClassroom = classrooms.map(
        (classroom) => {
            const inGrade = classes.filter(
                (classDoc) =>
                    String(classDoc.grade) ===
                    String(classroom)
            );

            const students = new Set(
                inGrade.flatMap((classDoc) =>
                    (classDoc.students || []).map(String)
                )
            );

            return {
                classroom,
                students: students.size,
                classes: inGrade.length
            };
        }
    );

    return res.status(200).json({
        total: studentIds.length,
        active,
        inactive,
        students: studentIds.length,
        teachers: 0,
        admins: 0,
        totalClasses: classes.length,
        byClassroom,
        message: 'Server is working!'
    });
}

//get status
// In controllers/userController.js

exports.getStatus = async (req, res) => {
    try {
        if (req.user?.role === 'teacher') {
            return await teacherStatus(req, res);
        }

        //one round of counts for the admin dashboard. They run together,
        //so the overview costs one wait rather than six.
        //the class count is wrapped so that a source without it (a test
        //double, or a deployment without the Class model) resolves to
        //zero instead of throwing while the array is being built
        const totalClasses = Promise.resolve().then(
            () =>
                typeof ClassModel.countDocuments ===
                'function'
                    ? ClassModel.countDocuments()
                    : 0
        );

        //The grades run low to high so the chart reads 9, 10, 11, 12.
        //The enum is read from the model, so the breakdown and the stored
        //classrooms cannot drift apart.
        const classrooms = [
            ...User.schema.path('classroom').enumValues
        ].sort(
            (first, second) =>
                Number(first) - Number(second)
        );

        const classesAvailable =
            typeof ClassModel.countDocuments ===
            'function';

        const [
            total,
            active,
            inactive,
            students,
            teachers,
            admins,
            classCount,
            ...perClassroom
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ status: 'active' }),
            User.countDocuments({ status: 'inactive' }),
            User.countDocuments({ role: 'student' }),
            User.countDocuments({ role: 'teacher' }),
            User.countDocuments({ role: 'admin' }),
            totalClasses,

            //two counts per grade, resolved together: how many students
            //are in it and how many classes it has
            ...classrooms.map((classroom) =>
                Promise.all([
                    User.countDocuments({
                        role: 'student',
                        classroom
                    }),

                    classesAvailable
                        ? ClassModel.countDocuments({
                              grade: classroom
                          })
                        : 0
                ])
            )
        ]);

        const byClassroom = classrooms.map(
            (classroom, index) => ({
                classroom,
                students: perClassroom[index][0],
                classes: perClassroom[index][1]
            })
        );

        return res.status(200).json({
            total,
            active,
            inactive,
            students,
            teachers,
            admins,
            totalClasses: classCount,
            byClassroom,
            message: "Server is working!"
        });
    } catch (error) {
        return res.status(500).json({ message: "Error" });
    }
};

 
 
//escape regex special characters in user-supplied search input
const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

//Pagination guards, in one place so every list endpoint applies the same
//ones: a page is always at least 1 (a negative page would turn into a
//negative skip) and a page is never larger than this, so a crafted
//?limit= cannot pull the whole collection into one response.
const DEFAULT_PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 100;

//the status the list may be narrowed to. The dashboard's stat cards act
//as the filter (Total / Active / Inactive), and a crafted ?status= must
//narrow to a state the account schema actually has. The enum is read
//from the model, the way the create/update controllers read theirs, so
//the filter and the stored statuses cannot drift apart.
//Answers the { status } filter fragment, or null when the requested
//status is not one the schema knows -- the caller turns null into a 400.
function statusFilter(query = {}) {
    const requested = query.status;

    if (!requested) {
        return {};
    }

    const validStatuses =
        User.schema.path('status').enumValues;

    if (!validStatuses.includes(String(requested))) {
        return null;
    }

    return { status: String(requested) };
}

//shared by the list and search endpoints above: read the status filter,
//and answer 400 on the caller's behalf when it names no known state
function statusQuery(res, query) {
    const filter = statusFilter(query);

    if (filter === null) {
        const validStatuses =
            User.schema.path('status').enumValues;

        res.status(400).json({
            message: `Status must be one of: ${validStatuses.join(', ')}`
        });

        return null;
    }

    return filter;
}

function pagination(query = {}) {
    const requestedPage = parseInt(query.page, 10);
    const requestedLimit = parseInt(query.limit, 10);

    const page =
        Number.isFinite(requestedPage) && requestedPage > 0
            ? requestedPage
            : 1;

    const limit =
        Number.isFinite(requestedLimit) && requestedLimit > 0
            ? Math.min(requestedLimit, MAX_PAGE_SIZE)
            : DEFAULT_PAGE_SIZE;

    return {
        page,
        limit,
        skip: (page - 1) * limit
    };
}

//search
//search

exports.searchUsers = async (req, res) => {
    try {
        const query = req.params.query;
        const safeQuery = escapeRegex(query);
        const { page, limit, skip } = pagination(req.query);

        //get classroom and role filters
        const { classroom, role } = req.query;

        const SearchQuery = {
            $or: [
                { name: { $regex: safeQuery, $options: 'i' } },
                { email: { $regex: safeQuery, $options: 'i' } },
                { phone: { $regex: safeQuery, $options: 'i' } },
                { status: { $regex: safeQuery, $options: 'i' } }
            ],
        };

        //narrow to one status when the stat cards filtered it
        const statusQ = statusQuery(res, req.query);

        if (statusQ === null) {
            return; //the response is already written
        }

        Object.assign(SearchQuery, statusQ);

        //add classroom filter when selected
        if (classroom) {
            SearchQuery.classroom = classroom;
        }

        //add role filter when selected
        if (role) {
            SearchQuery.role = role;
        }

        //A teacher's user list is the students on their own class
        //rosters, so another class's students are not theirs to find.
        if (req.user?.role === 'teacher') {
            SearchQuery.role = 'student';
            SearchQuery._id = {
                $in: await assignedStudentIds(
                    req.user._id
                )
            };
        }

        const users = await User.find(SearchQuery)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);

        const total = await User.countDocuments(SearchQuery);

        return res.status(200).json({
            users,
            currentPage: page,
            totalPages: Math.ceil(total / limit),
            totalUsers: total,
        });

    } catch (error) {
        return res.status(500).json({
            message: "Error"
        });
    }
};
 

//all users

exports.getAllUsers = async (req, res) => {
    try {
        const { page, limit, skip } = pagination(req.query);

        //get classroom and role from URL query
        const { classroom, role } = req.query;

        //create MongoDB filter
        const filter = {};

        //narrow to one status when the stat cards filtered it
        const statusQ = statusQuery(res, req.query);

        if (statusQ === null) {
            return; //the response is already written
        }

        Object.assign(filter, statusQ);

        if (classroom) {
            filter.classroom = classroom;
        }

        if (role) {
            filter.role = role;
        }

        //A teacher only views students from the classes assigned to them.
        if (req.user?.role === 'teacher') {
            filter.role = 'student';
            filter._id = {
                $in: await assignedStudentIds(
                    req.user._id
                )
            };
        }

        const users = await User.find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit);

        const total = await User.countDocuments(filter);

        return res.status(200).json({
            users,
            currentPage: page,
            totalPages: Math.ceil(total / limit),
            totalUsers: total,
        });

    } catch (error) {
        return res.status(500).json({
            message: "Error"
        });
    }
};

// Class Management Controllers

//Resolve the teacher list for a class. A class may have one teacher or a
//team of co-teachers, so the body accepts either shape: a `teachers`
//array, or a single `teacher` id (the original form, still accepted so an
//older client cannot be orphaned).
//
//Each id has to name an existing user with the teacher role, so a class
//pointing at a student -- or at no one -- is refused here rather than
//becoming data the school has to clean up later.
//
//Answers with the ids to store when they are valid, or an error carrying
//its own status, which the controller passes straight to the response.
async function resolveClassTeachers(body) {
    const incoming = body?.teachers ??
        (body?.teacher ? [body.teacher] : []);

    if (!Array.isArray(incoming)) {
        const error = new Error(
            "teachers must be a list of teacher ids"
        );

        error.status = 400;

        throw error;
    }

    const ids = incoming.map(String);

    if (ids.length === 0) {
        const error = new Error(
            "Assign at least one teacher"
        );

        error.status = 400;

        throw error;
    }

    for (const id of ids) {
        if (!mongoose.isValidObjectId(id)) {
            const error = new Error(
                "One of the assigned teacher ids is not valid"
            );

            error.status = 400;

            throw error;
        }
    }

    const users = await User.find({
        _id: { $in: ids }
    });

    const byId = new Map(
        users.map((user) => [
            String(user._id),
            user
        ])
    );

    for (const id of ids) {
        const user = byId.get(id);

        if (!user) {
            const error = new Error(
                "Teacher not found"
            );

            error.status = 404;

            throw error;
        }

        if (user.role !== "teacher") {
            const error = new Error(
                "The assigned user must have the teacher role"
            );

            error.status = 400;

            throw error;
        }
    }

    return ids;
}

exports.createClass = async (req, res) => {
    try {
        const { name, grade } = req.body;

        if (!name || !grade) {
            return res.status(400).json({ message: "Please provide name, grade, and teacher" });
        }

        const teacherIds = await resolveClassTeachers(req.body);

        const newClass = await ClassModel.create({
            name,
            grade,
            teachers: teacherIds
        });

        return res.status(201).json({
            success: true,
            data: newClass,
            message: "Class created successfully"
        });
    } catch (error) {
        if (error?.status) {
            return res
                .status(error.status)
                .json({ message: error.message });
        }

        return res.status(500).json({ message: "Error creating class" });
    }
};

exports.getAllClasses = async (req, res) => {
    try {
        //populate the co-teachers and the roster with their display
        //details, so the class card can show people rather than
        //ObjectIds. `avatar` is a data-uri or empty, so the usual payload
        //stays small; `role` labels the member card. `phone` and
        //`classroom` ride along because the staff detail window opens a
        //member-edit form off this same data, and an edit form should
        //pre-fill with what the account already holds.
        const classes = await ClassModel.find(
            req.user?.role === 'teacher'
                ? { teachers: req.user._id }
                : {}
        )
            .populate(
                'teachers',
                'name email phone avatar cover role classroom createdAt'
            )
            .populate(
                'students',
                'name email phone avatar cover role classroom createdAt'
            );

        return res.status(200).json({ success: true, data: classes });
    } catch (error) {
        return res.status(500).json({ message: 'Error' });
    }
};

//all teachers, used to populate the class-assignment dropdown
//(not paginated: the client needs every teacher, not one page)

exports.getAllTeachers = async (req, res) => {
    try {
        const teachers = await User.find({ role: 'teacher' })
            .select('name email')
            .sort({ name: 1 });

        return res.status(200).json({ teachers });
    } catch (error) {
        return res.status(500).json({
            message: "Error"
        });
    }
};

//leaderboard of the active students in the requester's own grade
//level (the classroom field holds the grade: 9-12)

exports.getLeaderboard = async (req, res) => {
    try {
        const classroom = String(
            req.user?.classroom || ""
        ).trim();

        if (!classroom) {
            return res.status(400).json({
                message:
                    "You are not assigned to a grade level"
            });
        }

        const students = await User.find({
            role: "student",
            classroom,
            status: "active"
        })
            .select("name classroom xp avatar")
            .sort({ xp: -1, name: 1 });

        const currentId = String(
            req.user?._id || req.user?.id
        );

        let leaderboard = students.map(
            (student, index) => ({
                _id: student._id,
                name: student.name,
                classroom: student.classroom,
                avatar: student.avatar || "",
                xp: student.xp || 0,
                level: levelForXp(student.xp),
                rank: index + 1,

                isCurrentUser:
                    String(student._id) ===
                    currentId
            })
        );

        //the requester is always shown, even when they are inactive
        //or outside the query above
        if (
            !leaderboard.some(
                (entry) => entry.isCurrentUser
            )
        ) {
            const myXp = req.user?.xp || 0;

            const ahead = await User.countDocuments({
                role: "student",
                classroom,
                status: "active",
                xp: { $gt: myXp }
            });

            leaderboard = [
                ...leaderboard,
                {
                    _id: req.user._id,
                    name: req.user.name,
                    classroom,
                    avatar: req.user.avatar || "",
                    xp: myXp,
                    level: levelForXp(myXp),
                    rank: ahead + 1,
                    isCurrentUser: true
                }
            ].sort((first, second) =>
                first.rank - second.rank
            );
        }

        return res.status(200).json({
            classroom,
            leaderboard
        });

    } catch (error) {
        return res.status(500).json({
            message: "Error"
        });
    }
};

exports.deleteClass = async (req, res) => {
    try {
        const classId = req.params.id;
        const deletedClass = await ClassModel.findByIdAndDelete(classId);

        if (!deletedClass) {
            return res.status(404).json({ message: "Class not found" });
        }

        return res.status(200).json({
            success: true,
            message: "Class deleted successfully"
        });
    } catch (error) {
        console.error("Error in deleteClass:", error);
        return res.status(500).json({ message: "Error deleting class" });
    }
};

//update a class: its name, its grade (the classroom) and the teacher it is
//assigned to
//
//Reassignment is the point of this route. A class used to be tied to the
//teacher picked when it was created, so handing it to someone else meant
//deleting the record -- and the student list that hung off it. The new
//values are held to the same rules createClass applies, because a class
//pointing at a student is worse than no class at all.

exports.updateClass = async (req, res) => {
    try {
        const { name, grade } = req.body;

        if (!name || !grade) {
            return res.status(400).json({
                message: "Please provide name, grade, and teacher"
            });
        }

        //the enum is read from the model, the way the user controllers read
        //theirs, so validation and storage cannot disagree
        const validGrades =
            ClassModel.schema.path('grade').enumValues;

        if (!validGrades.includes(String(grade))) {
            return res.status(400).json({
                message: `Grade must be one of: ${validGrades.join(', ')}`
            });
        }

        //same rules createClass applies: at least one real user with the
        //teacher role, whoever the team is
        const teacherIds = await resolveClassTeachers(req.body);

        //populate the teachers and students so the client gets names back,
        //the same shape GET /classes answers with, rather than raw
        //ObjectIds it would have to look up
        const updatedClass =
            await ClassModel.findByIdAndUpdate(
                req.params.id,
                { name, grade, teachers: teacherIds },
                {
                    new: true,
                    runValidators: true
                }
            )
                .populate(
                    'teachers',
                    'name email phone avatar role classroom createdAt'
                )
                .populate(
                    'students',
                    'name email phone avatar role classroom createdAt'
                );

        if (!updatedClass) {
            return res.status(404).json({
                message: "Class not found"
            });
        }

        return res.status(200).json({
            success: true,
            data: updatedClass,
            message: "Class updated successfully"
        });

    } catch (error) {
        //a malformed id is a client error, anything else is not
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: "That class id is not valid"
            });
        }

        console.error("Error in updateClass:", error);

        return res.status(500).json({
            message: "Error updating class"
        });
    }
};

//class roster --------------------------------------------------
//
//Adding students is split in two: one read that lists who *can* still
//join (same grade, not already on the roster, optionally filtered by a
//search term), and one write that records the chosen students. Both read
//the grade from the class itself, so a Grade 12 class can never be handed
//a Grade 11 student.

//How many candidates a request may show at once: the popup lets the admin
//pick 5 to 10, so a request cannot pull the whole grade into one response.
//A value outside the range is clamped rather than refused -- it is a
//display preference, not data worth rejecting a request over.
const MIN_STUDENT_LIMIT = 5;
const MAX_STUDENT_LIMIT = 10;
const DEFAULT_STUDENT_LIMIT = 10;

function candidateLimit(query = {}) {
    const requested = parseInt(query.limit, 10);

    if (!Number.isFinite(requested)) {
        return DEFAULT_STUDENT_LIMIT;
    }

    return Math.min(
        Math.max(requested, MIN_STUDENT_LIMIT),
        MAX_STUDENT_LIMIT
    );
}

//the students who can still be added to a class: in its grade, active,
//student-role, and not already on the roster. `?query=` narrows by name,
//email or phone.

exports.getClassCandidates = async (req, res) => {
    try {
        const classDoc = await ClassModel.findById(
            req.params.id
        );

        if (!classDoc) {
            return res.status(404).json({
                message: "Class not found"
            });
        }

        if (!teacherOwnsClass(req, classDoc)) {
            return res.status(403).json({
                message:
                    "You can only view students in your own classes"
            });
        }

        const term = String(
            req.query.query || ''
        ).trim();

        const safeTerm = term
            ? escapeRegex(term)
            : '';

        const filter = {
            role: 'student',
            classroom: classDoc.grade,
            status: 'active'
        };

        if (safeTerm) {
            filter.$or = [
                {
                    name: {
                        $regex: safeTerm,
                        $options: 'i'
                    }
                },
                {
                    email: {
                        $regex: safeTerm,
                        $options: 'i'
                    }
                },
                {
                    phone: {
                        $regex: safeTerm,
                        $options: 'i'
                    }
                }
            ];
        }

        //students already on the roster are left out of the query itself,
        //so the display limit counts only people who can still be added
        const enrolled = (classDoc.students || []).map(
            (student) => String(student)
        );

        if (enrolled.length > 0) {
            filter._id = { $nin: enrolled };
        }

        const limit = candidateLimit(req.query);

        const students = await User.find(filter)
            .select('name email phone classroom')
            .sort({ name: 1 })
            .limit(limit);

        return res.status(200).json({
            grade: classDoc.grade,
            limit,
            students
        });

    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: "That class id is not valid"
            });
        }

        return res.status(500).json({
            message: "Error"
        });
    }
};

//remove students from a class. The body is { studentIds: [...] }; every
//id that is on the roster is dropped, and one that is not is simply left
//as it is, so clicking an already-removed student twice is harmless.

exports.removeStudentsFromClass = async (req, res) => {
    try {
        const incoming = req.body?.studentIds;

        if (!Array.isArray(incoming)) {
            return res.status(400).json({
                message: "Choose at least one student to remove"
            });
        }

        for (const id of incoming) {
            if (id && typeof id === 'object') {
                return res.status(400).json({
                    message: "One of the selected students is not a valid id"
                });
            }

            if (!mongoose.isValidObjectId(id)) {
                return res.status(400).json({
                    message: "One of the selected students is not a valid id"
                });
            }
        }

        const classDoc = await ClassModel.findById(
            req.params.id
        );

        if (!classDoc) {
            return res.status(404).json({
                message: "Class not found"
            });
        }

        if (!teacherOwnsClass(req, classDoc)) {
            return res.status(403).json({
                message:
                    "You can only manage your own classes"
            });
        }

        const removing = new Set(
            incoming.map(String)
        );

        const remaining = (classDoc.students || [])
            .filter(
                (student) =>
                    !removing.has(String(student))
            );

        if (
            remaining.length ===
            (classDoc.students || []).length
        ) {
            //nothing was dropped: the request named nobody on the roster,
            //so answer with the class unchanged rather than saving a
            //request that did nothing
            return res.status(200).json({
                success: true,
                data: classDoc,
                message: "Those students are not on the roster"
            });
        }

        classDoc.students = remaining;

        await classDoc.save();

        return res.status(200).json({
            success: true,
            data: classDoc,
            message: "Students removed from the class"
        });

    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: "That class id is not valid"
            });
        }

        console.error(
            'Error in removeStudentsFromClass:',
            error
        );

        return res.status(500).json({
            message: "Unable to remove the students"
        });
    }
};

//add students to a class by id. A student already on the roster keeps
//their place and is not added twice, so saving the same form twice is
//harmless.

exports.addStudentsToClass = async (req, res) => {
    try {
        const incoming = req.body?.students;

        if (
            !Array.isArray(incoming) ||
            incoming.length === 0
        ) {
            return res.status(400).json({
                message:
                    "Choose at least one student to add"
            });
        }

        //the picker sends bare ids; a { student } object is accepted too,
        //so the shape can change without breaking an older client
        const ids = incoming.map((entry) =>
            entry && typeof entry === 'object'
                ? entry.student
                : entry
        );

        //reject malformed ids before they reach the database
        for (const id of ids) {
            if (!mongoose.isValidObjectId(id)) {
                return res.status(400).json({
                    message:
                        "One of the selected students is not a valid id"
                });
            }
        }

        const classDoc = await ClassModel.findById(
            req.params.id
        );

        if (!classDoc) {
            return res.status(404).json({
                message: "Class not found"
            });
        }

        if (!teacherOwnsClass(req, classDoc)) {
            return res.status(403).json({
                message:
                    "You can only manage your own classes"
            });
        }

        //every selected student has to exist, be a student, and already be
        //in the class's grade. The popup only offers those, but the rule
        //belongs where it cannot be skipped.
        const students = await User.find({
            _id: { $in: ids },
            role: 'student'
        });

        const foundById = new Map(
            students.map((student) => [
                String(student._id),
                student
            ])
        );

        for (const id of ids) {
            const student = foundById.get(String(id));

            if (!student) {
                return res.status(404).json({
                    message:
                        "One of the selected students no longer exists"
                });
            }

            if (
                String(student.classroom) !==
                String(classDoc.grade)
            ) {
                return res.status(400).json({
                    message: `Only Grade ${classDoc.grade} students can join this class`
                });
            }
        }

        //merge rather than replace: the roster keeps its order and a
        //student who is already on it is not added twice
        const roster = (classDoc.students || []).map(
            String
        );

        for (const id of ids) {
            if (!roster.includes(String(id))) {
                roster.push(String(id));
            }
        }

        classDoc.students = roster;

        await classDoc.save();

        return res.status(200).json({
            success: true,
            data: classDoc,
            message: "Students added to the class"
        });

    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: "That class id is not valid"
            });
        }

        console.error(
            'Error in addStudentsToClass:',
            error
        );

        return res.status(500).json({
            message: "Unable to add the students"
        });
    }
};

//A poster's profile, as a dashboard card's "Posted by" pill reads it.
//
//It carries what a school directory already shows about a member -- name,
//role, grade and contact -- and nothing private: no account status, no
//password and no marks. A teacher also brings the events and courses they
//posted, which is what the same dialog lists underneath the identity.
//
//Any signed-in account may read this, unlike GET /:id which is admin and
//teacher only: a student needs it to open the teacher who posted an event.
exports.getPublicProfile = async (req, res) => {
    try {
        const poster = await User.findById(req.params.id)
            .select(
                'name email phone avatar cover role classroom createdAt xp'
            )
            .lean();

        if (!poster) {
            return res.status(404).json({
                message: 'That member was not found'
            });
        }

        const xp = Number(poster.xp) || 0;

        const profile = {
            _id: poster._id,
            name: poster.name || '',
            email: poster.email || '',
            phone: poster.phone || '',
            avatar: poster.avatar || '',
            cover: poster.cover || '',
            role: poster.role,
            classroom: poster.classroom || '',
            createdAt: poster.createdAt,
            xp,
            level: levelForXp(xp)
        };

        //The roster this member belongs to: a student's classes, or a
        //teacher's co-taught ones -- the same list the profile page's My
        //Classes section shows, so the detail window can mirror it.
        const classFilter =
            poster.role === 'teacher'
                ? { teachers: poster._id }
                : { students: poster._id };

        const classes = await ClassModel.find(classFilter)
            .select('name grade students teachers')
            .populate('teachers', 'name')
            .lean();

        profile.classes = classes.map((cls) => ({
            _id: cls._id,
            name: cls.name,
            grade: cls.grade,
            studentCount: (cls.students || []).length,
            teachers: (cls.teachers || []).map(
                (teacher) => teacher.name
            )
        }));

        //Only a teacher posts to the noticeboard and the course catalogue,
        //so only a teacher's profile has anything more to list. A student's
        //own study history stays private to them.
        if (poster.role !== 'teacher') {
            return res.status(200).json({
                profile: {
                    ...profile,
                    events: [],
                    courses: []
                }
            });
        }

        const [events, courses] = await Promise.all([
            Event.find({ teacher: poster._id })
                .select(
                    'title description startsAt endsAt mode location meetingUrl createdAt'
                )
                .sort({ startsAt: -1 })
                .limit(30)
                .lean(),

            Subject.find({ teacher: poster._id })
                .select('name term1 term2 enrollments createdAt')
                .sort({ createdAt: -1 })
                .limit(30)
                .lean()
        ]);

        return res.status(200).json({
            profile: {
                ...profile,

                events: events.map((event) => ({
                    _id: event._id,
                    title: event.title,
                    description: event.description,
                    startsAt: event.startsAt,
                    endsAt: event.endsAt,
                    mode: event.mode,
                    location: event.location,

                    //only an online event has one, and the profile's
                    //event card needs it to offer the join link
                    meetingUrl: event.meetingUrl || '',
                    createdAt: event.createdAt
                })),

                courses: courses.map((course) => ({
                    _id: course._id,
                    name: course.name,

                    description:
                        course.term1?.description ||
                        course.term2?.description ||
                        '',

                    //how many students the teacher has approved, which is
                    //the same count a course card shows
                    students: (course.enrollments || []).filter(
                        (enrollment) =>
                            enrollment.status === 'approved'
                    ).length,

                    createdAt: course.createdAt
                }))
            }
        });
    } catch (error) {
        if (error?.name === 'CastError') {
            return res.status(400).json({
                message: 'That member id is not valid'
            });
        }

        console.error('Public profile error:', error);

        return res.status(500).json({
            message: 'Unable to load that profile'
        });
    }
};

//get users by id

exports.getUserById = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        if (
            req.user?.role === 'teacher' &&
            (user.role !== 'student' ||
                !(await teacherCanSeeStudent(
                    req,
                    user._id
                )))
        ) {
            return res.status(403).json({
                message:
                    "You can only view students in your own classes"
            });
        }

        // Fixed: Added response when user is successfully found
        return res.status(200).json({ user });

    } catch (error) {
        return res.status(500).json({ message: "Error" });
    }
};
//create user

exports.createUser = async (req, res) => {
    try {
        const {
            name,
            password,
            email,
            phone,
            status,
            classroom,
            role
        } = req.body;

        if (
            !name ||
            !email ||
            !phone ||
            !password ||
            !classroom ||
            !role
        ) {
            return res.status(400).json({
                message: "Name, email, phone, password, classroom, and role are required"
            });
        }

        //values must match the schema enums, otherwise Mongoose
        //throws a ValidationError that surfaces as a 500
        const validClassrooms = User.schema.path('classroom').enumValues;
        const validRoles = User.schema.path('role').enumValues;

        if (!validClassrooms.includes(String(classroom))) {
            return res.status(400).json({
                message: `Classroom must be one of: ${validClassrooms.join(', ')}`
            });
        }

        if (!validRoles.includes(role)) {
            return res.status(400).json({
                message: `Role must be one of: ${validRoles.join(', ')}`
            });
        }

        const existingUser = await User.findOne({
            $or: [
                { email },
                { phone }
            ]
        });

        if (existingUser) {
            return res.status(400).json({
                message: "Email or phone already exists"
            });
        }

        //hash password before saving
        const hashedPassword = await bcrypt.hash(
            password,
            12
        );

        const newUser = new User({
            name,
            email,
            phone,
            password: hashedPassword,
            status: status || "active",
            classroom: String(classroom),
            role: role || "student"
        });

        await newUser.save();

        //remove password hash from response
        const userData = newUser.toObject();
        delete userData.password;

        return res.status(201).json({
            message: "User created successfully",
            user: userData
        });

    } catch (error) {
        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

//update user

 
//update user

exports.updateUser = async (req, res) => {
    try {
        const {
            name,
            email,
            phone,
            status,
            password,
            classroom,
            role
        } = req.body;

        //Values have to match the schema enums, otherwise Mongoose throws
        //a ValidationError that surfaces as a 500. An absent field is
        //left alone (Mongoose drops undefined from the update), but a
        //field that *is* sent has to be usable, which is the same rule
        //createUser applies.
        const validClassrooms =
            User.schema.path('classroom').enumValues;

        const validRoles =
            User.schema.path('role').enumValues;

        const validStatuses =
            User.schema.path('status').enumValues;

        for (const [field, value] of [
            ['name', name],
            ['email', email],
            ['phone', phone]
        ]) {
            if (
                value !== undefined &&
                String(value).trim() === ''
            ) {
                return res.status(400).json({
                    message: `${field} cannot be empty`
                });
            }
        }

        if (
            classroom !== undefined &&
            !validClassrooms.includes(String(classroom))
        ) {
            return res.status(400).json({
                message: `Classroom must be one of: ${validClassrooms.join(', ')}`
            });
        }

        if (
            role !== undefined &&
            !validRoles.includes(role)
        ) {
            return res.status(400).json({
                message: `Role must be one of: ${validRoles.join(', ')}`
            });
        }

        if (
            status !== undefined &&
            !validStatuses.includes(status)
        ) {
            return res.status(400).json({
                message: `Status must be one of: ${validStatuses.join(', ')}`
            });
        }

        if (email) {
            const exists = await User.findOne({
                email,
                _id: { $ne: req.params.id }
            });

            if (exists) {
                return res.status(400).json({
                    message: "Email already exists"
                });
            }
        }

        if (phone) {
            const exists = await User.findOne({
                phone,
                _id: { $ne: req.params.id }
            });

            if (exists) {
                return res.status(400).json({
                    message: "Phone already exists"
                });
            }
        }

        //data that will always be updated
        const updateData = {
            name,
            email,
            phone,
            status,
            classroom,
            role
        };

        //only update and hash password when a new password is entered
        if (password && password.trim() !== "") {
            updateData.password = await bcrypt.hash(password, 12);
        }

        const user = await User.findByIdAndUpdate(
            req.params.id,
            updateData,
            {
                new: true,
                runValidators: true
            }
        ).select("-password");

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        return res.status(200).json({
            message: "User updated successfully",
            user
        });

    } catch (error) {
        //a malformed id is a client error, anything else is not
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: "That user id is not valid"
            });
        }

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};
//---- profile picture ---------------------------------------------------
//
//A picture is resized to a small square JPEG and kept as a data-uri on the
//account (see shared/images.js), so it needs no storage driver and no file
//route of its own. The bytes are what decide it is an image, not the name
//or the declared type.

//the account without its password hash, which is what every auth response
//returns
function publicUser(user) {
    const data =
        typeof user.toObject === 'function'
            ? user.toObject()
            : { ...user };

    delete data.password;

    return data;
}

//A signed-in account edits its own personal details. Only the three
//fields below are read from the body; role, status, classroom, marks and
//xp are absent by construction, so a crafted request cannot promote
//itself or move itself between grades.
//
//Email and phone must stay unique across the school, and the check here
//excludes the requester's own account so saving without changing either
//one is not mistaken for a duplicate.
exports.updateMyProfile = async (req, res) => {
    try {
        const name = String(req.body?.name ?? '').trim();
        const email = String(req.body?.email ?? '').trim();
        const phone = String(req.body?.phone ?? '').trim();

        if (!name || !email || !phone) {
            return res.status(400).json({
                message: "Name, email and phone are required"
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({
                message: "Enter a valid email address"
            });
        }

        const duplicate = await User.findOne({
            _id: { $ne: req.user._id },
            $or: [
                { email },
                { phone }
            ]
        });

        if (duplicate) {
            return res.status(400).json({
                message: "Email or phone already exists"
            });
        }

        const user = await User.findByIdAndUpdate(
            req.user._id,
            {
                name,
                email,
                phone
            },
            {
                new: true,
                runValidators: true
            }
        ).select('-password');

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        return res.status(200).json({
            message: "Profile updated successfully",
            user: publicUser(user)
        });

    } catch (error) {
        //the unique email index can still refuse a simultaneous write
        if (error?.code === 11000) {
            return res.status(400).json({
                message: "Email or phone already exists"
            });
        }

        if (error?.name === 'ValidationError') {
            return res.status(400).json({
                message: "Those profile details are not valid"
            });
        }

        console.error('Update profile error:', error);

        return res.status(500).json({
            message: "Unable to update your profile"
        });
    }
};

async function applyAvatar(user, file) {
    if (!file?.buffer) {
        const error = new Error(
            'Choose an image to upload'
        );

        error.status = 400;

        throw error;
    }

    user.avatar = await avatarDataUri(
        file.buffer
    );

    await user.save();

    return user;
}

async function applyCover(user, file) {
    if (!file?.buffer) {
        const error = new Error(
            'Choose an image to upload'
        );

        error.status = 400;

        throw error;
    }

    user.cover = await coverDataUri(
        file.buffer
    );

    await user.save();

    return user;
}

//a signed-in user replaces their own picture, whichever role they have

exports.updateMyAvatar = async (req, res) => {
    try {
        const user = await User.findById(
            req.user?._id || req.user?.id
        );

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        //the picture is what is being changed: an empty value clears it,
        //which is how the client offers "remove picture"
        if (
            String(req.body?.remove).toLowerCase() ===
            "true"
        ) {
            user.avatar = "";

            await user.save();

            return res.status(200).json({
                message: "Profile picture removed",
                user: publicUser(user)
            });
        }

        await applyAvatar(user, req.file);

        return res.status(200).json({
            message: "Profile picture updated",
            user: publicUser(user)
        });

    } catch (error) {
        //an unreadable image is a 400 the caller can act on; anything
        //else is ours and stays generic
        if (error?.status && error.status < 500) {
            return res
                .status(error.status)
                .json({ message: error.message });
        }

        console.error('Update avatar error:', error);

        return res.status(500).json({
            message: "Unable to update the profile picture"
        });
    }
};

//a signed-in user posts the background of their own profile. Only the
//owner can replace it, and `remove=true` clears it, matching the picture
//above.
exports.updateMyCover = async (req, res) => {
    try {
        const user = await User.findById(
            req.user?._id || req.user?.id
        );

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        if (
            String(req.body?.remove).toLowerCase() ===
            "true"
        ) {
            user.cover = "";

            await user.save();

            return res.status(200).json({
                message: "Profile background removed",
                user: publicUser(user)
            });
        }

        await applyCover(user, req.file);

        return res.status(200).json({
            message: "Profile background updated",
            user: publicUser(user)
        });

    } catch (error) {
        //an unreadable image is a 400 the caller can act on; anything
        //else is ours and stays generic
        if (error?.status && error.status < 500) {
            return res
                .status(error.status)
                .json({ message: error.message });
        }

        console.error('Update cover error:', error);

        return res.status(500).json({
            message: "Unable to update the profile background"
        });
    }
};

//an admin sets the picture for any account

exports.updateUserAvatar = async (req, res) => {
    try {
        const user = await User.findById(
            req.params.id
        );

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        if (
            String(req.body?.remove).toLowerCase() ===
            "true"
        ) {
            user.avatar = "";

            await user.save();

            return res.status(200).json({
                message: "Profile picture removed",
                user: publicUser(user)
            });
        }

        await applyAvatar(user, req.file);

        return res.status(200).json({
            message: "Profile picture updated",
            user: publicUser(user)
        });

    } catch (error) {
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: "That user id is not valid"
            });
        }

        if (error?.status && error.status < 500) {
            return res
                .status(error.status)
                .json({ message: error.message });
        }

        console.error('Update user avatar error:', error);

        return res.status(500).json({
            message: "Unable to update the profile picture"
        });
    }
};

//delete user
exports.deleteUser = async (req, res) => {
    try {
        const user = await User.findByIdAndDelete(req.params.id);

        if (!user) {
            return res.status(404).json({ message: "User not found" });
        }

        return res.status(200).json({ message: "User deleted successfully" });
    }
    catch (error) {
        //a malformed id is a client error, anything else is not. Same
        //split as updateUser above, so DELETE /users/abc answers 400
        //rather than reporting a database failure.
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: "That user id is not valid"
            });
        }

        return res.status(500).json({ message: "Internal server error" });
    }
};
//get filter options

exports.getFilterOptions = async (req, res) => {
    try {
        const classrooms = User.schema.path('classroom').enumValues;
        const roles = User.schema.path('role').enumValues;

        return res.status(200).json({
            classrooms,
            roles
        });

    } catch (error) {
        return res.status(500).json({
            message: "Error"
        });
    }
};

//public self-registration
//
//A visitor may open their own account and choose to join as a student or
//a teacher; an admin account can only be made by an existing admin through
//the users page, so this route never writes the admin role. The account is
//active immediately and signed in on the same response, the way a login
//would, so the app lands on the right shell after the form.
exports.registerUser = async (req, res) => {
    try {
        const name = String(req.body.name ?? '').trim();
        const email = String(req.body.email ?? '')
            .trim()
            .toLowerCase();
        const password = String(req.body.password ?? '');
        const role = String(req.body.role ?? '')
            .trim()
            .toLowerCase();
        const classroom = String(req.body.classroom ?? '').trim();
        const phone =
            String(req.body.phone ?? '').trim() || 'Not provided';

        if (!name || !email || !password) {
            return res.status(400).json({
                message:
                    'Name, email and password are required'
            });
        }

        if (!['student', 'teacher'].includes(role)) {
            return res.status(400).json({
                message: 'Choose to sign up as a student or a teacher'
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                message:
                    'Your password must be at least 6 characters'
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return res.status(400).json({
                message: 'Enter a valid email address'
            });
        }

        if (
            classroom &&
            !['12', '11', '10', '9'].includes(classroom)
        ) {
            return res.status(400).json({
                message: 'Choose a grade between 9 and 12'
            });
        }

        const existing = await User.findOne({ email });

        if (existing) {
            return res.status(409).json({
                message:
                    'An account with that email already exists'
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const user = await User.create({
            name,
            email,
            password: hashedPassword,
            phone,
            role,

            //the grade matters to a student only; a teacher account has
            //no classroom, and the field keeps its default there
            ...(role === 'student' && classroom
                ? { classroom }
                : {}),

            status: 'active',
            grades: []
        });

        const token = jwt.sign(
            { id: user._id },
            process.env.JWT_SECRET,
            { expiresIn: tokenExpiresIn() }
        );

        setAuthCookie(res, token);

        return res.status(201).json({
            message: 'Account created',
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                status: user.status,
                classroom: user.classroom,
                role: user.role,
                grades: user.grades || [],
                xp: user.xp || 0,
                level: levelForXp(user.xp),
                avatar: user.avatar || '',
                cover: user.cover || '',
                createdAt: user.createdAt
            }
        });

    } catch (error) {
        //the unique email index is the last word when two requests race
        if (error?.code === 11000) {
            return res.status(409).json({
                message:
                    'An account with that email already exists'
            });
        }

        console.error('Register user error:', error);

        return res.status(500).json({
            message: 'Unable to create your account'
        });
    }
};

//login user

exports.loginUser = async (req, res) => {
    try {
        const { email, password } = req.body;

        //check required fields
        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required"
            });
        }

        //password has select: false, so request it manually
        const user = await User.findOne({
            email: email.trim()
        }).select('+password');

        //do not reveal whether the email or password was wrong
        if (!user) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        //compare entered password with stored hashed password
        const passwordMatched = await bcrypt.compare(
            password,
            user.password
        );

        if (!passwordMatched) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        //prevent inactive users from logging in
        if (user.status !== "active") {
            return res.status(403).json({
                message: "Your account is inactive"
            });
        }

        //create login token. The lifetime is resolved by the cookie
        //module rather than read from the environment here: as a raw
        //string ('900') jsonwebtoken finds no unit in it and signs a
        //token that has already expired, while setAuthCookie below would
        //give its cookie 900 seconds to live.
        const token = jwt.sign(
            {
                id: user._id
            },
            process.env.JWT_SECRET,
            {
                expiresIn: tokenExpiresIn()
            }
        );

        //Set token in an HttpOnly cookie. The token deliberately never
        //reaches the response body, so no script can read it back.
        setAuthCookie(res, token);

        return res.status(200).json({
            message: "Login successful",
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                status: user.status,
                classroom: user.classroom,
                role: user.role,
                grades: user.grades || [],
                xp: user.xp || 0,
                level: levelForXp(user.xp),
                avatar: user.avatar || "",
                cover: user.cover || "",
                createdAt: user.createdAt
            }
        });

    } catch (error) {
        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

//end the session

exports.logoutUser = async (req, res) => {
    try {
        //The browser cannot clear an httpOnly cookie itself, so the
        //server has to. This also has to work for an expired or missing
        //token, which is why the route is public.
        clearAuthCookie(res);

        return res.status(200).json({
            message: "Logged out successfully"
        });

    } catch (error) {
        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

//get currently logged-in user

 exports.getCurrentUser = async (req, res) => {
      try {
          const user = req.user; // Already populated by protect() middleware

          // 1. Find the class where this student is listed in the students array
          // We only need the 'name' of the class (e.g., "12A3")
          let className = null;
          if (user.role === 'student') {
              const classDoc = await ClassModel.findOne({
                  students: user._id
              }).select('name');

              if (classDoc) {
                  className = classDoc.name;
              }
          }

          // 2. Return the user along with their specific class name
          return res.status(200).json({
              user: {
                  ...user.toObject(),
                  className: className // Add the "12A3" value here
              }
          });
      } catch (error) {
          return res.status(500).json({ message: "Error" });
      }
  };

//every class that lists the signed-in user on its roster.
//
//The student profile page shows each classroom the student belongs to,
//and there is no other read those cards can use: GET /users/classes is
//admin and teacher only, and it answers with every class in the school
//rather than one person's. A teacher gets the classes they co-teach for
//the same reason; an admin needs no scroll of both lists, so their answer
//is empty by design, not an error.

exports.getMyClasses = async (req, res) => {
    try {
        //one staff member may hold several classes at once, so nothing
        //here stops at the first match the way getCurrentUser does
        const filter =
            req.user.role === 'teacher'
                ? { teachers: req.user._id }
                : { students: req.user._id };

        //the students are populated too: the profile page opens the same
        //members window ClassManagement does, and its member cards name
        //people rather than ObjectIds
        let classes = await ClassModel.find(filter)
            .select('name grade teachers students')
            .populate(
                'teachers',
                'name email phone avatar classroom createdAt'
            )
            .populate(
                'students',
                'name email phone avatar classroom createdAt'
            )
            .sort({ name: 1 })
            .lean();

        //A student reads this read-only page, so a classmate's contact
        //details are not theirs to have: when the requester is a student,
        //every student in a roster loses their email and grade. Names and
        //portraits stay -- a roster you are on is not meant to be a list
        //of anonymous people. Staff sign-ins keep the full cards.
        if (req.user.role === 'student') {
            classes = classes.map((cls) => ({
                ...cls,
                students: (cls.students || []).map(
                    ({ email, phone, classroom, ...nameOnly }) =>
                        nameOnly
                )
            }));
        }

        return res.status(200).json({
            success: true,
            classes
        });
    } catch (error) {
        console.error("Error in getMyClasses:", error);

        return res.status(500).json({
            message: "Error loading your classes"
        });
    }
};

//change the signed-in student's own classroom (their grade)
//
//The profile page offers this, so a student moves themselves between
//grades without waiting for an admin -- which is why it sits beside the
//admin-only PUT /users/:id rather than replacing it. Exactly one field is
//written: role, status, grades and xp are not the student's to change, and
//reading them from the body would let a request promote its own account.

exports.updateMyClassroom = async (req, res) => {
    try {
        const { classroom } = req.body;

        //the enum is read from the model, the same way createUser and
        //updateUser do, so validation and storage cannot disagree
        const validClassrooms =
            User.schema.path('classroom').enumValues;

        //A missing value is refused rather than ignored: this route has
        //exactly one job, and doing nothing would answer 200 for a request
        //that changed nothing.
        if (
            classroom === undefined ||
            !validClassrooms.includes(String(classroom))
        ) {
            return res.status(400).json({
                message: `Classroom must be one of: ${validClassrooms.join(', ')}`
            });
        }

        const user = await User.findByIdAndUpdate(
            req.user._id,
            { classroom: String(classroom) },
            {
                new: true,
                runValidators: true
            }
        ).select('-password');

        if (!user) {
            return res.status(404).json({
                message: "User not found"
            });
        }

        return res.status(200).json({
            message: "Classroom updated successfully",
            user
        });

    } catch (error) {
        console.error("Update classroom error:", error);

        //a malformed id is a client error, anything else is not
        if (error.name === 'CastError') {
            return res.status(400).json({
                message: "That user id is not valid"
            });
        }

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

//update student grades

//update a student's grades
//
//The body is a map of the catalogue's subject names to that subject's two
//term marks, which is the shape the grade editor sends:
//
//    { "Mathematics": { "term1": 80, "term2": "" },
//      "Physics": { "term1": 65, "term2": 70 } }
//
//The mark is per term because the school grades twice a year: the subject
//catalogue stores no score of its own, so a Term 1 and a Term 2 mark are
//what the student's record holds.
//
//Every key has to name a subject the admin created, so a typo cannot write
//a grade against a subject no page will ever show. A blank term clears
//that mark; a subject the body leaves out keeps the marks it already has.
exports.updateGrades = async (req, res) => {
    try {
        const incoming = req.body || {};

        //only the subject keys are grades; anything else in the body is
        //ignored rather than stored
        const requestedSubjects = Object.keys(incoming).filter(
            (key) => key !== "grades"
        );

        if (requestedSubjects.length === 0) {
            return res.status(400).json({
                message: "Please provide at least one grade"
            });
        }

        const student = await User.findById(req.params.id);

        if (!student) {
            return res.status(404).json({
                message: "Student not found"
            });
        }

        if (student.role !== "student") {
            return res.status(400).json({
                message: "Grades can only be assigned to students"
            });
        }

        if (!(await teacherCanSeeStudent(req, student._id))) {
            return res.status(403).json({
                message:
                    "You can only grade students in your own classes or courses"
            });
        }

        //The subjects are the ones the school created: match each key
        //against the catalogue (ignoring case) and store the catalogue's
        //own spelling, so the grade and the subject page always agree.
        const catalogue = await Subject.find().select("name");

        const canonicalByKey = new Map(
            catalogue.map((subject) => [
                subject.name.toLowerCase(),
                subject.name
            ])
        );

        //what the current grades are already worth, so the award below
        //only counts the improvement
        const previousGradeXp = gradeXp(student.grades);

        //the two terms a mark can be written against, and how a refusal
        //names them back to the caller
        const TERM_LABELS = [
            ["term1", "Term 1"],
            ["term2", "Term 2"]
        ];

        for (const key of requestedSubjects) {
            const subject = canonicalByKey.get(
                String(key).trim().toLowerCase()
            );

            if (!subject) {
                return res.status(400).json({
                    message: `Unknown subject: ${key}`
                });
            }

            const marks = incoming[key];

            //One object per subject, holding both terms: a bare number
            //here is the old single-score shape and is worth reporting
            //rather than storing as an empty pair.
            if (
                marks === null ||
                typeof marks !== "object" ||
                Array.isArray(marks)
            ) {
                return res.status(400).json({
                    message: `${subject} must include a Term 1 and a Term 2 score`
                });
            }

            const terms = {};

            for (const [term, label] of TERM_LABELS) {
                const value = marks[term];

                let score = null;

                //An empty field reads as "not marked yet" rather than as
                //zero, so the term is left out of the average. Number("") is
                //0, which is why the empty string is checked first.
                if (
                    value !== null &&
                    value !== undefined &&
                    String(value).trim() !== ""
                ) {
                    score = Number(value);

                    if (
                        Number.isNaN(score) ||
                        score < 0 ||
                        score > 100
                    ) {
                        return res.status(400).json({
                            message: `${subject} ${label} grade must be between 0 and 100`
                        });
                    }
                }

                terms[term] = score;
            }

            //upsert against the stored list, so a subject gains its slot
            //the first time it is graded
            const existing = (student.grades || []).find(
                (entry) => entry.subject === subject
            );

            if (existing) {
                existing.term1 = terms.term1;
                existing.term2 = terms.term2;
            } else {
                student.grades.push({
                    subject,
                    term1: terms.term1,
                    term2: terms.term2
                });
            }
        }

        //grades are worth their own value in XP, so saving the same grades
        //again gains nothing and only an improvement counts
        const updatedGradeXp = gradeXp(student.grades);

        const gradeXpGained =
            updatedGradeXp > previousGradeXp
                ? updatedGradeXp - previousGradeXp
                : 0;

        if (gradeXpGained > 0) {
            student.xp =
                (student.xp || 0) + gradeXpGained;
        }

        await student.save();

        return res.status(200).json({
            message: "Grades updated successfully",
            xpGained: gradeXpGained,
            student
        });

    } catch (error) {
        //a request that names no real subject is a client error, whatever
        //shape it arrived in; anything else is ours
        if (error.name === "CastError") {
            return res.status(400).json({
                message: "That student id is not valid"
            });
        }

        console.error("Update grades error:", error);

        return res.status(500).json({
            message: "Internal server error"
        });
    }
};

