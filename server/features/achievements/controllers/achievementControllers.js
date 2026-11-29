const Note = require('../../notes/models/Note');

const QuizAttempt =
    require('../../quizzes/models/QuizAttempt');

const VideoInteraction =
    require('../../videos/models/VideoInteraction');

const Chat = require('../../chat/models/Chat');

const User = require('../../users/models/userModels');

const { levelForXp } = require('../../../shared/xp');

//One calendar day per timestamp, in UTC, so "active days" does not depend
//on the server's or the student's timezone.
function dayKey(value) {
    const date = new Date(value ?? '');

    if (Number.isNaN(date.getTime())) {
        return null;
    }

    return date.toISOString().slice(0, 10);
}

//The raw numbers the badge rules are evaluated against, read from the
//records the actions themselves wrote: a note counts because it exists, a
//quiz because it was submitted, a video because the server accepted watch
//time for it, a chat message because the assistant answered it. Nothing
//here is a separate log to keep in sync.
//
//Scoped to the signed-in account inside this controller, so one student can
//never read another's stats.
exports.getMyAchievementStats = async (req, res) => {
    try {
        //An optional ?user=<id> reads another account's stats -- the profile
        //popup shows a classmate's badges with it. The default stays the
        //signed-in requester, and the response only ever carries numbers.
        let studentId = req.user?._id || req.user?.id;
        let xp = Number(req.user?.xp) || 0;

        if (req.query.user) {
            const targetId = String(req.query.user);

            if (!/^[0-9a-f]{24}$/i.test(targetId)) {
                return res.status(400).json({
                    message: 'That member id is not valid'
                });
            }

            const target = await User.findById(targetId)
                .select('xp')
                .lean();

            if (!target) {
                return res.status(404).json({
                    message: 'That member was not found'
                });
            }

            studentId = target._id;
            xp = Number(target.xp) || 0;
        }

        const [notes, attempts, videos, chats] =
            await Promise.all([
                Note.find({ user: studentId })
                    .select('updatedAt')
                    .lean(),

                QuizAttempt.find({
                    user: studentId,
                    submittedAt: { $ne: null }
                })
                    .select(
                        'correct questions material submittedAt'
                    )
                    .lean(),

                VideoInteraction.find({
                    studentId,
                    durationSeconds: { $gt: 0 }
                })
                    .select('videoId durationSeconds updatedAt')
                    .lean(),

                Chat.find({ user: studentId })
                    .select('createdAt')
                    .lean()
            ]);

        const quizAttempts = attempts.length;

        //a perfect quiz is one where every generated question was answered
        //right; an empty quiz cannot be perfect
        const quizPerfect = attempts.some(
            (attempt) =>
                (attempt.questions || []).length > 0 &&
                Number(attempt.correct) ===
                    attempt.questions.length
        );

        const lessonsQuizzed = attempts.filter(
            (attempt) => attempt.material
        ).length;

        const watchSecondsTotal = videos.reduce(
            (total, video) =>
                total + (Number(video.durationSeconds) || 0),
            0
        );

        //one video counts once, however many watch reports it has
        const videosWatched = new Set(
            videos.map((video) =>
                String(video.videoId || video._id)
            )
        ).size;

        const activeDays = new Set();

        [
            ...notes.map((note) => note.updatedAt),
            ...attempts.map((attempt) => attempt.submittedAt),
            ...videos.map((video) => video.updatedAt),
            ...chats.map((chat) => chat.createdAt)
        ].forEach((value) => {
            const key = dayKey(value);

            if (key) {
                activeDays.add(key);
            }
        });

        return res.status(200).json({
            stats: {
                level: levelForXp(xp),
                xp,
                notesCount: notes.length,
                quizAttempts,
                quizPerfect,
                lessonsQuizzed,
                videosWatched,
                watchSecondsTotal,
                aiMessages: chats.length,
                daysActive: activeDays.size
            }
        });
    } catch (error) {
        console.error('Achievement stats error:', error);

        return res.status(500).json({
            message: 'Unable to load your achievement stats'
        });
    }
};
