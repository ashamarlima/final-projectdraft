import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState
} from "react";
import {
    ArrowRight,
    BookOpen,
    Clock,
    Loader2,
    Pencil,
    Plus,
    Search,
    Trash2,
    UserRound,
    Users
} from "lucide-react";

import CourseRosterPopup from "./components/CourseRosterPopup";
import SubjectModal from "./components/SubjectModal";
import UserDetailPopup from "../../shared/pop-up-notification/UserDetailPopup";

import {
    createSubject,
    decideEnrollment,
    deleteSubject,
    getTeachingSubjects,
    updateSubject
} from "./subjectsAPI";

import { getPublicProfile } from "../users/userAPI";
import { readFormValues } from "../../shared/form/readFormValues";

//The course-side twin of Class Management.
//
//The layout is the class page's on purpose -- two summary rows, a posting
//form on the left, the cards on the right, a search over the cards and a
//second search that answers with people -- but nothing is shared with it.
//A class is a roster an admin builds, so its window picks people from a
//list; a course fills up from registrations, so its window answers them.
//
//A teacher reads and writes their own courses. An admin reads every
//teacher's through the same page: the cards name the owner, the rosters
//open read-only (only the owner may answer a registration on the server),
//and a course can still be removed.
const FACES_SHOWN = 4;

//A small summary figure, built from the shared stat classes so it matches
//the cards on the other management pages.
function CourseStat({ label, value, icon: Icon, tint }) {
    return (
        <div className="crm-stat">

            <div>
                <p className="crm-stat-label">{label}</p>
                <p className="crm-stat-value">{value}</p>
            </div>

            <div className={`crm-stat-icon ${tint}`}>
                <Icon size={22} />
            </div>

        </div>
    );
}

//The approved students on a course card: the first few faces, then a count
//of the rest.
function StudentFaces({ students }) {
    const shown = students.slice(0, FACES_SHOWN);

    const extra = students.length - shown.length;

    if (students.length === 0) {
        return (
            <span className="text-xs text-[var(--text-h)]">
                No students yet
            </span>
        );
    }

    return (
        <div className="flex items-center">

            {shown.map((student, index) => (
                <span
                    key={student._id || index}
                    title={student.name}
                    className="-ml-2 flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--surface)] bg-[var(--surface-2)] text-[11px] font-bold text-[var(--text-soft)] first:ml-0"
                >
                    {student.avatar ? (
                        <img
                            src={student.avatar}
                            alt=""
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        student.name?.charAt(0)?.toUpperCase() || "?"
                    )}
                </span>
            ))}

            {extra > 0 && (
                <span className="-ml-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-[var(--surface)] bg-[var(--ink)] text-[10px] font-bold text-[var(--ink-contrast)]">
                    +{extra}
                </span>
            )}

        </div>
    );
}

//the students a course counts as enrolled
const enrolledIn = (course) =>
    (Array.isArray(course.enrollments) ? course.enrollments : [])
        .filter((enrollment) => enrollment.status === "approved")
        .map((enrollment) => enrollment.student)
        .filter(
            (student) =>
                student && typeof student === "object"
        );

//the registrations still waiting on an answer
const waitingOn = (course) =>
    (Array.isArray(course.enrollments) ? course.enrollments : [])
        .filter(
            (enrollment) =>
                (enrollment.status || "pending") === "pending"
        ).length;

function CourseManagement({
    user,
    onGradeStudent = null
}) {
    const isAdmin = user?.role === "admin";

    //an admin posts general subjects on the Subjects page, not courses, so
    //the posting form is the owner's
    const canPost = !isAdmin;

    const formRef = useRef(null);

    const [courses, setCourses] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    //the two searches: one narrows the course cards, the other looks a
    //person up across every roster the page already holds
    const [courseQuery, setCourseQuery] = useState("");
    const [studentQuery, setStudentQuery] = useState("");

    //the course whose roster window is open, or null
    const [membersFor, setMembersFor] = useState(null);

    //the member whose profile-style detail window is open, or null
    const [detailUser, setDetailUser] = useState(null);

    //the course being edited through the shared dialog, or null
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);

    //the registration currently being answered, as course:student
    const [deciding, setDeciding] = useState("");

    //{ tone: "success" | "error", text } | null
    const [feedback, setFeedback] = useState(null);

    const loadCourses = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const list = await getTeachingSubjects();

            setCourses(list);

            //returned so a write handler can refresh the open roster from
            //the same read, instead of holding a stale copy
            return list;
        } catch (err) {
            setError(
                err.message || "Unable to load the courses"
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        //defer so the effect body performs no synchronous state update
        const timeoutId = setTimeout(() => {
            loadCourses();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [loadCourses]);

    //Open a member on their public profile, the same read the class page
    //uses. The row shows at once and is swapped for the complete profile
    //when the fetch lands; a failed fetch keeps the row.
    const openMemberDetail = useCallback(async (member) => {
        setDetailUser(member);

        try {
            const profile = await getPublicProfile(member._id);

            setDetailUser({ ...member, ...profile });
        } catch {
            // the row data already shown is enough
        }
    }, []);

    //keep an open roster in step with a fresh read of the list
    const showFreshCourse = (fresh, courseId) => {
        setMembersFor((current) =>
            current &&
            String(current._id) === String(courseId)
                ? (fresh || []).find(
                      (entry) =>
                          String(entry._id) ===
                          String(courseId)
                  ) || current
                : current
        );
    };

    const handleCreate = async (event) => {
        event.preventDefault();

        const values = readFormValues(formRef.current);
        const name = String(values.name || "").trim();

        if (!name) {
            return alert("Please name the course");
        }

        setSaving(true);
        setFeedback(null);

        try {
            const posted = await createSubject({
                name,
                term1: {
                    description: String(
                        values.term1Description || ""
                    )
                },
                term2: {
                    description: String(
                        values.term2Description || ""
                    )
                }
            });

            //back to the blanks the form opened with
            formRef.current?.reset();

            const fresh = await loadCourses();

            setFeedback({
                tone: "success",
                text: `${name} posted. Students can register now.`
            });

            //the next thing anyone wants with a fresh course is its
            //roster, so open that window on it: the answer names the row,
            //and the name is the fallback if it did not
            const opened =
                (fresh || []).find(
                    (course) =>
                        posted?._id &&
                        String(course._id) ===
                            String(posted._id)
                ) ||
                (fresh || []).find(
                    (course) =>
                        String(course.name)
                            .trim()
                            .toLowerCase() ===
                        name.toLowerCase()
                );

            if (opened) {
                setMembersFor(opened);
            }
        } catch (err) {
            alert(err.message);
        } finally {
            setSaving(false);
        }
    };

    const handleSave = async (values) => {
        if (!editing) {
            return "";
        }

        const name = String(values.name || "").trim();

        if (!name) {
            return "Course name is required";
        }

        setSaving(true);

        try {
            await updateSubject(editing._id, {
                name,
                term1: {
                    description: String(
                        values.term1Description || ""
                    )
                },
                term2: {
                    description: String(
                        values.term2Description || ""
                    )
                }
            });

            setEditing(null);

            const fresh = await loadCourses();

            showFreshCourse(fresh, editing._id);

            setFeedback({
                tone: "success",
                text: "Course updated"
            });

            return "";
        } catch (err) {
            return (
                err.message ||
                "Unable to save that course"
            );
        } finally {
            setSaving(false);
        }
    };

    const removeCourse = async (course) => {
        if (
            !window.confirm(
                `Delete ${course.name}? Its registrations go with it.`
            )
        ) {
            return;
        }

        try {
            setLoading(true);

            await deleteSubject(course._id);

            //an open roster for the deleted course has nothing left to show
            setMembersFor((current) =>
                current &&
                String(current._id) === String(course._id)
                    ? null
                    : current
            );

            await loadCourses();

            setFeedback({
                tone: "success",
                text: "Course deleted"
            });
        } catch (err) {
            alert(err.message);
        } finally {
            setLoading(false);
        }
    };

    //The owner's answer to one registration. The roster window is the one
    //that asks, so it is also the one refreshed -- its rows and counts
    //must agree with the cards behind it.
    const answerRegistration = async (
        course,
        enrollment,
        status
    ) => {
        const studentId =
            enrollment.student?._id || enrollment.student;

        setDeciding(`${course._id}:${studentId}`);
        setFeedback(null);

        try {
            await decideEnrollment(
                course._id,
                studentId,
                status
            );

            const fresh = await loadCourses();

            showFreshCourse(fresh, course._id);

            setFeedback({
                tone: "success",
                text:
                    status === "approved"
                        ? "Student approved"
                        : "Student removed from the course"
            });
        } catch (err) {
            setFeedback({
                tone: "error",
                text:
                    err.message ||
                    "Unable to update that registration"
            });
        } finally {
            setDeciding("");
        }
    };

    const totals = useMemo(
        () =>
            courses.reduce(
                (counts, course) => {
                    counts.enrolled +=
                        enrolledIn(course).length;
                    counts.waiting += waitingOn(course);

                    return counts;
                },
                { enrolled: 0, waiting: 0 }
            ),
        [courses]
    );

    //the course cards the course search keeps: the course's own details,
    //the teacher who owns it (an admin reads every teacher's), and the
    //term topics students registered for
    const visibleCourses = useMemo(() => {
        const query = courseQuery.trim().toLowerCase();

        if (!query) {
            return courses;
        }

        return courses.filter((course) =>
            [
                course.name,
                course.teacher?.name,
                course.teacher?.email,
                course.term1?.description,
                course.term2?.description
            ]
                .filter(Boolean)
                .some((value) =>
                    String(value).toLowerCase().includes(query)
                )
        );
    }, [courses, courseQuery]);

    //one row per student across every roster, carrying the courses they
    //registered for. A student on two courses is still one person, so they
    //are graded once.
    const rosterStudents = useMemo(() => {
        const byId = new Map();

        courses.forEach((course) => {
            (
                Array.isArray(course.enrollments)
                    ? course.enrollments
                    : []
            ).forEach((enrollment) => {
                const student = enrollment.student;

                if (!student || typeof student !== "object") {
                    return;
                }

                const id = String(student._id);

                if (!byId.has(id)) {
                    byId.set(id, {
                        ...student,
                        courses: []
                    });
                }

                byId.get(id).courses.push({
                    id: String(course._id),
                    name: course.name,
                    status: enrollment.status || "pending"
                });
            });
        });

        return [...byId.values()].sort((first, second) =>
            (first.name || "").localeCompare(second.name || "")
        );
    }, [courses]);

    const studentMatches = useMemo(() => {
        const query = studentQuery.trim().toLowerCase();

        if (!query) {
            return [];
        }

        return rosterStudents.filter((student) =>
            [
                student.name,
                student.email,
                student.phone,
                student.classroom,
                ...student.courses.flatMap((entry) => [
                    entry.name,
                    entry.status
                ])
            ]
                .filter(Boolean)
                .some((value) =>
                    String(value).toLowerCase().includes(query)
                )
        );
    }, [rosterStudents, studentQuery]);

    return (
        <div>

            {/* Statistics */}
            <div className="mb-8 grid grid-cols-1 gap-5 md:grid-cols-3">

                <CourseStat
                    label="Total Courses"
                    value={courses.length}
                    icon={BookOpen}
                    tint="crm-tint-green"
                />

                <CourseStat
                    label="Enrolled Students"
                    value={totals.enrolled}
                    icon={Users}
                    tint="crm-tint-blue"
                />

                <CourseStat
                    label="Waiting Requests"
                    value={totals.waiting}
                    icon={Clock}
                    tint="crm-tint-purple"
                />

            </div>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">

                {/* Post a course: the owner's action. An admin posts the
                    school's general subjects on the Subjects page, so this
                    form is not theirs. */}
                {canPost && (
                    <div className="lg:col-span-1">

                        <div className="crm-card overflow-hidden">

                            <div className="crm-card-head">

                                <div className="flex items-center gap-3">

                                    <div className="flex h-10 w-10 items-center justify-center rounded-[2px] border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                                        <Plus size={20} />
                                    </div>

                                    <div>
                                        <h2 className="crm-section-title">
                                            Post a Course
                                        </h2>

                                        <p className="crm-section-subtitle">
                                            Students register, you
                                            approve
                                        </p>
                                    </div>

                                </div>

                            </div>

                            <form
                                ref={formRef}
                                onSubmit={handleCreate}
                                className="space-y-5 p-6 text-left"
                            >

                                <div>
                                    <label className="crm-label">
                                        Course Name *
                                    </label>

                                    <input
                                        name="name"
                                        type="text"
                                        defaultValue=""
                                        placeholder="Example: Mathematics"
                                        className="crm-input"
                                    />
                                </div>

                                <div>
                                    <label className="crm-label">
                                        Term 1 topic
                                    </label>

                                    <input
                                        name="term1Description"
                                        type="text"
                                        defaultValue=""
                                        placeholder="Example: Algebra"
                                        className="crm-input"
                                    />
                                </div>

                                <div>
                                    <label className="crm-label">
                                        Term 2 topic
                                    </label>

                                    <input
                                        name="term2Description"
                                        type="text"
                                        defaultValue=""
                                        placeholder="Example: Geometry"
                                        className="crm-input"
                                    />
                                </div>

                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="crm-btn crm-btn-primary w-full"
                                >
                                    <Plus size={18} />
                                    {saving
                                        ? "Saving..."
                                        : "Post Course"}
                                </button>

                            </form>

                        </div>
                    </div>
                )}

                {/* Existing courses: a teacher sees their own, an admin
                    every teacher's, so one column is enough without the
                    posting form */}
                <div
                    className={
                        canPost
                            ? "lg:col-span-2"
                            : "lg:col-span-3"
                    }
                >

                    <div className="crm-card overflow-hidden">

                        <div className="crm-card-head">

                            <div>
                                <h2 className="crm-section-title">
                                    Existing Courses
                                </h2>

                                <p className="crm-section-subtitle">
                                    Open a course to see and manage
                                    its students
                                </p>
                            </div>

                            <span className="crm-badge">
                                {visibleCourses.length}{" "}
                                {visibleCourses.length === 1
                                    ? "course"
                                    : "courses"}
                                {courseQuery.trim()
                                    ? ` of ${courses.length}`
                                    : ""}
                            </span>

                        </div>

                        <div className="p-6">

                            {/* two searches: the left one returns course
                                cards, the right one looks a person up and
                                can hand them to grading */}
                            <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-2">

                                <label className="block">
                                    <span className="crm-label">
                                        Find a course
                                    </span>

                                    <div className="relative">
                                        <Search
                                            size={16}
                                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-h)]"
                                        />

                                        <input
                                            type="search"
                                            value={courseQuery}
                                            onChange={(event) =>
                                                setCourseQuery(
                                                    event.target.value
                                                )
                                            }
                                            placeholder="Course name, topic or teacher"
                                            aria-label="Search courses"
                                            className="crm-input w-full pl-9"
                                        />
                                    </div>
                                </label>

                                <label className="block">
                                    <span className="crm-label">
                                        Find a student
                                    </span>

                                    <div className="relative">
                                        <Search
                                            size={16}
                                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-h)]"
                                        />

                                        <input
                                            type="search"
                                            value={studentQuery}
                                            onChange={(event) =>
                                                setStudentQuery(
                                                    event.target.value
                                                )
                                            }
                                            placeholder="Name, email, phone or course"
                                            aria-label="Search students"
                                            className="crm-input w-full pl-9"
                                        />
                                    </div>
                                </label>

                            </div>


                            {feedback && (
                                <div
                                    role="status"
                                    className={`crm-alert mb-5 ${
                                        feedback.tone === "success"
                                            ? "crm-alert-success"
                                            : "crm-alert-error"
                                    }`}
                                >
                                    {feedback.text}
                                </div>
                            )}


                            {/* a student search answers with people, not
                                cards, so the teacher can read the course
                                and open grading in one click */}
                            {studentQuery.trim() !== "" && (
                                <div className="mb-5 overflow-hidden rounded-[3px] border border-[var(--border)] bg-[var(--surface-2)]">

                                    <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2.5">

                                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-h)]">
                                            {studentMatches.length}{" "}
                                            student
                                            {studentMatches.length === 1
                                                ? ""
                                                : "s"}{" "}
                                            matching “
                                            {studentQuery.trim()}”
                                        </p>

                                        <button
                                            type="button"
                                            onClick={() =>
                                                setStudentQuery("")
                                            }
                                            className="crm-btn crm-btn-ghost crm-btn-sm"
                                        >
                                            Clear
                                        </button>

                                    </div>

                                    {studentMatches.length === 0 ? (
                                        <p className="px-4 py-6 text-center text-sm text-[var(--text-h)]">
                                            No student on these
                                            courses matches that.
                                        </p>
                                    ) : (
                                        <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">

                                            {studentMatches.map(
                                                (student) => (
                                                    <div
                                                        key={student._id}
                                                        className="flex flex-wrap items-center gap-3 px-4 py-3"
                                                    >

                                                        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] bg-[var(--surface)] text-[11px] font-bold text-[var(--text-soft)]">
                                                            {student.avatar ? (
                                                                <img
                                                                    src={
                                                                        student.avatar
                                                                    }
                                                                    alt=""
                                                                    className="h-full w-full object-cover"
                                                                />
                                                            ) : (
                                                                student.name
                                                                    ?.charAt(
                                                                        0
                                                                    )
                                                                    ?.toUpperCase() ||
                                                                "?"
                                                            )}
                                                        </span>

                                                        <div className="min-w-0 flex-1">
                                                            <p className="truncate text-sm font-semibold text-[var(--text)]">
                                                                {
                                                                    student.name
                                                                }
                                                            </p>

                                                            <p className="truncate text-xs text-[var(--text-h)]">
                                                                {student.email ||
                                                                    "No email"}
                                                            </p>
                                                        </div>

                                                        <div className="flex flex-wrap gap-1.5">
                                                            {student.courses.map(
                                                                (
                                                                    entry
                                                                ) => (
                                                                    <span
                                                                        key={
                                                                            entry.id
                                                                        }
                                                                        className="grading-chip"
                                                                    >
                                                                        <BookOpen
                                                                            size={
                                                                                11
                                                                            }
                                                                        />
                                                                        {
                                                                            entry.name
                                                                        }
                                                                        {entry.status ===
                                                                        "approved"
                                                                            ? ""
                                                                            : ` · ${entry.status}`}
                                                                    </span>
                                                                )
                                                            )}
                                                        </div>

                                                        <div className="flex shrink-0 gap-2">

                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    openMemberDetail(
                                                                        {
                                                                            ...student,
                                                                            role: "student"
                                                                        }
                                                                    )
                                                                }
                                                                className="crm-btn crm-btn-ghost crm-btn-sm"
                                                            >
                                                                Details
                                                            </button>

                                                            {onGradeStudent && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        onGradeStudent(
                                                                            student
                                                                        )
                                                                    }
                                                                    className="crm-btn crm-btn-primary crm-btn-sm"
                                                                >
                                                                    Grade
                                                                </button>
                                                            )}

                                                        </div>

                                                    </div>
                                                )
                                            )}

                                        </div>
                                    )}

                                </div>
                            )}


                            {loading ? (
                                <div className="crm-empty text-slate-500">
                                    <Loader2
                                        size={26}
                                        className="mx-auto mb-3 animate-spin"
                                    />
                                    Loading the courses...
                                </div>
                            ) : error ? (
                                <div className="crm-empty">

                                    <p className="text-sm text-red-600">
                                        {error}
                                    </p>

                                    <button
                                        type="button"
                                        onClick={loadCourses}
                                        className="crm-btn crm-btn-secondary mt-4"
                                    >
                                        Try again
                                    </button>

                                </div>
                            ) : courses.length === 0 ? (
                                <div className="crm-empty">

                                    <BookOpen
                                        size={50}
                                        className="crm-empty-icon"
                                    />

                                    <p className="text-slate-500">
                                        {isAdmin
                                            ? "No teacher has posted a course yet"
                                            : "No course posted yet"}
                                    </p>

                                </div>
                            ) : visibleCourses.length === 0 ? (
                                <div className="crm-empty">

                                    <Search
                                        size={50}
                                        className="crm-empty-icon"
                                    />

                                    <p className="text-slate-500">
                                        No course matches “
                                        {courseQuery.trim()}”
                                    </p>

                                    <button
                                        type="button"
                                        onClick={() =>
                                            setCourseQuery("")
                                        }
                                        className="crm-btn crm-btn-secondary mt-4"
                                    >
                                        Clear search
                                    </button>

                                </div>
                            ) : (
                                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">

                                    {visibleCourses.map((course) => {
                                        const enrolled =
                                            enrolledIn(course);

                                        const waiting =
                                            waitingOn(course);

                                        const owner =
                                            course.teacher;

                                        return (
                                            <article
                                                key={course._id}
                                                role="button"
                                                tabIndex={0}
                                                onClick={(event) => {
                                                    //the action buttons
                                                    //keep their own
                                                    //handlers: a click
                                                    //that started on one
                                                    //must not also open
                                                    //the roster
                                                    if (
                                                        event.target.closest(
                                                            "button, a"
                                                        )
                                                    ) {
                                                        return;
                                                    }

                                                    setMembersFor(
                                                        course
                                                    );
                                                }}
                                                onKeyDown={(event) => {
                                                    if (
                                                        event.target !==
                                                        event.currentTarget
                                                    ) {
                                                        return;
                                                    }

                                                    if (
                                                        event.key !==
                                                            "Enter" &&
                                                        event.key !== " "
                                                    ) {
                                                        return;
                                                    }

                                                    event.preventDefault();

                                                    setMembersFor(
                                                        course
                                                    );
                                                }}
                                                className="group relative flex cursor-pointer flex-col overflow-hidden rounded-[3px] border border-[var(--border)] bg-[var(--surface)] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-[0_14px_32px_-24px_rgba(44,41,35,0.65)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                                            >

                                                {/* the accent rule rides
                                                    the left edge on
                                                    hover */}
                                                <span
                                                    aria-hidden="true"
                                                    className="absolute inset-y-0 left-0 w-[3px] bg-transparent transition-colors duration-200 group-hover:bg-[var(--accent)]"
                                                />

                                                <div className="flex items-start justify-between gap-3 px-5 pt-5">

                                                    <div className="flex min-w-0 items-start gap-3">

                                                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-soft)] transition-colors duration-200 group-hover:border-[var(--accent)] group-hover:bg-[var(--accent-soft)] group-hover:text-[var(--accent-ink)]">
                                                            <BookOpen
                                                                size={19}
                                                            />
                                                        </span>

                                                        <div className="min-w-0">

                                                            <h3 className="truncate text-[17px] font-bold leading-tight text-slate-900">
                                                                {
                                                                    course.name
                                                                }
                                                            </h3>

                                                            <p className="mt-1.5 inline-flex max-w-full items-center rounded-[2px] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-soft)]">
                                                                <span className="truncate">
                                                                    {isAdmin
                                                                        ? owner?.name ||
                                                                          "No teacher"
                                                                        : course
                                                                              .term1
                                                                              ?.description ||
                                                                          "No term 1 topic"}
                                                                </span>
                                                            </p>

                                                        </div>

                                                    </div>

                                                    <div className="flex shrink-0 gap-1">

                                                        {canPost && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setEditing(
                                                                        course
                                                                    )
                                                                }
                                                                aria-label={`Edit ${course.name}`}
                                                                className="crm-btn-icon text-slate-400 opacity-0 transition-opacity duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--accent-ink)] group-hover:opacity-100 focus-visible:opacity-100"
                                                            >
                                                                <Pencil
                                                                    size={16}
                                                                />
                                                            </button>
                                                        )}

                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                removeCourse(
                                                                    course
                                                                )
                                                            }
                                                            aria-label={`Delete ${course.name}`}
                                                            className="crm-btn-icon shrink-0 text-slate-400 opacity-0 transition-opacity duration-150 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 focus-visible:opacity-100"
                                                        >
                                                            <Trash2
                                                                size={17}
                                                            />
                                                        </button>

                                                    </div>

                                                </div>

                                                {/* who is in it: the
                                                    approved faces, then
                                                    the count */}
                                                <div className="mt-5 flex items-center justify-between gap-3 px-5">

                                                    <StudentFaces
                                                        students={
                                                            enrolled
                                                        }
                                                    />

                                                    <span className="shrink-0 text-xs font-semibold text-[var(--text-soft)]">
                                                        {enrolled.length}{" "}
                                                        {enrolled.length ===
                                                        1
                                                            ? "student"
                                                            : "students"}
                                                    </span>

                                                </div>

                                                <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3.5">

                                                    <div className="flex min-w-0 items-center gap-2.5">

                                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border)] text-[var(--text-h)]">
                                                            <UserRound
                                                                size={15}
                                                            />
                                                        </span>

                                                        <div className="min-w-0">

                                                            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-h)]">
                                                                {isAdmin
                                                                    ? "Teacher"
                                                                    : "Term topics"}
                                                            </p>

                                                            <p className="truncate text-sm font-medium text-slate-800">
                                                                {isAdmin
                                                                    ? owner
                                                                          ?.email ||
                                                                      "—"
                                                                    : [
                                                                          course
                                                                              .term1
                                                                              ?.description,
                                                                          course
                                                                              .term2
                                                                              ?.description
                                                                      ]
                                                                          .filter(
                                                                              Boolean
                                                                          )
                                                                          .join(
                                                                              " · "
                                                                          ) ||
                                                                      "—"}
                                                            </p>

                                                        </div>

                                                    </div>

                                                    <div className="flex shrink-0 items-center gap-2">

                                                        {waiting > 0 && (
                                                            <span className="crm-badge crm-badge-warn">
                                                                {waiting}{" "}
                                                                waiting
                                                            </span>
                                                        )}

                                                        <span className="hidden items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-h)] transition-colors group-hover:text-[var(--accent-ink)] sm:flex">
                                                            Roster
                                                            <ArrowRight
                                                                size={14}
                                                                className="transition-transform duration-200 group-hover:translate-x-0.5"
                                                            />
                                                        </span>

                                                    </div>

                                                </div>

                                            </article>
                                        );
                                    })}

                                </div>
                            )}

                        </div>

                    </div>

                </div>

            </div>


            {/* One course's roster: the registrations the owner answers,
                read-only for an admin. */}
            {membersFor && (
                <CourseRosterPopup
                    key={membersFor._id}
                    course={membersFor}
                    deciding={deciding}
                    canAnswer={!isAdmin}
                    onDecide={(enrollment, status) =>
                        answerRegistration(
                            membersFor,
                            enrollment,
                            status
                        )
                    }
                    onShowDetail={openMemberDetail}
                    onClose={() => setMembersFor(null)}
                />
            )}

            {/* The profile-style detail of one member, rendered last so it
                stacks above the roster it was opened from. Only an admin
                may edit an account, and not from here. */}
            {detailUser && (
                <UserDetailPopup
                    key={detailUser._id}
                    user={detailUser}
                    canEdit={false}
                    classrooms={[]}
                    onEditUser={() => Promise.resolve("")}
                    onClose={() => setDetailUser(null)}
                />
            )}

            {/* editing a posted course, through the dialog the teaching
                page uses, so the two ask for the same fields */}
            {editing && (
                <SubjectModal
                    key={editing._id}
                    subject={editing}
                    saving={saving}
                    onSubmit={handleSave}
                    onClose={() => setEditing(null)}
                />
            )}

        </div>
    );
}

export default CourseManagement;
