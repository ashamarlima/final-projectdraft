const express = require("express");

const notificationControllers =
    require("../controllers/notificationControllers");

const {
    protect
} = require("../../../shared/authMiddleware");

const router = express.Router();

//online class / meeting announcements, extracted from the class chat by
//Gemini. Read-only: a notification exists only because a chat message
//became one (see classChatController.postClassMessage), so there is no
//route that writes this collection directly.
router.get(
    "/",
    protect,
    notificationControllers.getNotifications
);

module.exports = router;
