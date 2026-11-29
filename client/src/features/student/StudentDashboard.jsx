import {
    useEffect,
    useMemo,
    useRef,
    useState
} from "react";

import {
    Navigate,
    NavLink,
    Route,
    Routes,
    useLocation,
    useMatch,
    useParams
} from "react-router-dom";

import {
    Bell,
    BookMarked,
    BookOpen,
    GraduationCap,
    LayoutDashboard,
    Medal,
    MessageCircle,
    LogOut,
    Trophy,
    User,
    Zap
} from "lucide-react";

import DashboardPage
    from "./DashboardPage";

import LearnPage
    from "./LearnPage";

import SubjectPage
    from "./SubjectPage";

import BrowseCoursesPage
    from "./BrowseCoursesPage";

import QuizPage
    from "./QuizPage";

import LeaderboardPage
    from "./LeaderboardPage";

import AchievementsPage
    from "./AchievementsPage";

import ProfilePage
    from "./ProfilePage";
import StudentGrade
    from "./StudentGrade";

import NotesPage
    from "../notes/NotesPage";

import NoteViewPage
    from "../notes/NoteViewPage";

import LessonAIView
    from "../materials/LessonAIView";

import ClassChat
    from "../chat/ClassChat";

import ClassNotifications
    from "../chat/ClassNotifications";

import NotificationDrawer
    from "../chat/NotificationDrawer";

import {
    fetchClassNotifications
} from "../users/userAPI";

import useSubjects
    from "../subjects/useSubjects";

import useApprovedCourses
    from "../subjects/useApprovedCourses";


//page title shown in the content row, keyed by route path
const PAGE_TITLES = {
    "/": "Dashboard",
    "/learn": "Learn history",
    "/courses": "Courses",
    "/chat": "Class Chat",
    "/course-chat": "Course Chat",
    "/notes": "Study Notes",
    "/quizzes": "Quizzes",
    "/leaderboard": "Leaderboard",
    "/achievements": "Achievements",
    "/profile": "Profile",
    "/grades": "My Grades"
};


//The navigation is two-tier, like the admin shell and the reference
//design:
//
//  * the left rail holds one icon per section, logout pinned at the
//    bottom, and
//  * the header shows the CURRENT section's tabs as pills, so the tabs on
//    top always belong to what the rail points at.
//
//Quizzes get their own rail entry, since the study assistant now lives
//on the grades page. Learn shows catalogue subjects as header tabs, while
//approved teacher courses are listed directly below Learn in the rail.
const RAIL_SECTIONS = [
    {
        id: "dashboard",
        label: "Dashboard",
        icon: LayoutDashboard,
        to: "/",
    },
    {
        id: "learn",
        label: "Learn",
        icon: BookOpen,
        to: "/learn",
    },
    {
        id: "courses",
        label: "Courses",
        icon: BookMarked,
        to: "/courses",
    },
    {
        id: "chat",
        label: "Chat",
        icon: MessageCircle,
        to: "/chat",
    },
    {
        id: "leaderboard",
        label: "Leaderboard",
        icon: Trophy,
        to: "/leaderboard",
    },
    {
        id: "achievements",
        label: "Achievements",
        icon: Medal,
        to: "/achievements",
    },
    {
        id: "profile",
        label: "Profile",
        icon: User,
        to: "/profile",
    },
    {
        id: "grades",
        label: "My Grades",
        icon: GraduationCap,
        to: "/grades",
    },
    {
        //the quizzes already sat, kept after the grades so the rail ends
        //on the personal, day-to-day tools rather than opening with them
        id: "quizzes",
        label: "Quizzes",
        icon: Zap,
        to: "/quizzes",
    }
];

//which routes belong to which section, so a deep page (/subjects/Math,
///lessons/:id, /notes/:id) lights the right rail icon and the right tabs.
//Prefix-matched, checked in order: narrower routes first where one prefix
//would otherwise swallow another.
function sectionIdForPathname(pathname) {
    if (pathname.startsWith("/courses")) {
        return "courses";
    }

    if (
        pathname.startsWith("/subjects") ||
        pathname.startsWith("/lessons") ||
        pathname.startsWith("/learn") ||
        pathname.startsWith("/notes")
    ) {
        return "learn";
    }

    if (
        pathname.startsWith("/course-chat")
    ) {
        return "chat";
    }

    if (pathname.startsWith("/quizzes")) {
        return "quizzes";
    }

    const exact = {
        "/": "dashboard",
        "/chat": "chat",
        "/leaderboard": "leaderboard",
        "/achievements": "achievements",
        "/profile": "profile",
        "/grades": "grades"
    };

    return exact[pathname] || "dashboard";
}


//subject detail route (/subjects/:subject)
function SubjectRoute({ student }) {
    const { subject } = useParams();

    return (
        <SubjectPage
            subject={subject}
            student={student}
        />
    );
}


//course learn route (/courses/:courseId). The id is what the page reads,
//so it opens on that course's uploads and nothing from the school library.
function CourseRoute({ student }) {
    const { courseId } = useParams();

    return (
        <SubjectPage
            student={student}
            courseId={courseId}
        />
    );
}


function StudentDashboard({
    student,
    onLogout,
    onStudentChange
}) {
    const location = useLocation();

    const subjectMatch = useMatch(
        "/subjects/:subject"
    );

    const courseMatch = useMatch(
        "/courses/:courseId"
    );

    //The sidebar's subject list is the catalogue, so a subject an admin
    //adds appears here without this shell naming it.
    const { names: subjectNavItems } =
        useSubjects();

    //The teacher courses this student was approved into. Their lesson
    //PDFs sit behind the same subject page as the catalogue's, but their
    //names are not in the catalogue, so without this list those files
    //would only be reachable by typing the URL.
    const {
        courses: approvedCourses,
        refresh: refreshApprovedCourses
    } = useApprovedCourses();

    //Learn's header tabs are catalogue subjects; teacher courses have
    //their own links in the rail.
    const learnSubjects = useMemo(
        () => subjectNavItems.map((name) => ({
            label: name,
            to: `/subjects/${name}`
        })),
        [subjectNavItems]
    );

    //header title for the current route
    let currentTitle = PAGE_TITLES[location.pathname];

    if (!currentTitle) {
        if (subjectMatch) {
            currentTitle =
                subjectMatch.params.subject;
        } else if (courseMatch) {
            currentTitle =
                approvedCourses.find(
                    (course) =>
                        String(course._id) ===
                        String(
                            courseMatch.params
                                .courseId
                        )
                )?.name || "Course";
        } else if (
            location.pathname.startsWith(
                "/notes/"
            )
        ) {
            currentTitle = "Study Notes";
        } else if (
            location.pathname.startsWith(
                "/lessons/"
            )
        ) {
            currentTitle = "Lesson";
        } else {
            currentTitle = "Dashboard";
        }
    }

    //the section this route belongs to, and the tabs its header shows
    const activeSectionId =
        sectionIdForPathname(location.pathname);

    const activeSection =
        RAIL_SECTIONS.find(
            (section) =>
                section.id === activeSectionId
        );

    //Entering the Learn section re-reads the student's courses, so an
    //approval given (or withdrawn) while they were elsewhere shows up
    //without a reload. The ref skips the first render, which the hook has
    //already fetched for.
    const wasInLearnRef = useRef(
        activeSectionId === "learn" ||
            activeSectionId === "courses"
    );

    useEffect(() => {
        const isLearn =
            activeSectionId === "learn" ||
            activeSectionId === "courses";

        if (isLearn && !wasInLearnRef.current) {
            refreshApprovedCourses();
        }

        wasInLearnRef.current = isLearn;
    }, [activeSectionId, refreshApprovedCourses]);

    //Learn's tabs grow a pill per catalogue subject. Courses gets one pill
    //for browsing and one for each approved teacher course.
    const topnavTabs =
        activeSectionId === "dashboard"
            ? [
                {
                    label: "Dashboard",
                    to: "/"
                }
            ]
            : activeSectionId === "learn"
            ? [
                {
                    label: "Learn history",
                    to: "/learn"
                },
                {
                    label: "Study notes",
                    to: "/notes"
                },
                ...learnSubjects
            ]
            : activeSectionId === "courses"
                ? [
                    {
                        label: "Browse courses",
                        to: "/courses"
                    },
                    ...approvedCourses.map((course) => ({
                        label: course.name,
                        to: `/courses/${course._id}`
                    }))
                ]
            : activeSectionId === "chat"
                ? [
                    {
                        label: "Class Chat",
                        to: "/chat"
                    },
                    {
                        label: "Course Chat",
                        to: "/course-chat"
                    }
                ]
                : [
                    {
                        label:
                            activeSection?.label ||
                            "Dashboard",
                        to:
                            activeSection?.to ||
                            "/"
                    }
                ];

    //when a top tab is the one looking at. The learning path also covers
    //its lesson pages (/lessons/:id), a subject tab is exact, and an
    //exact-match route (/) must not swallow every other path.
    const isTabActive = (tab) => {
        if (tab.to === "/") {
            return location.pathname === "/";
        }

        if (tab.to === "/learn") {
            return (
                location.pathname.startsWith(
                    "/learn"
                ) ||
                location.pathname.startsWith(
                    "/lessons"
                )
            );
        }

        if (tab.to === "/courses") {
            return location.pathname === "/courses";
        }

        return (
            location.pathname === tab.to ||
            location.pathname.startsWith(
                `${tab.to}/`
            )
        );
    };

    //the bell panel's state. The unread badge shows how many online-class
    //meetings have been extracted across your classes so far, counted
    //once when the shell mounts; opening the panel clears the badge for
    //the session while the panel itself fetches the full list live.
    const [notificationsOpen, setNotificationsOpen] =
        useState(false);

    const [unreadNotifications, setUnreadNotifications] =
        useState(0);

    const notificationsSeenRef =
        useRef(false);

    //Count the notifications once on mount, and once more every time the
    //panel closes, so the badge catches meetings announced while the
    //student was elsewhere in the app. The panel itself owns the full
    //list; only the count lives here.
    useEffect(() => {
        if (notificationsSeenRef.current) {
            return;
        }

        let cancelled = false;

        fetchClassNotifications()
            .then((data) => {
                if (!cancelled) {
                    setUnreadNotifications(
                        (data.notifications || [])
                            .length
                    );
                }
            })
            .catch((countError) => {
                console.error(
                    "Notification count error:",
                    countError
                );
            });

        return () => {
            cancelled = true;
        };
    }, [notificationsOpen]);

    //opening the panel clears the badge for the session
    const handleBellClick = () => {
        setNotificationsOpen(true);

        //once seen here, the badge stays clear until a reload, which is
        //the same behaviour a real badge has
        notificationsSeenRef.current = true;

        setUnreadNotifications(0);
    };


    return (
        <div className="stu-shell">

            {/* Icon rail: one button per section, logout at the bottom */}
            <aside className="stu-rail">

                <nav
                    className="stu-rail-nav"
                    aria-label="Sections"
                >

                    {RAIL_SECTIONS.filter(
                        (section) => section.id !== "profile"
                    ).map(
                        (section) => {
                            const Icon =
                                section.icon;

                            const isActive =
                                section.id ===
                                activeSectionId;

                            return (
                                <NavLink
                                    key={section.id}
                                    to={section.to}
                                    end={
                                        section.to ===
                                        "/"
                                    }
                                    aria-label={
                                        section.label
                                    }
                                    aria-current={
                                        isActive
                                            ? "page"
                                            : undefined
                                    }
                                    className={`stu-rail-item ${
                                        isActive
                                            ? "stu-rail-item-active"
                                            : ""
                                    }`}
                                >

                                    <Icon
                                        size={20}
                                    />

                                    <span className="stu-rail-tip">
                                        {
                                            section.label
                                        }
                                    </span>

                                </NavLink>
                            );
                        }
                    )}

                </nav>

                <div className="stu-rail-footer">

                    <NavLink
                        to="/profile"
                        aria-label="Profile"
                        aria-current={
                            activeSectionId ===
                            "profile"
                                ? "page"
                                : undefined
                        }
                        className={`stu-rail-item ${
                            activeSectionId ===
                            "profile"
                                ? "stu-rail-item-active"
                                : ""
                        }`}
                    >

                        <User size={20} />

                        <span className="stu-rail-tip">
                            Profile
                        </span>

                    </NavLink>

                    <button
                        type="button"
                        onClick={onLogout}
                        aria-label="Log out"
                        className="stu-rail-item text-red-400 hover:bg-red-50 hover:text-red-600"
                    >

                        <LogOut size={20} />

                        <span className="stu-rail-tip">
                            Log out
                        </span>

                    </button>

                </div>

            </aside>


            {/* Right Side */}
            <div className="stu-main">

                {/* Header: brand left, the section's tabs as pills in the
                    middle, the XP/bell/avatar actions on the right */}
                <header className="stu-header">

                    <div className="stu-header-brand">

                        <div className="stu-brand-mark" aria-hidden="true">
                            SE
                        </div>

                        <h1 className="stu-brand-name">
                            SmartEdu
                        </h1>

                    </div>

                    <nav
                        className="stu-topnav"
                        aria-label="Pages in this section"
                    >

                        {topnavTabs.map(
                            (tab) => (
                                <NavLink
                                    key={tab.to}
                                    to={tab.to}
                                    end={
                                        tab.to ===
                                        "/"
                                    }
                                    aria-current={
                                        isTabActive(
                                            tab
                                        )
                                            ? "page"
                                            : undefined
                                    }
                                    className={`stu-topnav-tab ${
                                        isTabActive(
                                            tab
                                        )
                                            ? "stu-topnav-tab-active"
                                            : ""
                                    }`}
                                >

                                    {
                                        tab.label
                                    }

                                </NavLink>
                            )
                        )}

                    </nav>

                    <div className="stu-header-actions">

                        <div className="stu-level-pill">
                            Level{" "}
                            {student?.level || 1}
                        </div>


                        <div className="stu-xp-pill">

                            <Zap
                                size={16}
                            />

                            {(student?.xp || 0).toLocaleString()}{" "}
                            XP

                        </div>


                        {/* the notifications bell. The badge shows a count
                            until the panel is opened; the panel lists the
                            online-class meetings the AI extracted from
                            the class chat. */}
                        <div className="notif-bell-wrap">

                            <button
                                type="button"
                                onClick={
                                    handleBellClick
                                }
                                aria-label="Class notifications"
                                className="stu-icon-btn"
                            >

                                <Bell
                                    size={20}
                                />

                            </button>

                            {unreadNotifications >
                                0 && (
                                    <span className="notif-bell-badge">
                                        {unreadNotifications}
                                    </span>
                                )}

                        </div>


                        <div className="stu-avatar">

                            {
                                student?.name
                                    ?.charAt(0)
                                    ?.toUpperCase() ||
                                "U"
                            }

                        </div>

                    </div>

                </header>


                {/* the notifications themselves: a window under the header
                    the student can move and resize */}
                {notificationsOpen && (
                    <NotificationDrawer
                        onClose={() =>
                            setNotificationsOpen(false)
                        }
                    >
                        <ClassNotifications
                            onNavigate={() =>
                                setNotificationsOpen(false)
                            }
                        />
                    </NotificationDrawer>
                )}


                {/* Routed Content */}
                <main className="stu-content">

                    {/* one centered column every page fills, same idea as
                        the admin shell's .crm-frame */}
                    <div className="stu-frame">

                        {/* the open page's title, now that the header
                            holds the tabs rather than the page heading */}
                        <div className="mb-6 border-b border-[var(--border)] pb-5">
                            <p className="stu-page-kicker">
                                {
                                    activeSection?.label ||
                                    "Dashboard"
                                }
                            </p>

                            <h2 className="stu-header-title">
                                {
                                    currentTitle
                                }
                            </h2>
                        </div>

                        <Routes>

                        <Route
                            index
                            element={
                                <DashboardPage
                                    student={student}
                                />
                            }
                        />

                        <Route
                            path="learn"
                            element={<LearnPage />}
                        />

                        <Route
                            path="subjects/:subject"
                            element={
                                <SubjectRoute
                                    student={student}
                                />
                            }
                        />

                        {/* A teacher's course on its own route: the
                            page reads the course uploader only. */}
                        <Route
                            path="courses/:courseId"
                            element={
                                <CourseRoute
                                    student={student}
                                />
                            }
                        />

                        {/* Courses a teacher posted, where registering
                            asks that teacher for a place. */}
                        <Route
                            path="courses"
                            element={
                                <BrowseCoursesPage
                                    student={student}
                                />
                            }
                        />

                        {/* One lesson PDF, with its AI assistant,
                            flashcards and quiz. */}
                        <Route
                            path="lessons/:id"
                            element={<LessonAIView />}
                        />

                        {/* the classroom chat: one room per assigned
                            class, scoped server-side to own rosters */}
                        <Route
                            path="chat"
                            element={
                                <ClassChat
                                    user={student}
                                    mode="class"
                                />
                            }
                        />

                        <Route
                            path="course-chat"
                            element={
                                <ClassChat
                                    user={student}
                                    mode="course"
                                />
                            }
                        />

                        <Route
                            path="notes"
                            element={<NotesPage />}
                        />

                        <Route
                            path="notes/:id"
                            element={<NoteViewPage />}
                        />

                        <Route
                            path="quizzes"
                            element={
                                <QuizPage />
                            }
                        />

                        <Route
                            path="leaderboard"
                            element={
                                <LeaderboardPage
                                    student={student}
                                />
                            }
                        />

                        <Route
                            path="achievements"
                            element={
                                <AchievementsPage
                                    student={student}
                                />
                            }
                        />

                        <Route
                            path="profile"
                            element={
                                <ProfilePage
                                    student={student}
                                    onStudentChange={
                                        onStudentChange
                                    }
                                />
                            }
                        />

                        <Route
                            path="grades"
                            element={
                                <StudentGrade
                                    student={student}
                                />
                            }
                        />

                        <Route
                            path="*"
                            element={
                                <Navigate
                                    to="/"
                                    replace
                                />
                            }
                        />

                    </Routes>

                    </div>

                </main>

            </div>

        </div>
    );
}


export default StudentDashboard;
