import { useNavigate } from "react-router-dom";

import { motion, MotionConfig } from "framer-motion";

import {
    BookOpen,
    FileText,
    RefreshCw
} from "lucide-react";

import UnitLessonPdfs from "../materials/UnitLessonPdfs";
import useLessonMaterials from "../materials/useLessonMaterials";
import useApprovedCourses from "../subjects/useApprovedCourses";
import {
    subjectScore,
    termsFor
} from "../../shared/grades/grades";

import {
    blurRise,
    staggerContainer,
    useCountUp,
    useTactile
} from "../../shared/motion/variants";

import {
    SkeletonBlock,
    SkeletonCard
} from "../../shared/motion/Skeletons";

//Only the wording is static now. Every figure on this page is read from
//the student's own record: the grade is their mark for the subject, and
//the level is derived from their XP.
//
//A subject the school created but that has no wording here falls back to a
//generic line, rather than to another subject's description.
const SUBJECT_DESCRIPTIONS = {
    Mathematics:
        "Build your skills with numbers, algebra and problem solving.",

    Science:
        "Explore biology, chemistry, physics and the natural world.",

    English:
        "Develop reading, grammar, writing and communication skills."
};


//The two terms every subject is graded on, in the order the school records
//them.
const TERMS = [
    { key: "term1", label: "Term 1" },
    { key: "term2", label: "Term 2" }
];


function SubjectPage({
    subject,
    student,
    courseId = null
}) {
    //The teacher courses this student was approved into. A course's name
    //is not in the catalogue, so this list is what tells the two apart.
    const { courses: approvedCourses } =
        useApprovedCourses();

    //A course is opened through its own route, so its id is the identity
    //-- even when a catalogue subject shares its name. The name route
    //still matches by name, which is how the Learn tabs used to open one.
    const course =
        approvedCourses.find((entry) =>
            courseId
                ? String(entry._id) === String(courseId)
                : String(entry.name)
                      .trim()
                      .toLowerCase() ===
                  String(subject).trim().toLowerCase()
        ) || null;

    //what the page is about, as it should read: a course name may still be
    //loading, and its name is the prettier label once it lands
    const displaySubject = courseId
        ? course?.name || "Your course"
        : subject;

    const description =
        SUBJECT_DESCRIPTIONS[displaySubject] ||
        (course
            ? `The lessons ${
                  course.teacher?.name ||
                  "your teacher"
              } posted for this course.`
            : `Your ${displaySubject} lessons, resources and progress.`);

    //The student's own marks for this subject, and the score their two
    //terms work out to, or "not graded" while a teacher has recorded
    //neither. A grade stores the catalogue's subject name, which is also
    //what this route carries, so the two agree without a mapping. A
    //teacher's course carries no mark of its own, so it reads as not
    //graded rather than borrowing a same-named subject's marks.
    const marksSubject = courseId ? "" : subject;

    const marks = termsFor(student, marksSubject);

    const score = subjectScore(student, marksSubject);

    const isGraded = score !== null;

    //XP belongs to the account rather than to one subject, so this is the
    //student's overall level. The server derives it from XP (see
    //shared/xp.js), which is what keeps the two from disagreeing.
    const level = Number(student?.level) || 1;

    const xp = Number(student?.xp) || 0;

    //both celebratory figures count up when the page settles in
    const animatedXp = useCountUp(xp, true);

    //The lesson PDFs for this page, grouped by unit and then by lesson.
    //
    //A course page sends no subject name at all: its course id is the
    //whole filter, so the school library's files for a subject with the
    //same name never appear here. A catalogue page keeps naming its
    //subject. Either way the server pins the list to the student's grade.
    const { units, totalPdfs, loading, error, reload } =
        useLessonMaterials(courseId ? "" : subject, {
            course: courseId || undefined
        });

    const teacherName = course?.teacher?.name || "";

    //A course's files are filed by grade as well, but the sentence has to
    //say "your teacher" rather than "the school".
    const emptyHint = course
        ? `${
              teacherName
                  ? `${teacherName} has`
                  : "Your teacher has"
          } not published a ${displaySubject} lesson PDF for Grade ${
              student?.classroom
          } yet. A course's files are filed by grade, so a PDF for another grade will not appear here.`
        : `Lessons are published one grade at a time, so a PDF uploaded for another grade will not appear here. A unit appears here once a PDF is uploaded for Grade ${
              student?.classroom
          }.`;

    const aboutText = course
        ? `The units and lessons above are the files ${
              teacherName || "your teacher"
          } uploaded for this course: each lesson lists the PDFs that were uploaded for it, in order. That is currently ${totalPdfs} ${
              totalPdfs === 1 ? "PDF" : "PDFs"
          } across ${units.length} ${
              units.length === 1 ? "unit" : "units"
          }.`
        : `The units and lessons above are the ${displaySubject} lesson library for your grade: each lesson lists the PDFs that were uploaded for it, in order. That is currently ${totalPdfs} ${
              totalPdfs === 1 ? "PDF" : "PDFs"
          } across ${units.length} ${
              units.length === 1 ? "unit" : "units"
          }.`;

    //Opening a lesson PDF opens the lesson's own page, which carries
    //the PDF itself plus the AI assistant, flashcards and quiz built from
    //that lesson's text.
    const navigate = useNavigate();

    return (
        <MotionConfig reducedMotion="user">
            <motion.div
                className="stu-page"
                variants={staggerContainer()}
                initial="hidden"
                animate="show"
            >

                {/* Subject Header: the light-blue hero, with the student's
                    marks in the two-column overview position of the
                    reference design */}
                <motion.div variants={blurRise(0)}>
                    <div className="mv-hero">

                        <span
                            className="mv-hero-orb"
                            aria-hidden="true"
                        />

                        <div>
                            <p className="text-sm font-semibold text-[#3b78c4]">
                                {student?.name || "Student"}
                            </p>

                            <h1 className="mv-hero-title">
                                {displaySubject}
                            </h1>

                            <p className="mv-hero-subtitle">
                                {description}
                            </p>

                            {course && (
                                <span className="mv-pill mv-pill-blue mt-3">
                                    Approved course
                                    {teacherName
                                        ? ` · ${teacherName}`
                                        : ""}
                                </span>
                            )}

                        </div>

                        <div className="mv-hero-insight">

                            <div className="min-w-0 flex-1">

                                {/* the student's own term marks, which
                                    is what a teacher records */}
                                {TERMS.map(({ key, label }) => (
                                    <div
                                        key={key}
                                        className="stu-grade-row"
                                    >
                                        <span className="font-semibold">
                                            {label}
                                        </span>

                                        <span className="font-bold">
                                            {typeof marks[key] ===
                                            "number"
                                                ? `${marks[key]} / 100`
                                                : "Not graded"}
                                        </span>
                                    </div>
                                ))}

                                <div className="stu-grade-row">

                                    <span className="font-semibold">
                                        Average
                                    </span>

                                    <span className="font-bold">
                                        {isGraded
                                            ? `${score.toFixed(1)} / 100`
                                            : "Not graded"}
                                    </span>

                                </div>

                            </div>

                            <span className="mv-hero-spark">
                                {level}
                            </span>

                        </div>

                        {/* the average bar: the width is animated, so the
                            fill glides up to the mark rather than
                            appearing pre-filled. Not graded stays at an
                            accurate zero. */}
                        <div className="mv-bar mt-5">
                            <motion.div
                                className="mv-bar-fill"
                                initial={{ width: "0%" }}
                                animate={{
                                    width: isGraded
                                        ? `${score}%`
                                        : "0%"
                                }}
                                transition={{
                                    type: "spring",
                                    stiffness: 80,
                                    damping: 18,

                                    //wait for the entry animation to
                                    //settle before the fill runs
                                    delay: isGraded
                                        ? 0.3
                                        : 0
                                }}
                            />
                        </div>

                        <div className="stu-subject-meta mt-3">

                            <span className="stu-level-text">
                                Level {level}
                            </span>

                            <span className="stu-meta-dim">
                                {isGraded
                                    ? `${animatedXp.toLocaleString()} XP`
                                    : `${animatedXp.toLocaleString()} XP`}
                            </span>

                        </div>

                    </div>
                </motion.div>


                {/* Loading is a skeleton shaped like a unit card, not a
                    spinner: the page keeps its height once data lands */}
                {loading && (
                    <motion.div
                        variants={blurRise(0.05)}
                        className="stu-card"
                    >
                        <div className="mb-4 flex items-center gap-3">
                            <SkeletonBlock className="mv-skel-avatar" />
                            <SkeletonBlock className="mv-skel-line w-1/3 flex-1" />
                        </div>

                        <div className="stu-unit-grid">
                            {[1, 2].map(index => (
                                <SkeletonCard
                                    key={index}
                                />
                            ))}
                        </div>
                    </motion.div>
                )}


                {error && (
                    <motion.div
                        variants={blurRise(0.05)}
                        className="stu-error-card"
                    >

                        <p className="stu-error-text">
                            {error}
                        </p>

                        <button
                            type="button"
                            onClick={reload}
                            className="mv-btn-ghost"
                        >
                            <RefreshCw size={14} />
                            Try again
                        </button>

                    </motion.div>
                )}


                {/* Nothing uploaded for this subject and grade yet */}
                {!loading && !error && units.length === 0 && (
                    <motion.div variants={blurRise(0.05)}>
                        <div className="stu-empty">

                            <FileText
                                size={42}
                                className="stu-empty-icon"
                            />

                            <p className="stu-empty-text">
                                No {displaySubject} lesson
                                PDFs for Grade{" "}
                                {student?.classroom} yet.
                            </p>

                            <p className="stu-empty-hint">
                                {emptyHint}
                            </p>

                        </div>
                    </motion.div>
                )}


                {/* One card per uploaded unit, holding that unit's lessons,
                    staggered in */}
                {!loading && units.length > 0 && (
                    <motion.div
                        className="stu-unit-grid"
                        variants={staggerContainer()}
                    >

                        {units.map(unit => (
                            <UnitCard
                                key={unit.unit}
                                unit={unit}
                                librarySubject={
                                    displaySubject
                                }
                                onOpen={pdf =>
                                    navigate(
                                        `/lessons/${pdf._id}`
                                    )
                                }
                            />
                        ))}

                    </motion.div>
                )}


                <motion.div variants={blurRise(0.1)}>
                    <div className="stu-card">

                        <div className="stu-about-head">

                            <div className="mv-icon-tile">
                                <BookOpen size={20} />
                            </div>

                            <h2 className="stu-card-title">
                                About this subject
                            </h2>

                        </div>

                        <p className="stu-about-text">
                            {aboutText}
                        </p>

                    </div>
                </motion.div>


            </motion.div>
        </MotionConfig>
    );
}


//one unit card: lifts on hover; its lessons open the lesson page
function UnitCard({
    unit,
    librarySubject,
    onOpen
}) {
    const tactile = useTactile();

    return (
        <motion.div
            variants={blurRise()}
            {...tactile}
            className="stu-card-sm"
        >

            <div className="stu-unit-head">

                <div className="mv-icon-tile">

                    <BookOpen size={20} />

                </div>


                <span className="mv-pill mv-pill-blue">
                    {unit.pdfCount}{" "}
                    {unit.pdfCount === 1
                        ? "PDF"
                        : "PDFs"}
                </span>

            </div>


            <h2 className="stu-unit-title">
                Unit {unit.unit}
            </h2>

            <p className="stu-unit-subtitle">
                {unit.lessonCount}{" "}
                {unit.lessonCount === 1
                    ? "lesson"
                    : "lessons"}
            </p>


            {/* This unit's lesson PDFs, one group per lesson, so a lesson
                reads as "Lesson 1 -> PDF 1". */}
            <div className="stu-unit-section">

                <div className="stu-unit-section-head">

                    <FileText size={15} />

                    <p className="stu-section-label">
                        {librarySubject}{" "}
                        Lesson PDFs
                    </p>

                </div>


                <div className="mt-3">

                    <UnitLessonPdfs
                        lessons={unit.lessons}
                        onOpen={onOpen}
                    />

                </div>

            </div>

        </motion.div>
    );
}


export default SubjectPage;
