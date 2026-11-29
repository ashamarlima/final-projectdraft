const express = require('express');

const subjectController = require('../controllers/subjectControllers');

const {
    protect,
    allowRoles
} = require('../../../shared/authMiddleware');

const router = express.Router();


//The subject catalogue. Everyone signed in reads the general catalogue --
//the student shell's subject list and Learn page read the same catalogue
//the admin pages do, so a subject an admin adds appears for students as
//well. Only admins rewrite general subjects.
//
//A teacher posts their own courses from the teaching page; those live in
//the same collection but are listed separately, so they never appear in
//the school-wide catalogue (or in a student's grade editor).
router.get(
    '/',
    protect,
    allowRoles('admin', 'teacher', 'student'),
    subjectController.listSubjects
);


//A teacher's own courses, with the students waiting for an answer. An
//admin reads every teacher's courses through the same route, which is what
//fills the course management page.
router.get(
    '/teaching',
    protect,
    allowRoles('teacher', 'admin'),
    subjectController.listTeachingSubjects
);


//Every teacher's course, for a student to browse and register for.
router.get(
    '/courses',
    protect,
    allowRoles('admin', 'teacher', 'student'),
    subjectController.listCourses
);


router.post(
    '/',
    protect,
    allowRoles('admin', 'teacher'),
    subjectController.createSubject
);


router.get(
    '/:id',
    protect,
    allowRoles('admin', 'teacher', 'student'),
    subjectController.getSubjectById
);


router.put(
    '/:id',
    protect,
    allowRoles('admin', 'teacher'),
    subjectController.updateSubject
);


router.delete(
    '/:id',
    protect,
    allowRoles('admin', 'teacher'),
    subjectController.deleteSubject
);


//A student asks to join one teacher's course.
router.post(
    '/:id/enroll',
    protect,
    allowRoles('student'),
    subjectController.enrollInSubject
);


//The course's teacher approves or denies one registration.
router.put(
    '/:id/enrollments/:studentId',
    protect,
    allowRoles('teacher'),
    subjectController.decideEnrollment
);


module.exports = router;
