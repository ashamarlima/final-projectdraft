import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  School,
  Plus,
  Users,
  UserRound,
  BookOpen,
  ArrowRight,
  GraduationCap,
  Search,
  Trash2
} from "lucide-react";
import {
  addStudentsToClass,
  createClass,
  fetchClasses,
  getPublicProfile,
  removeClass,
  removeStudentsFromClass,
  updateClass,
  updateUser
} from "./userAPI";
import { readFormValues } from "../../shared/form/readFormValues";
import ClassMembersPopup from "../../shared/pop-up-notification/ClassMembersPopup";
import UserDetailPopup from "../../shared/pop-up-notification/UserDetailPopup";

//The grades a class can belong to, matching the enum on the server's Class
//model. The create form and the edit dialog both read from here, so the two
//cannot drift apart.
const CLASS_GRADES = ["9", "10", "11", "12"];

//How many student faces a class card shows before the rest become a count.
//The roster itself is a click away, so the card only needs to say who is on
//it, not list everyone.
const FACES_SHOWN = 4;

//A small summary figure, local to this page, built from the shared stat
//classes so it matches the cards on the other management pages.
function ClassStat({ label, value, icon: Icon, tint }) {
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

//The faces on a class card: the first few students, then a count of the
//rest. Names are the title text, so hovering a face names it without the
//card growing.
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

//`canManage` says the viewer may change a class's teacher team (admin
//only on the server); it defaults to false -- read-only is the safe side.
//`canEditRoster` is wider: the assigned teacher may also add to and remove
//from the student list, like the server permits.
//
//The card itself is one click: clicking it opens the members window, which
//holds everything -- the roster, the search and sort, the add and remove
//flows. The only card-level buttons left are the delete action and the
//teacher hover list.
//`onGradeStudent`, when the viewer grades, hands one student to the
//grading workspace (the shell opens that page with the student selected).
//It is left out for an admin, who keeps the account list for edits.
function ClassManagement({
  teachers = [],
  canManage = false,
  canEditRoster = false,
  onGradeStudent = null
}) {
  //The create form is uncontrolled: its values are read once, on submit,
  //so typing a class name does not re-render the class list beside it.
  const formRef = useRef(null);

  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(false);

  //the two searches: one narrows the class cards, the other looks a person
  //up across every roster the page already holds
  const [classQuery, setClassQuery] = useState("");
  const [studentQuery, setStudentQuery] = useState("");

  //the class whose members window is open, or null -- opened by clicking
  //the class card itself
  const [membersFor, setMembersFor] = useState(null);

  //the member whose profile-style detail window is open, or null -- opened
  //from the teacher hover list and from the member cards
  const [detailUser, setDetailUser] = useState(null);

  //Open the detail window on the member's FULL public profile (the same
  //read the leaderboard and poster dialog use), not just the roster row:
  //the row is shown immediately and swapped for the complete profile once
  //the fetch lands. A failed fetch keeps the row data.
  const openMemberDetail = useCallback(async (member) => {
    setDetailUser(member);

    try {
      const profile = await getPublicProfile(member._id);

      setDetailUser({ ...profile });
    } catch {
      // keep the row data already shown
    }
  }, []);

  const loadClasses = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetchClasses();
      setClasses(response.data);

      //returned so the write handlers can refresh an open members window
      //from the same read, instead of holding a stale roster
      return response.data;
    } catch (error) {
      alert(error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    //defer the initial load so the effect body performs no
    //synchronous state updates (loadClasses calls setLoading)
    const timeoutId = setTimeout(() => {
      loadClasses();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadClasses]);

  const handleCreateClass = async (e) => {
    e.preventDefault();

    const values = readFormValues(formRef.current);

    if (
      !values.name ||
      !values.grade ||
      !values.teacher
    ) {
      return alert(
        "Please complete all class information"
      );
    }

    try {
      setLoading(true);

      const response = await createClass({
        name: values.name,
        grade: values.grade,
        teachers: [values.teacher]
      });

      //back to the blanks the form opened with
      formRef.current?.reset();

      await loadClasses();

      //the next thing anyone wants with a fresh class is its members, so
      //open the members window on it
      setMembersFor(response.data);
    } catch (error) {
      alert(error.message);
    } finally {
      setLoading(false);
    }
  };

  //handing the members window its team changes: it forwards the new team
  //ids and keeps itself open, so this returns the reason a write refused
  //("" when it worked) and refreshes both the list and the open window.
  const handleUpdateTeam = async (teacherIds) => {
    try {
      await updateClass(membersFor._id, {
        name: membersFor.name,
        grade: membersFor.grade,
        teachers: teacherIds
      });

      const fresh = await loadClasses();

      setMembersFor(
        (fresh || []).find(
          (classItem) =>
            String(classItem._id) ===
            String(membersFor._id)
        ) || membersFor
      );

      return "";
    } catch (error) {
      return error.message;
    }
  };

  //adding students, requested by the picker inside the members window,
  //same contract: the ids are decided there, this writes and refreshes
  const handleAddStudents = async (studentIds) => {
    try {
      await addStudentsToClass(
        membersFor._id,
        studentIds
      );

      const fresh = await loadClasses();

      setMembersFor(
        (fresh || []).find(
          (classItem) =>
            String(classItem._id) ===
            String(membersFor._id)
        ) || membersFor
      );

      return "";
    } catch (error) {
      return error.message;
    }
  };

  //pulling students off the roster from the members window, same
  //contract: the ids are decided there, the confirm asks there, and this
  //only writes and refreshes
  const handleRemoveStudents = async (studentIds) => {
    try {
      await removeStudentsFromClass(
        membersFor._id,
        studentIds
      );

      const fresh = await loadClasses();

      setMembersFor(
        (fresh || []).find(
          (classItem) =>
            String(classItem._id) ===
            String(membersFor._id)
        ) || membersFor
      );

      return "";
    } catch (error) {
      return error.message;
    }
  };

  //editing a member's profile from the detail window, admin only (canManage
  //is what gates it). The Users page writes through the same route; here
  //the relevant bit is that the member sits on rosters this page shows, so
  //both the window below and the open detail refresh from one fresh read.
  const handleEditMember = async (userId, values) => {
    try {
      const response = await updateUser(
        userId,
        values
      );

      const fresh = await loadClasses();

      setMembersFor(
        (fresh || []).find(
          (classItem) =>
            String(classItem._id) ===
            String(membersFor._id)
        ) || membersFor
      );

      //the detail window keeps showing the member, now with the saved
      //values; null out the stale copy if the write answered nothing
      setDetailUser(response.user || detailUser);

      return "";
    } catch (error) {
      return error.message;
    }
  };

  const handleDeleteClass = async (id) => {
    if (!window.confirm("Are you sure you want to delete this class?")) return;

    try {
      setLoading(true);
      await removeClass(id);
      await loadClasses();
    } catch (error) {
      alert(error.message);
    } finally {
      setLoading(false);
    }
  };

  //a card opens its roster on click or on Enter/Space, but a click that
  //started on the delete button or a teacher entry keeps its own handler
  const openRoster = (classItem) => {
    setMembersFor(classItem);
  };

  const handleCardKey = (classItem, event) => {
    if (event.target !== event.currentTarget) {
      return;
    }

    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }

    event.preventDefault();
    openRoster(classItem);
  };

  //the class cards the class search keeps: the class's own details and the
  //teachers on it, so "12A3", "grade 12" and a teacher's name all find it
  const visibleClasses = useMemo(() => {
    const query = classQuery.trim().toLowerCase();

    if (!query) {
      return classes;
    }

    return classes.filter((classItem) =>
      [
        classItem.name,
        classItem.grade && `grade ${classItem.grade}`,
        ...(classItem.teachers || []).flatMap((teacher) => [
          teacher.name,
          teacher.email
        ])
      ]
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(query)
        )
    );
  }, [classes, classQuery]);

  //one row per student across every roster, carrying the classes they are
  //on. A student on two rosters is still one person, so they are graded
  //once.
  const rosterStudents = useMemo(() => {
    const byId = new Map();

    classes.forEach((classItem) => {
      (classItem.students || []).forEach((student) => {
        const id = String(student._id);

        if (!byId.has(id)) {
          byId.set(id, { ...student, classes: [] });
        }

        byId.get(id).classes.push({
          id: String(classItem._id),
          name: classItem.name,
          grade: classItem.grade
        });
      });
    });

    return [...byId.values()].sort((first, second) =>
      (first.name || "").localeCompare(second.name || "")
    );
  }, [classes]);

  //the student search reaches the name, email, phone, grade and every
  //class they sit on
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
        ...student.classes.flatMap((classItem) => [
          classItem.name,
          `grade ${classItem.grade}`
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

        <ClassStat
          label="Total Classes"
          value={classes.length}
          icon={School}
          tint="crm-tint-green"
        />

        <ClassStat
          label="Teachers"
          value={teachers.length}
          icon={UserRound}
          tint="crm-tint-blue"
        />

        <ClassStat
          label="Total Students"
          value={classes.reduce(
            (total, classItem) =>
              total + (classItem.students?.length || 0),
            0
          )}
          icon={Users}
          tint="crm-tint-purple"
        />

      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">

        {/* Create Class Form: admin only, matching the server */}
        {canManage && (
        <div className="lg:col-span-1">

          <div className="crm-card overflow-hidden">

            <div className="crm-card-head">

              <div className="flex items-center gap-3">

                <div className="flex h-10 w-10 items-center justify-center rounded-[2px] border border-[var(--border)] bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                  <Plus size={20} />
                </div>

                <div>
                  <h2 className="crm-section-title">
                    Create Class
                  </h2>

                  <p className="crm-section-subtitle">
                    Add a new classroom
                  </p>
                </div>

              </div>
            </div>

            <form
              ref={formRef}
              onSubmit={handleCreateClass}
              className="space-y-5 p-6 text-left"
            >

              {/* Class Name */}
              <div>
                <label className="crm-label">
                  Class Name *
                </label>

                <input
                  name="name"
                  type="text"
                  defaultValue=""
                  placeholder="Example: Class 9A"
                  className="crm-input"
                />
              </div>

              {/* Grade */}
              <div>
                <label className="crm-label">
                  Grade *
                </label>

                <select
                  name="grade"
                  defaultValue="9"
                  className="crm-select"
                >
                  {CLASS_GRADES.map((grade) => (
                    <option
                      key={grade}
                      value={grade}
                    >
                      Grade {grade}
                    </option>
                  ))}
                </select>
              </div>

              {/* Assigned Teacher */}
              <div>
                <label className="crm-label">
                  Assign Teacher *
                </label>

                <select
                  name="teacher"
                  defaultValue=""
                  className="crm-select"
                >

                  <option value="">
                    Select teacher
                  </option>

                  {teachers.map(
                    (teacher) => (
                      <option
                        key={teacher._id}
                        value={teacher._id}
                      >
                        {teacher.name}
                      </option>
                    )
                  )}

                </select>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="crm-btn crm-btn-primary w-full"
              >
                <Plus size={18} />
                {loading ? "Saving..." : "Create Class"}
              </button>

            </form>

          </div>
        </div>
        )}

        {/* Existing classes: a teacher sees only the classes assigned to
            them, so one column is enough without the create form */}
        <div className={canManage ? "lg:col-span-2" : "lg:col-span-3"}>

          <div className="crm-card overflow-hidden">

            <div className="crm-card-head">

              <div>
                <h2 className="crm-section-title">
                  Existing Classes
                </h2>

                <p className="crm-section-subtitle">
                  Open a class to see and manage its
                  roster
                </p>
              </div>

              <span className="crm-badge">
                {visibleClasses.length}{" "}
                {visibleClasses.length === 1
                  ? "class"
                  : "classes"}
                {classQuery.trim()
                  ? ` of ${classes.length}`
                  : ""}
              </span>

            </div>

            <div className="p-6">

              {/* two searches: the left one returns class cards, the right
                  one looks a person up and can hand them to grading */}
              <div className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-2">

                <label className="block">
                  <span className="crm-label">
                    Find a class
                  </span>

                  <div className="relative">
                    <Search
                      size={16}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-h)]"
                    />

                    <input
                      type="search"
                      value={classQuery}
                      onChange={(event) =>
                        setClassQuery(event.target.value)
                      }
                      placeholder="Class name, grade or teacher"
                      aria-label="Search classes"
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
                        setStudentQuery(event.target.value)
                      }
                      placeholder="Name, email, phone or class"
                      aria-label="Search students"
                      className="crm-input w-full pl-9"
                    />
                  </div>
                </label>

              </div>


              {/* a student search answers with people, not cards, so the
                  teacher can read the class and open grading in one click */}
              {studentQuery.trim() !== "" && (
                <div className="mb-5 overflow-hidden rounded-[3px] border border-[var(--border)] bg-[var(--surface-2)]">

                  <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2.5">

                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-h)]">
                      {studentMatches.length}{" "}
                      student
                      {studentMatches.length === 1 ? "" : "s"}{" "}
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
                      No student on your rosters matches that.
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
                                src={student.avatar}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              student.name
                                ?.charAt(0)
                                ?.toUpperCase() || "?"
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-[var(--text)]">
                              {student.name}
                            </p>

                            <p className="truncate text-xs text-[var(--text-h)]">
                              {student.email || "No email"}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {student.classes.map((classItem) => (
                              <span
                                key={classItem.id}
                                className="grading-chip"
                              >
                                <GraduationCap size={11} />
                                {classItem.name}
                              </span>
                            ))}
                          </div>

                          <div className="flex shrink-0 gap-2">

                            <button
                              type="button"
                              onClick={() =>
                                openMemberDetail({
                                  ...student,
                                  role:
                                    student.role ||
                                    "student"
                                })
                              }
                              className="crm-btn crm-btn-ghost crm-btn-sm"
                            >
                              Details
                            </button>

                            {onGradeStudent && (
                              <button
                                type="button"
                                onClick={() =>
                                  onGradeStudent(student)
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


              {classes.length === 0 ? (
                <div className="crm-empty">

                  <School
                    size={50}
                    className="crm-empty-icon"
                  />

                  <p className="text-slate-500">
                    No classes created yet
                  </p>

                </div>
              ) : visibleClasses.length === 0 ? (

                <div className="crm-empty">

                  <Search
                    size={50}
                    className="crm-empty-icon"
                  />

                  <p className="text-slate-500">
                    No class matches “{classQuery.trim()}”
                  </p>

                  <button
                    type="button"
                    onClick={() => setClassQuery("")}
                    className="crm-btn crm-btn-secondary mt-4"
                  >
                    Clear search
                  </button>

                </div>
              ) : (

                <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">

                  {visibleClasses.map((classItem) => {
                    const students =
                      classItem.students || [];

                    const classTeachers =
                      classItem.teachers || [];

                    return (
                      <article
                        key={classItem._id}
                        role="button"
                        tabIndex={0}
                        onClick={(event) => {
                          //the action buttons (trash, teacher entry)
                          //keep their own handlers: a click that
                          //started on one of them must not also open
                          //the members window
                          if (
                            event.target.closest(
                              "button, a"
                            )
                          ) {
                            return;
                          }

                          openRoster(classItem);
                        }}
                        onKeyDown={(event) =>
                          handleCardKey(
                            classItem,
                            event
                          )
                        }
                        className="group relative flex cursor-pointer flex-col overflow-hidden rounded-[3px] border border-[var(--border)] bg-[var(--surface)] text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-[0_14px_32px_-24px_rgba(44,41,35,0.65)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                      >

                        {/* the accent rule rides the left edge on
                            hover, marking the card the pointer is
                            over */}
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 left-0 w-[3px] bg-transparent transition-colors duration-200 group-hover:bg-[var(--accent)]"
                        />

                        <div className="flex items-start justify-between gap-3 px-5 pt-5">

                          <div className="flex min-w-0 items-start gap-3">

                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-soft)] transition-colors duration-200 group-hover:border-[var(--accent)] group-hover:bg-[var(--accent-soft)] group-hover:text-[var(--accent-ink)]">
                              <BookOpen size={19} />
                            </span>

                            <div className="min-w-0">

                              <h3 className="truncate text-[17px] font-bold leading-tight text-slate-900">
                                {classItem.name}
                              </h3>

                              <p className="mt-1.5 inline-flex items-center rounded-[2px] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-soft)]">
                                Grade {classItem.grade}
                              </p>

                            </div>

                          </div>

                          {canManage && (
                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteClass(
                                  classItem._id
                                )
                              }
                              aria-label={`Delete ${classItem.name}`}
                              className="crm-btn-icon shrink-0 text-slate-400 opacity-0 transition-opacity duration-150 hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 focus-visible:opacity-100"
                            >
                              <Trash2 size={17} />
                            </button>
                          )}

                        </div>

                        {/* who is on it: the first faces, then the
                            count. The roster itself is in the window
                            a click away. */}
                        <div className="mt-5 flex items-center justify-between gap-3 px-5">

                          <StudentFaces students={students} />

                          <span className="shrink-0 text-xs font-semibold text-[var(--text-soft)]">
                            {students.length}{" "}
                            {students.length === 1
                              ? "student"
                              : "students"}
                          </span>

                        </div>

                        <div className="mt-5 flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3.5">

                          {/* Teachers. Hovering the section shows
                              who they are (name and email), and
                              clicking a hovered teacher opens
                              their full details. */}
                          <div className="group/teachers relative flex min-w-0 items-center gap-2.5">

                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border border-[var(--border)] text-[var(--text-h)]">
                              <UserRound size={15} />
                            </span>

                            <div className="min-w-0">

                              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-h)]">
                                {classTeachers.length > 1
                                  ? "Teachers"
                                  : "Teacher"}
                              </p>

                              <p className="truncate text-sm font-medium text-slate-800">
                                {classTeachers.length
                                  ? classTeachers
                                      .map(
                                        (teacher) =>
                                          teacher.name
                                      )
                                      .join(", ")
                                  : "Unassigned"}
                              </p>

                            </div>

                            {classTeachers.length > 0 && (
                              <div className="pointer-events-none absolute bottom-full left-0 z-20 hidden w-72 pb-2 group-hover/teachers:block">

                                <div className="rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 shadow-[0_18px_40px_-28px_rgba(44,41,35,0.7)]">

                                  <p className="crm-label mb-2">
                                    {classTeachers.length > 1
                                      ? "Teachers of this class"
                                      : "Teacher of this class"}
                                  </p>

                                  <div className="space-y-1">
                                    {classTeachers.map(
                                      (teacher) => (
                                        <button
                                          key={
                                            teacher._id
                                          }
                                          type="button"
                                          onClick={() =>
                                            openMemberDetail(
                                              {
                                                ...teacher,
                                                role: "teacher"
                                              }
                                            )
                                          }
                                          className="flex w-full cursor-pointer items-center gap-3 rounded-[2px] px-2 py-2 text-left transition-colors hover:bg-[var(--surface-2)]"
                                        >
                                          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-ink)]">
                                            {teacher.avatar ? (
                                              <img
                                                src={
                                                  teacher.avatar
                                                }
                                                alt=""
                                                className="h-full w-full object-cover"
                                              />
                                            ) : (
                                              teacher.name
                                                ?.charAt(
                                                  0
                                                )
                                                ?.toUpperCase() ||
                                              "?"
                                            )}
                                          </span>

                                          <span className="min-w-0">
                                            <span className="block truncate text-sm font-medium text-slate-800">
                                              {
                                                teacher.name
                                              }
                                            </span>

                                            <span className="block truncate text-xs text-slate-400">
                                              {
                                                teacher.email
                                              }
                                            </span>
                                          </span>
                                        </button>
                                      )
                                    )}
                                  </div>

                                </div>

                              </div>
                            )}

                          </div>

                          <span className="hidden shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--text-h)] transition-colors group-hover:text-[var(--accent-ink)] sm:flex">
                            Roster
                            <ArrowRight
                              size={14}
                              className="transition-transform duration-200 group-hover:translate-x-0.5"
                            />
                          </span>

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


      {/* The members window, opened by clicking a class card. It holds
          every roster action itself, and opens the detail window for a
          member card. */}
      {membersFor && (
        <ClassMembersPopup
          key={membersFor._id}
          classItem={membersFor}
          allTeachers={teachers}
          canManage={canManage}
          canEditRoster={canEditRoster}
          onUpdateTeam={handleUpdateTeam}
          onAddStudents={handleAddStudents}
          onRemoveStudents={handleRemoveStudents}
          onShowDetail={openMemberDetail}
          onClose={() => setMembersFor(null)}
        />
      )}

      {/* The profile-style detail of one member, rendered last so it can
          stack on top of the members window it was opened from. Only an
          admin gets the edit form (canManage); a teacher opens the same
          window read-only. */}
      {detailUser && (
        <UserDetailPopup
          key={detailUser._id}
          user={detailUser}
          canEdit={canManage}
          classrooms={CLASS_GRADES}
          onEditUser={handleEditMember}
          onClose={() => setDetailUser(null)}
        />
      )}

    </div>
  );
}

export default ClassManagement;
