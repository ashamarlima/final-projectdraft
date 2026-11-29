const express = require('express');

const materialController = require('../controllers/materialControllers');

const materialAiController = require('../controllers/materialAiControllers');

const materialSectionController = require('../controllers/materialSectionControllers');

const {
    protect,
    allowRoles
} = require('../../../shared/authMiddleware');

const {
    aiLimiter
} = require('../../../shared/rateLimit');

const {
    materialUpload
} = require('../../../shared/uploadMiddleware');

const router = express.Router();


//Signature-protected file delivery, used by the local driver's signed
//urls. It has no Bearer check on purpose: the browser loads this from an
//iframe, and an iframe cannot send an Authorization header, so the
//credential travels in the query string instead. Must stay above the
//'/:id' routes.
router.get(
    '/file',
    materialController.serveMaterialFile
);


//Students are pinned to their own grade inside the controller; admins and
//teachers may filter by subject, grade and lesson.
router.get(
    '/',
    protect,
    allowRoles('student', 'teacher', 'admin'),
    materialController.listMaterials
);


//admins manage the general library; a teacher manages their own courses.
//The controller decides which library a request may touch.
router.post(
    '/',
    protect,
    allowRoles('admin', 'teacher'),
    materialUpload.single('file'),
    materialController.createMaterial
);


//Read one lesson again for the AI assistant. Used when the vision read at
//upload time could not finish -- the page is re-read from the stored PDF,
//so a lesson never has to be re-uploaded to get its assistant back. A
//teacher may only re-read their own course's files.
router.post(
    '/:id/read',
    protect,
    allowRoles('admin', 'teacher'),
    materialController.rereadMaterialText
);


//a short-lived url the browser can open directly
router.get(
    '/:id/view',
    protect,
    allowRoles('student', 'teacher', 'admin'),
    materialController.getMaterialViewUrl
);


//The lesson AI assistant. Student-only, matching the notes assistant: the
//text of the lesson never leaves the server, these endpoints only return
//what the model wrote from it. The lesson is grade-scoped inside the
//controller, so a student can only study their own grade's lessons.
//
//Each of the three is one paid Gemini call, so each is throttled per
//student (the limiter sits behind protect() to key on the user rather
//than on a shared address).
router.post(
    '/:id/summary',
    protect,
    allowRoles('student'),
    aiLimiter,
    materialAiController.generateSummary
);


router.post(
    '/:id/ask',
    protect,
    allowRoles('student'),
    aiLimiter,
    materialAiController.askQuestion
);


router.post(
    '/:id/flashcards',
    protect,
    allowRoles('student'),
    aiLimiter,
    materialAiController.generateFlashcards
);


//The AI-recognised parts of one lesson. The list is readable by anyone who
//can open the lesson, the per-question assistant is student-only (and
//throttled like the other Gemini calls), and renaming, merging and
//re-scanning belong to the owner: an admin, or the teacher whose course
//holds the file.
router.get(
    '/:id/sections',
    protect,
    allowRoles('student', 'teacher', 'admin'),
    materialSectionController.listSections
);


router.post(
    '/:id/sections/rescan',
    protect,
    allowRoles('admin', 'teacher'),
    aiLimiter,
    materialSectionController.rescanSections
);


router.post(
    '/:id/sections/:sectionId/ask',
    protect,
    allowRoles('student'),
    aiLimiter,
    materialSectionController.askSectionQuestion
);


router.put(
    '/:id/sections/:sectionId',
    protect,
    allowRoles('admin', 'teacher'),
    materialSectionController.renameSection
);


router.post(
    '/:id/sections/:sectionId/merge',
    protect,
    allowRoles('admin', 'teacher'),
    materialSectionController.mergeSections
);


//the metadata for one lesson, used by the lesson's own page
router.get(
    '/:id',
    protect,
    allowRoles('student', 'teacher', 'admin'),
    materialController.getMaterialById
);


//The order of the PDFs inside one lesson. It has to stay above the
//'PUT /:id' route below, or 'reorder' would be read as an id. (The GET
//routes above it are unaffected: Express matches on method as well as
//path, so a GET /:id never claims a PUT /reorder.)
router.put(
    '/reorder',
    protect,
    allowRoles('admin', 'teacher'),
    materialController.reorderMaterials
);


router.put(
    '/:id',
    protect,
    allowRoles('admin', 'teacher'),
    materialController.updateMaterial
);


router.delete(
    '/:id',
    protect,
    allowRoles('admin', 'teacher'),
    materialController.deleteMaterial
);


module.exports = router;
