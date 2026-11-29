import {
    useCallback,
    useEffect,
    useMemo,
    useState
} from "react";

import {
    ArrowLeft,
    ArrowRight,
    Paperclip,
    X
} from "lucide-react";

import {
    subjectScore,
    termsFor
} from "../../shared/grades/grades";

import GradePaperViewer
    from "./GradePaperViewer";

//The two terms every subject is graded on, in the order the school records
//them. A term the teacher has not marked reads as "no mark", never as zero.
const TERMS = [
    { key: "term1", label: "Term 1" },
    { key: "term2", label: "Term 2" }
];

//Extract the marked paper pages for one subject and term.
function termPapersFor(papers, subject, term) {
    return papers.filter(
        (paper) =>
            paper.subject === subject &&
            paper.term === term
    );
}

//Format a term's mark for display.
function formatTermMark(value) {
    return typeof value === "number" ? value : "—";
}

//Check if a term has a recorded mark.
function isTermMarked(value) {
    return typeof value === "number";
}

//Left sidebar: the student's course list with the active one highlighted.
function SubjectSidebar({
    student,
    subjects,
    activeSubject,
    onSelect
}) {
    return (
        <aside className="grd-detail-list">
            <p className="grd-detail-list-label">
                Courses
            </p>

            {subjects.map((name) => {
                const cardScore = subjectScore(student, name);
                const active = name === activeSubject;

                return (
                    <button
                        key={name}
                        type="button"
                        onClick={() => onSelect(name)}
                        aria-current={active ? "true" : undefined}
                        className={`grd-mini ${active ? "grd-mini-active" : ""}`}
                    >
                        <span className="grd-mini-name">
                            {name}
                        </span>

                        <span className="grd-mini-score">
                            {typeof cardScore === "number"
                                ? cardScore.toFixed(1)
                                : "Not graded"}
                        </span>
                    </button>
                );
            })}
        </aside>
    );
}

//Header with subject name, navigation arrows, and close button.
function DetailHeader({
    subject,
    subjects,
    index,
    onStep,
    onClose
}) {
    const canNavigate = subjects.length >= 2;

    return (
        <div className="grd-detail-head">
            <div className="min-w-0">
                <span className="grd-subject-pill">
                    {subject}
                </span>

                <p className="grd-detail-sub">
                    Open a term to read the
                    marked paper.
                </p>
            </div>

            <div className="grd-detail-nav">
                <button
                    type="button"
                    onClick={() => onStep(-1)}
                    disabled={!canNavigate}
                    aria-label="Previous course"
                    className="grd-detail-arrow"
                >
                    <ArrowLeft size={16} />
                </button>

                <button
                    type="button"
                    onClick={() => onStep(1)}
                    disabled={!canNavigate}
                    aria-label="Next course"
                    className="grd-detail-arrow"
                >
                    <ArrowRight size={16} />
                </button>

                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close"
                    className="crm-modal-close"
                >
                    <X size={20} />
                </button>
            </div>
        </div>
    );
}

//One term row showing mark, progress bar, and paper status.
function TermRow({
    key,
    label,
    value,
    hasPapers,
    papersCount,
    papersError,
    onOpen
}) {
    const marked = isTermMarked(value);
    const markValue = formatTermMark(value);

    return (
        <button
            key={key}
            type="button"
            disabled={!hasPapers}
            onClick={onOpen}
            aria-label={
                hasPapers
                    ? `Open the ${label} marked paper`
                    : `${label} has no marked paper`
            }
            className={`grd-term ${hasPapers ? "grd-term-open" : ""}`}
        >
            <span className="grd-term-head">
                <span className="grd-term-label">
                    {label}
                </span>

                <span
                    className={`grd-term-value ${
                        marked ? "" : "grd-term-value-empty"
                    }`}
                >
                    {markValue}
                </span>
            </span>

            <span className="grd-term-desc">
                {marked
                    ? `Recorded mark for ${label}, out of 100.`
                    : `No mark recorded for ${label} yet.`}
            </span>

            <span className="grd-term-bar">
                <span
                    className="grd-term-fill"
                    style={{
                        width: `${marked ? value : 0}%`
                    }}
                />
            </span>

            <span
                className={`grd-term-paper ${
                    hasPapers ? "" : "grd-term-paper-empty"
                }`}
            >
                <Paperclip size={13} />

                {hasPapers
                    ? papersCount === 1
                        ? "1 marked page — open it"
                        : `${papersCount} marked pages — open them`
                    : papersError || "No marked paper attached"}
            </span>
        </button>
    );
}

//Main content area with total grade and term rows.
function DetailBody({
    subject,
    marks,
    papers,
    papersError,
    onOpenTerm
}) {
    const score = subjectScore({ grades: [{ subject, ...marks }] }, subject);
    const hasScore = typeof score === "number";

    return (
        <div className="grd-detail-body">
            <div className="flex items-end justify-between gap-4">
                <div>
                    <span className="grd-total-label">
                        Total grade
                    </span>

                    {hasScore ? (
                        <p className="grd-total-value">
                            {score.toFixed(1)}
                        </p>
                    ) : (
                        <p className="grd-total-value grd-total-value-empty">
                            Not graded
                        </p>
                    )}
                </div>

                <p className="grd-detail-note">
                    {hasScore
                        ? "Average of the marked terms"
                        : "Your teacher has not recorded a mark yet"}
                </p>
            </div>

            {TERMS.map(({ key, label }) => {
                const value = marks[key];
                const termPapers = termPapersFor(papers, subject, key);
                const hasPapers = termPapers.length > 0;

                return (
                    <TermRow
                        key={key}
                        label={label}
                        value={value}
                        hasPapers={hasPapers}
                        papersCount={termPapers.length}
                        papersError={papersError}
                        onOpen={() =>
                            onOpenTerm({
                                subject,
                                termLabel: label,
                                papers: termPapers,
                                index: 0
                            })
                        }
                    />
                );
            })}
        </div>
    );
}

//Main GradeDetailPopup component.
function GradeDetailPopup({
    student,
    subjects = [],
    subject,
    papers = [],
    papersError = "",
    onSelect,
    onClose
}) {
    const index = useMemo(
        () => subjects.indexOf(subject),
        [subjects, subject]
    );

    //Paper viewer state: { subject, termLabel, papers, index } or null.
    const [viewer, setViewer] = useState(null);

    //Navigate to the next/previous subject in the list.
    const step = useCallback(
        (offset) => {
            if (subjects.length < 2 || index === -1) {
                return;
            }

            const next =
                (index + offset + subjects.length) %
                subjects.length;

            onSelect(subjects[next]);
        },
        [index, onSelect, subjects]
    );

    //Keyboard navigation for the dialog (not when paper viewer is open).
    useEffect(() => {
        if (viewer) {
            return undefined;
        }

        const handleKey = (event) => {
            if (event.key === "Escape") {
                onClose();
            }

            if (event.key === "ArrowRight") {
                step(1);
            }

            if (event.key === "ArrowLeft") {
                step(-1);
            }
        };

        window.addEventListener("keydown", handleKey);

        return () =>
            window.removeEventListener("keydown", handleKey);
    }, [onClose, step, viewer]);

    //Term marks for the current subject.
    const marks = useMemo(
        () => termsFor(student, subject),
        [student, subject]
    );

    return (
        <div
            className="crm-overlay"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={`${subject} grade details`}
                onClick={(event) =>
                    event.stopPropagation()
                }
                className="crm-modal grd-detail"
            >
                {/* Subject sidebar */}
                <SubjectSidebar
                    student={student}
                    subjects={subjects}
                    activeSubject={subject}
                    onSelect={onSelect}
                />

                {/* Main content pane */}
                <div className="grd-detail-main">
                    {/* Header with subject name and navigation */}
                    <DetailHeader
                        subject={subject}
                        subjects={subjects}
                        index={index}
                        onStep={step}
                        onClose={onClose}
                    />

                    <div
                        aria-hidden="true"
                        className="grd-detail-rule"
                    />

                    {/* Body with total grade and term rows */}
                    <DetailBody
                        subject={subject}
                        marks={marks}
                        papers={papers}
                        papersError={papersError}
                        onOpenTerm={setViewer}
                    />
                </div>
            </div>

            {/* Full-screen paper viewer overlay */}
            {viewer && (
                <GradePaperViewer
                    subject={viewer.subject}
                    termLabel={viewer.termLabel}
                    papers={viewer.papers}
                    index={viewer.index}
                    onIndexChange={(nextIndex) =>
                        setViewer((current) =>
                            current
                                ? {
                                      ...current,
                                      index: nextIndex
                                  }
                                : current
                        )
                    }
                    onClose={() => setViewer(null)}
                />
            )}
        </div>
    );
}

export default GradeDetailPopup;