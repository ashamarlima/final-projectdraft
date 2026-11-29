import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookMarked, BookOpen, LayoutDashboard, MessageCircle, Plus, School, Users, CircleUserRound, LogOut } from "lucide-react";

import AdminDashboard from "./features/dashboard/AdminDashboard";
import ClassManagement from "./features/users/ClassManagement";
import CourseManagement from "./features/subjects/CourseManagement";
import Login from "./features/users/Login";
import UserManagementPage from "./features/users/UserManagementPage";
import MaterialManager from "./features/materials/MaterialManager";
import SubjectsPage from "./features/subjects/SubjectsPage";
import TeachingPage from "./features/subjects/TeachingPage";
import TeacherEventsPage from "./features/events/TeacherEventsPage";
import TeacherGrading from "./features/users/TeacherGrading";
import StudentDashBoard from "./features/student/StudentDashboard";
import VideoInsights from "./features/videos/VideoInsights";
import ProfilePage from "./features/users/ProfilePage";
import ClassChat from "./features/chat/ClassChat";

import {
  getCurrentUser,
  getFilterOptions,
  getTeachers,
  logoutUser
} from "./features/users/userAPI";


//The navigation is two-tier, like the reference design:
//
//  * the left rail holds one icon per section, and
//  * the header shows the CURRENT section's pages as pill tabs, so the
//    tabs on top always belong to what the rail points at.
//
//A section with one page simply shows that single tab. The class chat
//reads the account's roster (an admin crafts nothing in it -- the staff
//who announce meetings are the teachers), so an admin is not offered it
//at all.
//
//meeting sections: id -> rail icon; pages -> the header tabs, each with
//the title/subtitle the content row shows.
const NAV_SECTIONS = [
  {
    //the landing overview
    id: "dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    pages: [
      {
        id: "dashboard",
        label: "Dashboard",
        title: "Dashboard",
        subtitle: "Teacher events and courses across the school"
      }
    ]
  },
  {
    //the two staff views over the accounts: the account list, and the
    //video watch report over it. The list itself is the admin's -- a
    //teacher grades from their own workspace now, so the school-wide
    //account list is not theirs to open.
    id: "users",
    label: "Users",
    icon: Users,
    pages: [
      {
        id: "users",
        label: "User Management",
        roles: ["admin"],
        title: "User Management",
        subtitle: "Accounts, roles and access across the school"
      },
      {
        id: "videos",
        label: "Video Insights",
        title: "Video Watch Insights",
        subtitle: "How long each student really watched"
      }
    ]
  },
  {
    //the rosters: a class an admin builds and assigns teachers to, and
    //the teacher courses students register for. Two pages of one section
    //because both are the same question -- who is in this group -- asked
    //once about classes and once about courses.
    id: "classes",
    label: "Classes",
    icon: School,
    pages: [
      {
        id: "classes",
        label: "Class Management",
        title: "Class Management",
        subtitle: "Create classes and assign their teachers"
      },
      {
        //The class page's course-side twin: same layout, different list. A
        //teacher reads and writes their own courses; an admin reads every
        //teacher's and can remove one, but only the owner answers a
        //registration.
        id: "course-management",
        label: "Course Management",
        title: "Course Management",
        subtitle: "Post courses and manage the students who joined"
      }
    ]
  },
  {
    //the lesson library and the general subject catalogue: the school's
    //own material, which only an admin posts. A teacher's courses live in
    //their own section below, so the two nav bars never mix.
    id: "lessons",
    label: "Lessons",
    icon: BookMarked,
    roles: ["admin"],
    pages: [
      {
        id: "materials",
        label: "Lesson Library",
        title: "Subject Lesson Library",
        subtitle: "Upload and organise the lesson PDFs"
      },
      {
        id: "subjects",
        label: "Subjects",
        title: "Subject Management",
        subtitle: "Each subject's terms, scores and course descriptions"
      }
    ]
  },
  {
    //Everything this teacher posts, in one section: the notices on the
    //board, the courses students register for, and the lesson PDFs that
    //belong to those courses. Posting and deleting both kinds happens
    //here rather than across three separate sections. Students never see
    //this section -- they meet the same posts on their own dashboard.
    id: "activity",
    label: "My Activity",
    icon: BookOpen,
    roles: ["teacher"],
    pages: [
      {
        id: "teacher-events",
        label: "Events",
        title: "My Events",
        subtitle: "Post announcements and remove the ones you no longer need"
      },
      {
        id: "teaching",
        label: "Courses",
        title: "My Courses",
        subtitle: "Post your subject and answer student registrations"
      },
      {
        id: "grading",
        label: "Grading",
        title: "Student Grading",
        subtitle: "Grade your classes and courses, with AI reading the attached paper"
      },
      {
        id: "teacher-materials",
        label: "Lesson PDFs",
        title: "My Lesson PDFs",
        subtitle: "Upload the PDFs for the courses you teach"
      }
    ]
  },
  {
    //two conversation surfaces under one Chat section: a room per class
    //roster, and a room per teacher course for its owner and approved
    //students
    id: "chat",
    label: "Chat",
    icon: MessageCircle,
    pages: [
      {
        id: "chat",
        label: "Class Chat",
        title: "Class Chats",
        subtitle: "One conversation per class roster"
      },
      {
        id: "course-chat",
        label: "Course Chat",
        title: "Course Chats",
        subtitle: "A private room for each teacher course"
      }
    ]
  },
  {
    //profile page
    id: "profile",
    label: "Profile",
    icon: CircleUserRound,
    pages: [
      {
        id: "profile",
        label: "Profile",
        title: "User Profile",
        subtitle: "Manage your account settings"
      }
    ]
  }
];

//The shell around every signed-in page: it decides who is looking at the
//app, which section and page is open, and what the header shows.
//
//Reference data that more than one page needs is fetched here and passed
//down -- classrooms are used by the user list and the lesson library, and
//teachers by class management -- so one request serves all of them. What
//belongs to a single page (the user list itself, its filters and dialogs)
//lives in that page.
function App() {
  const navigate = useNavigate();

  //The header's "Add User" button belongs to the shell but acts on the
  //users page, so that page exposes the one action through a ref.
  const usersPageRef = useRef(null);

  //the signed-in user. Nothing about the session is kept in browser
  //storage: the login token lives in an httpOnly cookie that JavaScript
  //cannot read, so the server is the only source of truth for who we are
  //and whether the session is still alive.
  const [loggedInUser, setLoggedInUser] = useState(null);

  //false until the server has confirmed (or rejected) the session cookie,
  //so a reload does not flash the login page
  const [sessionChecked, setSessionChecked] = useState(false);

  //The open page. The open SECTION is derived from it, so a tab click and
  //a rail click are the same piece of state and can never disagree.
  const [managementPage, setManagementPage] = useState("dashboard");

  //classroom and role filters, and the teacher list for class assignment
  const [classrooms, setClassrooms] = useState([]);
  const [roles, setRoles] = useState([]);
  const [teachers, setTeachers] = useState([]);

  //a student handed from the class page to the grading workspace. The
  //grading page opens that student's mark window once, then clears it.
  const [gradingTarget, setGradingTarget] = useState("");

  //fetch every teacher for class assignment. The users page is told to run
  //this too, because adding, renaming or deleting a teacher changes the
  //list this page hands to ClassManagement.
  const fetchTeachers = useCallback(async () => {
    try {
      const data = await getTeachers();

      setTeachers(data.teachers || []);
    } catch (error) {
      console.error("Error fetching teachers:", error);
    }
  }, []);

  const fetchFilterOptions = useCallback(async () => {
    try {
      const data = await getFilterOptions();

      setClassrooms(data.classrooms || []);
      setRoles(data.roles || []);
    } catch (error) {
      console.error("Error fetching filter options:", error);
    }
  }, []);

  //Fetch the filter options and the teacher list once the session is known.
  //
  //Deferred, like the users page's own load: an effect body that calls a
  //function which sets state synchronously would cascade a second render,
  //which the react-hooks lint rule rejects.
  useEffect(() => {
    if (!loggedInUser || loggedInUser.role === "student") {
      return;
    }

    const timeoutId = setTimeout(() => {
      fetchFilterOptions();
      fetchTeachers();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loggedInUser, fetchFilterOptions, fetchTeachers]);

  //Ask the server who we are, once per page load. The cookie is the only
  //proof of the session, so every reload starts out signed out and stays
  //on the loading screen until this answers.
  useEffect(() => {
    let cancelled = false;

    //an earlier build cached the user in localStorage; drop that value so
    //a stale identity does not outlive the cookie that actually decides
    //the session
    localStorage.removeItem("loggedInUser");

    getCurrentUser()
      .then((data) => {
        if (cancelled) {
          return;
        }

        setLoggedInUser(data.user);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }

        //no valid session cookie: show the login page
        setLoggedInUser(null);
      })
      .finally(() => {
        if (!cancelled) {
          setSessionChecked(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  //logout
  const handleLogout = async () => {
    try {
      //the cookie is httpOnly, so only the server can end the session; a
      //failure here must not trap the user in the app
      await logoutUser();
    } catch (error) {
      console.error("Error logging out:", error);
    }

    //the pages are unmounted by the login gate below, so nothing else has
    //to be reset here; the reference data is dropped so one session does
    //not leave it behind for the next
    setClassrooms([]);
    setRoles([]);
    setTeachers([]);
    setGradingTarget("");
    setManagementPage("dashboard");

    setLoggedInUser(null);

    //leave any deep page (e.g. /notes/:id) so the next login starts on the
    //dashboard
    navigate("/");
  };

  //the class page hands a student to the grading workspace: this opens the
  //page and remembers who to grade, and the page clears the target once it
  //has opened that student's window
  const handleGradeStudent = useCallback((student) => {
    setGradingTarget(
      String(student?._id || student?.id || "")
    );

    setManagementPage("grading");
  }, []);

  const clearGradingTarget = useCallback(
    () => setGradingTarget(""),
    []
  );

  //until the session cookie has been checked, show neither the app nor the
  //login form
  if (!loggedInUser && !sessionChecked) {
    return (
      <div className="crm-loading-screen">
        <div className="crm-brand-mark" aria-hidden="true">
          SE
        </div>

        <p className="crm-loading-text">
          Opening the register
        </p>
      </div>
    );
  }

  //show login page
  if (!loggedInUser) {
    return (
      <Login onLogin={(user) => setLoggedInUser(user)} />
    );
  }

  //a student gets their own shell, not the management pages
  if (loggedInUser.role === "student") {
    return (
      <StudentDashBoard
        student={loggedInUser}
        onLogout={handleLogout}
        onStudentChange={setLoggedInUser}
      />
    );
  }

  const isAdmin = loggedInUser.role === "admin";

  //the rail's sections. A section with `roles` belongs to those roles
  //only: the lesson library and general subjects are the admin's, and the
  //teaching page is the teacher's, so each role gets its own bar. A page
  //can be narrowed the same way inside a shared section (the account list
  //is the admin's, the watch report is both). The class chat is the
  //teachers' room: an admin is on no roster and is not offered it.
  const visibleSections = NAV_SECTIONS.filter(
    (section) =>
      (!section.roles ||
        section.roles.includes(loggedInUser.role)) &&
      !(section.id === "chat" && isAdmin)
  )
    .map((section) => ({
      ...section,
      pages: section.pages.filter(
        (page) =>
          !page.roles ||
          page.roles.includes(loggedInUser.role)
      )
    }))
    .filter((section) => section.pages.length > 0);

  //the section the open page belongs to, and that page's own entry (title,
  //subtitle for the content row and its tab label)
  const activeSection =
    visibleSections.find(
      (section) =>
        section.pages.some(
          (page) => page.id === managementPage
        )
    ) || visibleSections[0];

  const activePage =
    activeSection.pages.find(
      (page) => page.id === managementPage
    ) || activeSection.pages[0];

  //admin and teacher management shell -- the icon rail down the left and
  //the current section's pages as pills in the header, on the same pale
  //canvas the student shell uses so the two roles feel like one product
  return (
    <div className="crm-shell">

      {/* Icon rail: one button per section, logout at the bottom */}
      <aside className="crm-rail">

        <nav
          className="crm-rail-nav"
          aria-label="Sections"
        >

          {visibleSections.map((section) => {
            const Icon = section.icon;
            const isActive =
              section.id === activeSection.id;

            return (
              <button
                key={section.id}
                type="button"
                aria-label={section.label}
                aria-current={
                  isActive ? "page" : undefined
                }
                onClick={() =>
                  //entering a section opens its first page, which is the
                  //same state a tab click sets; there is no second source
                  //of truth for "where am I"
                  setManagementPage(
                    section.pages[0].id
                  )
                }
                className={`crm-rail-item ${
                  isActive
                    ? "crm-rail-item-active"
                    : ""
                }`}
              >
                <Icon size={20} />

                <span className="crm-rail-tip">
                  {section.label}
                </span>
              </button>
            );
          })}

        </nav>

        <div className="crm-rail-footer">

          <button
            type="button"
            aria-label="Log out"
            onClick={handleLogout}
            className="crm-rail-item crm-rail-item-danger"
          >
            <LogOut size={20} />

            <span className="crm-rail-tip">
              Log out
            </span>
          </button>

        </div>

      </aside>


      {/* Main Area */}
      <div className="crm-main">

        {/* Header: brand left, the section's pages as pills in the middle,
            the page's own actions on the right */}
        <header className="crm-header">

          <div className="crm-header-brand">
            <div className="crm-brand-mark" aria-hidden="true">
              SE
            </div>

            <h1 className="crm-brand-name">
              SmartEdu
            </h1>
          </div>

          <nav
            className="crm-topnav"
            aria-label="Pages in this section"
          >

            {activeSection.pages.map((page) => (
              <button
                key={page.id}
                type="button"
                onClick={() =>
                  setManagementPage(page.id)
                }
                aria-current={
                  page.id === activePage.id
                    ? "page"
                    : undefined
                }
                className={`crm-topnav-tab ${
                  page.id === activePage.id
                    ? "crm-topnav-tab-active"
                    : ""
                }`}
              >
                {page.label}
              </button>
            ))}

          </nav>

          <div className="crm-header-actions">

            {/* Admin-only add button, which acts on the users page */}
            {isAdmin && managementPage === "users" && (
              <button
                type="button"
                onClick={() =>
                  usersPageRef.current?.openCreate()
                }
                className="crm-btn crm-btn-primary"
              >
                <Plus size={18} />

                <span className="hidden sm:inline">
                  Add User
                </span>
              </button>
            )}

            {/* the signed-in identity; clicking it opens the profile
                section, where this account edits its details */}
            <button
              type="button"
              onClick={() =>
                setManagementPage("profile")
              }
              title="Profile"
              className="crm-user-chip"
            >
              <div className="crm-user-avatar">
                {loggedInUser.avatar ? (
                  <img src={loggedInUser.avatar} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Users size={12} />
                )}
              </div>
              <p className="crm-user-name">{loggedInUser.name}</p>
            </button>

          </div>

        </header>


        {/* Main Content */}
        <main className="crm-content">

          {/* one centered column every page fills (see .crm-frame): the
              canvas rounds the pale shell and the envelope keeps the page
              in the middle of it rather than against the rail */}
          <div className="crm-frame">

            {/* the open page's title, now that the header holds the tabs
                rather than the page heading */}
            <div className="crm-page-head">
              <div>
                <p className="crm-page-kicker">
                  {activeSection.label}
                </p>

                <h2 className="crm-page-title">
                  {activePage.title}
                </h2>

                <p className="crm-page-subtitle">
                  {activePage.subtitle}
                </p>
              </div>
            </div>

          {/* //render jsx and pass props to the page based on the current managementPage state */}

          {managementPage === "dashboard" ? (

            <AdminDashboard user={loggedInUser} />

          ) : managementPage === "classes" ? (

            <ClassManagement
              teachers={teachers}
              canManage={isAdmin}
              canEditRoster={
                isAdmin ||
                loggedInUser.role === "teacher"
              }
              onGradeStudent={
                loggedInUser.role === "teacher"
                  ? handleGradeStudent
                  : null
              }
            />

          ) : managementPage === "course-management" ? (

            <CourseManagement
              user={loggedInUser}
              onGradeStudent={
                loggedInUser.role === "teacher"
                  ? handleGradeStudent
                  : null
              }
            />

          ) : managementPage === "materials" ? (

            <MaterialManager
              classrooms={classrooms}
              canManage={isAdmin}
            />

          ) : managementPage === "subjects" ? (

            <SubjectsPage
              canManage={isAdmin}
            />

          ) : managementPage === "teacher-events" &&
            loggedInUser.role === "teacher" ? (

            <TeacherEventsPage />

          ) : managementPage === "teaching" &&
            loggedInUser.role === "teacher" ? (

            <TeachingPage
              teacher={loggedInUser}
              onOpenProfile={() =>
                setManagementPage("profile")
              }
              onGradeStudent={handleGradeStudent}
            />

          ) : managementPage === "grading" &&
            loggedInUser.role === "teacher" ? (

            <TeacherGrading
              initialStudentId={gradingTarget}
              onInitialStudentHandled={
                clearGradingTarget
              }
            />

          ) : managementPage === "teacher-materials" &&
            loggedInUser.role === "teacher" ? (

            <MaterialManager
              classrooms={classrooms}
              canManage
              teacherMode
            />

          ) : managementPage === "videos" ? (

            <VideoInsights
              classrooms={classrooms}
            />

          ) : (managementPage === "chat" ||
            managementPage === "course-chat") &&
            !isAdmin ? (

            <ClassChat
              key={managementPage}
              user={loggedInUser}
              mode={
                managementPage === "course-chat"
                  ? "course"
                  : "class"
              }
            />

          ) : managementPage === "profile" ? (

            <ProfilePage
              user={loggedInUser}
              onUserChange={setLoggedInUser}
            />

          ) : (

            <UserManagementPage
              ref={usersPageRef}
              classrooms={classrooms}
              roles={roles}
              canGrade={isAdmin}
              canManage={isAdmin}
              onUsersChanged={fetchTeachers}
            />

          )}

          </div>

        </main>

      </div>

    </div>
  );
}

export default App;
