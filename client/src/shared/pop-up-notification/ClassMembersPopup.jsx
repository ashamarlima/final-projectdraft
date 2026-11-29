import { useMemo, useState } from "react";
import {
    Check,
    Loader2,
    Search,
    UserRound,
    UserPlus,
    Users,
    X
} from "lucide-react";

import { fetchClassCandidates } from "../../features/users/userAPI";
import MemberCard from "./MemberCard";

//How many students the add picker shows at once, as before.
const CANDIDATE_LIMIT = 10;

//The class members window.
//
//It opens when a class card is clicked and shows the whole roster of one
//class: the teachers and the students, each as a member card in the design's
//profile-card shape (portrait, name with a check, role, small chips). A
//search filters both sections in memory, a sort orders each by name, and
//both rosters can be changed in place: teachers as a team while the viewer
//may manage classes, students through the built-in picker while the viewer
//may edit the roster (the admin or an assigned teacher).
//
//The page owns the writes; this window forwards them and shows the reason
//a write refused. No dialog has to be opened elsewhere: the picker for new
//students lives inside this window, same as the teacher picker.
//
//`hideStudentDetails` marks the window as opened by a student: student
//member cards then hide their email and grade chips, and the member
//detail window opened from here does the same. A copy with the section's
//role is handed up, because the class list is populated with names, emails
//and portraits only -- the role the detail window reads lives where the
//card is drawn, not on the person it came from.
function ClassMembersPopup({
    classItem,
    allTeachers,
    canManage,
    canEditRoster,
    hideStudentDetails = false,
    onUpdateTeam,
    onAddStudents,
    onRemoveStudents,
    onShowDetail,
    onClose
}) {
    //the search term filters both sections in memory, and the sort orders
    //each by name
    const [term, setTerm] = useState("");

    //A–Z is the default, matching how class lists are usually read
    const [order, setOrder] = useState("az");

    //the inline "add a teacher" picker, and the ticks it holds
    const [addingTeacher, setAddingTeacher] =
        useState(false);

    const [pickedTeachers, setPickedTeachers] =
        useState([]);

    //the inline add-students picker with its own search and ticks
    const [addingStudent, setAddingStudent] =
        useState(false);

    const [candidates, setCandidates] = useState(
        []
    );

    const [pickedStudents, setPickedStudents] =
        useState([]);

    const [loadingCandidates, setLoadingCandidates] =
        useState(false);

    const [error, setError] = useState("");

    //each section reports its own in-flight member, so a card shows a
    //spinner instead of firing twice
    const [busyId, setBusyId] = useState("");

    //the roster as it is right now. The page swaps in fresh data after
    //every write, so the cards can never disagree with the server.
    const teachers = classItem.teachers || [];
    const students = classItem.students || [];

    //the matches for the typed term, whichever order is chosen
    const withQuery = (people) => {
        const query = term.trim().toLowerCase();

        return query
            ? people.filter(
                  (person) =>
                      person.name
                          ?.toLowerCase()
                          .includes(query) ||
                      person.email
                          ?.toLowerCase()
                          .includes(query)
              )
            : people;
    };

    const byName = (first, second) => {
        const a = (first.name || "").toLowerCase();
        const b = (second.name || "").toLowerCase();

        return order === "az"
            ? a.localeCompare(b)
            : b.localeCompare(a);
    };

    const shownTeachers = useMemo(
        () => [...withQuery(teachers)].sort(byName),
        [teachers, term, order] // eslint-disable-line react-hooks/exhaustive-deps
    );

    const shownStudents = useMemo(
        () => [...withQuery(students)].sort(byName),
        [students, term, order] // eslint-disable-line react-hooks/exhaustive-deps
    );

    //every teacher in the school who is not on this class yet, for the
    //inline picker
    const availableTeachers = allTeachers.filter(
        (teacher) =>
            !teachers.some(
                (assigned) =>
                    String(assigned._id) ===
                    String(teacher._id)
            )
    );

    //the candidates the add-students picker offers: same grade, not
    //already on the roster, optionally narrowed by a search. Read from the
    //server, the same as the previous picker did.
    const loadCandidates = async (term = "") => {
        try {
            setLoadingCandidates(true);

            const data =
                await fetchClassCandidates(
                    classItem._id,
                    term,
                    CANDIDATE_LIMIT
                );

            setCandidates(data.students || []);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoadingCandidates(false);
        }
    };

    //opening the picker reloads it fresh: an already-ticked list over an
    //old roster would re-add students the window no longer shows
    const openStudentPicker = () => {
        setError("");
        setPickedStudents([]);
        setAddingStudent(true);

        loadCandidates("");
    };

    const toggleTeacherPick = (id) => {
        setPickedTeachers((current) =>
            current.includes(id)
                ? current.filter(
                      (chosen) => chosen !== id
                  )
                : [...current, id]
        );
    };

    const toggleStudentPick = (id) => {
        setPickedStudents((current) =>
            current.includes(id)
                ? current.filter(
                      (chosen) => chosen !== id
                  )
                : [...current, id]
        );
    };

    //save the new team of teachers: what the class had plus the ticks
    const handleSaveTeam = async () => {
        if (pickedTeachers.length === 0) {
            setError("Tick at least one teacher to add.");

            return;
        }

        setError("");

        const failure = await onUpdateTeam([
            ...teachers.map((teacher) => teacher._id),
            ...pickedTeachers
        ]);

        if (failure) {
            setError(failure);
        } else {
            setAddingTeacher(false);
            setPickedTeachers([]);
        }
    };

    //handing a teacher off. The server insists a class keeps at least one
    //teacher, so the last card off the team is refused here, where the
    //message can be read, rather than by the API with a cold 400.
    const handleRemoveTeacher = async (user) => {
        if (teachers.length <= 1) {
            setError(
                "A class keeps at least one teacher. Add another teacher first."
            );

            return;
        }

        if (
            !window.confirm(
                `Remove ${user.name} from ${classItem.name}?`
            )
        ) {
            return;
        }

        setError("");
        setBusyId(String(user._id));

        const failure = await onUpdateTeam(
            teachers
                .filter(
                    (teacher) =>
                        String(teacher._id) !==
                        String(user._id)
                )
                .map((teacher) => teacher._id)
        );

        setBusyId("");

        if (failure) {
            setError(failure);
        }
    };

    //adding the ticked students; the page writes and refreshes
    const handleAddStudents = async () => {
        if (pickedStudents.length === 0) {
            setError(
                "Tick at least one student to add."
            );

            return;
        }

        setError("");

        const failure = await onAddStudents(
            pickedStudents
        );

        if (failure) {
            setError(failure);
        } else {
            setAddingStudent(false);
            setPickedStudents([]);
        }
    };

    const handleRemoveStudent = async (user) => {
        if (
            !window.confirm(
                `Remove ${user.name} from ${classItem.name}?`
            )
        ) {
            return;
        }

        setError("");
        setBusyId(String(user._id));

        const failure = await onRemoveStudents([
            user._id
        ]);

        setBusyId("");

        if (failure) {
            setError(failure);
        }
    };

    //a tiny candidate row for the pickers
    const PickRow = ({ person, checked, onToggle }) => (
        <label
            className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-50"
        >
            <input
                type="checkbox"
                checked={checked}
                onChange={onToggle}
                className="h-4 w-4 shrink-0 cursor-pointer accent-blue-600"
            />

            <div
                className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-[10px] font-bold text-blue-600"
            >
                {person.avatar ? (
                    <img
                        src={person.avatar}
                        alt=""
                        className="h-full w-full object-cover"
                    />
                ) : (
                    person.name
                        ?.charAt(0)
                        ?.toUpperCase() ||
                    "?"
                )}
            </div>

            <span
                className="min-w-0 flex-1 truncate"
            >
                {person.name}
            </span>

            <span
                className="truncate text-xs text-slate-400"
            >
                {person.email}
            </span>
        </label>
    );

    return (
        <div className="crm-overlay crm-overlay-wide">

            <div
                role="dialog"
                aria-modal="true"
                aria-label={`${classItem.name} members`}
                className="crm-modal crm-modal-wide"
            >

                <div
                    className="crm-modal-head crm-modal-wide-head"
                >

                    <div>

                        <h2
                            className="crm-modal-title"
                        >
                            {classItem.name}
                        </h2>

                        <p
                            className="crm-page-subtitle"
                        >
                            Grade{" "}
                            {classItem.grade} ·{" "}
                            {teachers.length}{" "}
                            {teachers.length === 1
                                ? "teacher"
                                : "teachers"}{" "}
                            ·{" "}
                            {
                                students.length
                            }{" "}
                            {students.length === 1
                                ? "student"
                                : "students"}
                        </p>

                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="crm-modal-close"
                    >
                        <X size={22} />
                    </button>

                </div>


                <div
                    className="crm-modal-body space-y-6 text-left"
                >

                    {error && (
                        <p
                            role="alert"
                            className="crm-alert crm-alert-error"
                        >
                            {error}
                        </p>
                    )}


                    {/* search + sort, shared by both sections */}
                    <div
                        className="flex flex-col gap-3 sm:flex-row sm:items-center"
                    >
                        <div
                            className="relative w-full sm:flex-1"
                        >
                            <Search
                                size={18}
                                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                            />

                            <input
                                type="search"
                                value={term}
                                onChange={(event) =>
                                    setTerm(
                                        event.target
                                            .value
                                    )
                                }
                                placeholder="Search by name or email"
                                aria-label="Search members"
                                className="crm-input pl-10"
                            />
                        </div>

                        <select
                            value={order}
                            onChange={(event) =>
                                setOrder(
                                    event.target
                                        .value
                                )
                            }
                            aria-label="Sort members"
                            className="crm-select w-full sm:w-40"
                        >
                            <option
                                value="az"
                            >
                                Name A–Z
                            </option>

                            <option
                                value="za"
                            >
                                Name Z–A
                            </option>
                        </select>
                    </div>


                    {/* the team */}
                    <section>
                        <div
                            className="mb-3 flex items-center justify-between"
                        >
                            <div
                                className="flex items-center gap-2"
                            >
                                <div
                                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600"
                                >
                                    <UserRound
                                        size={16}
                                    />
                                </div>

                                <h3
                                    className="text-sm font-bold text-slate-900"
                                >
                                    Teachers

                                    <span
                                        className="ml-1.5 font-medium text-slate-400"
                                    >
                                        (
                                        {
                                            teachers.length
                                        }
                                        )
                                    </span>
                                </h3>
                            </div>

                            {canManage && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPickedTeachers(
                                            []
                                        );

                                        setError("");

                                        setAddingTeacher(
                                            true
                                        );
                                    }}
                                    className="crm-btn crm-btn-secondary crm-btn-sm"
                                >
                                    <UserPlus
                                        size={14}
                                    />

                                    Add teacher
                                </button>
                            )}
                        </div>

                        {addingTeacher && (
                            <div
                                className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                            >
                                <p
                                    className="crm-label mb-2"
                                >
                                    Tick the co-teachers to add
                                </p>

                                {availableTeachers.length ===
                                0 ? (
                                    <p
                                        className="py-2 text-sm text-slate-400"
                                    >
                                        Every teacher is already
                                        on this class.
                                    </p>
                                ) : (
                                    <div
                                        className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2"
                                    >
                                        {availableTeachers.map(
                                            (
                                                teacher
                                            ) => (
                                                <PickRow
                                                    key={
                                                        teacher._id
                                                    }
                                                    person={
                                                        teacher
                                                    }
                                                    checked={pickedTeachers.includes(
                                                        String(
                                                            teacher._id
                                                        )
                                                    )}
                                                    onToggle={() =>
                                                        toggleTeacherPick(
                                                            String(
                                                                teacher._id
                                                            )
                                                        )
                                                    }
                                                />
                                            )
                                        )}
                                    </div>
                                )}

                                <div
                                    className="mt-3 flex gap-3"
                                >
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setAddingTeacher(
                                                false
                                            )
                                        }
                                        className="crm-btn crm-btn-secondary flex-1"
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="button"
                                        onClick={
                                            handleSaveTeam
                                        }
                                        className="crm-btn crm-btn-primary flex-1"
                                    >
                                        <Check
                                            size={16}
                                        />

                                        Add{" "}
                                        {pickedTeachers.length ||
                                            ""}
                                    </button>
                                </div>
                            </div>
                        )}

                        {shownTeachers.length === 0 ? (
                            <div
                                className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400"
                            >
                                {term
                                    ? "No one matches the search."
                                    : "No teachers in this class yet."}
                            </div>
                        ) : (
                            <div
                                className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                            >
                                {shownTeachers.map(
                                    (person) => (
                                        <MemberCard
                                            key={
                                                person._id
                                            }
                                            user={
                                                person
                                            }
                                            role="teacher"
                                            canRemove={
                                                canManage
                                            }
                                            busy={
                                                busyId ===
                                                String(
                                                    person._id
                                                )
                                            }
                                            hideDetails={false}
                                            onRemove={() =>
                                                handleRemoveTeacher(
                                                    person
                                                )
                                            }
                                            onShowDetail={() =>
                                                onShowDetail({
                                                    ...person,
                                                    role: "teacher"
                                                })
                                            }
                                        />
                                    )
                                )}
                            </div>
                        )}
                    </section>


                    {/* the roster */}
                    <section>
                        <div
                            className="mb-3 flex items-center justify-between"
                        >
                            <div
                                className="flex items-center gap-2"
                            >
                                <div
                                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600"
                                >
                                    <Users
                                        size={16}
                                    />
                                </div>

                                <h3
                                    className="text-sm font-bold text-slate-900"
                                >
                                    Students

                                    <span
                                        className="ml-1.5 font-medium text-slate-400"
                                    >
                                        (
                                        {
                                            students.length
                                        }
                                        )
                                    </span>
                                </h3>
                            </div>

                            {canEditRoster && (
                                <button
                                    type="button"
                                    onClick={
                                        openStudentPicker
                                    }
                                    disabled={loadingCandidates}
                                    className="crm-btn crm-btn-secondary crm-btn-sm"
                                >
                                    <UserPlus
                                        size={14}
                                    />

                                    Add students
                                </button>
                            )}
                        </div>

                        {addingStudent && (
                            <div
                                className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                            >
                                <p
                                    className="crm-label mb-2"
                                >
                                    Only Grade{" "}
                                    {classItem.grade}{" "}
                                    students can join this
                                    class.
                                </p>

                                {loadingCandidates ? (
                                    <div
                                        className="flex items-center justify-center gap-2 py-6 text-sm text-slate-400"
                                    >
                                        <Loader2
                                            size={18}
                                            className="animate-spin"
                                        />

                                        Loading
                                        students...
                                    </div>
                                ) : (
                                    <div
                                        className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2"
                                    >
                                        {candidates.length ===
                                        0 ? (
                                            <p
                                                className="py-3 text-center text-sm text-slate-400"
                                            >
                                                No Grade{" "}
                                                {
                                                    classItem.grade
                                                }{" "}
                                                students
                                                available to
                                                add.
                                            </p>
                                        ) : (
                                            candidates.map(
                                                (
                                                    candidate
                                                ) => (
                                                    <PickRow
                                                        key={
                                                            candidate._id
                                                        }
                                                        person={
                                                            candidate
                                                        }
                                                        checked={pickedStudents.includes(
                                                            candidate._id
                                                        )}
                                                        onToggle={() =>
                                                            toggleStudentPick(
                                                                candidate._id
                                                            )
                                                        }
                                                    />
                                                )
                                            )
                                        )}
                                    </div>
                                )}

                                {/* the picker's own search: it reaches the
                                    whole grade, so it goes to the server */}
                                <form
                                    onSubmit={(event) => {
                                        event.preventDefault();

                                        loadCandidates(
                                            event
                                                .currentTarget
                                                .elements
                                                .candidateQuery
                                                .value ||
                                            ""
                                        );
                                    }}
                                    className="mt-3 flex gap-2"
                                >
                                    <input
                                        name="candidateQuery"
                                        type="search"
                                        defaultValue=""
                                        placeholder="Search by name, email or phone"
                                        aria-label="Search students to add"
                                        className="crm-input-sm flex-1"
                                    />

                                    <button
                                        type="submit"
                                        className="crm-btn crm-btn-secondary crm-btn-sm"
                                    >
                                        Search
                                    </button>
                                </form>

                                <div
                                    className="mt-3 flex gap-3"
                                >
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setAddingStudent(
                                                false
                                            )
                                        }
                                        className="crm-btn crm-btn-secondary flex-1"
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        type="button"
                                        onClick={
                                            handleAddStudents
                                        }
                                        className="crm-btn crm-btn-primary flex-1"
                                    >
                                        <Check
                                            size={16}
                                        />

                                        Add{" "}
                                        {pickedStudents.length ||
                                            ""}
                                    </button>
                                </div>
                            </div>
                        )}

                        {shownStudents.length === 0 ? (
                            <div
                                className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400"
                            >
                                {term
                                    ? "No one matches the search."
                                    : "No students in this class yet."}
                            </div>
                        ) : (
                            <div
                                className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                            >
                                {shownStudents.map(
                                    (person) => (
                                        <MemberCard
                                            key={
                                                person._id
                                            }
                                            user={
                                                person
                                            }
                                            role="student"
                                            canRemove={
                                                canEditRoster
                                            }
                                            busy={
                                                busyId ===
                                                String(
                                                    person._id
                                                )
                                            }
                                            hideDetails={
                                                hideStudentDetails
                                            }
                                            onRemove={() =>
                                                handleRemoveStudent(
                                                    person
                                                )
                                            }
                                            onShowDetail={() =>
                                                onShowDetail({
                                                    ...person,
                                                    role: "student"
                                                })
                                            }
                                        />
                                    )
                                )}
                            </div>
                        )}
                    </section>

                </div>

            </div>

        </div>
    );
}

export default ClassMembersPopup;
