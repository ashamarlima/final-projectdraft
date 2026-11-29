const express = require('express');

const achievementController = require('../controllers/achievementControllers');

const { protect } = require('../../../shared/authMiddleware');

const router = express.Router();

//Any signed-in account may read its own stats. A student gets the full set
//(notes, quizzes, videos, AI chat); a staff account simply has no such
//records and reads zeros beside its level and XP.
router.get(
    '/',
    protect,
    achievementController.getMyAchievementStats
);

module.exports = router;
