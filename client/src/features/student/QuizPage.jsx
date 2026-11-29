import {
    useCallback,
    useEffect,
    useRef,
    useState
} from "react";

import {
    useNavigate,
    useSearchParams
} from "react-router-dom";

import {
    motion,
    MotionConfig
} from "framer-motion";

import {
    ArrowLeft,
    ArrowUpRight,
    ClipboardList,
    FileText,
    Flame,
    Sparkles,
    Trophy,
    Zap
} from "lucide-react";

import Quiz from "../notes/Quiz";

import {
    getNotes
} from "../notes/notesAPI";

import fixMojibake from "../../shared/text/fixMojibake";

import {
    getQuizAttempts
} from "../quizzes/quizzesAPI";

import {
    blurRise,
    noteSpring,
    staggerContainer,
    useCountUp,
    useTactile
} from "../../shared/motion/variants";

import {
    SkeletonCard,
    SkeletonHero
} from "../../shared/motion/Skeletons";

//How many consecutive the streak can read before it is called "hot".
//Cosmetic only -- the number itself is computed from real submissions.
const HOT_STREAK = 3;

//how many consecutive days of submitted quizzes the streak is worth.
//A streak is calendar days, local time, counting back from today (or
//from yesterday when today has no submission yet).
function streakFromAttempts(attempts) {
    const days = new Set(
        attempts
            .filter(attempt => attempt.submittedAt)
            .map(attempt => {
                const date = new Date(
                    attempt.submittedAt
                );

                return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
            })
    );

    if (days.size === 0) {
        return 0;
    }

    const now = new Date();

    const keyOf = date =>
        `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

    //today counts; when nothing was submitted today the streak may
    //still be alive from yesterday
    let cursor = new Date(now);

    if (!days.has(keyOf(cursor))) {
        cursor = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() - 1
        );
    }

    let streak = 0;

    while (days.has(keyOf(cursor))) {
        streak += 1;

        cursor = new Date(
            cursor.getFullYear(),
            cursor.getMonth(),
            cursor.getDate() - 1
        );
    }

    return streak;
}

//Route page for /quizzes.
//
//A quiz is written by the AI from the text of one of the student's own
//notes, and the server grades the answers, so this page picks the note
//and shows the results that came back. The note list is the same one the
//Study Notes page shows, which is why there is no separate source of
//truth for quizzes.
function QuizPage() {
    const navigate = useNavigate();

    //a history row deep-links one graded attempt; the page then keeps the
    //full result list so that attempt is on screen, and scrolls to it
    const [searchParams] = useSearchParams();

    const focusedAttemptId =
        searchParams.get("attempt") || "";

    const [notes, setNotes] = useState([]);
    const [attempts, setAttempts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    //the note whose quiz is open, if any
    const [activeNote, setActiveNote] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const [noteList, attemptList] =
                await Promise.all([
                    getNotes(),
                    getQuizAttempts()
                ]);

            setNotes(noteList);
            setAttempts(attemptList);

        } catch (err) {
            setError(
                err.message ||
                    "Unable to load your quizzes"
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        //defer the initial load so the effect body performs no
        //synchronous state updates (load calls setLoading)
        const timeoutId = setTimeout(() => {
            load();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [load]);

    //the best graded attempt per note, for the badge on each card.
    //Compared by proportion, because two quizzes from the same note can
    //come back with a different number of questions.
    const bestResults = attempts.reduce(
        (best, attempt) => {
            if (!attempt.noteId) {
                return best;
            }

            const ratio =
                attempt.total > 0
                    ? attempt.correct / attempt.total
                    : 0;

            const current = best[attempt.noteId];

            if (!current || ratio > current.ratio) {
                best[attempt.noteId] = {
                    correct: attempt.correct,
                    total: attempt.total,
                    ratio
                };
            }

            return best;
        },
        {}
    );

    //leaving a quiz reloads the history, so a new result shows up
    const handleBack = () => {
        setActiveNote(null);
        load();
    };

    //the streak the header celebrates: real submissions, consecutive days
    const streak = streakFromAttempts(attempts);

    //the streak counts up when it grows, and it is only "live" while the
    //history is loaded (useCountUp animates only on change)
    const animatedStreak = useCountUp(
        streak,
        !loading
    );

    //the open quiz. The key resets the generated questions and the
    //chosen answers when a different note is picked.
    if (activeNote) {
        return (
            <MotionConfig reducedMotion="user">
                <div className="stu-page">

                    <motion.button
                        type="button"
                        onClick={handleBack}
                        whileHover={{ x: -2 }}
                        whileTap={{ scale: 0.97 }}
                        transition={noteSpring}
                        className="stu-btn-back focus-visible:focus-ring"
                    >
                        <ArrowLeft size={16} />
                        Back to quizzes
                    </motion.button>

                    <motion.div
                        variants={blurRise()}
                        initial="hidden"
                        animate="show"
                        className="mv-hero min-h-0"
                    >
                        <span
                            className="mv-hero-orb"
                            aria-hidden="true"
                        />

                        <div className="flex items-center gap-4">
                            <div className="mv-hero-spark">
                                <Sparkles size={20} />
                            </div>

                            <div className="min-w-0">
                                <h1 className="mv-hero-title truncate">
                                    {activeNote.title}
                                </h1>
                            </div>
                        </div>
                    </motion.div>

                    <motion.div
                        variants={blurRise(0.05)}
                        initial="hidden"
                        animate="show"
                    >
                        <Quiz
                            key={activeNote._id}
                            noteId={activeNote._id}
                            autoGenerate
                        />
                    </motion.div>

                </div>
            </MotionConfig>
        );
    }

    return (
        <MotionConfig reducedMotion="user">
            <div className="stu-page">

                <motion.div
                    variants={staggerContainer()}
                    initial="hidden"
                    animate="show"
                >

                    {/* ---- hero ------------------------------------------------ */}
                    <motion.div variants={blurRise(0)}>
                        <div className="mv-hero">

                            <span
                                className="mv-hero-orb"
                                aria-hidden="true"
                            />

                            <div>
                                <h1 className="mv-hero-title">
                                    Quizzes
                                </h1>

                                <p className="mv-hero-subtitle">
                                    Pick one of your notes
                                    and the AI will write a
                                    quiz from it.
                                </p>
                            </div>

                            {/* the streak insight, in the "revenue up
                                36%" position of the reference design.
                                A streak of zero stays quiet rather than
                                celebrating nothing. */}
                            <div className="mv-hero-insight">
                                <div className="min-w-0">
                                    <p className="truncate text-lg font-bold leading-snug">
                                        {streak >= HOT_STREAK
                                            ? `${animatedStreak}-day streak — you're on fire!`
                                            : streak > 0
                                                ? `${animatedStreak} day${animatedStreak === 1 ? "" : "s"} streak. Keep it up!`
                                                : "Answer a quiz today to start a streak"}
                                    </p>
                                </div>

                                {streak > 0 && (
                                    <span className="mv-hero-spark">
                                        <Flame size={20} />
                                    </span>
                                )}
                            </div>

                        </div>
                    </motion.div>

                    {/* ---- error ------------------------------------------------ */}
                    {error && (
                        <motion.div
                            variants={blurRise(0.05)}
                            className="stu-alert-error"
                        >
                            {error}
                        </motion.div>
                    )}

                    {/* ---- skeleton: shaped like what is coming -------------------- */}
                    {loading && (
                        <>
                            <SkeletonHero />

                            <div className="stu-quiz-grid">
                                {[1, 2, 3].map(index => (
                                    <SkeletonCard
                                        key={index}
                                    />
                                ))}
                            </div>
                        </>
                    )}

                    {/* ---- empty --------------------------------------------------- */}
                    {!loading && notes.length === 0 && (
                        <motion.div
                            variants={blurRise()}
                            className="stu-empty"
                        >
                            <ClipboardList
                                size={46}
                                className="stu-empty-icon"
                            />

                            <p className="stu-empty-text">
                                No quizzes yet. Upload a
                                study note and the AI will
                                build a quiz from it.
                            </p>

                            <motion.button
                                type="button"
                                onClick={() =>
                                    navigate("/notes")
                                }
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.97 }}
                                transition={noteSpring}
                                className="mv-btn mt-5"
                            >
                                <FileText size={16} />
                                Go to Study Notes
                            </motion.button>
                        </motion.div>
                    )}

                    {/* ---- quiz cards, staggered in -------------------------------- */}
                    {!loading && notes.length > 0 && (
                        <motion.div
                            className="stu-quiz-grid"
                            variants={staggerContainer()}
                        >
                            {notes.map(note => (
                                <QuizNoteCard
                                    key={note._id}
                                    note={note}
                                    best={
                                        bestResults[
                                            note._id
                                        ]
                                    }
                                    onStart={() =>
                                        setActiveNote(
                                            note
                                        )
                                    }
                                />
                            ))}
                        </motion.div>
                    )}

                    {/* ---- recent results ------------------------------------------ */}
                    {!loading &&
                        attempts.length > 0 && (
                            <motion.div
                                variants={blurRise(
                                    0.1
                                )}
                                className="stu-list-card"
                            >
                                <div className="stu-list-head">
                                    <div className="mv-icon-tile">
                                        <Trophy
                                            size={18}
                                        />
                                    </div>

                                    <h2 className="stu-card-title">
                                        Recent results
                                    </h2>
                                </div>

                                <ul className="stu-list">
                                    {(focusedAttemptId
                                        ? attempts
                                        : attempts.slice(0, 6)
                                    ).map(attempt => (
                                        <AttemptRow
                                            key={attempt._id}
                                            attempt={attempt}
                                            focused={
                                                attempt._id ===
                                                focusedAttemptId
                                            }
                                        />
                                    ))}
                                </ul>
                            </motion.div>
                        )}

                </motion.div>

            </div>
        </MotionConfig>
    );
}

//one quiz card: a glass tile that lifts on hover, presses down on tap,
//and morphs its icon badge through the shared Jitter family
function QuizNoteCard({
    note,
    best,
    onStart
}) {
    const tactile = useTactile();

    return (
        <motion.div
            variants={blurRise()}
            {...tactile}
            onClick={onStart}
            className="stu-quiz-card cursor-pointer"
        >
            <div className="flex items-center justify-between">
                <div className="mv-icon-tile">
                    <ClipboardList size={22} />
                </div>

                {best && (
                    <span
                        className={
                            `mv-pill ${best.ratio >= 0.8 ? "mv-pill-green" : "mv-pill-slate"}`
                        }
                    >
                        {best.correct} / {best.total}
                    </span>
                )}
            </div>

            <h2 className="stu-unit-title mt-3">
                {fixMojibake(note.title)}
            </h2>

            <p className="stu-preview">
                {fixMojibake(note.preview)}
            </p>

            <p className="stu-hint mt-3">
                {note.characters} characters
            </p>

            <div className="stu-card-action">
                {/* the arrow springs open as the card is hovered, the
                    notes rows' same slide-in */}
                <span className="mv-btn-soft group w-full justify-center">
                    Start Quiz
                    <ArrowUpRight
                        size={14}
                        className="transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    />
                </span>
            </div>
        </motion.div>
    );
}

//one graded attempt, in the reference list's icon-row style
function AttemptRow({ attempt, focused = false }) {
    const ratio =
        attempt.total > 0
            ? attempt.correct / attempt.total
            : 0;

    const rowRef = useRef(null);

    //when the page was opened from a history row, bring that result into
    //view once instead of leaving it below the fold
    useEffect(() => {
        if (!focused) {
            return;
        }

        const frame = requestAnimationFrame(() => {
            rowRef.current?.scrollIntoView({
                block: "center",
                behavior: "smooth"
            });
        });

        return () => cancelAnimationFrame(frame);
    }, [focused]);

    return (
        <motion.li
            ref={rowRef}
            variants={blurRise()}
            className={`stu-list-item group ${
                focused ? "stu-list-item-focus" : ""
            }`}
        >
            <div className="mv-icon-tile">
                <ClipboardList size={18} />
            </div>

            <div className="min-w-0">
                <p className="stu-list-title truncate">
                    {fixMojibake(
                        attempt.noteTitle ||
                            attempt.materialTitle ||
                            "Quiz result"
                    )}
                </p>

                <p className="stu-hint mt-1">
                    {attempt.submittedAt
                        ? new Date(
                              attempt.submittedAt
                          ).toLocaleDateString(
                              undefined,
                              {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric"
                              }
                          )
                        : ""}
                </p>
            </div>

            {/* XP chips slide in a touch as the row is hovered, the
                notes-page arrows' gesture at list scale */}
            <div className="ml-auto flex shrink-0 items-center gap-2 transition-transform duration-200 group-hover:-translate-x-0.5">
                {attempt.xpAwarded > 0 && (
                    <span className="mv-pill mv-pill-blue">
                        <Zap size={12} />
                        +{attempt.xpAwarded} XP
                    </span>
                )}

                <span
                    className={
                        `mv-pill ${ratio >= 0.8 ? "mv-pill-green" : "mv-pill-slate"}`
                    }
                >
                    {attempt.correct} /{" "}
                    {attempt.total}
                </span>
            </div>
        </motion.li>
    );
}

export default QuizPage;
