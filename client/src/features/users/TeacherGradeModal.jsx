// Grade one student with AI paper reading beside the mark.
//
// The workflow: choose subject, choose term (whose outline the test belongs to),
// then attach photos of the marked paper. Pages stack in one carousel—saved pages
// from earlier sessions and new ones just picked—so you can page through the
// whole paper before the AI reads a page and suggests a mark.
//
// A photo can be misread, so the suggested mark only fills the score field.
// It never saves itself, and you can always type a mark and skip the photo.

import {
    useEffect,
    useMemo,
    useRef,
    useState
} from "react";

import {
    AlertCircle,
    BookOpen,
    Check,
    ChevronLeft,
    ChevronRight,
    ImagePlus,
    Loader2,
    Sparkles,
    Trash2,
    X
} from "lucide-react";

import {
    analyzeGradePaper,
    getGradePapers,
    removeGradePaper,
    updateGrades,
    uploadGradePaper
} from "./userAPI";

import {
    termsFor
} from "../../shared/grades/grades";

// Server's ceiling: a term holds a few pages (front and back, or a retake),
// not an unbounded pile.
const MAX_PAGES = 10;

// How each grading method was calculated.
const METHOD_TEXT = {
    "printed-points":
        "The total is the sum of the points printed beside each question.",
    "printed-total":
        "The paper prints an overall total; it is shared equally between its questions.",
    "equal-split":
        "No points were printed, so every question is worth one point."
};

// How clearly the AI could read the photo.
const CONFIDENCE_TEXT = {
    high: "Clear page",
    medium: "Partly legible",
    low: "Hard to read"
};

const CONFIDENCE_CLASSES = {
    high: "grd-chip-high",
    medium: "grd-chip-medium",
    low: "grd-chip-low"
};

const TERM_KEYS = ["term1", "term2"];

const TERM_FALLBACK = {
    term1: "Term 1",
    term2: "Term 2"
};

// Helper: return the current marks for a subject/term pair.
function markFor(student, subject, term) {
    const value = termsFor(student, subject)[term];
    return value === null || value === undefined ? "" : String(value);
}

// Helper: release object URLs for pending file previews.
function releasePending(createdUrlsRef, setPending, setIndex, setAnalysis) {
    createdUrlsRef.current.forEach((url) => {
        URL.revokeObjectURL(url);
    });
    createdUrlsRef.current = [];
    setPending([]);
    setIndex(0);
    setAnalysis(null);
}

// Subject selection step.
function SubjectStep({ courses, subject, onChange }) {
    return (
        <section className="grd-block" aria-labelledby="subject-step-heading">
            <div className="grd-block-head">
                <span className="grd-step" aria-hidden="true">1</span>
                <div>
                    <h3 id="subject-step-heading" className="grd-label">Subject</h3>
                    <p className="grd-hint">Pick the course this paper was written for.</p>
                </div>
            </div>

            <label htmlFor="grade-subject-select" className="sr-only">Course</label>
            <select
                id="grade-subject-select"
                value={subject}
                onChange={onChange}
                aria-label="Course"
                className="grd-input w-full"
            >
                {courses.map((entry) => (
                    <option key={entry.id} value={entry.name}>
                        {entry.name}
                    </option>
                ))}
            </select>
        </section>
    );
}

// Term selection and mark input step.
function TermStep({ termOptions, term, marks, onTermChange, score, onScoreChange }) {
    const termLabel = termOptions.find((o) => o.key === term)?.label || TERM_FALLBACK[term];
    const otherTerm = term === "term1" ? "term2" : "term1";

    return (
        <section className="grd-block" aria-labelledby="term-step-heading">
            <div className="grd-block-head">
                <span className="grd-step" aria-hidden="true">2</span>
                <div>
                    <h3 id="term-step-heading" className="grd-label">Term and mark</h3>
                    <p className="grd-hint">The term's outline is the one this test covers.</p>
                </div>
            </div>

            <div className="grd-term-grid">
                <div className="grd-terms" role="radiogroup" aria-label="Select term">
                    {termOptions.map((option) => (
                        <button
                            key={option.key}
                            type="button"
                            onClick={() => onTermChange(option.key)}
                            aria-pressed={term === option.key}
                            className={`grd-term ${term === option.key ? "grd-term-active" : ""}`}
                            role="radio"
                        >
                            <span className="grd-term-name">{option.label}</span>
                            <span className="grd-term-desc">
                                {option.description || "No outline written for this term yet."}
                            </span>
                        </button>
                    ))}
                </div>

                <label className="grd-mark-label">
                    <span className="grd-label">Mark / 100</span>
                    <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={score}
                        onChange={(e) => onScoreChange(e.target.value)}
                        aria-label="Mark out of 100"
                        placeholder="Not graded"
                        className="grd-input w-full"
                    />
                    <span className="grd-hint mt-2 block">
                        Term 1: {marks.term1 ?? "—"} · Term 2: {marks.term2 ?? "—"}
                    </span>
                </label>
            </div>
        </section>
    );
}

// Paper carousel step.
function PaperStep({
    pages,
    pageIndex,
    current,
    loadingPages,
    termLabel,
    MAX_PAGES,
    onAttach,
    onRemove,
    onPrev,
    onNext,
    onDotClick,
    onReadPaper,
    analyzing,
    analysis,
    analysisError,
    fileInputRef,
    onUseScore
}) {
    const [imgLoading, setImgLoading] = useState(false);
    const [imgError, setImgError] = useState(false);

    if (loadingPages) {
        return (
            <div className="grd-empty" role="status" aria-live="polite">
                <div className="grd-skeleton h-6 w-48 mx-auto mb-4 rounded" />
                <p className="grd-loading-text">Loading the attached pages...</p>
            </div>
        );
    }

    if (pages.length === 0) {
        return (
            <div className="grd-empty">
                <ImagePlus size={48} className="grd-empty-icon mb-3" />
                <p className="grd-empty-title">No page attached yet</p>
                <p className="grd-empty-desc">
                    Photograph the marked test, then let the assistant read it.
                </p>
            </div>
        );
    }

    const handleImageLoad = () => setImgLoading(false);
    const handleImageError = () => {
        setImgError(true);
        setImgLoading(false);
    };

    return (
        <>
            <div className="grd-paper-stage" role="region" aria-label="Paper carousel">
                <button
                    type="button"
                    onClick={onPrev}
                    disabled={pageIndex === 0}
                    aria-label="Previous page"
                    className="grd-paper-nav"
                >
                    <ChevronLeft size={20} />
                </button>

                <div className="grd-paper-frame">
                    {imgLoading && (
                        <div className="absolute inset-0 flex items-center justify-center grd-skeleton" aria-hidden="true" />
                    )}
                    {!imgError ? (
                        <img
                            src={current.src}
                            alt={`Marked paper page ${pageIndex + 1}`}
                            className={`grd-paper-img ${imgLoading ? "loading" : ""}`}
                            onLoad={handleImageLoad}
                            onError={handleImageError}
                        />
                    ) : (
                        <div className="flex h-full items-center justify-center p-6 text-center">
                            <div className="grd-empty">
                                <AlertCircle size={48} className="grd-empty-icon mb-3 text-[var(--danger)]" />
                                <p className="grd-empty-title">Unable to load image</p>
                                <p className="grd-empty-desc">The page image could not be displayed.</p>
                            </div>
                        </div>
                    )}

                    <span className={`grd-paper-badge ${current.saved ? "grd-paper-badge-saved" : "grd-paper-badge-new"}`}>
                        {current.saved ? "Saved" : "New"}
                    </span>

                    <button
                        type="button"
                        onClick={onRemove}
                        aria-label="Remove this page"
                        className="grd-paper-remove"
                    >
                        <Trash2 size={14} />
                    </button>
                </div>

                <button
                    type="button"
                    onClick={onNext}
                    disabled={pageIndex >= pages.length - 1}
                    aria-label="Next page"
                    className="grd-paper-nav"
                >
                    <ChevronRight size={20} />
                </button>
            </div>

            {pages.length > 1 && (
                <div className="grd-paper-dots" role="tablist" aria-label="Page navigation">
                    {pages.map((page, position) => (
                        <button
                            key={page.key}
                            type="button"
                            onClick={() => onDotClick(position)}
                            aria-label={`Show page ${position + 1}`}
                            aria-selected={position === pageIndex}
                            role="tab"
                            className={`grd-paper-dot ${position === pageIndex ? "grd-paper-dot-active" : ""}`}
                        />
                    ))}
                </div>
            )}

            <div className="grd-paper-foot">
                <div className="flex items-center gap-4">
                    <span className="grd-page-counter">
                        Page {pageIndex + 1} of {pages.length}
                    </span>
                    {current && !current.saved && (
                        <span className="grd-chip grd-paper-badge-new">Not saved</span>
                    )}
                </div>

                <button
                    type="button"
                    onClick={onReadPaper}
                    disabled={analyzing || !current?.file}
                    title={current?.saved ? "Attach a new photo to read it with the assistant" : undefined}
                    className="grd-read-ai-btn"
                    aria-busy={analyzing}
                >
                    {analyzing ? (
                        <Loader2 size={16} className="animate-spin" />
                    ) : (
                        <Sparkles size={16} />
                    )}
                    {analyzing ? "Reading the paper..." : "Read with AI"}
                </button>
            </div>

            {analysis && (
                <AnalysisPanel analysis={analysis} onUseScore={onUseScore} />
            )}

            {analysisError && (
                <div className="grd-alert grd-alert-error" role="alert">
                    <AlertCircle size={15} className="mt-0.5 shrink-0" />
                    {analysisError}
                </div>
            )}
        </>
    );
}

// AI analysis result panel.
function AnalysisPanel({ analysis, onUseScore }) {
    return (
        <div className="grd-analysis" role="region" aria-label="AI analysis results">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-h)]">
                        Suggested mark
                    </p>
                    <p className="grd-ai-score mt-1">
                        {analysis.score === null ? "—" : analysis.score}
                        <span className="ml-2 text-base font-medium text-[var(--text-soft)]">/ 100</span>
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-soft)]">
                        {analysis.earnedPoints} of {analysis.totalPoints} points ·{" "}
                        {analysis.totalQuestions} question{analysis.totalQuestions === 1 ? "" : "s"}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <span className={`grd-chip ${CONFIDENCE_CLASSES[analysis.confidence] || ""}`}>
                        {CONFIDENCE_TEXT[analysis.confidence]}
                    </span>

                    {analysis.score !== null && (
                        <button
                            type="button"
                            onClick={() => onUseScore(analysis.score)}
                            className="grd-use-score-btn"
                        >
                            <Check size={13} />
                            Use {analysis.score}
                        </button>
                    )}
                </div>
            </div>

            <p className="mt-3 text-xs text-[var(--text-soft)]">
                {METHOD_TEXT[analysis.method] || "Points were read from the paper."}
            </p>

            {analysis.summary && (
                <p className="mt-2 text-sm text-[var(--text)]">{analysis.summary}</p>
            )}

            <div className="mt-4 space-y-2" role="list" aria-label="Question breakdown">
                {analysis.questions.map((question) => (
                    <div
                        key={`${question.number}-${question.prompt}`}
                        className="grd-question"
                        role="listitem"
                    >
                        <span className="grd-question-number">Q{question.number}</span>
                        <div className="grd-question-content">
                            <p className="grd-question-prompt">
                                {question.prompt || "Question"}
                            </p>
                            {question.feedback && (
                                <p className="grd-question-feedback">
                                    {question.feedback}
                                </p>
                            )}
                        </div>
                        <span className="grd-question-score">
                            {question.awarded === null ? "—" : question.awarded} / {question.points}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}

// Progress step indicator
function GradingProgress({ currentStep }) {
    const steps = [
        { id: 1, label: "Subject" },
        { id: 2, label: "Term & Mark" },
        { id: 3, label: "Paper" }
    ];

    return (
        <div className="grd-progress" role="progressbar" aria-valuenow={currentStep} aria-valuemin={1} aria-valuemax={3} aria-label="Grading progress">
            {steps.map((step) => (
                <div
                    key={step.id}
                    className={`grd-progress-step ${
                        step.id < currentStep ? "grd-progress-step-complete" : ""
                    } ${step.id === currentStep ? "grd-progress-step-active" : ""}`}
                >
                    <div className="grd-progress-circle" aria-hidden="true">
                        {step.id < currentStep ? (
                            <Check size={12} />
                        ) : (
                            step.id
                        )}
                    </div>
                    <span className="grd-progress-label">{step.label}</span>
                </div>
            ))}
        </div>
    );
}

function TeacherGradeModal({ student, courses = [], onClose, onSaved }) {
    // Student's own course first—the one they were approved into is the one
    // the teacher usually wants.
    const initialSubject = student.courses?.[0]?.name || courses[0]?.name || "";

    const [subject, setSubject] = useState(initialSubject);
    const [term, setTerm] = useState("term1");
    const [score, setScore] = useState(() => markFor(student, initialSubject, "term1"));

    // Pages already attached to this subject and term, read from the server.
    const [savedPages, setSavedPages] = useState([]);

    // Photos picked in this window, not attached until the mark is saved.
    const [pending, setPending] = useState([]);

    // Which page the carousel is showing: saved pages first, then new ones
    // in the order they were picked.
    const [index, setIndex] = useState(0);

    const [loadingPages, setLoadingPages] = useState(true);
    const [analysis, setAnalysis] = useState(null);
    const [analyzing, setAnalyzing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const fileInput = useRef(null);

    // Live object URLs of picked photos, released when a page is removed,
    // when subject/term changes, and when the window closes.
    const createdUrls = useRef([]);

    // Current marks travel with the save as well as the edited term: the
    // server writes both terms for the subject, so sending only one would
    // clear the other.
    const marks = useMemo(() => termsFor(student, subject), [student, subject]);

    // The course supplies the term outlines; the first course stands in
    // while the chosen name has not arrived in the list yet.
    const course = courses.find((entry) => entry.name === subject) || courses[0] || null;

    const termOptions = TERM_KEYS.map((key) => {
        const fromCourse = course?.terms?.find((entry) => entry.key === key);
        return {
            key,
            label: fromCourse?.label || TERM_FALLBACK[key],
            description: fromCourse?.description || ""
        };
    });

    const termLabel = termOptions.find((option) => option.key === term)?.label || TERM_FALLBACK[term];

    // The carousel's one list: what is already attached, then what is new.
    const pages = useMemo(
        () => [
            ...savedPages.map((paper) => ({
                key: paper.id,
                src: paper.image,
                saved: true
            })),
            ...pending.map((item) => ({
                key: item.key,
                src: item.preview,
                saved: false,
                file: item.file
            }))
        ],
        [savedPages, pending]
    );

    // A removal can leave the index past the end, so the drawn page is
    // clamped rather than the state being reset in an effect.
    const pageIndex = pages.length === 0 ? 0 : Math.min(index, pages.length - 1);
    const current = pages[pageIndex] || null;

    // Determine current step for progress indicator
    const currentStep = useMemo(() => {
        if (!subject) return 1;
        if (!term || score === "") return 2;
        return 3;
    }, [subject, term, score]);

    // The attached pages belong to one subject and term, so switching either
    // reads the fresh set.
    useEffect(() => {
        let cancelled = false;

        const timeoutId = setTimeout(async () => {
            if (cancelled) return;

            setLoadingPages(true);

            try {
                const papers = await getGradePapers(student.id);
                if (cancelled) return;

                setSavedPages(
                    (papers || []).filter(
                        (paper) => paper.subject === subject && paper.term === term
                    )
                );
                setIndex(0);
            } catch (err) {
                if (!cancelled) {
                    setSavedPages([]);
                    setError(err.message || "Unable to load the attached papers");
                }
            } finally {
                if (!cancelled) setLoadingPages(false);
            }
        }, 0);

        return () => {
            cancelled = true;
            clearTimeout(timeoutId);
        };
    }, [student.id, subject, term]);

    // Release the picked pages' URLs when the window unmounts.
    useEffect(
        () => () => {
            createdUrls.current.forEach((url) => {
                URL.revokeObjectURL(url);
            });
            createdUrls.current = [];
        },
        []
    );

    // Drop the picked photos: a page picked for Term 1 must not be attached
    // to Term 2 just because the term changed afterwards.
    const handleSubjectChange = (event) => {
        const next = event.target.value;
        setSubject(next);
        setScore(markFor(student, next, term));
        releasePending(createdUrls, setPending, setIndex, setAnalysis);
        setError("");
    };

    const handleTermChange = (next) => {
        setTerm(next);
        setScore(markFor(student, subject, next));
        releasePending(createdUrls, setPending, setIndex, setAnalysis);
        setError("");
    };

    const chooseFiles = (event) => {
        const selected = Array.from(event.target.files || []);

        // The same file can be picked again later, so clear the input now.
        event.target.value = "";

        if (selected.length === 0) return;

        const room = Math.max(0, MAX_PAGES - savedPages.length - pending.length);

        if (room === 0) {
            setError(`A term holds up to ${MAX_PAGES} pages. Remove one before attaching another.`);
            return;
        }

        const accepted = selected.slice(0, room);

        const added = accepted.map((file, position) => {
            const url = URL.createObjectURL(file);
            createdUrls.current.push(url);
            return {
                key: `${file.name}-${file.size}-${Date.now()}-${position}`,
                file,
                preview: url
            };
        });

        setPending((currentPages) => [...currentPages, ...added]);

        // Bring the first new page into view.
        setIndex(savedPages.length + pending.length);
        setAnalysis(null);

        setError(selected.length > room ? `Only ${room} more page(s) fit in this term.` : "");
    };

    const removePage = async () => {
        if (!current) return;

        if (current.saved) {
            if (!window.confirm("Remove this saved paper from the student's record?")) {
                return;
            }

            try {
                await removeGradePaper(student.id, current.key);
                setSavedPages((pagesNow) =>
                    pagesNow.filter((paper) => paper.id !== current.key)
                );
                setIndex((value) => Math.max(0, value - 1));
            } catch (err) {
                setError(err.message || "Unable to remove that page");
            }
            return;
        }

        const target = pending.find((item) => item.key === current.key);
        if (target) URL.revokeObjectURL(target.preview);

        setPending((pagesNow) => pagesNow.filter((item) => item.key !== current.key));
        setIndex((value) => Math.max(0, value - 1));
        setAnalysis(null);
    };

    const readPaper = async () => {
        if (!current?.file) {
            setError("Attach a photo of the paper first.");
            return;
        }

        setAnalyzing(true);
        setError("");

        try {
            const result = await analyzeGradePaper(student.id, { subject, term, file: current.file });

            setAnalysis(result.analysis);

            if (result.analysis?.score !== null && result.analysis?.score !== undefined) {
                setScore(String(result.analysis.score));
            }
        } catch (err) {
            setError(err.message || "The AI could not read that paper");
        } finally {
            setAnalyzing(false);
        }
    };

    const handleUseScore = (aiScore) => {
        setScore(String(aiScore));
        setAnalysis(null);
    };

    const save = async (event) => {
        event.preventDefault();

        if (!subject) {
            setError("Choose the course this mark belongs to.");
            return;
        }

        const value = Number(score);

        if (String(score).trim() === "" || Number.isNaN(value) || value < 0 || value > 100) {
            setError("Enter a mark between 0 and 100.");
            return;
        }

        setSaving(true);
        setError("");

        try {
            // Each picked page is attached to the term it marks. A term that
            // already holds its maximum number of papers refuses here, before
            // the mark is written. A page leaves the pending set as soon as it
            // lands, so a retry after a later failure cannot attach it twice.
            for (const item of pending) {
                await uploadGradePaper(student.id, { subject, term, file: item.file });

                URL.revokeObjectURL(item.preview);
                createdUrls.current = createdUrls.current.filter((url) => url !== item.preview);

                setPending((pagesNow) => pagesNow.filter((entry) => entry.key !== item.key));
            }

            const otherTerm = term === "term1" ? "term2" : "term1";

            await updateGrades(student.id, {
                [subject]: {
                    [term]: value,
                    [otherTerm]: marks[otherTerm]
                }
            });

            onSaved();
        } catch (err) {
            setError(err.message || "Unable to save that mark");
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="grd-overlay">
            <div
                role="dialog"
                aria-modal="true"
                aria-label={`Grade ${student.name}`}
                className="grd-modal"
            >
                <form onSubmit={save} className="grd-form">
                    <div className="grd-modal-head">
                        <div className="min-w-0">
                            <p className="grd-kicker">Grading</p>
                            <h2 className="grd-modal-title mt-1 truncate">
                                {student.name}
                            </h2>
                            <p className="grd-modal-subtitle">
                                Grade {student.classroom || "—"} · {student.email}
                            </p>
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close"
                            className="grd-modal-close"
                        >
                            <X size={22} />
                        </button>
                    </div>

                    <div className="grd-modal-body">
                        {courses.length === 0 ? (
                            <div className="grd-alert grd-alert-info" role="alert">
                                <BookOpen size={16} className="shrink-0 mt-0.5" />
                                <div>
                                    <p className="font-medium">No courses available</p>
                                    <p className="text-sm mt-0.5">Post a course before grading: a mark belongs to one of the courses you teach.</p>
                                </div>
                            </div>
                        ) : (
                            <>
                                <GradingProgress currentStep={currentStep} />
                                <div className="grd-steps">
                                    <SubjectStep
                                        courses={courses}
                                        subject={subject}
                                        onChange={handleSubjectChange}
                                    />

                                    <TermStep
                                        termOptions={termOptions}
                                        term={term}
                                        marks={marks}
                                        onTermChange={handleTermChange}
                                        score={score}
                                        onScoreChange={setScore}
                                    />

                                    <section className="grd-block" aria-labelledby="paper-step-heading">
                                        <div className="grd-block-head">
                                            <span className="grd-step" aria-hidden="true">3</span>
                                            <div>
                                                <h3 id="paper-step-heading" className="grd-label">Marked paper</h3>
                                                <p className="grd-hint">
                                                    Attach the photos of the test. The assistant reads the questions and
                                                    the points printed on them, then suggests a mark you can edit.
                                                </p>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-3 mb-4">
                                            <input
                                                ref={fileInput}
                                                id="grade-paper-files"
                                                type="file"
                                                accept="image/*"
                                                multiple
                                                onChange={chooseFiles}
                                                disabled={pages.length >= MAX_PAGES}
                                                className="sr-only"
                                            />

                                            <label
                                                htmlFor="grade-paper-files"
                                                className={`grd-attach-btn ${
                                                    pages.length >= MAX_PAGES ? "pointer-events-none opacity-50" : ""
                                                }`}
                                            >
                                                <ImagePlus size={14} />
                                                Attach files
                                            </label>

                                            <span className="grd-page-info">
                                                {pages.length} of {MAX_PAGES} pages · {termLabel}
                                            </span>
                                        </div>

                                        <PaperStep
                                            pages={pages}
                                            pageIndex={pageIndex}
                                            current={current}
                                            loadingPages={loadingPages}
                                            termLabel={termLabel}
                                            MAX_PAGES={MAX_PAGES}
                                            onAttach={chooseFiles}
                                            onRemove={removePage}
                                            onPrev={() => setIndex(Math.max(0, pageIndex - 1))}
                                            onNext={() => setIndex(Math.min(pages.length - 1, pageIndex + 1))}
                                            onDotClick={setIndex}
                                            onReadPaper={readPaper}
                                            analyzing={analyzing}
                                            analysis={analysis}
                                            fileInputRef={fileInput}
                                            onUseScore={handleUseScore}
                                        />
                                    </section>
                                </div>
                            </>
                        )}
                    </div>

                    <div className="grd-modal-foot">
                        {error && (
                            <div role="alert" className="grd-alert grd-alert-error mb-4 flex items-start gap-2">
                                <AlertCircle size={15} className="mt-0.5 shrink-0" />
                                {error}
                            </div>
                        )}

                        <div className="flex gap-3 w-full">
                            <button
                                type="button"
                                onClick={onClose}
                                className="grd-btn grd-btn-secondary flex-1"
                            >
                                Cancel
                            </button>

                            <button
                                type="submit"
                                disabled={saving || courses.length === 0}
                                className="grd-btn grd-btn-primary flex-1"
                            >
                                {saving ? (
                                    <Loader2 size={16} className="animate-spin" />
                                ) : (
                                    <BookOpen size={16} />
                                )}
                                {saving ? "Saving..." : "Save mark"}
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default TeacherGradeModal;