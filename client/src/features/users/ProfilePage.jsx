import {
    useEffect,
    useState
} from "react";

import {
    BookOpen,
    School,
    Users,
    UserRound
} from "lucide-react";

import ProfileHero
    from "./ProfileHero";

import {
    EventSubpost
} from "../events/EventSubpost";

import {
    fetchMyClasses,
    getPublicProfile
} from "./userAPI";

import AchievementsSection
    from "../student/AchievementsSection";

import useAchievements
    from "../student/useAchievements";

//The staff profile page.
//
//It is organised as a teacher's own categories -- My Class, About, Events,
//Courses -- because those are the four things a teacher owns: the classes
//they are rostered on, their account, the notices they posted and the
//courses they opened. The events and courses come from the same public
//profile read the dashboard's poster dialog uses, so a post appears here
//the moment it exists, without this page keeping its own copy.
//
//An admin teaches no class and posts neither kind, so they keep the single
//About section and no tab bar.
function ProfilePage({
    user,
    onUserChange
}) {
    const isTeacher =
        user?.role === "teacher";

    //how the role reads as a title
    const roleTitle = isTeacher
        ? "Teacher"
        : "Administrator";

    //the classes that list this member on their roster: what the stat
    //columns count for a teacher (and an empty read for an admin). The
    //same endpoint powers the student page's classroom list.
    const [myClasses, setMyClasses] = useState(null);

    //the events and courses this teacher has posted, read through the same
    //public profile the dashboard's poster dialog opens
    const [posts, setPosts] = useState(null);

    const [postsError, setPostsError] = useState("");

    //the open category, defaulting to the one a teacher acts on day to day
    const [tab, setTab] = useState(
        isTeacher ? "class" : "about"
    );

    const teacherId = isTeacher ? user?._id : null;

    useEffect(() => {
        if (!teacherId) {
            return undefined;
        }

        let cancelled = false;

        //deferred so the effect body performs no synchronous state update
        const timeoutId = setTimeout(async () => {
            try {
                const profile = await getPublicProfile(
                    teacherId
                );

                if (!cancelled) {
                    setPosts({
                        events: profile.events || [],
                        courses: profile.courses || []
                    });
                }
            } catch (loadError) {
                if (!cancelled) {
                    setPostsError(
                        loadError.message ||
                            "Could not load your posts."
                    );
                }
            }
        }, 0);

        return () => {
            cancelled = true;

            clearTimeout(timeoutId);
        };
    }, [teacherId]);

    useEffect(() => {
        let cancelled = false;

        //deferred so the effect body performs no synchronous state
        //updates and the react-hooks lint rule stays quiet
        const timeoutId = setTimeout(async () => {
            try {
                const classes =
                    await fetchMyClasses();

                if (!cancelled) {
                    setMyClasses(classes);
                }
            } catch {
                //the banner simply shows no stats
                if (!cancelled) {
                    setMyClasses(null);
                }
            }
        }, 0);

        return () => {
            cancelled = true;

            clearTimeout(timeoutId);
        };
    }, []);

    //a teacher counts co-taught classes and their combined rosters; an
    //admin has no classes to count, so the side is left out entirely
    const stats =
        isTeacher && myClasses
            ? [
                  {
                      label: "Classes",
                      value: myClasses.length,
                      badge: String(
                          myClasses.length
                      )
                  },
                  {
                      label: "Students",
                      value:
                          myClasses.reduce(
                              (count, cls) =>
                                  count +
                                  (cls.students
                                      ?.length ||
                                      0),
                              0
                          ),
                      badge: String(
                          myClasses.reduce(
                              (count, cls) =>
                                  count +
                                  (cls.students
                                      ?.length ||
                                      0),
                              0
                          )
                      )
                  }
              ]
            : [];

    const postedEvents = posts?.events || [];
    const postedCourses = posts?.courses || [];

    //the account's current badges, for the tab count and the section
    const { achievements: badgeList } = useAchievements();
    const unlockedCount = badgeList.filter(
        (badge) => badge.unlocked
    ).length;


    return (
        <div className="profile-page">

            {/* the shell's header already names the page, so the banner
                starts directly, like the reference */}
            <ProfileHero
                user={user}
                staff
                /*the grade is kept to the About section: the banner
                  names the role only*/
                subline={
                    isTeacher
                        ? `Teacher${
                              user?.classroom
                                  ? ` for Grade ${user.classroom}`
                                  : ""
                          } at SmartEdu.`
                        : "Administrator at SmartEdu, supporting teachers and students."
                }
                stats={stats}
                onAfterChange={(user) =>
                    onUserChange?.(user)
                }
            />


            {/* the teacher's four categories, in the order they are lived
                in: the classes first, then the account, then what the
                account has shared */}
            {isTeacher && (
                <div className="profile-tabs">

                    <button
                        type="button"
                        onClick={() =>
                            setTab("class")
                        }
                        className={`profile-tab ${
                            tab === "class"
                                ? "profile-tab-active"
                                : ""
                        }`}
                    >
                        My Class

                        <span className="profile-tab-count">
                            {(myClasses || []).length}
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={() =>
                            setTab("about")
                        }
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
                        onClick={() =>
                            setTab("events")
                        }
                        className={`profile-tab ${
                            tab === "events"
                                ? "profile-tab-active"
                                : ""
                        }`}
                    >
                        Events

                        {posts && (
                            <span className="profile-tab-count">
                                {postedEvents.length}
                            </span>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() =>
                            setTab("courses")
                        }
                        className={`profile-tab ${
                            tab === "courses"
                                ? "profile-tab-active"
                                : ""
                        }`}
                    >
                        Courses

                        {posts && (
                            <span className="profile-tab-count">
                                {postedCourses.length}
                            </span>
                        )}
                    </button>

                    <button
                        type="button"
                        onClick={() =>
                            setTab("achievements")
                        }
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
            )}


            {/* ---- About: the staff account details ------------------- */}
            {tab === "about" && (
                <section className="profile-class-section">

                    <div className="profile-section-head">

                        <div>

                            <h2 className="profile-section-title">
                                About
                            </h2>

                            <p className="profile-section-sub">
                                Your account details as
                                the school keeps them.
                            </p>

                        </div>

                    </div>

                    <div className="profile-grid">

                        <div className="profile-field">

                            <div className="profile-field-label">

                                <UserRound size={16} />

                                Role

                            </div>

                            <p className="profile-field-value">
                                {roleTitle}
                                {isTeacher &&
                                user?.classroom
                                    ? ` · Grade ${user.classroom}`
                                    : ""}
                            </p>

                        </div>


                        {isTeacher && (

                            <div className="profile-field">

                                <div className="profile-field-label">

                                    <School size={16} />

                                    Grade managing

                                </div>

                                <p className="profile-field-value">
                                    {
                                        user?.classroom ||
                                        "Not assigned"
                                    }
                                </p>

                            </div>
                        )}

                    </div>

                </section>
            )}


            {/* ---- Achievements: the badges this account has earned --- */}
            {isTeacher && tab === "achievements" && (
                <AchievementsSection user={user} />
            )}

            {/* an admin has no tab bar, so the wall sits under About */}
            {!isTeacher && (
                <AchievementsSection user={user} />
            )}


            {/* ---- My Class: the classes this account co-teaches ------ */}
            {isTeacher && tab === "class" && (
                <section className="profile-class-section">

                    <div className="profile-section-head">

                        <div>

                            <h2 className="profile-section-title">
                                My Class
                            </h2>

                            <p className="profile-section-sub">
                                The classes you are
                                assigned to teach.
                            </p>

                        </div>

                        <span className="profile-class-count">
                            {(
                                myClasses || []
                            ).length}{" "}
                            {(
                                myClasses || []
                            ).length === 1
                                ? "class"
                                : "classes"}
                        </span>

                    </div>


                    {myClasses === null ? (
                        <p
                            role="alert"
                            className="py-6 text-center text-sm text-red-500"
                        >
                            Could not load your
                            classes.
                        </p>
                    ) : myClasses.length ===
                      0 ? (
                        <p className="mt-4 rounded-[2px] border border-[var(--border)] bg-[var(--surface-2)] p-6 text-center text-[12px] text-[var(--text-soft)]">
                            You have not been
                            assigned to any class
                            yet.
                        </p>
                    ) : (
                        <div className="profile-class-grid">

                            {myClasses.map(
                                (myClass) => (
                                    <div
                                        key={
                                            myClass._id
                                        }
                                        className="profile-class-card"
                                    >

                                        <div className="profile-class-icon">
                                            <School
                                                size={20}
                                            />
                                        </div>

                                        <div className="min-w-0">

                                            <p className="profile-class-name">
                                                {
                                                    myClass.name
                                                }
                                            </p>

                                            <p className="profile-class-meta">
                                                Grade{" "}
                                                {
                                                    myClass.grade
                                                }
                                                {" · "}
                                                {(
                                                    myClass.students ||
                                                    []
                                                ).length}{" "}
                                                students
                                            </p>

                                            <p className="profile-class-meta">
                                                {(
                                                    myClass.teachers ||
                                                    []
                                                )
                                                    .map(
                                                        (
                                                            teacher
                                                        ) =>
                                                            teacher.name
                                                    )
                                                    .join(
                                                        ", "
                                                    ) ||
                                                    "No teacher assigned"}
                                            </p>

                                        </div>

                                    </div>
                                )
                            )}

                        </div>
                    )}

                </section>
            )}


            {/* ---- Events: the notices this teacher posted ------------ */}
            {isTeacher && tab === "events" && (
                <section className="profile-class-section">

                    <div className="profile-section-head">

                        <div>

                            <h2 className="profile-section-title">
                                Events
                            </h2>

                            <p className="profile-section-sub">
                                The notices your account
                                has shared. Post and remove
                                them from My Activity.
                            </p>

                        </div>

                        {posts && (
                            <span className="profile-class-count">
                                {postedEvents.length}{" "}
                                {postedEvents.length === 1
                                    ? "event"
                                    : "events"}
                            </span>
                        )}

                    </div>


                    {postsError ? (
                        <p
                            role="alert"
                            className="py-6 text-center text-sm text-red-500"
                        >
                            {postsError}
                        </p>
                    ) : !posts ? (
                        <p className="profile-poster-none">
                            Loading your events...
                        </p>
                    ) : postedEvents.length === 0 ? (
                        <p className="profile-poster-none">
                            No events posted yet.
                        </p>
                    ) : (
                        /* the same card the noticeboard shows, at the
                           profile's own size, so the tab reads as a shelf
                           of what the teacher has shared */
                        <div className="profile-posted-mini">

                            {postedEvents.map((event) => (
                                <EventSubpost
                                    key={event._id}
                                    event={event}
                                    poster={user}
                                    showPoster={false}
                                />
                            ))}

                        </div>
                    )}

                </section>
            )}


            {/* ---- Courses: the subjects this teacher opened ---------- */}
            {isTeacher && tab === "courses" && (
                <section className="profile-class-section">

                    <div className="profile-section-head">

                        <div>

                            <h2 className="profile-section-title">
                                Courses
                            </h2>

                            <p className="profile-section-sub">
                                The subjects you posted for
                                students to register in. Manage
                                them from My Activity.
                            </p>

                        </div>

                        {posts && (
                            <span className="profile-class-count">
                                {postedCourses.length}{" "}
                                {postedCourses.length === 1
                                    ? "course"
                                    : "courses"}
                            </span>
                        )}

                    </div>


                    {postsError ? (
                        <p
                            role="alert"
                            className="py-6 text-center text-sm text-red-500"
                        >
                            {postsError}
                        </p>
                    ) : !posts ? (
                        <p className="profile-poster-none">
                            Loading your courses...
                        </p>
                    ) : postedCourses.length === 0 ? (
                        <p className="profile-poster-none">
                            No courses posted yet.
                        </p>
                    ) : (
                        <div className="profile-poster-list">

                            {postedCourses.map((course) => (
                                <div
                                    key={course._id}
                                    className="profile-poster-item"
                                >

                                    <p className="profile-poster-item-title">
                                        {course.name}
                                    </p>

                                    <p className="profile-poster-item-meta">
                                        <BookOpen size={12} />
                                        {course.description ||
                                            "No description"}

                                        {" · "}

                                        <Users size={12} />
                                        {course.students}{" "}
                                        student
                                        {course.students === 1
                                            ? ""
                                            : "s"}
                                    </p>

                                </div>
                            ))}

                        </div>
                    )}

                </section>
            )}

        </div>
    );
}

export default ProfilePage;
