const express = require('express');
const userController = require('../controllers/userControllers');

const {
    protect,
    allowRoles
} = require('../../../shared/authMiddleware');

const {
    loginLimiter
} = require('../../../shared/rateLimit');

const {
    avatarUpload
} = require('../../../shared/uploadMiddleware');

const {
    paperUpload
} = require('../../../shared/uploadMiddleware');

const gradePaperController = require('../controllers/gradePaperControllers');

const router = express.Router();


//Public self-registration: a visitor opens a student or teacher account.
//It shares the login throttle because account creation also runs bcrypt,
//and the unique email index is the record this route protects.
router.post(
    '/register',
    loginLimiter,
    userController.registerUser
);


//Public login route, throttled by client address: this is the one route
//an attacker may hammer with a password list, and the bcrypt compare
//makes each attempt expensive for us as well as for them.
router.post(
    '/login',
    loginLimiter,
    userController.loginUser
);


//Public on purpose: the login cookie is httpOnly, so only the server can
//clear it, and that has to work even once the token has expired.
router.post('/logout', userController.logoutUser);


//get the currently logged-in user
router.get(
    '/me',
    protect,
    userController.getCurrentUser
);


//Any signed-in user may edit their own personal details. The controller
//accepts only name, email and phone, so this route cannot change a role,
//grade, status or marks. Declared before '/:id' so 'me' is never read as
//an id.
router.put(
    '/me',
    protect,
    userController.updateMyProfile
);


//a student may move themselves to another grade from their profile.
//Two segments, so it is not read as an id by the '/:id' route below, and
//student-only: an admin already has PUT /:id for everyone.
router.put(
    '/me/classroom',
    protect,
    allowRoles('student'),
    userController.updateMyClassroom
);


//any signed-in user may set (or clear) their own profile picture.
//Declared before the '/:id' routes so 'me' is never read as an id.
router.put(
    '/me/avatar',
    protect,
    avatarUpload.single('avatar'),
    userController.updateMyAvatar
);


//any signed-in user may post (or clear) the background of their own
//profile. Same uploader as the picture, but the controller crops it wide.
router.put(
    '/me/cover',
    protect,
    avatarUpload.single('cover'),
    userController.updateMyCover
);


//the classes that list the signed-in student (or teacher) on their roster:
//the profile page shows them as the student's assigned classrooms. Two
//segments and declared before '/:id', so 'me' is never read as an id.
router.get(
    '/me/classes',
    protect,
    userController.getMyClasses
);


//admin and teacher can view statistics
router.get(
    '/status',
    protect,
    allowRoles('admin', 'teacher'),
    userController.getStatus
);


//admin and teacher can get filter options
router.get(
    '/filter/options',
    protect,
    allowRoles('admin', 'teacher'),
    userController.getFilterOptions
);


//admin and teacher can list every teacher (for class assignment).
//must stay above the '/:id' route so it is not read as an id
router.get(
    '/teachers',
    protect,
    allowRoles('admin', 'teacher'),
    userController.getAllTeachers
);


//students see how they rank against their own grade level.
//must also stay above the '/:id' route
router.get(
    '/leaderboard',
    protect,
    allowRoles('student'),
    userController.getLeaderboard
);


//The teacher grading workspace: the students they are responsible for
//through their classes and their courses, with those classes and courses
//so the page can filter by either. Declared before the generic /:id
//routes, which would otherwise read 'grading' as a student id.
router.get(
    '/grading/students',
    protect,
    allowRoles('teacher'),
    gradePaperController.listGradableStudents
);


//admin and teacher can search users
router.get(
    '/search/:query',
    protect,
    allowRoles('admin', 'teacher'),
    userController.searchUsers
);


//admin and teacher can view all users
router.get(
    '/',
    protect,
    allowRoles('admin', 'teacher'),
    userController.getAllUsers
);


//only admin can create users
router.post(
    '/',
    protect,
    allowRoles('admin'),
    userController.createUser
);


//only admin can update users
router.put(
    '/:id',
    protect,
    allowRoles('admin'),
    userController.updateUser
);


//only admin can delete users
router.delete(
    '/:id',
    protect,
    allowRoles('admin'),
    userController.deleteUser
);

// Class Management Routes
router.post(
    '/classes',
    protect,
    allowRoles('admin'),
    userController.createClass
);

router.get(
    '/classes',
    protect,
    allowRoles('admin', 'teacher'),
    userController.getAllClasses
);

//renaming a class, moving it to another grade, or handing it to a
//different teacher. Admin-only, like create and delete: a teacher can
//read the class list but not rewrite it.
router.put(
    '/classes/:id',
    protect,
    allowRoles('admin'),
    userController.updateClass
);

router.delete(
    '/classes/:id',
    protect,
    allowRoles('admin'),
    userController.deleteClass
);

//the students who can still join a class: same grade, not already on the
//roster, optionally narrowed by ?query= and capped by ?limit= (5-10).
//Admin and teacher, like reading the class list. Two segments past
///classes, so it is never read as the class id itself.
router.get(
    '/classes/:id/students',
    protect,
    allowRoles('admin', 'teacher'),
    userController.getClassCandidates
);

//add students to a class. Admin and teacher, so the assigned teacher can
//build the roster they run.
router.put(
    '/classes/:id/students',
    protect,
    allowRoles('admin', 'teacher'),
    userController.addStudentsToClass
);

//pull students off a class roster. Admin and teacher, like adding them:
//the assigned teacher can trim the roster they run. Declared right after
//the add route, and two segments past /classes, so it is never read as
//the class id itself.
router.delete(
    '/classes/:id/students',
    protect,
    allowRoles('admin', 'teacher'),
    userController.removeStudentsFromClass
);

//A poster's profile, opened from a card's "Posted by" pill: identity and
//contact, plus the events and courses a teacher posted. Any signed-in
//account may read it, unlike '/:id' below. Two segments, so it is never
//read as a bare id.
router.get(
    '/:id/profile',
    protect,
    userController.getPublicProfile
);


//get user by id
router.get(
    '/:id',
    protect,
    allowRoles('admin', 'teacher'),
    userController.getUserById
);

//admin and teacher can grade students
router.put(
    '/:id/grades',
    protect,
    allowRoles('admin', 'teacher'),
    userController.updateGrades
);


//an admin sets the profile picture for any account
router.put(
    '/:id/avatar',
    protect,
    allowRoles('admin'),
    avatarUpload.single('avatar'),
    userController.updateUserAvatar
);


//Marked test papers: the pictures behind a term's mark. The grade page
//reads the signed-in student's own set, so /me is declared before the /:id
//route staff use.
router.get(
    '/me/grades/papers',
    protect,
    gradePaperController.listMyPapers
);

router.get(
    '/:id/grades/papers',
    protect,
    allowRoles('admin', 'teacher'),
    gradePaperController.listStudentPapers
);

//Read a photographed paper with the AI: the questions, their printed
//points and a suggested mark, returned for the teacher to review. Nothing
//is stored until they save.
router.post(
    '/:id/grades/analyze',
    protect,
    allowRoles('admin', 'teacher'),
    paperUpload.single('paper'),
    gradePaperController.analyzePaper
);

//admin and teacher attach a photographed, marked paper to one term
router.post(
    '/:id/grades/papers',
    protect,
    allowRoles('admin', 'teacher'),
    paperUpload.single('paper'),
    gradePaperController.addPaper
);

//and remove one they attached by mistake
router.delete(
    '/:id/grades/papers/:paperId',
    protect,
    allowRoles('admin', 'teacher'),
    gradePaperController.removePaper
);

module.exports = router;