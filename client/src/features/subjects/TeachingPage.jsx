import {
    useCallback,
    useEffect,
    useMemo,
    useState
} from "react";
import {
    Bell,
    BookOpen,
    Check,
    Clock,
    Loader2,
    Mail,
    Pencil,
    Phone,
    Plus,
    RefreshCw,
    Search,
    Trash2,
    Users,
    UserX,
    X
} from "lucide-react";

import SubjectModal from "./components/SubjectModal";
import DeleteSubjectModal from "./components/DeleteSubjectModal";
import CourseRosterPopup from "./components/CourseRosterPopup";
import UserDetailPopup from "../../shared/pop-up-notification/UserDetailPopup";

import {
    createSubject,
    decideEnrollment,
    deleteSubject,
    getTeachingSubjects,
    updateSubject
} from "./subjectsAPI";

import { getPublicProfile } from "../users/userAPI";

//A teacher's own teaching page.
//
//The same Subject record is used everywhere: the courses listed here are
//subjects whose `teacher` is this account. The page is the teacher's side
//of the classroom exchange:
//
//  * their own info, which the Edit button hands back to the profile page,
//  * the subject they teach, posted with the same dialog an admin uses, and
//  * the students who asked to join, each waiting for approve or deny.
//
//The general catalogue is untouched by all of this: it is a different set
//of Subject rows (those with no teacher), so posting a course here never
//changes what an admin uploaded for the whole school.
//
//A course carries the same everyday tools as a class, built for courses
//rather than shared with them: a second search that answers with people,
//a roster window per course, a member's detail window, and the grading
//hand-off. The two systems stay separate -- a class is a roster an admin
//builds, a course fills up from registrations -- but neither leaves a
//teacher without the tool they use on the other.
function TeachingPage({
    teacher,
    onOpenProfile,
    onGradeStudent = null
}) {
    const [subjects, setSubjects] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    //{ tone: "success" | "error", text } | null
    const [feedback, setFeedback] = useState(null);

    const [creating, setCreating] = useState(false);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);

    const [pendingDelete, setPendingDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);

    //the course whose roster window is open, or null
    const [membersFor, setMembersFor] = useState(null);

    //the member whose profile-style detail window is open, or null
    const [detailUser, setDetailUser] = useState(null);

    //the second search: a person across every course, rather than a course
    const [studentQuery, setStudentQuery] = useState("");

    //the registration currently being answered, as course:student
    const [deciding, setDeciding] = useState("");

    //the course search, the shelf filter the overview cards set, and the
    //requests panel the bell opens
    const [search, setSearch] = useState("");
    const [courseFilter, setCourseFilter] = useState("all");
    const [requestsOpen, setRequestsOpen] = useState(false);
    const [requestFilter, setRequestFilter] = useState("all");

    const loadSubjects = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const list = await getTeachingSubjects();

            setSubjects(list);

            //returned so a write handler can refresh the roster window it
            //has open from the same read, instead of a stale copy
            return list;
        } catch (err) {
            setError(
                err.message ||
                    "Unable to load your courses"
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        //defer so the effect body performs no synchronous state update
        const timeoutId = setTimeout(() => {
            loadSubjects();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [loadSubjects]);

    //Open a member on their public profile, the same read the class page
    //and the leaderboard use. The row is shown at once and swapped for the
    //complete profile when the fetch lands; a failed fetch keeps the row.
    const openMemberDetail = useCallback(async (member) => {
        setDetailUser(member);

        try {
            const profile = await getPublicProfile(
                member._id
            );

            setDetailUser({ ...member, ...profile });
        } catch {
            // the row data already shown is enough
        }
    }, []);

    //Every registration across this teacher's courses, flattened once so
    //the bell's panel can filter the same list by status.
    const registrations = useMemo(
        () =>
            subjects.flatMap((subject) =>
                (
                    Array.isArray(subject.enrollments)
                        ? subject.enrollments
                        : []
                ).map((enrollment) => ({
                    subject,
                    enrollment
                }))
            ),
        [subjects]
    );

    const requestCounts = useMemo(
        () =>
            registrations.reduce(
                (counts, { enrollment }) => {
                    const status =
                        enrollment.status || "pending";

                    counts.all += 1;
                    counts[status] =
                        (counts[status] || 0) + 1;

                    return counts;
                },
                {
                    all: 0,
                    pending: 0,
                    approved: 0,
                    denied: 0
                }
            ),
        [registrations]
    );

    const visibleRegistrations =
        requestFilter === "all"
            ? registrations
            : registrations.filter(
                ({ enrollment }) =>
                    enrollment.status === requestFilter
            );

    //the course search covers the subject name and the term topics, which
    //is how a teacher finds "the course with the algebra unit". The
    //overview cards narrow the same list by what is behind each course, so
    //the two filters never contradict one another.
    const searchedSubjects = useMemo(() => {
        const term = search.trim().toLowerCase();

        return subjects.filter((subject) => {
            const enrollments = Array.isArray(
                subject.enrollments
            )
                ? subject.enrollments
                : [];

            if (
                courseFilter === "enrolled" &&
                !enrollments.some(
                    (enrollment) =>
                        enrollment.status === "approved"
                )
            ) {
                return false;
            }

            if (
                courseFilter === "pending" &&
                !enrollments.some(
                    (enrollment) =>
                        enrollment.status === "pending"
                )
            ) {
                return false;
            }

            if (!term) {
                return true;
            }

            return [
                subject.name,
                subject.term1?.description,
                subject.term2?.description
            ]
                .filter(Boolean)
                .some((value) =>
                    String(value)
                        .toLowerCase()
                        .includes(term)
                );
        });
    }, [subjects, search, courseFilter]);

    //One row per person across every course this teacher owns, carrying
    //the courses they registered for and how each was answered. Someone
    //who asked for two courses is still one person, so they are graded
    //once.
    const rosterStudents = useMemo(() => {
        const byId = new Map();

        subjects.forEach((subject) => {
            const enrollments = Array.isArray(
                subject.enrollments
            )
                ? subject.enrollments
                : [];

            enrollments.forEach((enrollment) => {
                const student = enrollment.student;

                if (
                    !student ||
                    typeof student !== "object"
                ) {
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
                    id: String(subject._id),
                    name: subject.name,
                    status:
                        enrollment.status || "pending"
                });
            });
        });

        return [...byId.values()].sort(
            (first, second) =>
                (first.name || "").localeCompare(
                    second.name || ""
                )
        );
    }, [subjects]);

    //a student is found by who they are and by the course they asked for,
    //so "chemistry" answers with the people who registered for it
    const studentMatches = useMemo(() => {
        const query = studentQuery
            .trim()
            .toLowerCase();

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
                    String(value)
                        .toLowerCase()
                        .includes(query)
                )
        );
    }, [rosterStudents, studentQuery]);

    const openCreate = () => {
        setFeedback(null);
        setEditing(null);
        setCreating(true);
    };

    const openEditor = (subject) => {
        setFeedback(null);
        setCreating(false);
        setEditing(subject);
    };

    const closeDialog = () => {
        setCreating(false);
        setEditing(null);
    };

    const handleSave = async (values) => {
        const name = String(values.name || "").trim();

        if (!name) {
            return "Subject name is required";
        }

        const fields = {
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
        };

        const isEdit = Boolean(editing);

        setSaving(true);

        try {
            if (isEdit) {
                await updateSubject(editing._id, fields);
            } else {
                await createSubject(fields);
            }

            closeDialog();

            setFeedback({
                tone: "success",
                text: isEdit
                    ? "Course updated"
                    : "Course posted. Students can now register."
            });

            await loadSubjects();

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

    const confirmDelete = async () => {
        if (!pendingDelete) {
            return;
        }

        const subject = pendingDelete;

        setDeleting(true);

        try {
            await deleteSubject(subject._id);

            //an open roster for the deleted course has nothing left to
            //show
            setMembersFor((current) =>
                current &&
                String(current._id) === String(subject._id)
                    ? null
                    : current
            );

            setPendingDelete(null);

            setFeedback({
                tone: "success",
                text: "Course deleted"
            });

            await loadSubjects();
        } catch (err) {
            setPendingDelete(null);

            setFeedback({
                tone: "error",
                text:
                    err.message ||
                    "Unable to delete that course"
            });
        } finally {
            setDeleting(false);
        }
    };

    const answerRegistration = async (
        subject,
        enrollment,
        status
    ) => {
        const studentId =
            enrollment.student?._id ||
            enrollment.student;

        const key = `${subject._id}:${studentId}`;

        setDeciding(key);
        setFeedback(null);

        try {
            await decideEnrollment(
                subject._id,
                studentId,
                status
            );

            setFeedback({
                tone: "success",
                text:
                    status === "approved"
                        ? "Student approved"
                        : "Student denied",
            });

            const fresh = await loadSubjects();

            //the roster window, when it is the one that asked, takes the
            //fresh course, so its rows and counts agree with the page
            setMembersFor((current) =>
                current &&
                String(current._id) === String(subject._id)
                    ? (fresh || []).find(
                          (entry) =>
                              String(entry._id) ===
                              String(subject._id)
                      ) || current
                    : current
            );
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

    const teacherName = teacher?.name || "Teacher";

    return (
        <div className="space-y-6">

            {/* The teacher's own info: name, contact and account photo.
                Editing hands the user to the profile page, which already
                owns the self-service form. */}
            <div className="crm-card overflow-hidden">

                <div className="h-16 border-b border-[var(--border)] bg-[var(--ink)]" />

                <div className="flex flex-col gap-5 px-6 pb-6 sm:flex-row sm:items-end">

                    <div className="-mt-9 flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-[2px] border-2 border-[var(--surface)] bg-[var(--surface-2)] font-[family-name:var(--heading)] text-2xl font-semibold text-[var(--text-soft)]">
                        {teacher?.avatar ? (
                            <img
                                src={teacher.avatar}
                                alt=""
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            teacherName
                                .charAt(0)
                                .toUpperCase()
                        )}
                    </div>

                    <div className="min-w-0 flex-1 pt-1">

                        <div className="flex flex-wrap items-center gap-2">

                            <h2 className="font-[family-name:var(--heading)] text-xl font-semibold tracking-[-0.015em] text-[var(--text)]">
                                {teacherName}
                            </h2>

                            <span className="crm-badge crm-badge-info">
                                Teacher
                            </span>

                        </div>

                        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-[var(--text-soft)]">

                            <span className="inline-flex items-center gap-1.5">
                                <Mail size={14} />
                                {teacher?.email || "No email"}
                            </span>

                            <span className="inline-flex items-center gap-1.5">
                                <Phone size={14} />
                                {teacher?.phone || "No phone"}
                            </span>

                        </div>

                    </div>

                    <button
                        type="button"
                        onClick={onOpenProfile}
                        className="crm-btn crm-btn-secondary shrink-0"
                    >
                        <Pencil size={16} />
                        Edit my info
                    </button>

                </div>

            </div>


            {/* The overview doubles as a filter, the same reading the
                student's course page uses: each card opens only the
                courses that hold what it counts. */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">

                {[
                    {
                        id: "all",
                        label: "My courses",
                        value: subjects.length,
                        hint: "Everything you posted",
                        Icon: BookOpen
                    },
                    {
                        id: "enrolled",
                        label: "Enrolled students",
                        value: requestCounts.approved,
                        hint: "Accepted into your courses",
                        Icon: Users
                    },
                    {
                        id: "pending",
                        label: "Pending requests",
                        value: requestCounts.pending,
                        hint: "Waiting for your answer",
                        Icon: Clock
                    }
                ].map(({ id, label, value, hint, Icon }) => {
                    const active = courseFilter === id;

                    return (
                        <button
                            key={id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                                setCourseFilter(
                                    id === "all"
                                        ? "all"
                                        : active
                                            ? "all"
                                            : id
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


            {/* The courses' tools: a search over the teacher's own shelf,
                and the bell that opens every registration behind it. */}
            <div className="crm-card flex flex-wrap items-center justify-between gap-3 p-4">

                {/* two searches, like the class page: the left one
                    returns courses, the right one looks a person up
                    across every course and can hand them to grading */}
                <div className="grid w-full max-w-2xl grid-cols-1 gap-3 md:grid-cols-2">

                    <div className="relative">
                        <Search
                            size={15}
                            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-h)]"
                        />

                        <input
                            type="search"
                            value={search}
                            onChange={(event) =>
                                setSearch(
                                    event.target.value
                                )
                            }
                            placeholder="Search your courses or their term topics"
                            aria-label="Search your courses"
                            className="crm-input-sm w-full pl-8"
                        />
                    </div>

                    <div className="relative">
                        <Search
                            size={15}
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
                            placeholder="Find a student in your courses"
                            aria-label="Search students in your courses"
                            className="crm-input-sm w-full pl-8"
                        />
                    </div>

                </div>

                <button
                    type="button"
                    onClick={() => {
                        setRequestFilter("pending");
                        setRequestsOpen(true);
                    }}
                    className="crm-btn crm-btn-secondary relative"
                >
                    <Bell size={16} />
                    Registration requests

                    {requestCounts.pending > 0 && (
                        <span className="crm-badge crm-badge-warn ml-1">
                            {requestCounts.pending}
                        </span>
                    )}
                </button>

                <p className="w-full text-xs text-[var(--text-soft)]">
                    Showing {searchedSubjects.length} of{" "}
                    {subjects.length} course
                    {subjects.length === 1 ? "" : "s"}
                    {courseFilter === "enrolled"
                        ? " · with enrolled students"
                        : courseFilter === "pending"
                            ? " · with requests waiting"
                            : ""}
                    {search.trim()
                        ? ` · matching “${search.trim()}”`
                        : ""}
                </p>

            </div>


            {/* the student search answers with people, not courses, so a
                teacher can read every course a person is on and open
                grading in one click */}
            {studentQuery.trim() !== "" && (
                <div className="crm-card overflow-hidden">

                    <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2.5">

                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-h)]">
                            {studentMatches.length}{" "}
                            student
                            {studentMatches.length === 1
                                ? ""
                                : "s"}{" "}
                            matching “{studentQuery.trim()}”
                        </p>

                        <button
                            type="button"
                            onClick={() => setStudentQuery("")}
                            className="crm-btn crm-btn-ghost crm-btn-sm"
                        >
                            Clear
                        </button>

                    </div>


                    {studentMatches.length === 0 ? (
                        <p className="px-4 py-6 text-center text-sm text-[var(--text-h)]">
                            No student on your courses
                            matches that.
                        </p>
                    ) : (
                        <div className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">

                            {studentMatches.map((student) => (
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
                                            {student.name}
                                        </p>

                                        <p className="truncate text-xs text-[var(--text-h)]">
                                            {student.email ||
                                                "No email"}
                                        </p>
                                    </div>

                                    <div className="flex flex-wrap gap-1.5">
                                        {student.courses.map(
                                            (entry) => (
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
                            ))}

                        </div>
                    )}

                </div>
            )}


            {feedback && (
                <div
                    role="status"
                    className={`crm-alert ${
                        feedback.tone === "success"
                            ? "crm-alert-success"
                            : "crm-alert-error"
                    }`}
                >
                    {feedback.text}
                </div>
            )}


            {/* The courses themselves */}
            <div className="crm-card overflow-hidden">

                <div className="crm-card-head">

                    <div>
                        <h2 className="crm-section-title">
                            My teaching courses
                        </h2>

                        <p className="crm-section-subtitle">
                            Post the subject you teach and
                            the students you have accepted.
                        </p>
                    </div>

                    <div className="flex items-center gap-2">

                        <button
                            type="button"
                            onClick={loadSubjects}
                            disabled={loading}
                            className="crm-btn crm-btn-secondary"
                        >
                            <RefreshCw
                                size={18}
                                className={
                                    loading
                                        ? "animate-spin"
                                        : ""
                                }
                            />
                            <span className="hidden sm:inline">
                                Refresh
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={openCreate}
                            className="crm-btn crm-btn-primary"
                        >
                            <Plus size={18} />
                            <span className="hidden sm:inline">
                                Post a subject
                            </span>
                        </button>

                    </div>

                </div>


                {loading ? (
                    <div className="crm-empty text-slate-500">
                        <Loader2
                            size={26}
                            className="mx-auto mb-3 animate-spin"
                        />
                        Loading your courses...
                    </div>
                ) : error ? (
                    <div className="p-6">
                        <p className="text-sm text-red-600">
                            {error}
                        </p>
                    </div>
                ) : searchedSubjects.length === 0 ? (
                    <div className="crm-empty">
                        <BookOpen
                            size={46}
                            className="crm-empty-icon"
                        />
                        <p className="text-slate-500">
                            {search.trim()
                                ? "No course matches that search."
                                : courseFilter === "enrolled"
                                    ? "No course has an accepted student yet."
                                    : courseFilter === "pending"
                                        ? "No registration is waiting for an answer."
                                        : "You have not posted a course yet. Post the subject you teach so students can register."}
                        </p>

                        {(search.trim() ||
                            courseFilter !== "all") && (
                            <button
                                type="button"
                                onClick={() => {
                                    setSearch("");
                                    setCourseFilter("all");
                                }}
                                className="crm-btn crm-btn-secondary mt-4"
                            >
                                Clear the filter
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="divide-y divide-slate-100">

                        {searchedSubjects.map((subject) => {
                            const enrollments =
                                Array.isArray(
                                    subject.enrollments
                                )
                                    ? subject.enrollments
                                    : [];

                            const enrolled =
                                enrollments.filter(
                                    (enrollment) =>
                                        enrollment.status ===
                                        "approved"
                                );

                            const denied =
                                enrollments.filter(
                                    (enrollment) =>
                                        enrollment.status ===
                                        "denied"
                                );

                            return (
                                <article
                                    key={subject._id}
                                    className="p-6"
                                >

                                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">

                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">

                                                <h3 className="text-lg font-bold text-[#0f3b6e]">
                                                    {subject.name}
                                                </h3>

                                                <span className="crm-badge crm-badge-success">
                                                    {enrolled.length}{" "}
                                                    enrolled
                                                </span>

                                            </div>

                                            <p className="mt-1 text-sm text-slate-500">
                                                Your course ·{" "}
                                                {enrollments.length}{" "}
                                                registration
                                                {enrollments.length ===
                                                1
                                                    ? ""
                                                    : "s"}
                                            </p>
                                        </div>

                                        <div className="flex shrink-0 gap-2">

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    openEditor(
                                                        subject
                                                    )
                                                }
                                                aria-label={`Edit ${subject.name}`}
                                                className="crm-btn crm-btn-icon crm-btn-sm crm-btn-secondary"
                                            >
                                                <Pencil size={16} />
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setFeedback(
                                                        null
                                                    );
                                                    setPendingDelete(
                                                        subject
                                                    );
                                                }}
                                                aria-label={`Delete ${subject.name}`}
                                                className="crm-btn crm-btn-icon crm-btn-sm crm-btn-danger"
                                            >
                                                <Trash2 size={16} />
                                            </button>

                                        </div>

                                    </div>


                                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">

                                        <div className="rounded-xl bg-slate-50 p-4">
                                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                                Term 1
                                            </p>
                                            <p className="mt-1 text-sm text-slate-700">
                                                {subject.term1
                                                    ?.description ||
                                                    "No description"}
                                            </p>
                                        </div>

                                        <div className="rounded-xl bg-slate-50 p-4">
                                            <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                                                Term 2
                                            </p>
                                            <p className="mt-1 text-sm text-slate-700">
                                                {subject.term2
                                                    ?.description ||
                                                    "No description"}
                                            </p>
                                        </div>

                                    </div>


                                    <div className="mt-4 border-t border-slate-100 pt-4">

                                        <div className="flex flex-wrap items-center justify-between gap-2">

                                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                                                <Users size={16} />
                                                Enrolled students
                                            </div>

                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setMembersFor(
                                                        subject
                                                    )
                                                }
                                                aria-label={`Open the ${subject.name} roster`}
                                                className="crm-btn crm-btn-ghost crm-btn-sm"
                                            >
                                                Open roster
                                            </button>

                                        </div>

                                        {enrolled.length === 0 ? (
                                            <p className="mt-2 text-sm text-slate-400">
                                                No student has been
                                                approved for this
                                                course yet.
                                            </p>
                                        ) : (
                                            <div className="mt-3 flex flex-wrap gap-2">
                                                {enrolled.map(
                                                    (enrollment) => {
                                                        const student =
                                                            enrollment.student;

                                                        const studentId =
                                                            student?._id ||
                                                            student;

                                                        return (
                                                            <button
                                                                key={
                                                                    studentId
                                                                }
                                                                type="button"
                                                                onClick={() =>
                                                                    openMemberDetail(
                                                                        {
                                                                            ...student,
                                                                            role: "student"
                                                                        }
                                                                    )
                                                                }
                                                                aria-label={`Open ${student?.name || "student"}'s details`}
                                                                className="inline-flex items-center gap-2 rounded-full border border-emerald-100 bg-emerald-50 py-1 pl-1 pr-3 text-xs font-semibold text-emerald-700 transition-colors hover:border-emerald-300"
                                                            >
                                                                <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-emerald-200 text-[10px] text-emerald-800">
                                                                    {student?.avatar ? (
                                                                        <img
                                                                            src={
                                                                                student.avatar
                                                                            }
                                                                            alt=""
                                                                            className="h-full w-full object-cover"
                                                                        />
                                                                    ) : (
                                                                        (
                                                                            student?.name ||
                                                                            "S"
                                                                        )
                                                                            .charAt(
                                                                                0
                                                                            )
                                                                            .toUpperCase()
                                                                    )}
                                                                </span>

                                                                {student?.name ||
                                                                    "Student"}
                                                            </button>
                                                        );
                                                    }
                                                )}
                                            </div>
                                        )}

                                        {denied.length > 0 && (
                                            <p className="mt-3 text-xs text-slate-400">
                                                {denied.length}{" "}
                                                denied request
                                                {denied.length ===
                                                1
                                                    ? ""
                                                    : "s"}
                                                . A denied student
                                                may ask again.
                                            </p>
                                        )}

                                    </div>

                                </article>
                            );
                        })}

                    </div>
                )}

            </div>


            {/* The registration bell: the same queue, opened over the page
                and narrowed to pending, accepted, denied or all. */}
            {requestsOpen && (
                <div
                    className="crm-overlay"
                    role="presentation"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setRequestsOpen(false);
                        }
                    }}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Course registration requests"
                        className="crm-modal max-w-lg p-0"
                    >
                        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] p-6">
                            <div>
                                <h2 className="crm-modal-title">
                                    Registration requests
                                </h2>

                                <p className="mt-1 text-xs text-[var(--text-soft)]">
                                    Every student who asked to join one of your courses.
                                </p>
                            </div>

                            <button
                                type="button"
                                aria-label="Close requests"
                                onClick={() =>
                                    setRequestsOpen(false)
                                }
                                className="crm-btn crm-btn-icon crm-btn-sm crm-btn-secondary"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="flex flex-wrap gap-2 border-b border-[var(--border)] px-6 py-3">
                            {[
                                ["all", "All"],
                                ["pending", "Pending"],
                                ["approved", "Accepted"],
                                ["denied", "Denied"]
                            ].map(([id, label]) => (
                                <button
                                    key={id}
                                    type="button"
                                    aria-pressed={
                                        requestFilter === id
                                    }
                                    onClick={() =>
                                        setRequestFilter(id)
                                    }
                                    className={`crm-btn crm-btn-sm ${
                                        requestFilter === id
                                            ? "crm-btn-primary"
                                            : "crm-btn-secondary"
                                    }`}
                                >
                                    {label}

                                    <span className="ml-1 text-[10px] opacity-70">
                                        {requestCounts[id] || 0}
                                    </span>
                                </button>
                            ))}
                        </div>

                        <div className="max-h-[60vh] divide-y divide-[var(--border)] overflow-y-auto">
                            {visibleRegistrations.length === 0 ? (
                                <p className="p-6 text-sm text-[var(--text-soft)]">
                                    No registrations in this filter.
                                </p>
                            ) : (
                                visibleRegistrations.map(
                                    ({ subject, enrollment }) => {
                                        const student =
                                            enrollment.student;

                                        const studentId =
                                            student?._id ||
                                            student;

                                        const key = `${subject._id}:${studentId}`;

                                        const busy =
                                            deciding === key;

                                        const status =
                                            enrollment.status ||
                                            "pending";

                                        return (
                                            <div
                                                key={key}
                                                className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                                            >
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-semibold text-[var(--text)]">
                                                        {student?.name ||
                                                            "Student"}
                                                    </p>

                                                    <p className="truncate text-xs text-[var(--text-soft)]">
                                                        {subject.name}
                                                        {student?.email
                                                            ? ` · ${student.email}`
                                                            : ""}
                                                    </p>
                                                </div>

                                                <div className="flex shrink-0 items-center gap-2">
                                                    {status === "pending" ? (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    answerRegistration(
                                                                        subject,
                                                                        enrollment,
                                                                        "approved"
                                                                    )
                                                                }
                                                                disabled={busy}
                                                                className="crm-btn crm-btn-sm crm-btn-success"
                                                            >
                                                                {busy ? (
                                                                    <Loader2
                                                                        size={15}
                                                                        className="animate-spin"
                                                                    />
                                                                ) : (
                                                                    <Check size={15} />
                                                                )}
                                                                Accept
                                                            </button>

                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    answerRegistration(
                                                                        subject,
                                                                        enrollment,
                                                                        "denied"
                                                                    )
                                                                }
                                                                disabled={busy}
                                                                className="crm-btn crm-btn-sm crm-btn-danger"
                                                            >
                                                                {busy ? (
                                                                    <Loader2
                                                                        size={15}
                                                                        className="animate-spin"
                                                                    />
                                                                ) : (
                                                                    <UserX size={15} />
                                                                )}
                                                                Deny
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <span
                                                            className={`crm-badge ${
                                                                status === "approved"
                                                                    ? "crm-badge-success"
                                                                    : "crm-badge-danger"
                                                            }`}
                                                        >
                                                            {status === "approved"
                                                                ? "Accepted"
                                                                : "Denied"}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    }
                                )
                            )}
                        </div>
                    </div>
                </div>
            )}


            {pendingDelete && (
                <DeleteSubjectModal
                    subject={pendingDelete}
                    deleting={deleting}
                    onConfirm={confirmDelete}
                    onCancel={() => setPendingDelete(null)}
                />
            )}


            {(creating || editing) && (
                <SubjectModal
                    key={editing?._id || "new"}
                    subject={editing}
                    saving={saving}
                    onSubmit={handleSave}
                    onClose={closeDialog}
                />
            )}


            {/* one course's roster: registrations the teacher answers and
                students they can look up, kept separate from the class
                page's member window */}
            {membersFor && (
                <CourseRosterPopup
                    key={membersFor._id}
                    course={membersFor}
                    deciding={deciding}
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


            {/* one member's profile-style detail, rendered last so it
                stacks above the roster it was opened from. A teacher reads
                it; editing an account stays an admin's job. */}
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

        </div>
    );
}

export default TeachingPage;
