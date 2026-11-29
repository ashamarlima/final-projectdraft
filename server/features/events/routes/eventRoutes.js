const express = require('express');

const eventController = require('../controllers/eventControllers');

const {
    protect,
    allowRoles
} = require('../../../shared/authMiddleware');

const router = express.Router();

//The noticeboard is readable by every signed-in account. Only a teacher
//posts, because the event is a teacher's announcement to their students.
router.get(
    '/',
    protect,
    allowRoles('admin', 'teacher', 'student'),
    eventController.listEvents
);

//The signed-in teacher's own events, finished ones included, for the
//activity page. Declared before '/:id' so 'mine' is never read as an id.
router.get(
    '/mine',
    protect,
    allowRoles('teacher'),
    eventController.listMyEvents
);

router.post(
    '/',
    protect,
    allowRoles('teacher'),
    eventController.createEvent
);

//A teacher removes one of their own events.
router.delete(
    '/:id',
    protect,
    allowRoles('teacher'),
    eventController.deleteEvent
);

module.exports = router;
