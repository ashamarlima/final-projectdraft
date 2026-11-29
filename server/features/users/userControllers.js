const mongoose = require('mongoose');
const User = require('./userModels');
const ClassModel = require('./Class');
const Subject = require('../subjects/Subject');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const {
    gradeXp,
    levelForXp
} = require('../../shared/xp');

const {
    setAuthCookie,
    clearAuthCookie,
    tokenExpiresIn
} = require('../../shared/authMiddleware');

const {
    avatarDataUri
} = require('../../shared/images');

//get status
// In controllers/userController.js

exports.getStatus = async (req, res) => {
    try {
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

        //add classroom filter when selected
        if (classroom) {
            SearchQuery.classroom = classroom;
        }

        //add role filter when selected
        if (role) {
            SearchQuery.role = role;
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

        if (classroom) {
            filter.classroom = classroom;
        }

        if (role) {
            filter.role = role;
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

exports.createClass = async (req, res) => {
    try {
        const { name, grade, teacher } = req.body;

        if (!name || !grade || !teacher) {
            return res.status(400).json({ message: "Please provide name, grade, and teacher" });
        }

        //reject malformed ids before they reach the database
        if (!mongoose.isValidObjectId(teacher)) {
            return res.status(400).json({
                message: "The assigned teacher id is not valid"
            });
        }

        //a class can only be assigned to an existing teacher
        const teacherUser = await User.findById(teacher);

        if (!teacherUser) {
            return res.status(404).json({
                message: "Teacher not found"
            });
        }

        if (teacherUser.role !== "teacher") {
            return res.status(400).json({
                message: "The assigned user must have the teacher role"
            });
        }

        const newClass = await ClassModel.create({
            name,
            grade,
            teacher
        });

        return res.status(201).json({
            success: true,
            data: newClass,
            message: "Class created successfully"
        });
    } catch (error) {
        return res.status(500).json({ message: "Error creating class" });
    }
};

exports.getAllClasses = async (req, res) => {
    try {
        //populate the teacher so the client can show a name
        //instead of a raw ObjectId
        const classes = await ClassModel.find()
            .populate('teacher', 'name email');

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
        const { name, grade, teacher } = req.body;

        if (!name || !grade || !teacher) {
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

        //reject malformed ids before they reach the database
        if (!mongoose.isValidObjectId(teacher)) {
            return res.status(400).json({
                message: "The assigned teacher id is not valid"
            });
        }

        //a class can only be assigned to an existing teacher
        const teacherUser = await User.findById(teacher);

        if (!teacherUser) {
            return res.status(404).json({
                message: "Teacher not found"
            });
        }

        if (teacherUser.role !== "teacher") {
            return res.status(400).json({
                message: "The assigned user must have the teacher role"
            });
        }

        //populate the teacher so the client gets a name back, the same
        //shape GET /classes answers with, rather than a raw ObjectId it
        //would have to look up
        const updatedClass =
            await ClassModel.findByIdAndUpdate(
                req.params.id,
                { name, grade, teacher },
                {
                    new: true,
                    runValidators: true
                }
            ).populate('teacher', 'name email');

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

//get users by id

exports.getUserById = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            return res.status(404).json({ message: "User not found" });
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
                level: levelForXp(user.xp)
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
//constraisn with className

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
//The body is a flat map of the catalogue's subject names to a score (or an
//empty value to clear one), which is the shape the grade editor sends:
//
//    { "Mathematics": 80, "Physics": 65, "Chemistry": "" }
//
//Every key has to name a subject the admin created, so a typo cannot
//write a grade against a subject no page will ever show. Subjects the
//body leaves out keep the mark they already have.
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

        for (const key of requestedSubjects) {
            const subject = canonicalByKey.get(
                String(key).trim().toLowerCase()
            );

            if (!subject) {
                return res.status(400).json({
                    message: `Unknown subject: ${key}`
                });
            }

            const value = incoming[key];

            let score = null;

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
                        message: `${subject} grade must be between 0 and 100`
                    });
                }
            }

            //upsert against the stored list, so a subject gains its slot
            //the first time it is graded
            const existing = (student.grades || []).find(
                (entry) => entry.subject === subject
            );

            if (existing) {
                existing.score = score;
            } else {
                student.grades.push({
                    subject,
                    score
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

