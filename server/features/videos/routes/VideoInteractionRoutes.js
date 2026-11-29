const express = require('express');

const VideoInteractionController =
    require('../controllers/VideoInteractionControllers');

const {
    protect,
    allowRoles
} = require('../../../shared/authMiddleware');

const router = express.Router();


// students can record when they click a recommended video
router.post(
    '/',
    protect,
    allowRoles('student'),
    VideoInteractionController.createVideoInteraction
);


//admin and teacher can see how long each student really watched the
//videos the AI recommended. Declared above '/:id/duration' so the path
//is never read as an interaction id.
router.get(
    '/insights',
    protect,
    allowRoles('admin', 'teacher'),
    VideoInteractionController.getVideoInsights
);


// student can update video watched duration
router.put(
    '/:id/duration',
    protect,
    allowRoles('student'),
    VideoInteractionController.updateVideoDuration
);


module.exports = router;