import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState
} from "react";
import {
    AnimatePresence,
    motion
} from "framer-motion";
import {
    CheckCircle2,
    RefreshCw,
    Sparkles,
    XCircle
} from "lucide-react";
import {
    createMaterialQuizAttempt,
    createQuizAttempt,
    submitQuizAttempt
} from "../quizzes/quizzesAPI";

import {
    addAskedQuestions,
    collectAskedQuestions,
    createEmptyStudySession,
    readStudySession,
    resolveStudySource,
    updateStudySlice,
    writeStudySession
} from "../../shared/storage/studySessionCache";

import {
    shake,
    springPop,
    useCountUp
} from "../../shared/motion/variants";

import {
    SkeletonBlock
} from "../../shared/motion/Skeletons";

//only used before a session exists (an unknown source)
const EMPTY_SLICE = {
    flashcards: [],
    quiz: {
        attempt: null,
        answers: {},
        result: null
    },
    askedQuestions: []
};

//A multiple-choice quiz built from a note.
//
//The generated questions arrive without their answers, and the server
//grades the submission, so neither the score nor the XP it earns can be
//invented in the browser.
//
//A quiz can also be built from a lesson PDF: pass materialId instead of
//noteId and the same component works, because the server grades both the
//same way.
//
//autoGenerate builds the first quiz as soon as a source is chosen; the
//Study Notes tab asks for a click instead.
//
//Animations: while the AI is writing, a shimmer stands where the
//questions will be; answering is quiet; and only the submission reveals
//each option's fate -- the right one pops with a green pulse, a wrong
//pick rocks gently, and the score counts up with an XP badge.
function Quiz({
  noteId,
  materialId,
  autoGenerate = false
}) {
  const label = materialId ? "lesson" : "note";

  const source = useMemo(
    () => resolveStudySource({ materialId, noteId }),
    [materialId, noteId]
  );

  //A tab switch unmounts this component, so the first render restores
  //the attempt, the answers and the grade this browser tab already has.
  const initialSession = useMemo(
    () =>
      source
        ? readStudySession(
            source.sourceType,
            source.sourceId
          )
        : createEmptyStudySession(),
    [source]
  );

  const initialSlice =
    initialSession.slices[
      String(initialSession.activeSlice)
    ] || EMPTY_SLICE;

  const [quiz, setQuiz] = useState(
    initialSlice.quiz.attempt
  );
  const [answers, setAnswers] = useState(
    initialSlice.quiz.answers
  );
  const [result, setResult] = useState(
    initialSlice.quiz.result
  );
  const [activeSlice, setActiveSlice] = useState(
    initialSession.activeSlice
  );
  const [totalSlices, setTotalSlices] = useState(
    initialSession.totalSlices
  );
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleGenerate = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const session = source
        ? readStudySession(
            source.sourceType,
            source.sourceId
          )
        : createEmptyStudySession();

      const currentSlice =
        session.slices[String(session.activeSlice)] ||
        EMPTY_SLICE;

      //New quiz advances to the next slice; the last slice is
      //regenerated with the negative history instead.
      const hasQuiz =
        Boolean(quiz) ||
        Boolean(currentSlice.quiz.attempt);

      const requestedSlice = hasQuiz
        ? Math.min(
            session.activeSlice + 1,
            session.totalSlices - 1
          )
        : session.activeSlice;

      const generated = materialId
        ? await createMaterialQuizAttempt(
            materialId,
            {
              sliceIndex: requestedSlice,
              askedQuestions:
                collectAskedQuestions(session)
            }
          )
        : await createQuizAttempt(noteId, {
            sliceIndex: requestedSlice,
            askedQuestions:
              collectAskedQuestions(session)
          });

      setQuiz(generated.attempt);
      setAnswers({});
      setResult(null);
      setActiveSlice(generated.sliceIndex);
      setTotalSlices(generated.totalSlices);

      if (source) {
        const withSlice = updateStudySlice(
          source.sourceType,
          source.sourceId,
          generated.sliceIndex,
          {
            quiz: {
              attempt: generated.attempt,
              answers: {},
              result: null
            }
          }
        );

        const withAsked = addAskedQuestions(
          source.sourceType,
          source.sourceId,
          generated.sliceIndex,
          (generated.attempt?.questions || []).map(
            (question) => question.question
          )
        );

        const base =
          withAsked || withSlice || session;

        writeStudySession(
          source.sourceType,
          source.sourceId,
          {
            ...base,
            totalSlices: Math.max(
              base.totalSlices,
              generated.totalSlices,
              generated.sliceIndex + 1
            ),
            activeSlice: generated.sliceIndex
          }
        );
      }

    } catch (err) {
      //That slice holds nothing unasked, so move the pointer past it.
      if (err.status === 409 && source) {
        const session = readStudySession(
          source.sourceType,
          source.sourceId
        );

        const nextSlice = Math.min(
          session.activeSlice + 1,
          session.totalSlices - 1
        );

        writeStudySession(
          source.sourceType,
          source.sourceId,
          { ...session, activeSlice: nextSlice }
        );

        setActiveSlice(nextSlice);
      }

      setError(
        err.message || "Unable to generate a quiz"
      );
    } finally {
      setLoading(false);
    }
  }, [noteId, materialId, source, quiz]);

  //StrictMode runs effects twice in development, and each run would cost
  //an AI call and a stored attempt, so the first build happens once.
  const autoGenerated = useRef(false);

  useEffect(() => {
    //A cached attempt was restored above, so only an empty panel spends
    //a generation here.
    if (!autoGenerate || quiz) {
      return;
    }

    //Deferred, like the other loaders in this codebase: handleGenerate
    //sets state synchronously, and an effect body is not the place for
    //that. The ref is set inside the timeout so StrictMode's setup /
    //cleanup / setup pair still spends exactly one generation.
    const timeoutId = setTimeout(() => {
      if (autoGenerated.current) {
        return;
      }

      autoGenerated.current = true;

      handleGenerate();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [autoGenerate, handleGenerate, quiz]);

  const questions = quiz?.questions || [];

  const handleSelect = (questionIndex, option) => {
    //the answers are locked once the server has marked them
    if (result) {
      return;
    }

    const next = {
      ...answers,
      [questionIndex]: option
    };

    setAnswers(next);

    //the in-progress paper survives a tab switch too
    if (source) {
      updateStudySlice(
        source.sourceType,
        source.sourceId,
        activeSlice,
        { quiz: { answers: next } }
      );
    }
  };

  const allAnswered =
    questions.length > 0 &&
    questions.every(
      (_, index) => answers[index] !== undefined
    );

  //how far through the paper the student is. The bar animates to this,
  //so an answer press nudges it forward rather than teleporting it.
  const answeredCount = questions.filter(
    (_, index) => answers[index] !== undefined
  ).length;

  const handleSubmit = async () => {
    setSubmitting(true);
    setError("");

    try {
      const graded = await submitQuizAttempt(
        quiz._id,
        questions.map(
          (_, index) => answers[index] ?? null
        )
      );

      setResult(graded);

      //the marked paper is cached as well, so returning to the tab
      //shows the grade rather than a fresh quiz
      if (source) {
        updateStudySlice(
          source.sourceType,
          source.sourceId,
          activeSlice,
          { quiz: { result: graded } }
        );
      }

    } catch (err) {
      setError(
        err.message || "Unable to submit your answers"
      );
    } finally {
      setSubmitting(false);
    }
  };

  //the celebration only counts while there is a grade: the score counts
  //up, and a fresh XP award pops its badge
  const scoreShown = useCountUp(
    result ? result.correct : 0,
    Boolean(result)
  );

  if (!quiz) {
    return (
      <div className="note-panel-empty">
        {/* the AI is thinking: text-shaped shimmer blocks are what
            replaces the spinner here */}
        {loading && (
          <div className="mx-auto w-full max-w-md space-y-3">
            <SkeletonBlock className="mv-skel-line" />
            <SkeletonBlock className="mv-skel-line-short" />
            <div className="space-y-2">
              <SkeletonBlock className="mv-skel-line" />
              <SkeletonBlock className="mv-skel-line" />
              <SkeletonBlock className="mv-skel-line-short" />
            </div>
          </div>
        )}

        {!loading && (
          <>
            <p className="note-panel-text">
              Test yourself with a multiple-choice quiz
              from this {label}.
            </p>
          </>
        )}

        {error && (
          <p className="note-panel-error">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="mv-btn mt-5"
        >
          {loading
            ? "Building quiz..."
            : "Generate Quiz"}
        </button>
      </div>
    );
  }

  return (
    <motion.div className="space-y-5" layout="position">

      <div className="note-toolbar">
        <p className="note-meta">
          {questions.length} questions
          {totalSlices > 1
            ? ` · Slice ${activeSlice + 1} of ${totalSlices}`
            : ""}
        </p>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={loading}
          className="mv-btn-ghost"
        >
          <RefreshCw size={14} />
          New quiz
        </button>
      </div>

      {/* progress through the paper: the fill's width is animated, so a
          change (submitting, answering, a new quiz) glides rather than
          jumps. Presents as the grade bar once marked. */}
      <motion.div
        className="mv-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={questions.length || 1}
        aria-valuenow={
          result ? (result.total ?? questions.length) : answeredCount
        }
      >
        <motion.div
          className={
            result
              ? "mv-bar-fill"
              : "mv-bar-fill"
          }
          initial={false}
          animate={{
            width: result
              ? `${result.total
                  ? (result.correct /
                      result.total) *
                    100
                  : 0}%`
              : `${questions.length
                  ? (answeredCount /
                      questions.length) *
                    100
                  : 0}%`
          }}
          transition={{
            type: "spring",
            stiffness: 120,
            damping: 20
          }}
        />
      </motion.div>

      {/* the score, once the server has marked it. Enters with a pop and
          counts up rather than appearing at its final value. */}
      <AnimatePresence>
        {result && (
          <motion.div
            initial={{
              opacity: 0,
              y: 12,
              scale: 0.96
            }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1
            }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            className="note-score"
          >
            <p className="note-score-label">
              Your score
            </p>

            <p className="note-score-value">
              {scoreShown} / {result.total}

              {result.xpAwarded > 0 && (
                <motion.span
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{
                    delay: 0.35,
                    type: "spring",
                    stiffness: 500,
                    damping: 15
                  }}
                  className="mv-pill mv-pill-blue ml-3 align-middle"
                >
                  +{result.xpAwarded} XP
                </motion.span>
              )}
            </p>

            <p className="note-score-note">
              {result.xpAwarded > 0
                ? `+${result.xpAwarded} XP earned`
                : `No new XP — you had already earned the most this ${label}'s quiz is worth.`}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <ol className="note-questions">
        {questions.map((question, questionIndex) => {
          const chosen = answers[questionIndex];

          //only present once the server has marked the quiz
          const review =
            result?.results?.[questionIndex];

          return (
            <motion.li
              key={questionIndex}
              layout="position"
              variants={{
                hidden: { opacity: 0, y: 14 },
                show: {
                  opacity: 1,
                  y: 0,
                  transition: { duration: 0.25 }
                }
              }}
              initial="hidden"
              animate="show"
              transition={{ delay: questionIndex * 0.05 }}
              className="note-question"
            >
              <div className="note-question-head">
                <p className="note-question-text">
                  {questionIndex + 1}. {question.question}
                </p>

                {result && (
                  <span
                    className={`note-verdict ${
                      review?.correct
                        ? "note-verdict-correct"
                        : "note-verdict-wrong"
                    }`}
                  >
                    {review?.correct
                      ? "Correct"
                      : review?.given
                        ? "Incorrect"
                        : "Not answered"}
                  </span>
                )}
              </div>

              <div className="note-options">
                {question.options.map((option) => {
                  const isChosen = chosen === option;

                  const isCorrect =
                    review?.correctAnswer === option;

                  let optionClass =
                    "note-option-idle";

                  if (result && isCorrect) {
                    optionClass =
                      "note-option-correct";
                  } else if (
                    result &&
                    isChosen &&
                    !isCorrect
                  ) {
                    optionClass =
                      "note-option-wrong";
                  } else if (isChosen) {
                    optionClass =
                      "note-option-chosen";
                  }

                  return (
                    <motion.button
                      key={option}
                      type="button"
                      onClick={() =>
                        handleSelect(
                          questionIndex,
                          option
                        )
                      }
                      className={`note-option ${optionClass}`}
                      // the reveal: a wrong pick rocks gently, the
                      // right one stays put with a green pulse
                      animate={
                        result && isChosen && !isCorrect
                          ? shake
                          : result && isCorrect
                            ? springPop
                            : {}
                      }
                      initial={false}
                    >
                      <span>{option}</span>

                      {result && isCorrect && (
                        <CheckCircle2
                          size={16}
                          className="shrink-0 text-[var(--moss)]"
                        />
                      )}

                      {result &&
                        isChosen &&
                        !isCorrect && (
                          <XCircle
                            size={16}
                            className="shrink-0 text-[var(--danger)]"
                          />
                        )}
                    </motion.button>
                  );
                })}
              </div>

              {/* Every marked question is explained, right or wrong: the
                  AI's own paragraph when it could be written, and at
                  minimum the marked answer and the pick that led there
                  when it could not. */}
              {result && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="note-explanation"
                >
                  <p className="note-explanation-label">
                    <Sparkles size={12} />
                    {review?.correct
                      ? "Why you were right"
                      : "Why this answer"}
                  </p>

                  {review?.explanation ? (
                    <p>{review.explanation}</p>
                  ) : (
                    <p>
                      {review?.given
                        ? `You chose “${review.given}”. `
                        : "You left this one unanswered. "}
                      The correct answer is “
                      {review?.correctAnswer}”.
                    </p>
                  )}
                </motion.div>
              )}
            </motion.li>
          );
        })}
      </ol>

      {!result && (
        <motion.button
          type="button"
          onClick={handleSubmit}
          disabled={!allAnswered || submitting}
          whileHover={
            allAnswered && !submitting
              ? { scale: 1.02 }
              : undefined
          }
          whileTap={
            allAnswered && !submitting
              ? { scale: 0.97 }
              : undefined
          }
          transition={{ duration: 0.15 }}
          className="note-submit-btn"
        >
          {submitting
            ? "Marking..."
            : allAnswered
              ? "Submit Answers"
              : "Answer every question to submit"}
        </motion.button>
      )}

      {error && (
        <motion.p
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="note-error"
        >
          {error}
        </motion.p>
      )}

    </motion.div>
  );
}

export default Quiz;
