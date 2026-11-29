const express = require("express");

const classChatController =
    require("../controllers/classChatController");

const {
    protect
} = require("../../../shared/authMiddleware");

const {
    aiLimiter
} = require("../../../shared/rateLimit");

const router = express.Router();

//classroom group chat
//
//Reading is unthrottled: the client polls every 3 seconds to show new
//classmate messages, so a throttle here would lock a whole room's list
//under normal use.
//
//Posting carries one paid Gemini call behind it (the meeting
//extraction), so it sits behind the same per-user AI budget as the
//student chat assistant (see shared/rateLimit.js and aiRoutes.js).
router.get(
    "/",
    protect,
    classChatController.getClassMessages
);

router.post(
    "/",
    protect,
    aiLimiter,
    classChatController.postClassMessage
);

module.exports = router;
