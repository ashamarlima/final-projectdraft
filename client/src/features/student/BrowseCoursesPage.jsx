import {
    useCallback,
    useEffect,
    useMemo,
    useState
} from "react";

import { Link } from "react-router-dom";
import {
    BookMarked,
    CheckCircle2,
    Clock,
    Loader2,
    RefreshCw,
    Search
} from "lucide-react";

import {
    enrollInSubject,
    getCourseCatalogue
} from "../subjects/subjectsAPI";

import { CourseSubpost } from "../events/EventSubpost";

//The student's side of a teacher's course.
//
//These are the Subject rows a teacher posted, which are separate from the
//school-wide catalogue an admin manages: registering here does not change
//the student's lesson library or grades, it asks that teacher for a place
//on their course. The teacher answers from their own teaching page.
function BrowseCoursesPage({ student }) {
    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    //{ tone, text } | null
    const [feedback, setFeedback] = useState(null);

    //the course whose Register button is working
    const [registering, setRegistering] = useState("");

    //the shelf the cards below are read as: every course, the ones this
    //student joined, or the ones still waiting on a teacher. The overview
    //cards are these filters, so a number can be opened to see its rows.
    const [filter, setFilter] = useState("all");

    //narrows the shelf to a subject, teacher or term topic
    const [search, setSearch] = useState("");

    const loadCourses = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            setCourses(await getCourseCatalogue());
        } catch (err) {
            setError(
                err.message ||
                    "Unable to load the teacher courses"
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timeoutId = setTimeout(() => {
            loadCourses();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [loadCourses]);

    const counts = useMemo(
        () => ({
            approved: courses.filter(
                (course) =>
                    course.myEnrollment === "approved"
            ).length,
            pending: courses.filter(
                (course) =>
                    course.myEnrollment === "pending"
            ).length
        }),
        [courses]
    );

    //the courses on screen: the selected overview card and the search both
    //narrow the same list, and neither can hide a course the other one
    //lets through.
    const visibleCourses = useMemo(() => {
        const term = search.trim().toLowerCase();

        return courses.filter((course) => {
            if (
                filter === "approved" &&
                course.myEnrollment !== "approved"
            ) {
                return false;
            }

            if (
                filter === "pending" &&
                course.myEnrollment !== "pending"
            ) {
                return false;
            }

            if (!term) {
                return true;
            }

            return [
                course.name,
                course.teacher?.name,
                course.teacher?.email,
                course.term1?.description,
                course.term2?.description
            ]
                .filter(Boolean)
                .some((value) =>
                    String(value)
                        .toLowerCase()
                        .includes(term)
                );
        });
    }, [courses, filter, search]);

    const register = async (course) => {
        setRegistering(course._id);
        setFeedback(null);

        try {
            const result = await enrollInSubject(
                course._id
            );

            setCourses((current) =>
                current.map((entry) =>
                    entry._id === course._id
                        ? {
                              ...entry,
                              myEnrollment:
                                  result.status ||
                                  "pending"
                          }
                        : entry
                )
            );

            setFeedback({
                tone: "success",
                text: `Registration sent to ${
                    course.teacher?.name ||
                    "your teacher"
                }. You will see their answer here.`
            });
        } catch (err) {
            setFeedback({
                tone: "error",
                text:
                    err.message ||
                    "Unable to send your registration"
            });
        } finally {
            setRegistering("");
        }
    };

    return (
        <div className="stu-page">

            {/* The overview doubles as the filter: each card opens its own
                shelf below, and the open one is marked. */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">

                {[
                    {
                        id: "all",
                        label: "Teacher courses",
                        value: courses.length,
                        hint: "Everything teachers posted",
                        Icon: BookMarked
                    },
                    {
                        id: "approved",
                        label: "My enrollments",
                        value: counts.approved,
                        hint: "Courses you have joined",
                        Icon: CheckCircle2
                    },
                    {
                        id: "pending",
                        label: "Pending requests",
                        value: counts.pending,
                        hint: "Waiting on a teacher",
                        Icon: Clock
                    }
                ].map(({ id, label, value, hint, Icon }) => {
                    const active = filter === id;

                    return (
                        <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                                setFilter(
                                    id === "all" ? "all" : active ? "all" : id
                                )
                            }
                            className={`stu-card-sm stu-filter-card ${
                                active
                                    ? "stu-filter-card-active"
                                    : ""
                            }`}
                        >
                            <span className="flex items-start justify-between gap-4">

                                <span className="min-w-0">
                                    <span className="block text-sm text-[var(--text-soft)]">
                                        {label}
                                    </span>

                                    <span className="mt-2 block text-3xl font-bold text-[var(--text)]">
                                        {value}
                                    </span>

                                    <span className="mt-1 block text-[11px] text-[var(--text-h)]">
                                        {active && id !== "all"
                                            ? `Showing only this shelf · ${hint}`
                                            : hint}
                                    </span>
                                </span>

                                <span
                                    className={`stu-filter-icon ${
                                        active
                                            ? "stu-filter-icon-active"
                                            : ""
                                    }`}
                                >
                                    <Icon size={20} />
                                </span>

                            </span>
                        </button>
                    );
                })}

            </div>


            {feedback && (
                <div
                    role="status"
                    className={`rounded-xl border px-4 py-3 text-sm ${
                        feedback.tone === "success"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-red-200 bg-red-50 text-red-700"
                    }`}
                >
                    {feedback.text}
                </div>
            )}


            <div className="stu-card">

                <div className="flex flex-wrap items-start justify-between gap-4">

                    <div>
                        <h2 className="stu-card-title">
                            Teacher courses
                        </h2>

                        <p className="stu-note">
                            {student?.name
                                ? `${student.name}, choose`
                                : "Choose"}{" "}
                            a subject a teacher posted and
                            register. The teacher approves
                            each student who joins.
                        </p>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">

                        <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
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
                                placeholder="Search courses, topics or teachers"
                                aria-label="Search teacher courses"
                                className="crm-input-sm w-full pl-8"
                            />
                        </div>

                        <button
                            type="button"
                            onClick={loadCourses}
                            disabled={loading}
                            className="stu-btn-ghost shrink-0"
                        >
                            <RefreshCw
                                size={15}
                                className={
                                    loading
                                        ? "animate-spin"
                                        : ""
                                }
                            />
                            Refresh
                        </button>

                    </div>

                </div>

                <p className="mt-4 text-xs text-[var(--text-soft)]">
                    Showing {visibleCourses.length} of {courses.length}{" "}
                    course{courses.length === 1 ? "" : "s"}
                    {filter !== "all"
                        ? filter === "approved"
                            ? " · your enrolled courses"
                            : " · requests waiting for a teacher"
                        : ""}
                    {search.trim() ? ` · matching “${search.trim()}”` : ""}
                </p>

            </div>


            {loading ? (
                <div className="stu-loading">
                    <Loader2
                        size={26}
                        className="stu-loading-icon"
                    />
                    Loading the teacher courses...
                </div>
            ) : error ? (
                <div className="stu-error-card">
                    <p className="stu-error-text">{error}</p>

                    <button
                        type="button"
                        onClick={loadCourses}
                        className="stu-btn-ghost"
                    >
                        <RefreshCw size={14} />
                        Try again
                    </button>
                </div>
            ) : courses.length === 0 ? (
                <div className="stu-empty">
                    <BookMarked
                        size={46}
                        className="stu-empty-icon"
                    />
                    <p className="stu-empty-text">
                        No teacher has posted a course yet.
                    </p>
                    <p className="stu-empty-hint">
                        A course appears here once a teacher
                        posts the subject they teach.
                    </p>
                </div>
            ) : visibleCourses.length === 0 ? (
                <div className="stu-empty">
                    <Search
                        size={40}
                        className="stu-empty-icon"
                    />
                    <p className="stu-empty-text">
                        {search.trim()
                            ? "No course matches that search."
                            : filter === "approved"
                                ? "You have not joined a course yet."
                                : "No registration is waiting for an answer."}
                    </p>
                    <button
                        type="button"
                        onClick={() => {
                            setSearch("");
                            setFilter("all");
                        }}
                        className="stu-btn-ghost mt-4"
                    >
                        Clear the filter
                    </button>
                </div>
            ) : (
                <div className="event-grid">

                    {visibleCourses.map((course) => {
                        const teacher = course.teacher;

                        const busy =
                            registering === course._id;

                        const status = course.myEnrollment;

                        const handleAction = () => {
                            if (status === "approved") {
                                // Navigate to subject page - handled by link in action
                                return;
                            }
                            register(course);
                        };

                        const action = status === "approved" ? (
                            <Link
                                to={`/courses/${course._id}`}
                                className="stu-btn"
                            >
                                Open lessons
                            </Link>
                        ) : (
                            <button
                                type="button"
                                onClick={handleAction}
                                disabled={busy || status === "pending"}
                                className="stu-btn disabled:cursor-not-allowed"
                            >
                                {busy ? (
                                    <Loader2 size={15} className="animate-spin" />
                                ) : null}

                                {status === "pending"
                                    ? "Request sent"
                                    : status === "denied"
                                    ? "Ask again"
                                    : "Register"}
                            </button>
                        );

                        return (
                            <CourseSubpost
                                key={course._id}
                                course={course}
                                poster={teacher}
                                label="Course"
                                status={status}
                                action={action}
                            />
                        );
                    })}

                </div>
            )}

        </div>
    );
}

export default BrowseCoursesPage;
