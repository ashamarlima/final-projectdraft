const Note = require('../../notes/models/Note');

const QuizAttempt = require('../../quizzes/models/QuizAttempt');

const VideoInteraction =
    require('../../videos/models/VideoInteraction');

//How many rows the page is given. The history is read from the records
//that already exist rather than a new activity log, so there is nothing
//to keep in sync: a note, a graded quiz and a watched video each carry
//their own timestamp from the moment they were written.
const MAX_ITEMS = 80;

//The most recent time a record was touched, which is what the list sorts
//on. A note edited today belongs at the top even though it was created
//weeks ago.
function lastTouched(document) {
    return (
        document?.updatedAt ||
        document?.createdAt ||
        document?.submittedAt ||
        null
    );
}

function timeOf(value) {
    const date = new Date(value ?? '');

    return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

//The student's own study history, newest first.
//
//Three kinds of action are recorded today, and all three are read here:
//
//  * a study note the student wrote (its title and when it was saved),
//  * a quiz the student submitted, from a note or from a lesson PDF
//    (which source, the score and the XP it was worth), and
//  * a video the AI assistant recommended and the student actually
//    watched (the server's own accepted watch time, so an opened-but-not-
//    watched video is not claimed as finished).
//
//A lesson's use is shown through its quiz: nothing records a student
//merely opening a PDF, so inventing a "viewed" row would be a guess.
exports.listMyActivity = async (req, res) => {
    try {
        const studentId = req.user?._id || req.user?.id;

        const [notes, attempts, videos] = await Promise.all([
            Note.find({ user: studentId })
                .select('title createdAt updatedAt')
                .sort({ updatedAt: -1 })
                .limit(MAX_ITEMS)
                .lean(),

            QuizAttempt.find({
                user: studentId,
                submittedAt: { $ne: null }
            })
                .select(
                    'material sourceTitle correct xpAwarded submittedAt questions'
                )
                .sort({ submittedAt: -1 })
                .limit(MAX_ITEMS)
                .lean(),

            VideoInteraction.find({
                studentId,
                durationSeconds: { $gt: 0 }
            })
                .select(
                    'videoId videoTitle subject xpAwarded updatedAt createdAt'
                )
                .sort({ updatedAt: -1 })
                .limit(MAX_ITEMS * 2)
                .lean()
        ]);

        const activities = [];

        //One row per video, not per watch report: the watch total grows as
        //the student keeps watching, so the same video would otherwise
        //appear again every minute. The newest report wins.
        const seenVideos = new Set();

        videos.forEach((video) => {
            const key = String(
                video.videoId ||
                    video.videoTitle ||
                    video._id
            );

            if (seenVideos.has(key)) {
                return;
            }

            seenVideos.add(key);

            activities.push({
                id: `video-${video._id}`,
                kind: 'video',
                title: video.videoTitle || 'Video lesson',
                detail: `${video.subject || 'General'} · video watched`,
                xp: Number(video.xpAwarded) || 0,
                at: lastTouched(video),

                //enough to reopen the exact video in the player the
                //assistant uses, without shipping the raw URL
                videoId: video.videoId || '',
                subject: video.subject || ''
            });
        });

        attempts.forEach((attempt) => {
            const isLesson = Boolean(attempt.material);

            activities.push({
                id: `quiz-${attempt._id}`,
                kind: 'quiz',

                title:
                    attempt.sourceTitle ||
                    (isLesson ? 'Lesson quiz' : 'Note quiz'),

                detail:
                    `Scored ${Number(attempt.correct) || 0}/` +
                    `${
                        (attempt.questions || []).length
                    } · ${isLesson ? 'Lesson PDF' : 'Study note'}`,

                xp: Number(attempt.xpAwarded) || 0,
                at: attempt.submittedAt,

                //the graded attempt itself, opened on the quizzes page
                //which highlights and scrolls to this exact result
                href: `/quizzes?attempt=${attempt._id}`
            });
        });

        notes.forEach((note) => {
            activities.push({
                id: `note-${note._id}`,
                kind: 'note',
                title: note.title || 'Study note',
                detail: 'Study note',
                xp: 0,
                at: lastTouched(note),
                href: `/notes/${note._id}`
            });
        });

        activities.sort(
            (first, second) =>
                timeOf(second.at) - timeOf(first.at)
        );

        return res.status(200).json({
            activities: activities.slice(0, MAX_ITEMS)
        });
    } catch (error) {
        console.error('Activity list error:', error);

        return res.status(500).json({
            message: 'Unable to load your learning history'
        });
    }
};
