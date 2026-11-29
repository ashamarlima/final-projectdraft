const express = require('express');

const activityControllers =
    require('../controllers/activityControllers');

const {
    protect,
    allowRoles
} = require('../../../shared/authMiddleware');

const router = express.Router();

//The student's own study history: notes, graded quizzes and watched
//videos, read back from the records those actions already wrote. Scoped
//to the requester inside the controller, so one student can never read
//another's.
router.get(
    '/',
    protect,
    allowRoles('student'),
    activityControllers.listMyActivity
);

module.exports = router;
