const VideoInteraction =
    require('../models/VideoInteraction');

const User = require('../../users/models/userModels');

const { watchedXp } =
    require('../../../shared/xp');

//event types accepted by the VideoInteraction schema enum
const ALLOWED_EVENT_TYPES = [
    'click',
    'watch',
    'like',
    'dislike'
];

//---- watch-time guard -------------------------------------------------
//
//Watch time is reported by the browser, so the server decides how much of
//it to believe. XP is a pure function of the watch time stored on the
//interaction, and that stored total can only grow as fast as real time
//allows, so a request can neither invent watch time nor seed a starting
//total and cash it in.

//Playback may legitimately outrun the clock: the embedded YouTube player
//offers speeds up to 2x, which the client reports as real watch time.
const MAX_PLAYBACK_RATE = 2;

//Latency between the client's clock and ours, plus the rounding of a
//running total, is worth a few seconds either way.
const WATCH_TIME_GRACE_SECONDS = 15;

//One video cannot be watched forever, and this keeps a single interaction
//from accruing XP without bound.
const MAX_WATCHED_SECONDS_PER_INTERACTION =
    12 * 60 * 60;

//when the interaction was last reported on. A missing value answers
//"now", which is the strictest possible reading.
function lastReportedAtMs(interaction) {
    const value = interaction?.updatedAt;

    if (!value) {
        return Date.now();
    }

    const reportedAt = new Date(value).getTime();

    return Number.isFinite(reportedAt)
        ? reportedAt
        : Date.now();
}

//the watch time already stored, ignoring impossible values
function storedWatchSeconds(interaction) {
    const stored = Number(
        interaction?.durationSeconds
    );

    if (!Number.isFinite(stored) || stored < 0) {
        return 0;
    }

    return Math.min(
        stored,
        MAX_WATCHED_SECONDS_PER_INTERACTION
    );
}

//Clamp a reported running total to what the clock allows: watch time can
//only grow by the time that has actually passed since the last report
//(times the fastest legitimate playback rate) plus a small grace. A
//client that seeks ahead, or simply invents a number, cannot bank XP.
function capReportedWatchSeconds(
    interaction,
    reportedSeconds
) {
    const currentSeconds =
        storedWatchSeconds(interaction);

    //a total that went backwards is not a new claim
    if (reportedSeconds <= currentSeconds) {
        return currentSeconds;
    }

    const elapsedSeconds = Math.max(
        0,
        (Date.now() -
            lastReportedAtMs(interaction)) /
            1000
    );

    const maxIncrease =
        elapsedSeconds * MAX_PLAYBACK_RATE +
        WATCH_TIME_GRACE_SECONDS;

    const increase = Math.min(
        reportedSeconds - currentSeconds,
        maxIncrease
    );

    return Math.min(
        currentSeconds + increase,
        MAX_WATCHED_SECONDS_PER_INTERACTION
    );
}

//credit XP for time actually watched. The duration is already stored
//by the caller, so a failure here must not fail the request.
async function awardWatchedXp(
    studentId,
    amount
) {
    if (!studentId || amount <= 0) {
        return;
    }

    try {
        await User.findByIdAndUpdate(
            studentId,
            {
                $inc: { xp: amount }
            },
            {
                new: true
            }
        );

    } catch (error) {
        console.error(
            'Unable to award video XP:',
            error
        );
    }
}


exports.createVideoInteraction =
    async (req, res) => {
        try {
            const {
                eventType,
                videoTitle,
                videoUrl,
                videoId,
                subject,
                score,
                durationSeconds
            } = req.body;

            const studentId =
                req.user?._id ||
                req.user?.id;

            if (
                !studentId ||
                !videoTitle ||
                !videoUrl ||
                !videoId
            ) {
                return res.status(400).json({
                    message:
                        'Student, video title, video URL, and video ID are required'
                });
            }

            //the schema marks subject and score as required and only
            //accepts a fixed set of event types, so validate here to
            //return 400 instead of letting Mongoose throw a 500
            if (
                !subject ||
                score === undefined ||
                score === null ||
                score === ''
            ) {
                return res.status(400).json({
                    message:
                        'Video subject and score are required'
                });
            }

            const numericScore = Number(score);

            if (!Number.isFinite(numericScore)) {
                return res.status(400).json({
                    message:
                        'The video score must be a number'
                });
            }

            const resolvedEventType =
                eventType || 'click';

            if (
                !ALLOWED_EVENT_TYPES.includes(
                    resolvedEventType
                )
            ) {
                return res.status(400).json({
                    message:
                        `eventType must be one of: ${ALLOWED_EVENT_TYPES.join(', ')}`
                });
            }

            const interaction =
                await VideoInteraction.create({
                    studentId: studentId,

                    eventType:
                        resolvedEventType,

                    videoTitle: videoTitle,

                    VideoURL: videoUrl,

                    videoId: videoId,

                    subject: subject,

                    score: numericScore,

                    durationSeconds:
                        durationSeconds || 0
                });

            return res.status(201).json({
                message:
                    'Video interaction recorded',

                interaction
            });

        } catch (error) {
            console.error(
                'Create video interaction error:',
                error
            );

            //the detail goes only to the log: a Mongo error message can
            //name collections and paths, so it never travels to the client
            return res.status(500).json({
                message:
                    'Unable to record video interaction'
            });
        }
    };
exports.updateVideoDuration =
    async (req, res) => {
        try {
            const {
                durationSeconds
            } = req.body;

            const studentId =
                req.user?._id ||
                req.user?.id;

            const duration =
                Number(durationSeconds);

            if (
                !Number.isFinite(duration) ||
                duration < 0
            ) {
                return res.status(400).json({
                    message:
                        'A valid duration is required'
                });
            }

            const interaction =
                await VideoInteraction.findOne({
                    _id: req.params.id,
                    studentId: studentId
                });

            if (!interaction) {
                return res.status(404).json({
                    message:
                        'Video interaction not found'
                });
            }

            const requestedSeconds =
                Math.round(duration);

            const currentSeconds =
                storedWatchSeconds(interaction);

            //what the clock allows this report to claim
            const acceptedSeconds = Math.round(
                capReportedWatchSeconds(
                    interaction,
                    requestedSeconds
                )
            );

            //XP is derived from the stored watch time, never from the
            //number in the request. Re-reporting the same total adds
            //nothing, and a total that was seeded by an earlier request
            //is worth nothing either, because it is read back here as
            //the XP already accounted for.
            const awarded = Math.max(
                0,
                watchedXp(acceptedSeconds) -
                    watchedXp(currentSeconds)
            );

            interaction.durationSeconds =
                acceptedSeconds;

            interaction.xpAwarded =
                watchedXp(acceptedSeconds);

            await interaction.save();

            await awardWatchedXp(
                studentId,
                awarded
            );

            return res.status(200).json({
                message:
                    'Video duration updated',

                xpAwarded: awarded,

                interaction
            });

        } catch (error) {
            console.error(
                'Update video duration error:',
                error
            );

            //the detail goes only to the log: a Mongo error message can
            //name collections and paths, so it never travels to the client
            return res.status(500).json({
                message:
                    'Unable to update video duration'
            });
        }
    };

//---- admin insight ----------------------------------------------------
//
//Turns the raw interaction log into "did this student really watch the
//video the AI recommended?". One row per student, each carrying the
//videos they opened and how long the server accepted as watched -- the
//same accepted number the XP was paid from, so the report cannot show
//time the server refused to believe.

//a stored duration is a number the schema defaulted, but a hand-written
//document (or an old one) may not be, so read it defensively
function safeWatchSeconds(value) {
    const seconds = Number(value);

    if (!Number.isFinite(seconds) || seconds < 0) {
        return 0;
    }

    return seconds;
}

function lastActivityAt(interaction) {
    return (
        interaction?.updatedAt ||
        interaction?.timestamp ||
        null
    );
}

//GET /video-interactions/insights
//admin/teacher only (enforced on the route)
exports.getVideoInsights =
    async (req, res) => {
        try {
            const requestedClassroom =
                String(
                    req.query.classroom || ''
                ).trim();

            const query = {};

            if (requestedClassroom) {
                //validate against the model's own enum, so the filter
                //and the stored classrooms cannot disagree
                const allowedClassrooms =
                    User.schema.path(
                        'classroom'
                    ).enumValues;

                if (
                    !allowedClassrooms.includes(
                        requestedClassroom
                    )
                ) {
                    return res.status(400).json({
                        message:
                            'Unknown classroom filter'
                    });
                }

                //the interaction log stores only the student id, so a
                //classroom filter is applied by first resolving which
                //students belong to it
                const classroomStudents =
                    await User.find({
                        role: 'student',
                        classroom:
                            requestedClassroom
                    });

                query.studentId = {
                    $in: classroomStudents.map(
                        (student) => student._id
                    )
                };
            }

            const interactions =
                await VideoInteraction.find(
                    query
                );

            //group the log by student, then by video inside each student
            const byStudent = new Map();

            interactions.forEach(
                (interaction) => {
                    const studentId = String(
                        interaction.studentId
                    );

                    let entry =
                        byStudent.get(studentId);

                    if (!entry) {
                        entry = {
                            studentId,
                            totalWatchSeconds: 0,
                            totalXpAwarded: 0,
                            interactions: 0,
                            lastWatchedAt: null,
                            videos: new Map()
                        };

                        byStudent.set(
                            studentId,
                            entry
                        );
                    }

                    const seconds =
                        safeWatchSeconds(
                            interaction.durationSeconds
                        );

                    entry.totalWatchSeconds +=
                        seconds;

                    entry.totalXpAwarded +=
                        Number(
                            interaction.xpAwarded
                        ) || 0;

                    entry.interactions += 1;

                    const activityAt =
                        lastActivityAt(
                            interaction
                        );

                    if (
                        activityAt &&
                        (!entry.lastWatchedAt ||
                            new Date(
                                activityAt
                            ) >
                                new Date(
                                    entry.lastWatchedAt
                                ))
                    ) {
                        entry.lastWatchedAt =
                            activityAt;
                    }

                    //a student may open the same video more than once,
                    //so the per-video watch time is the sum of every
                    //interaction with that video id
                    const videoKey = String(
                        interaction.videoId ||
                            interaction.videoTitle ||
                            'unknown'
                    );

                    const existingVideo =
                        entry.videos.get(
                            videoKey
                        );

                    if (existingVideo) {
                        existingVideo.watchSeconds +=
                            seconds;

                        existingVideo.xpAwarded +=
                            Number(
                                interaction.xpAwarded
                            ) || 0;

                        if (
                            activityAt &&
                            (!existingVideo.lastWatchedAt ||
                                new Date(
                                    activityAt
                                ) >
                                    new Date(
                                        existingVideo.lastWatchedAt
                                    ))
                        ) {
                            existingVideo.lastWatchedAt =
                                activityAt;
                        }

                        return;
                    }

                    entry.videos.set(videoKey, {
                        videoId:
                            interaction.videoId ||
                            '',

                        title:
                            interaction.videoTitle ||
                            'Untitled video',

                        subject:
                            interaction.subject || '',

                        url:
                            interaction.VideoURL || '',

                        watchSeconds: seconds,

                        xpAwarded:
                            Number(
                                interaction.xpAwarded
                            ) || 0,

                        lastWatchedAt:
                            activityAt
                    });
                }
            );

            //look the students up once, rather than per interaction
            const studentIds = [
                ...byStudent.keys()
            ];

            const studentDocs =
                studentIds.length > 0
                    ? await User.find({
                          _id: {
                              $in: studentIds
                          }
                      })
                    : [];

            const studentsById = new Map(
                studentDocs.map((student) => [
                    String(student._id),
                    student
                ])
            );

            const students = [
                ...byStudent.values()
            ]
                .map((entry) => {
                    const student =
                        studentsById.get(
                            entry.studentId
                        );

                    const videos = [
                        ...entry.videos.values()
                    ].sort(
                        (first, second) =>
                            second.watchSeconds -
                            first.watchSeconds
                    );

                    return {
                        studentId:
                            entry.studentId,

                        //a student deleted after watching still shows
                        //up, so their watch time is not silently lost
                        name:
                            student?.name ||
                            'Deleted student',

                        email:
                            student?.email || '',

                        classroom:
                            student?.classroom || '',

                        totalWatchSeconds:
                            entry.totalWatchSeconds,

                        totalXpAwarded:
                            entry.totalXpAwarded,

                        videosWatched:
                            videos.length,

                        interactions:
                            entry.interactions,

                        lastWatchedAt:
                            entry.lastWatchedAt,

                        videos
                    };
                })
                .sort(
                    (first, second) =>
                        second.totalWatchSeconds -
                        first.totalWatchSeconds
                );

            const summary = {
                totalStudents: students.length,

                totalWatchSeconds:
                    students.reduce(
                        (total, student) =>
                            total +
                            student.totalWatchSeconds,
                        0
                    ),

                totalVideos:
                    students.reduce(
                        (total, student) =>
                            total +
                            student.videosWatched,
                        0
                    ),

                totalInteractions:
                    students.reduce(
                        (total, student) =>
                            total +
                            student.interactions,
                        0
                    )
            };

            return res.status(200).json({
                message:
                    'Video insights loaded',

                summary,

                students
            });

        } catch (error) {
            console.error(
                'Video insights error:',
                error
            );

            return res.status(500).json({
                message:
                    'Unable to load video insights'
            });
        }
    };