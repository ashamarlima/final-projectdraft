// The teacher's grading workspace.
//
// A teacher grades the students they are responsible for: the rosters of the
// classes they run, and the students approved into the courses they posted.
// The page shows that whole set once, then narrows it by class, by course or
// by a name/email search, so finding one student in a full timetable is one
// interaction rather than a walk through every class.
//
// The mark itself is still stored on the student's account by the existing
// grade route; this page only chooses who to grade and opens the paper
// reader for them.

import {
    useCallback,
    useEffect,
    useMemo,
    useState
} from "react";

import {
    BookOpen,
    GraduationCap,
    Loader2,
    Search,
    Users
} from "lucide-react";

import {
    getGradingStudents
} from "./userAPI";

import {
    gradeAverage
} from "../../shared/grades/grades";

import TeacherGradeModal from "./TeacherGradeModal";

const FILTER_INPUT = "grd-input w-full min-w-40";

function TeacherGrading({
    initialStudentId = "",
    onInitialStudentHandled = null
}) {
    const [data, setData] = useState({
        students: [],
        classes: [],
        courses: []
    });

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // The three filters: one class, one course, and free text.
    const [search, setSearch] = useState("");
    const [classFilter, setClassFilter] = useState("");
    const [courseFilter, setCourseFilter] = useState("");

    const [grading, setGrading] = useState(null);

    // The request is the first thing load does, so the effect that calls
    // it does not set state before the page has even fetched once.
    const load = useCallback(async () => {
        try {
            const next = await getGradingStudents();

            const students = next.students || [];

            setData({
                students,
                classes: next.classes || [],
                courses: next.courses || []
            });

            setError("");

            // The hand-off from the class page: open the window on the
            // student it named, once, when they are in scope.
            if (initialStudentId) {
                const target = students.find(
                    (student) =>
                        String(student.id) ===
                        String(initialStudentId)
                );

                if (target) {
                    setGrading(target);
                }

                onInitialStudentHandled?.();
            }
        } catch (err) {
            setError(
                err.message ||
                    "Unable to load your students for grading"
            );
        } finally {
            setLoading(false);
        }
    }, [initialStudentId, onInitialStudentHandled]);

    useEffect(() => {
        // Defer so the effect body performs no synchronous state update.
        const timeoutId = setTimeout(() => {
            load();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [load]);

    // A retry from the error banner shows the loading row again before the
    // same request runs.
    const refresh = () => {
        setLoading(true);
        setError("");
        load();
    };

    // The class and course filters narrow by what brought the student in;
    // the class roster and an approved course both count. The search then
    // covers the name, the email, the grade and both filter labels, so a
    // teacher can type "12A3" or "Algebra" and still find the row.
    const visibleStudents = useMemo(() => {
        const term = search.trim().toLowerCase();

        return data.students.filter((student) => {
            if (
                classFilter &&
                !student.classes.some(
                    (entry) => entry.id === classFilter
                )
            ) {
                return false;
            }

            if (
                courseFilter &&
                !student.courses.some(
                    (entry) => entry.id === courseFilter
                )
            ) {
                return false;
            }

            if (!term) {
                return true;
            }

            return [
                student.name,
                student.email,
                student.classroom,
                ...student.classes.map(
                    (entry) => entry.name
                ),
                ...student.courses.map(
                    (entry) => entry.name
                )
            ]
                .filter(Boolean)
                .some((value) =>
                    String(value)
                        .toLowerCase()
                        .includes(term)
                );
        });
    }, [
        data.students,
        search,
        classFilter,
        courseFilter
    ]);

    const filtered =
        Boolean(search.trim()) ||
        Boolean(classFilter) ||
        Boolean(courseFilter);

    const clearFilters = () => {
        setSearch("");
        setClassFilter("");
        setCourseFilter("");
    };

    return (
        <div className="grd-page space-y-6">

            {/* The shelf: who can be graded, and the three ways to narrow it */}
            <div className="grd-card p-5">

                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">

                    <div>
                        <p className="grd-kicker">
                            Grading workspace
                        </p>

                        <h2 className="grd-heading mt-1">
                            {data.students.length} student
                            {data.students.length === 1
                                ? ""
                                : "s"}{" "}
                            across {data.classes.length} class
                            {data.classes.length === 1
                                ? ""
                                : "es"}{" "}
                            and {data.courses.length} course
                            {data.courses.length === 1
                                ? ""
                                : "s"}
                        </h2>

                        <p className="grd-subtitle mt-1">
                            Only the classes you run and the
                            courses you posted appear here.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-end gap-2">

                        <label className="block">
                            <span className="grd-label">
                                Class
                            </span>

                            <select
                                value={classFilter}
                                onChange={(event) =>
                                    setClassFilter(
                                        event.target.value
                                    )
                                }
                                aria-label="Filter by class"
                                className={FILTER_INPUT}
                            >
                                <option value="">
                                    All classes
                                </option>

                                {data.classes.map((entry) => (
                                    <option
                                        key={entry.id}
                                        value={entry.id}
                                    >
                                        {entry.name} · Grade{" "}
                                        {entry.grade}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label className="block">
                            <span className="grd-label">
                                Course
                            </span>

                            <select
                                value={courseFilter}
                                onChange={(event) =>
                                    setCourseFilter(
                                        event.target.value
                                    )
                                }
                                aria-label="Filter by course"
                                className={FILTER_INPUT}
                            >
                                <option value="">
                                    All courses
                                </option>

                                {data.courses.map((entry) => (
                                    <option
                                        key={entry.id}
                                        value={entry.id}
                                    >
                                        {entry.name}
                                    </option>
                                ))}
                            </select>
                        </label>

                    </div>

                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">

                    <div className="relative min-w-0 flex-1">
                        <Search
                            size={15}
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-h)]"
                        />

                        <input
                            type="search"
                            value={search}
                            onChange={(event) =>
                                setSearch(event.target.value)
                            }
                            placeholder="Search a student, email, class or course"
                            aria-label="Search students to grade"
                            className={`${FILTER_INPUT} pl-8`}
                        />
                    </div>

                    {filtered && (
                        <button
                            type="button"
                            onClick={clearFilters}
                            className="grd-btn grd-btn-ghost grd-btn-sm shrink-0"
                        >
                            Clear filters
                        </button>
                    )}

                </div>

                <p className="mt-3 text-xs text-[var(--text-soft)]">
                    Showing {visibleStudents.length} of{" "}
                    {data.students.length} student
                    {data.students.length === 1 ? "" : "s"}
                    {classFilter || courseFilter || search.trim()
                        ? " · filtered"
                        : ""}
                </p>

            </div>


            {error && (
                <div
                    role="alert"
                    className="grd-alert grd-alert-error"
                >
                    {error}

                    <button
                        type="button"
                        onClick={refresh}
                        className="grd-btn grd-btn-ghost grd-btn-sm ml-3"
                    >
                        Try again
                    </button>
                </div>
            )}


            <div className="grd-card overflow-hidden">

                {loading ? (
                    <div className="grd-empty">
                        <Loader2
                            size={26}
                            className="mx-auto mb-3 animate-spin"
                        />

                        Loading your students...
                    </div>
                ) : data.students.length === 0 ? (
                    <div className="grd-empty">
                        <Users
                            size={42}
                            className="grd-empty-icon"
                        />

                        <p className="text-sm font-semibold text-[var(--text)]">
                            No students to grade yet
                        </p>

                        <p className="grd-subtitle">
                            Add students to a class you run, or
                            approve a registration for one of
                            your courses, and they appear here.
                        </p>
                    </div>
                ) : visibleStudents.length === 0 ? (
                    <div className="grd-empty">
                        <Search
                            size={42}
                            className="grd-empty-icon"
                        />

                        <p className="text-sm font-semibold text-[var(--text)]">
                            No student matches those filters
                        </p>

                        <button
                            type="button"
                            onClick={clearFilters}
                            className="grd-btn grd-btn-secondary mt-4"
                        >
                            Clear filters
                        </button>
                    </div>
                ) : (
                    <div>
                        {visibleStudents.map((student) => {
                            const average = gradeAverage(student);

                            return (
                                <div
                                    key={student.id}
                                    className="grd-row"
                                >
                                    <div className="grd-avatar">
                                        {student.avatar ? (
                                            <img
                                                src={student.avatar}
                                                alt=""
                                            />
                                        ) : (
                                            (
                                                student.name ||
                                                "S"
                                            )
                                                .charAt(0)
                                                .toUpperCase()
                                        )}
                                    </div>

                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="truncate text-sm font-semibold text-[var(--text)]">
                                                {student.name}
                                            </p>

                                            <span className="grd-chip">
                                                Grade{" "}
                                                {student.classroom ||
                                                    "—"}
                                            </span>
                                        </div>

                                        <p className="mt-0.5 truncate text-xs text-[var(--text-h)]">
                                            {student.email}
                                        </p>

                                        <div className="mt-2 flex flex-wrap gap-1.5">
                                            {student.classes.map(
                                                (entry) => (
                                                    <span
                                                        key={`class-${entry.id}`}
                                                        className="grd-chip-soft"
                                                    >
                                                        <GraduationCap
                                                            size={11}
                                                        />
                                                        {entry.name}
                                                    </span>
                                                )
                                            )}

                                            {student.courses.map(
                                                (entry) => (
                                                    <span
                                                        key={`course-${entry.id}`}
                                                        className="grd-chip-soft"
                                                    >
                                                        <BookOpen
                                                            size={11}
                                                        />
                                                        {entry.name}
                                                    </span>
                                                )
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end sm:justify-center">
                                        <div className="text-right">
                                            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-h)]">
                                                Average
                                            </p>

                                            <p className="grd-score mt-1">
                                                {average === null
                                                    ? "—"
                                                    : average.toFixed(
                                                          1
                                                      )}
                                            </p>
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() =>
                                                setGrading(student)
                                            }
                                            className="grd-btn grd-btn-primary grd-btn-sm"
                                        >
                                            Grade
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

            </div>


            {grading && (
                <TeacherGradeModal
                    student={grading}
                    courses={data.courses}
                    onClose={() => setGrading(null)}
                    onSaved={async () => {
                        setGrading(null);
                        await load();
                    }}
                />
            )}

        </div>
    );
}

export default TeacherGrading;