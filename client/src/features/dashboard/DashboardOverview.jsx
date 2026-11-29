import {
  useCallback,
  useEffect,
  useMemo,
  useState
} from "react";

import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Loader2,
  MapPin,
  Search
} from "lucide-react";

import {
  getEvents
} from "../events/eventsAPI";

import {
  CourseSubpost,
  EventSubpost
} from "../events/EventSubpost";

import {
  eventPhase,
  formatEventShort
} from "../events/eventTime";

import {
  enrollInSubject,
  getCourseCatalogue,
  getTeachingSubjects
} from "../subjects/subjectsAPI";

import PosterProfilePopup
  from "./PosterProfilePopup";

//the featured rail walks the three nearest upcoming events
const FEATURED_LIMIT = 3;

function eventStart(event) {
  const date = new Date(event?.startsAt ?? "");

  return Number.isNaN(date.getTime()) ? null : date;
}

//An event is a window, not a point: it is on the board from the moment it
//is posted until its end time passes. Finished events are dropped server
//side too; this keeps a just-created post honest until the next read.
function isOnBoard(event) {
  return eventPhase(event) !== "ended";
}

//The event that starts soonest leads. A running event sorts by the time
//it began, so the shelf does not reshuffle while it is live.
function sortBySoonest(events) {
  return [...events].sort((first, second) => {
    const firstDate = eventStart(first);
    const secondDate = eventStart(second);

    return (
      (firstDate ? firstDate.getTime() : 0) -
      (secondDate ? secondDate.getTime() : 0)
    );
  });
}

//A teacher's own course arrives without its owner populated, so the
//signed-in teacher stands in for the poster.
function coursePoster(course, user) {
  const teacher =
    course.teacher && typeof course.teacher === "object"
      ? course.teacher
      : null;

  return teacher || (user?.role === "teacher" ? user : null);
}

//An event shows how it is attended; a course shows the grade it is being
//read in, which for a student is their own year.
function courseLabel(course, user) {
  if (user?.role === "student") {
    return user?.grade ? `Grade ${user.grade}` : "All grades";
  }

  return user?.role === "teacher" ? "Your course" : "All grades";
}

function pendingEnrollments(course) {
  const enrollments = Array.isArray(course.enrollments)
    ? course.enrollments
    : [];

  return enrollments.filter(
    (enrollment) => enrollment.status === "pending"
  ).length;
}

function PersonAvatar({ person, className }) {
  const initial = String(person?.name || "T")
    .charAt(0)
    .toUpperCase();

  return (
    <span className={className}>
      {person?.avatar ? (
        <img src={person.avatar} alt="" />
      ) : (
        initial
      )}
    </span>
  );
}

//The featured card: one upcoming event at a time, with the poster's
//picture filling the angled panel. Hovering the picture fades and lifts
//the teacher strip out of the bottom edge.
function SpotlightEvent({
  event,
  position,
  total,
  direction,
  onPrev,
  onNext,
  onOpenPoster
}) {
  const teacher =
    event.teacher && typeof event.teacher === "object"
      ? event.teacher
      : null;

  const isOnline = event.mode === "online";

  return (
    <article
      className="ev-spotlight"
      aria-roledescription="carousel"
      aria-label="Upcoming events"
    >

      <div className="ev-spotlight-copy">

        <div className="ev-spotlight-meta">
          <span className="ev-mode-chip">
            {isOnline ? "Online" : "On campus"}
          </span>

          {eventPhase(event) === "live" && (
            <span className="ev-live-chip">
              Live now
            </span>
          )}

          <span className="ev-spotlight-date">
            <CalendarDays size={13} />
            {formatEventShort(event)}
          </span>
        </div>

        <h3 className="ev-spotlight-title">
          {event.title}
        </h3>

        <p className="ev-spotlight-desc">
          {event.description}
        </p>

        <div className="ev-spotlight-actions">

          {isOnline && event.meetingUrl ? (
            <a
              href={event.meetingUrl}
              target="_blank"
              rel="noreferrer"
              className="ev-join"
            >
              Join now!
              <span className="ev-join-dot">
                <ArrowUpRight size={16} />
              </span>
            </a>
          ) : (
            <span className="ev-join ev-join-static">
              <MapPin size={15} />
              {event.location || "Venue to be announced"}
            </span>
          )}

        </div>

        {total > 1 && (
          <div className="ev-spotlight-nav">

            <button
              type="button"
              onClick={onPrev}
              className="ev-nav-btn"
              aria-label="Previous upcoming event"
            >
              <ChevronLeft size={18} />
            </button>

            <span className="ev-nav-count">
              {position} / {total}
            </span>

            <button
              type="button"
              onClick={onNext}
              className="ev-nav-btn"
              aria-label="Next upcoming event"
            >
              <ChevronRight size={18} />
            </button>

          </div>
        )}

      </div>

      <div className="ev-spotlight-picture">

        <div
          key={event._id}
          className={`ev-spotlight-slide ev-slide-${direction}`}
        >
          <PersonAvatar
            person={teacher}
            className="ev-spotlight-avatar"
          />
        </div>

        <button
          type="button"
          className="ev-spotlight-teacher"
          onClick={() => onOpenPoster?.(teacher)}
          aria-label={`Open ${
            teacher?.name || "Teacher"
          }'s profile`}
        >
          <PersonAvatar
            person={teacher}
            className="ev-avatar ev-avatar-sm"
          />

          <span className="ev-stamp-text">
            <span className="ev-stamp-label">
              Posted by
            </span>
            <span className="ev-stamp-name">
              {teacher?.name || "Teacher"}
            </span>
            {teacher?.email && (
              <span className="ev-stamp-mail">
                {teacher.email}
              </span>
            )}
          </span>
        </button>

      </div>

    </article>
  );
}

function DashboardOverview({
  user,
  onBrowseCourses
}) {
  const [events, setEvents] = useState([]);
  const [courses, setCourses] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  //which of the featured upcoming events is on show
  const [slide, setSlide] = useState(0);
  const [slideDirection, setSlideDirection] = useState("next");

  //the course whose Register button is working, and the answer to the
  //last registration this student sent
  const [registering, setRegistering] = useState("");
  const [courseFeedback, setCourseFeedback] = useState(null);

  //the poster whose profile dialog is open, from any card's stamp
  const [poster, setPoster] = useState(null);

  //narrows the teacher-course shelf to a name or a term topic
  const [courseSearch, setCourseSearch] = useState("");

  //Which shelf is open. The board and the courses are two different reads
  //with different columns -- one is a shelf of posts, the other a roster of
  //registrations -- so they get a tab each and only the chosen one is
  //drawn, the same pattern the profile page uses.
  const [tab, setTab] = useState("events");

  const userRole = user?.role;

  const visibleCourses = useMemo(() => {
    const term = courseSearch.trim().toLowerCase();

    if (!term) {
      return courses;
    }

    return courses.filter((course) =>
      [
        course.name,
        course.teacher?.name,
        course.term1?.description,
        course.term2?.description
      ]
        .filter(Boolean)
        .some((value) =>
          String(value).toLowerCase().includes(term)
        )
    );
  }, [courses, courseSearch]);

  //only a student registers for a teacher's course; staff read the same
  //grid as a directory
  const canRegisterCourse = userRole === "student";

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const courseRequest =
        userRole === "teacher"
          ? getTeachingSubjects()
          : getCourseCatalogue();

      const [eventList, courseList] =
        await Promise.all([
          getEvents(),
          courseRequest
        ]);

      setEvents(eventList);
      setCourses(courseList);
      setSlide(0);
    } catch (loadError) {
      console.error(
        "Dashboard load error:",
        loadError
      );

      setError(
        loadError.message ||
          "Unable to load the dashboard"
      );
    } finally {
      setLoading(false);
    }
  }, [userRole]);

  useEffect(() => {
    //defer so the effect body performs no synchronous state update
    const timeoutId = setTimeout(() => {
      loadDashboard();
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [loadDashboard]);

  //the board holds what is still to come and what is running now, soonest
  //first: an event leaves the moment its window closes
  const boardEvents = useMemo(
    () => sortBySoonest(events.filter(isOnBoard)),
    [events]
  );

  const featuredEvents = boardEvents.slice(
    0,
    FEATURED_LIMIT
  );

  const featuredIndex = featuredEvents.length
    ? ((slide % featuredEvents.length) +
        featuredEvents.length) %
      featuredEvents.length
    : 0;

  const featured =
    featuredEvents[featuredIndex] || null;

  const moveSlide = (step) => {
    if (featuredEvents.length < 2) {
      return;
    }

    setSlideDirection(step > 0 ? "next" : "prev");

    setSlide(
      (current) =>
        (current + step + featuredEvents.length) %
        featuredEvents.length
    );
  };

  //A student registers for a teacher's course from the card itself. The
  //status the server answers with is the only source of truth for their
  //standing, so the card shows that rather than a guess.
  const registerCourse = async (course) => {
    setRegistering(course._id);
    setCourseFeedback(null);

    try {
      const result = await enrollInSubject(course._id);

      setCourses((current) =>
        current.map((entry) =>
          entry._id === course._id
            ? {
                ...entry,
                myEnrollment:
                  result.status || "pending"
              }
            : entry
        )
      );

      setCourseFeedback({
        tone: "success",
        text: `Registration sent to ${
          course.teacher?.name || "your teacher"
        }. You will see the answer here.`
      });
    } catch (registerError) {
      setCourseFeedback({
        tone: "error",
        text:
          registerError.message ||
          "Unable to send your registration"
      });
    } finally {
      setRegistering("");
    }
  };

  const firstName =
    String(user?.name || "there")
      .split(" ")[0];

  const eventPanel = (
    <section className="dashboard-section dashboard-events">

      <div className="dashboard-section-head">

        <div>
          <p className="dashboard-eyebrow">
            Noticeboard
          </p>

          <h2 className="dashboard-section-title">
            Events
          </h2>

          <p className="dashboard-section-sub">
            Each event stays on the board from the
            moment it is posted until its end time,
            then leaves on its own.
          </p>
        </div>

        <span className="dashboard-count">
          {boardEvents.length} on the board
        </span>

      </div>

      {loading ? (
        <div className="dashboard-loading">
          <Loader2
            size={20}
            className="animate-spin"
          />
          Loading events and courses...
        </div>
      ) : !featured ? (
        <div className="dashboard-empty">
          <CalendarDays size={30} />
          <p>No events on the board right now.</p>
          <span>
            {userRole === "teacher"
              ? "Post an event from My Activity. It stays up here until it ends."
              : "Teacher events appear here until they finish."}
          </span>
        </div>
      ) : (
        <>

          <div className="ev-featured">
            <SpotlightEvent
              event={featured}
              position={featuredIndex + 1}
              total={featuredEvents.length}
              direction={slideDirection}
              onPrev={() => moveSlide(-1)}
              onNext={() => moveSlide(1)}
              onOpenPoster={setPoster}
            />
          </div>

          <div className="event-grid">
            {boardEvents.map((event) => (
              <EventSubpost
                key={event._id}
                event={event}
                onOpenPoster={setPoster}
              />
            ))}
          </div>

        </>
      )}

    </section>
  );

  return (
    <div className="dashboard-page">

      <section className="dashboard-hero">

        <div className="dashboard-hero-copy">

          <p className="dashboard-eyebrow">
            School noticeboard
          </p>

          <h1 className="dashboard-title">
            Good to see you, {firstName}.
          </h1>

          <p className="dashboard-lede">
            The latest teacher events and the courses
            running across the school.
          </p>

        </div>

      </section>

      {error && (
        <div
          role="alert"
          className="crm-alert crm-alert-error"
        >
          {error}
        </div>
      )}

      <div
        className="seg-tabs"
        role="tablist"
        aria-label="Dashboard sections"
      >

        <button
          type="button"
          role="tab"
          aria-selected={tab === "events"}
          onClick={() => setTab("events")}
          className={`seg-tab ${
            tab === "events"
              ? "seg-tab-active"
              : ""
          }`}
        >
          Events

          <span className="seg-tab-count">
            {boardEvents.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === "courses"}
          onClick={() => setTab("courses")}
          className={`seg-tab ${
            tab === "courses"
              ? "seg-tab-active"
              : ""
          }`}
        >
          Courses

          <span className="seg-tab-count">
            {courses.length}
          </span>
        </button>

      </div>

      {tab === "events" && (
        <div className="dashboard-events-layout dashboard-events-layout-single">

          {eventPanel}

        </div>
      )}

      {tab === "courses" && (
      <section className="dashboard-section">

        <div className="dashboard-section-head">

          <div>
            <p className="dashboard-eyebrow">
              Teaching
            </p>

            <h2 className="dashboard-section-title">
              Teacher courses
            </h2>

            <p className="dashboard-section-sub">
              {user?.role === "teacher"
                ? "Your posted courses and the students in them."
                : user?.role === "admin"
                  ? "Every course a teacher has posted."
                  : "Courses posted by teachers, with your place in each."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            <label className="sr-only" htmlFor="dashboard-course-search">
              Search teacher courses
            </label>

            <div className="relative">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-h)]"
              />

              <input
                id="dashboard-course-search"
                type="search"
                value={courseSearch}
                onChange={(event) =>
                  setCourseSearch(event.target.value)
                }
                placeholder="Search courses or topics"
                className="crm-input-sm w-56 pl-8"
              />
            </div>

            {onBrowseCourses && (
              <button
                type="button"
                onClick={onBrowseCourses}
                className="crm-btn crm-btn-secondary"
              >
                <BookOpen size={15} />
                Browse courses
              </button>
            )}

          </div>

        </div>

        {courseFeedback && (
          <div
            role="status"
            className={`crm-alert ${
              courseFeedback.tone === "success"
                ? "crm-alert-success"
                : "crm-alert-error"
            }`}
          >
            {courseFeedback.text}
          </div>
        )}

        {loading ? (
          <div className="dashboard-loading">
            <Loader2
              size={18}
              className="animate-spin"
            />
            Loading teacher courses...
          </div>
        ) : visibleCourses.length === 0 ? (
          <div className="dashboard-empty">
            <BookOpen size={30} />
            <p>
              {courseSearch.trim()
                ? "No course matches that search."
                : "No teacher courses yet."}
            </p>
            <span>
              {courseSearch.trim()
                ? "Try a subject name, a topic from term 1 or term 2, or the teacher's name."
                : user?.role === "teacher"
                  ? "Post a course from My Activity to open its chat."
                  : "Teacher courses will appear here once they are posted."}
            </span>
          </div>
        ) : (
          <div className="dashboard-course-grid">
            {visibleCourses.map((course) => {
              const pending =
                pendingEnrollments(course);

              const status = course.myEnrollment;

              return (
                <CourseSubpost
                  key={course._id}
                  course={course}
                  poster={coursePoster(course, user)}
                  label={courseLabel(course, user)}
                  status={status}
                  note={
                    user?.role === "teacher" &&
                    pending > 0
                      ? `${pending} waiting for approval`
                      : status === "approved"
                        ? "Course chat open"
                        : ""
                  }
                  action={
                    canRegisterCourse &&
                    status !== "approved" ? (
                      <button
                        type="button"
                        onClick={() =>
                          registerCourse(course)
                        }
                        disabled={
                          registering ===
                            course._id ||
                          status === "pending"
                        }
                        className="crm-btn crm-btn-sm crm-btn-primary"
                      >
                        {registering ===
                        course._id ? (
                          <Loader2
                            size={13}
                            className="animate-spin"
                          />
                        ) : null}

                        {status === "pending"
                          ? "Request sent"
                          : status === "denied"
                            ? "Ask again"
                            : "Register"}
                      </button>
                    ) : null
                  }
                  onOpenPoster={setPoster}
                />
              );
            })}
          </div>
        )}

      </section>
      )}

      {poster && (
        <PosterProfilePopup
          poster={poster}
          onClose={() => setPoster(null)}
        />
      )}

    </div>
  );
}

export default DashboardOverview;
