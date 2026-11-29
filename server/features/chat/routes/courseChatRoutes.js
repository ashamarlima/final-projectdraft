const express = require('express');

const courseChatController =
    require('../controllers/courseChatController');

const { protect } = require('../../../shared/authMiddleware');

const router = express.Router();

//Course group chat. Reading is a light poll, so it is not throttled;
//posting is ordinary signed-in traffic and the controller re-checks that
//the course is the caller's own before writing.
router.get(
    '/',
    protect,
    courseChatController.getCourseMessages
);

router.post(
    '/',
    protect,
    courseChatController.postCourseMessage
);

module.exports = router;
