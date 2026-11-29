import { useEffect, useState, useMemo, useCallback } from "react";

import {
    motion,
    MotionConfig
} from "framer-motion";

import {
    ArrowUpRight,
    BookOpen,
    FileText
} from "lucide-react";

import useApprovedCourses
    from "../subjects/useApprovedCourses";

import {
    gradeList,
    gradeAverage,
    subjectScore,
    termsFor
} from "../../shared/grades/grades";

import {
    blurRise,
    staggerContainer,
    useCountUp
} from "../../shared/motion/variants";

import {
    getMyGradePapers
} from "../users/userAPI";

import StudentAIChat
    from "../ai/StudentAIChat";

import GradeDetailPopup
    from "./GradeDetailPopup";

import GradePaperViewer
    from "./GradePaperViewer";

//The two terms every course is graded on, in the order the school records
//them. The card and the detail dialog use this same list, so they can never
//disagree about which terms exist.
const TERMS = [
    { key: "term1", label: "Term 1" },
    { key: "term2", label: "Term 2" }
];

//Extract the marked paper pages for one course and term.
function papersFor(papers, subject, term) {
    return papers.filter(
        (paper) =>
            paper.subject === subject &&
            paper.term === term
    );
}

//Format the student's first name for a friendly greeting.
function getFirstName(name) {
    return String(name || "")
        .trim()
        .split(" ")[0] || "there";
}

//Check if a course has any marked terms.
function isSubjectGraded(student, subject) {
    return typeof subjectScore(student, subject) === "number";
}

//One course card in the report card grid.
function SubjectCard({
    student,
    subject,
    index,
    papers,
    onOpen,
    onOpenTerm
}) {
    const score = subjectScore(student, subject);
    const graded = isSubjectGraded(student, subject);

    //Animate the score count-up for a lively feel.
    const animatedScore = useCountUp(
        graded ? score : 0
    );

    const marks = termsFor(student, subject);

    return (
        <motion.article
            variants={blurRise(0.05 + index * 0.04)}
            className="grd-card"
        >
            <button
                type="button"
                onClick={() => onOpen(subject)}
                aria-label={`Open ${subject} grade details`}
                className="grd-card-head"
            >
                <span className="grd-subject-name">
                    <BookOpen
                        size={14}
                        className="shrink-0"
                    />

                    <span className="truncate">
                        {subject}
                    </span>
                </span>

                <span className="grd-card-open">
                    <ArrowUpRight size={15} />
                </span>
            </button>

            <span
                aria-hidden="true"
                className="grd-card-rule"
            />

            <div className="grd-card-body">

                <span className="grd-total-label">
                    Total grade
                </span>

                {graded ? (
                    <span className="grd-total-value">
                        {animatedScore.toFixed(1)}
                    </span>
                ) : (
                    <span className="grd-total-value grd-total-value-empty">
                        Not graded
                    </span>
                )}

                <div className="grd-terms">

                    {TERMS.map(({ key, label }) => {
                        const value = marks[key];

                        const marked =
                            typeof value === "number";

                        const termPapers = papersFor(
                            papers,
                            subject,
                            key
                        );

                        const pages = termPapers.length;

                        return (
                            <button
                                key={key}
                                type="button"
                                onClick={() => {
                                    if (pages > 0) {
                                        onOpenTerm({
                                            subject,
                                            termLabel: label,
                                            papers: termPapers
                                        });

                                        return;
                                    }

                                    onOpen(subject);
                                }}
                                aria-label={
                                    pages > 0
                                        ? `View the ${label} marked paper for ${subject}`
                                        : `Open ${subject} ${label} details`
                                }
                                className="grd-term-row"
                            >
                                <span className="grd-term-row-label">
                                    {label}
                                </span>

                                <span
                                    className={`grd-term-row-mark ${
                                        marked
                                            ? ""
                                            : "grd-term-row-mark-empty"
                                    }`}
                                >
                                    {marked ? value : "—"}
                                </span>

                                <span
                                    className={`grd-term-row-paper ${
                                        pages > 0
                                            ? ""
                                            : "grd-term-row-paper-empty"
                                    }`}
                                >
                                    <FileText size={12} />

                                    {pages > 0
                                        ? `${pages} page${
                                              pages === 1
                                                  ? ""
                                                  : "s"
                                          }`
                                        : "No paper"}
                                </span>
                            </button>
                        );
                    })}

                </div>

            </div>
        </motion.article>
    );
}

//Hero section showing the overall average and a warm greeting.
function GradeHero({ student, average, gradedCount, totalCourses, animatedAverage }) {
    const firstName = getFirstName(student?.name);

    return (
        <motion.div variants={blurRise(0)}>
            <div className="mv-hero grd-hero">
                <div className="grd-hero-copy">
                    <p className="grd-hero-kicker">
                        Report card · Grade{" "}
                        {student?.classroom || "—"}
                    </p>

                    <h1 className="mv-hero-title">
                        {firstName}, here are your
                        marks.
                    </h1>

                    <p className="mv-hero-subtitle">
                        Two terms for every course.
                        Open a term to read the marked
                        paper your teacher attached.
                    </p>
                </div>

                <div className="grd-hero-total">
                    <span className="grd-hero-total-label">
                        Average
                    </span>

                    <span className="grd-hero-total-value">
                        {typeof average === "number"
                            ? animatedAverage.toFixed(1)
                            : "—"}
                    </span>

                    <span className="grd-hero-total-note">
                        {gradedCount} of{" "}
                        {totalCourses} courses
                        graded
                    </span>
                </div>
            </div>
        </motion.div>
    );
}

//Empty state when the student is not part of any course yet.
function EmptySubjects() {
    return (
        <motion.div
            variants={blurRise(0.05)}
            className="stu-empty"
        >
            <BookOpen
                size={42}
                className="stu-empty-icon"
            />

            <p className="stu-empty-text">
                No courses yet. A teacher's
                approval puts a course here.
            </p>
        </motion.div>
    );
}

//Report card grid of course cards.
function SubjectGrid({ subjects, student, papers, onOpen, onOpenTerm }) {
    return (
        <div className="grd-grid">
            {subjects.map(
                (subject, index) => (
                    <SubjectCard
                        key={subject}
                        student={student}
                        subject={subject}
                        index={index}
                        papers={papers}
                        onOpen={onOpen}
                        onOpenTerm={onOpenTerm}
                    />
                )
            )}
        </div>
    );
}

//Study Assistant panel with AI chat.
function StudyAssistant({ student }) {
    return (
        <motion.section
            variants={blurRise(0.08)}
            id="study-assistant"
            aria-labelledby="study-assistant-title"
            className="grd-assistant"
        >
            <div className="grd-assistant-head">
                <p className="grd-assistant-kicker">
                    Study assistant
                </p>

                <h2
                    id="study-assistant-title"
                    className="grd-assistant-title"
                >
                    Ask about these marks
                </h2>

                <p className="grd-assistant-sub">
                    A study plan built from the
                    courses above. The assistant
                    can explain a weak term, order
                    your revision, or suggest what
                    to read next.
                </p>
            </div>

            <StudentAIChat student={student} />
        </motion.section>
    );
}

//Main StudentGrade component: report card first, then the study assistant.
function StudentGrade({ student }) {
    //A mark is written against the course it was graded in, so the report
    //card lists courses, not the school-wide subject catalogue.
    const {
        courses: approvedCourses,
        allCourses
    } = useApprovedCourses();

    //The courses this student's report card shows: the ones they were
    //approved into, plus any course a teacher has already marked them in
    //(a teacher may grade a student from a class roster, before or without
    //a registration). A general catalogue subject is not a course, so it
    //never appears here.
    const subjects = useMemo(() => {
        const courseNames = new Set(
            allCourses
                .map((course) => course.name)
                .filter(Boolean)
        );

        const marked = gradeList(student)
            .filter(
                (entry) =>
                    typeof entry.term1 === "number" ||
                    typeof entry.term2 === "number"
            )
            .map((entry) => entry.subject)
            .filter((name) => courseNames.has(name));

        return [
            ...new Set([
                ...approvedCourses
                    .map((course) => course.name)
                    .filter(Boolean),
                ...marked
            ])
        ];
    }, [approvedCourses, allCourses, student]);

    //Subject whose detail dialog is open, or null.
    const [openSubject, setOpenSubject] = useState(null);

    //Marked paper pages for all subjects — one fetch serves the whole page.
    const [papers, setPapers] = useState([]);
    const [papersError, setPapersError] = useState("");

    //Paper viewer state: { subject, termLabel, papers, index }.
    const [viewer, setViewer] = useState(null);

    //Load the student's marked papers once on mount.
    const loadPapers = useCallback(async () => {
        if (!student?._id) {
            return;
        }

        try {
            const list = await getMyGradePapers();
            setPapers(list);
        } catch (loadError) {
            setPapersError(
                loadError.message ||
                    "Could not load the marked papers"
            );
        }
    }, [student?._id]);

    useEffect(() => {
        //Defer so the effect body performs no synchronous state update.
        const timeoutId = setTimeout(() => {
            loadPapers();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [loadPapers]);

    //Overall average across graded subjects (null if nothing marked).
    const average = useMemo(
        () => gradeAverage(student),
        [student]
    );

    //How many courses have at least one marked term.
    const gradedCount = useMemo(
        () => subjects.filter(
            (subject) => isSubjectGraded(student, subject)
        ).length,
        [student, subjects]
    );

    //Animate the average count-up.
    const animatedAverage = useCountUp(
        typeof average === "number" ? average : 0
    );

    //If the open course was removed from the list, fall back to the first.
    const selected = useMemo(
        () =>
            openSubject && subjects.includes(openSubject)
                ? openSubject
                : subjects[0],
        [openSubject, subjects]
    );

    return (
        <MotionConfig reducedMotion="user">
            <motion.div
                className="stu-page"
                variants={staggerContainer()}
                initial="hidden"
                animate="show"
            >
                {/* Report card at a glance */}
                <GradeHero
                    student={student}
                    average={average}
                    gradedCount={gradedCount}
                    totalCourses={subjects.length}
                    animatedAverage={animatedAverage}
                />

                {subjects.length === 0 ? (
                    <EmptySubjects />
                ) : (
                    <SubjectGrid
                        subjects={subjects}
                        student={student}
                        papers={papers}
                        onOpen={setOpenSubject}
                        onOpenTerm={setViewer}
                    />
                )}

                {/* Study assistant reads the same marks the cards show. */}
                <StudyAssistant student={student} />
            </motion.div>

            {/* Subject detail dialog */}
            {openSubject && selected && (
                <GradeDetailPopup
                    key={selected}
                    student={student}
                    subjects={subjects}
                    subject={selected}
                    papers={papers}
                    papersError={papersError}
                    onSelect={setOpenSubject}
                    onClose={() => setOpenSubject(null)}
                />
            )}

            {/* Full-screen paper viewer */}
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
        </MotionConfig>
    );
}

export default StudentGrade;