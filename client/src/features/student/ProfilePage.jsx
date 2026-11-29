import {
    useEffect,
    useState
} from "react";

import {
    Loader2,
    School,
    UserRound
} from "lucide-react";

import ChangeClassPopup
    from "../../shared/pop-up-notification/ChangeClassPopup";

import ClassMembersPopup
    from "../../shared/pop-up-notification/ClassMembersPopup";

import UserDetailPopup
    from "../../shared/pop-up-notification/UserDetailPopup";

import {
    fetchMyClasses,
    updateMyClassroom
} from "../users/userAPI";

import AchievementsSection
    from "./AchievementsSection";

import useAchievements from "./useAchievements";

import ProfileHero
    from "../users/ProfileHero";

//The grades the server's classroom enum allows, low to high. The server
//validates against the same list (see userModels.js), so this only decides
//what the dropdown offers.
const CLASS_GRADES = ["9", "10", "11", "12"];


function ProfilePage({
    student,
    onStudentChange
}) {
    //the change-class pop-up, or null
    const [showChangeClass, setShowChangeClass] =
        useState(false);

    const [saving, setSaving] = useState(false);

    //shown after a successful switch, because the change is otherwise easy
    //to miss: the grade above looks like any other label
    const [notice, setNotice] = useState("");

    //every class whose roster lists this student, read straight from the
    //server so a student an admin just added to a class sees it here too
    const [myClasses, setMyClasses] = useState([]);

    const [classesLoading, setClassesLoading] =
        useState(true);

    const [classesError, setClassesError] =
        useState("");

    //the classroom whose members window is open, and the one member whose
    //profile-style detail is on top of it
    const [membersFor, setMembersFor] =
        useState(null);

    const [detailUser, setDetailUser] =
        useState(null);

    //the tab bar: Classes first, like the reference's Work tab
    const [tab, setTab] = useState("classes");

    //the account's current badges, for the tab count and the section
    const { achievements: badgeList } = useAchievements();
    const unlockedCount = badgeList.filter(
        (badge) => badge.unlocked
    ).length;

    useEffect(() => {
        let cancelled = false;

        //deferred so the effect body performs no synchronous state
        //updates (setLoading) and the react-hooks lint rule stays quiet
        const timeoutId = setTimeout(async () => {
            try {
                const classes =
                    await fetchMyClasses();

                if (!cancelled) {
                    setMyClasses(classes);
                    setClassesError("");
                }
            } catch (requestError) {
                if (!cancelled) {
                    setClassesError(
                        requestError.message
                    );
                }
            } finally {
                if (!cancelled) {
                    setClassesLoading(false);
                }
            }
        }, 0);

        return () => {
            cancelled = true;

            clearTimeout(timeoutId);
        };
    }, []);

    //The pop-up owns what the student sees while it is open; this owns the
    //request. It returns the reason it refused, or "" when it worked, which
    //is the one thing the dialog reacts to (see ChangeClassPopup.jsx).
    const handleChangeClass = async (classroom) => {
        setSaving(true);

        try {
            //the server writes only the classroom and answers with the
            //updated account, which is also who the shell shows
            const data = await updateMyClassroom(
                classroom
            );

            onStudentChange?.(data.user);

            setNotice(
                `You are now in Grade ${classroom}.`
            );

            setShowChangeClass(false);

            return "";

        } catch (error) {
            //the shared client turns a failed response into an Error
            //carrying the server's message, so it can be shown as it is
            return error.message;

        } finally {
            setSaving(false);
        }
    };

    const openChangeClass = () => {
        setNotice("");

        setShowChangeClass(true);
    };

    //the banner's right side: the three stat columns of the reference,
    //Level, XP and the classroom count, each with its small colored badge
    const stats = [
        {
            label: "Level",
            value: student?.level || 1,
            badge: String(student?.level || 1)
        },
        {
            label: "XP",
            value: (
                student?.xp || 0
            ).toLocaleString(),
            badge:
                String(
                    student?.xp || 0
                ).slice(0, 3) || "0"
        },
        {
            label: "Classes",
            value: classesLoading
                ? "…"
                : myClasses.length,
            badge: classesLoading
                ? "…"
                : String(myClasses.length)
        }
    ];

    return (
        <div className="profile-page">

            {/* the shell's header already names the page, so the banner
                starts directly, like the reference */}
            <ProfileHero
                user={student}
                staff={false}
                /*the grade is kept to the About section: the banner
                  names the role and the classroom only*/
                subline={`Student${
                    student?.className
                        ? ` in Classroom ${student.className}`
                        : student?.classroom
                        ? ` in Grade ${student.classroom}`
                        : ""
                } at SmartEdu.`}
                stats={stats}
                actions={
                    <button
                        type="button"
                        onClick={
                            openChangeClass
                        }
                        className="profile-banner-btn"
                    >
                        Change Grade
                    </button>
                }
                message={
                    notice
                        ? { text: notice }
                        : null
                }
                onAfterChange={(user) =>
                    onStudentChange?.(user)
                }
            />


            {/* the reference's tab bar: Classes carries the count */}
            <div className="profile-tabs">

                <button
                    type="button"
                    onClick={() => setTab("classes")}
                    className={`profile-tab ${
                        tab === "classes"
                            ? "profile-tab-active"
                            : ""
                    }`}
                >
                    My Classes

                    <span className="profile-tab-count">
                        {myClasses.length}
                    </span>
                </button>

                <button
                    type="button"
                    onClick={() => setTab("about")}
                    className={`profile-tab ${
                        tab === "about"
                            ? "profile-tab-active"
                            : ""
                    }`}
                >
                    About
                </button>

                <button
                    type="button"
                    onClick={() => setTab("achievements")}
                    className={`profile-tab ${
                        tab === "achievements"
                            ? "profile-tab-active"
                            : ""
                    }`}
                >
                    Achievements

                    <span className="profile-tab-count">
                        {unlockedCount}
                    </span>
                </button>

            </div>


            {tab === "classes" && (
                <section className="profile-class-section">

                    <div className="profile-section-head">

                        <div>

                            <h2 className="profile-section-title">
                                My Classes
                            </h2>

                            <p className="profile-section-sub">
                                Click a classroom to
                                see its members.
                            </p>

                        </div>

                        <span className="profile-class-count">
                            {myClasses.length}{" "}
                            {myClasses.length === 1
                                ? "class"
                                : "classes"}
                        </span>

                    </div>


                    {classesLoading ? (
                        <div className="py-10 text-center text-[var(--text-soft)]">

                            <Loader2
                                size={32}
                                className="mx-auto mb-3 animate-spin text-[var(--border-strong)]"
                            />

                            <p>
                                Loading your classes...
                            </p>

                        </div>
                    ) : classesError ? (
                        <p
                            role="alert"
                            className="py-6 text-center text-sm text-red-500"
                        >
                            {classesError}
                        </p>
                    ) : myClasses.length === 0 ? (
                        <p className="mt-4 rounded-[2px] border border-[var(--border)] bg-[var(--surface-2)] p-6 text-center text-[12px] text-[var(--text-soft)]">
                            You have not been added
                            to any classroom yet.
                        </p>
                    ) : (
                        <div className="profile-class-grid">

                            {myClasses.map((myClass) => (
                                <button
                                    key={myClass._id}
                                    type="button"
                                    onClick={() => {
                                        setMembersFor(
                                            myClass
                                        );
                                        setDetailUser(null);
                                    }}
                                    aria-label={`Open ${myClass.name} members`}
                                    className="profile-class-card cursor-pointer text-left"
                                >

                                    <div className="profile-class-icon">
                                        <School
                                            size={20}
                                        />
                                    </div>

                                    <div className="min-w-0">

                                        <p className="profile-class-name">
                                            {myClass.name}
                                        </p>

                                        <p className="profile-class-meta">
                                            Grade{" "}
                                            {myClass.grade}
                                            {" · "}
                                            {(myClass.students || [])
                                                .length}{" "}
                                            students
                                        </p>

                                        <p className="profile-class-meta">
                                            {(myClass.teachers || [])
                                                .map(
                                                    (teacher) =>
                                                        teacher.name
                                                )
                                                .join(", ") ||
                                                "No teacher assigned"}
                                        </p>

                                    </div>

                                </button>
                            ))}

                        </div>
                    )}

                </section>
            )}

            {tab === "about" && (
                <section className="profile-class-section">

                    <div className="profile-section-head">

                        <div>

                            <h2 className="profile-section-title">
                                About
                            </h2>

                            <p className="profile-section-sub">
                                Your account details
                                as the school keeps
                                them.
                            </p>

                        </div>

                    </div>


                    <div className="profile-grid">

                        <div className="profile-field">

                            <div className="profile-field-label">

                                <School size={16} />

                                Role

                            </div>

                            <p className="profile-field-value">
                                Student · Grade{" "}
                                {
                                    student?.classroom ||
                                    "—"
                                }
                                {
                                    student?.className
                                        ? " · Classroom " +
                                          student.className
                                        : ""
                                }
                            </p>

                        </div>


                        <div className="profile-field">

                            <div className="profile-field-label">

                                <UserRound size={16} />

                                Grade

                            </div>

                            <p className="profile-field-value">
                                {
                                    student?.classroom ||
                                    "Not assigned"
                                }
                            </p>

                        </div>

                    </div>

                </section>
            )}

            {tab === "achievements" && (
                <AchievementsSection
                    user={student}
                    seeAllTo="/achievements"
                />
            )}


            {/* The members window of one of the student's classes. It opens
                read-only: no add buttons and no removes are offered to a
                signed-in student, only the rosters and the member details.
                A classmate's email and grade are hidden from this viewer. */}
            {membersFor && (
                <ClassMembersPopup
                    key={membersFor._id}
                    classItem={membersFor}
                    allTeachers={[]}
                    canManage={false}
                    canEditRoster={false}
                    hideStudentDetails
                    onUpdateTeam={() => ""}
                    onAddStudents={() => ""}
                    onRemoveStudents={() => ""}
                    onShowDetail={setDetailUser}
                    onClose={() =>
                        setMembersFor(null)
                    }
                />
            )}

            {/* The profile-style detail of one member, rendered last so it
                can stack on top of the members window. */}
            {detailUser && (
                <UserDetailPopup
                    key={detailUser._id}
                    user={detailUser}
                    hideStudentDetails
                    onClose={() =>
                        setDetailUser(null)
                    }
                />
            )}


            {showChangeClass && (
                <ChangeClassPopup
                    currentClassroom={
                        student?.classroom
                    }
                    grades={CLASS_GRADES}
                    saving={saving}
                    onSubmit={handleChangeClass}
                    onClose={() =>
                        setShowChangeClass(false)
                    }
                />
            )}

        </div>
    );
}


export default ProfilePage;
