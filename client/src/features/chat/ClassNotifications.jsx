import {
    Bell,
    BookOpen,
    CalendarDays,
    Check,
    ChevronDown,
    Clock,
    ExternalLink,
    GraduationCap,
    MapPin,
    SlidersHorizontal,
    Sparkles
} from "lucide-react";

import { Link } from "react-router-dom";

import {
    useEffect,
    useMemo,
    useRef,
    useState
} from "react";

import {
    getEvents
} from "../events/eventsAPI";

import {
    getCourseCatalogue
} from "../subjects/subjectsAPI";

import {
    fetchClassNotifications
} from "../users/userAPI";

//The bell's four readings. "all" keeps the three sources together; the
//other three narrow the feed to one type.
const FILTERS = [
    { id: "all", label: "All" },
    { id: "event", label: "Event" },
    { id: "message", label: "Message" },
    { id: "course", label: "Course" }
];

const EMPTY_HINTS = {
    all: "When a teacher posts an event, a class meeting or a course, it shows up here.",
    event: "No upcoming events have been posted yet.",
    message: "No online classes have been announced in your class chats yet.",
    course: "No teacher courses have been posted yet."
};

function eventDate(event) {
    const date = new Date(event?.startsAt ?? "");

    return Number.isNaN(date.getTime()) ? null : date;
}

function formatEventWhen(event) {
    const date = eventDate(event);

    return date
        ? date.toLocaleString([], {
            weekday: "short",
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit"
        })
        : "Date to be announced";
}

function formatCourseWhen(course) {
    const date = new Date(course?.createdAt ?? "");

    return Number.isNaN(date.getTime())
        ? "Course"
        : `Posted ${date.toLocaleDateString([], {
            month: "short",
            day: "numeric"
        })}`;
}

//A short stand-in for a notice the AI could not summarise: an event or
//course posted before summaries existed, or while the model was
//unavailable. Stops at a sentence end when there is a sensible one, so
//the card reads like a summary rather than a cut-off paragraph.
function clipSummary(value, limit = 150) {
    const text = String(value || "")
        .replace(/\s+/g, " ")
        .trim();

    if (!text) {
        return "";
    }

    if (text.length <= limit) {
        return text;
    }

    const cut = text.slice(0, limit);

    const stop = Math.max(
        cut.lastIndexOf(". "),
        cut.lastIndexOf("! "),
        cut.lastIndexOf("? ")
    );

    return `${(stop > 60 ? cut.slice(0, stop) : cut).trim()}…`;
}

//the class the meeting is for, read off the populated roster
function roomLabel(notification) {
    const name =
        notification.classId?.name ||
        notification.classId?.grade;

    return name ? `Class ${name}` : "Class";
}

//The chat's own card: an AI-rephrased meeting announcement, with the raw
//message still readable and the join link when one was found.
function MessageCard({
    notification,
    open,
    onToggle
}) {
    return (
        <article className="notif-card">

            <div className="notif-card-top">

                <div className="notif-date-badge">

                    <Clock
                        size={14}
                        className="notif-date-icon"
                    />

                    <div>
                        <p className="notif-date-label">
                            {notification.dateLabel}
                        </p>

                        <p className="notif-class-label">
                            {roomLabel(notification)}
                        </p>
                    </div>

                </div>

                <span className="notif-chip notif-chip-blue">
                    <GraduationCap size={12} />
                    {notification.teacherName}
                </span>

            </div>

            <h3 className="notif-title">
                {notification.title}
            </h3>

            <p className="notif-ai-label">
                <Sparkles size={12} />
                AI summary
            </p>

            <p className="notif-description notif-summary">
                {notification.description}
            </p>

            {notification.originalMessage && (
                <button
                    type="button"
                    onClick={onToggle}
                    className="notif-source-toggle"
                >
                    <ChevronDown
                        size={14}
                        className={
                            open
                                ? "notif-chevron notif-chevron-open"
                                : "notif-chevron"
                        }
                    />
                    Original message
                </button>
            )}

            {open && (
                <blockquote className="notif-source-quote">
                    {notification.originalMessage}
                </blockquote>
            )}

            {notification.meetingUrl && (
                <a
                    href={notification.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="notif-join"
                >
                    <ExternalLink size={16} />
                    Join Meeting
                </a>
            )}

        </article>
    );
}

//An upcoming school event, summarised by the model when it was posted.
function EventCard({ event }) {
    const aiSummary = String(event.aiSummary || "").trim();

    const summary =
        aiSummary || clipSummary(event.description);

    const isOnline = event.mode === "online";

    return (
        <article className="notif-card">

            <div className="notif-card-top">

                <div className="notif-date-badge notif-date-event">

                    <CalendarDays
                        size={14}
                        className="notif-date-icon"
                    />

                    <div>
                        <p className="notif-date-label">
                            {formatEventWhen(event)}
                        </p>

                        <p className="notif-class-label">
                            School event
                        </p>
                    </div>

                </div>

                <span className="notif-chip notif-chip-violet">
                    <CalendarDays size={12} />
                    Event
                </span>

            </div>

            <h3 className="notif-title">
                {event.title}
            </h3>

            {summary && (
                <>
                    {aiSummary && (
                        <p className="notif-ai-label">
                            <Sparkles size={12} />
                            AI summary
                        </p>
                    )}

                    <p className="notif-description notif-summary">
                        {summary}
                    </p>
                </>
            )}

            {isOnline && event.meetingUrl ? (
                <a
                    href={event.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="notif-join"
                >
                    <ExternalLink size={16} />
                    Join event
                </a>
            ) : (
                event.location && (
                    <p className="notif-place">
                        <MapPin size={13} />
                        {event.location}
                    </p>
                )
            )}

        </article>
    );
}

//A teacher's course, summarised the same way when it was posted.
function CourseCard({ course, onNavigate }) {
    const aiSummary = String(course.aiSummary || "").trim();

    const summary =
        aiSummary ||
        clipSummary(
            course.term1?.description ||
            course.term2?.description
        );

    const teacherName =
        course.teacher?.name || "Teacher";

    return (
        <article className="notif-card">

            <div className="notif-card-top">

                <div className="notif-date-badge notif-date-course">

                    <BookOpen
                        size={14}
                        className="notif-date-icon"
                    />

                    <div>
                        <p className="notif-date-label">
                            {formatCourseWhen(course)}
                        </p>

                        <p className="notif-class-label">
                            {teacherName}
                        </p>
                    </div>

                </div>

                <span className="notif-chip notif-chip-green">
                    <GraduationCap size={12} />
                    Course
                </span>

            </div>

            <h3 className="notif-title">
                {course.name}
            </h3>

            {summary && (
                <>
                    {aiSummary && (
                        <p className="notif-ai-label">
                            <Sparkles size={12} />
                            AI summary
                        </p>
                    )}

                    <p className="notif-description notif-summary">
                        {summary}
                    </p>
                </>
            )}

            <Link
                to="/courses"
                onClick={onNavigate}
                className="notif-join"
            >
                <BookOpen size={16} />
                View course
            </Link>

        </article>
    );
}

//The notification feed: online-class announcements, upcoming events and
//teacher courses, read through one filter. The filter button opens a
//dropdown of All / Event / Message / Course; the active one is marked and
//each option carries its count.
function ClassNotifications({ onNavigate }) {
    const [notifications, setNotifications] =
        useState([]);

    const [events, setEvents] = useState([]);
    const [courses, setCourses] = useState([]);

    const [loading, setLoading] =
        useState(true);

    const [error, setError] =
        useState("");

    const [filter, setFilter] =
        useState("all");

    const [filterOpen, setFilterOpen] =
        useState(false);

    const filterRef = useRef(null);

    //which card is showing its raw chat message; one at a time keeps the
    //list tidy
    const [openMessageId, setOpenMessageId] =
        useState(null);

    //load on mount; the bell re-renders this list in place when it
    //reopens, so a cache shown stale is worse than a quiet reload
    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            const [
                notificationResult,
                eventResult,
                courseResult
            ] = await Promise.allSettled([
                fetchClassNotifications(),
                getEvents(),
                getCourseCatalogue()
            ]);

            if (cancelled) {
                return;
            }

            if (
                notificationResult.status === "fulfilled"
            ) {
                setNotifications(
                    notificationResult.value
                        .notifications || []
                );

                setError("");
            } else {
                console.error(
                    "Notifications fetch error:",
                    notificationResult.reason
                );

                setError(
                    "Could not load your notifications"
                );
            }

            //events and courses are extra readings of the same feed, so
            //one failing endpoint must not empty the whole panel
            if (eventResult.status === "fulfilled") {
                setEvents(eventResult.value || []);
            } else {
                console.error(
                    "Event notifications fetch error:",
                    eventResult.reason
                );
            }

            if (courseResult.status === "fulfilled") {
                setCourses(courseResult.value || []);
            } else {
                console.error(
                    "Course notifications fetch error:",
                    courseResult.reason
                );
            }

            setLoading(false);
        };

        load();

        return () => {
            cancelled = true;
        };
    }, []);

    //the dropdown closes on a click elsewhere or Escape
    useEffect(() => {
        if (!filterOpen) {
            return undefined;
        }

        const handlePointer = (pointerEvent) => {
            if (
                !filterRef.current?.contains(
                    pointerEvent.target
                )
            ) {
                setFilterOpen(false);
            }
        };

        const handleKey = (keyEvent) => {
            if (keyEvent.key === "Escape") {
                setFilterOpen(false);
            }
        };

        document.addEventListener(
            "mousedown",
            handlePointer
        );

        document.addEventListener(
            "keydown",
            handleKey
        );

        return () => {
            document.removeEventListener(
                "mousedown",
                handlePointer
            );

            document.removeEventListener(
                "keydown",
                handleKey
            );
        };
    }, [filterOpen]);

    //one list, three sources. Only upcoming events are news; a past
    //event stays on the noticeboard, not in the bell.
    const feed = useMemo(() => {
        const upcomingEvents = events.filter((event) => {
            const date = eventDate(event);

            return date
                ? date.getTime() >= Date.now()
                : false;
        });

        return [
            ...notifications.map((notification) => ({
                key: `message-${notification._id}`,
                type: "message",
                notification
            })),

            ...upcomingEvents.map((event) => ({
                key: `event-${event._id}`,
                type: "event",
                event
            })),

            ...courses.map((course) => ({
                key: `course-${course._id}`,
                type: "course",
                course
            }))
        ];
    }, [notifications, events, courses]);

    const counts = useMemo(() => {
        const next = {
            all: feed.length,
            event: 0,
            message: 0,
            course: 0
        };

        feed.forEach((item) => {
            next[item.type] += 1;
        });

        return next;
    }, [feed]);

    const visible =
        filter === "all"
            ? feed
            : feed.filter(
                (item) => item.type === filter
            );

    return (
        <div className="notif-page">

            <div className="notif-page-head notif-page-head-row">

                <div>
                    <h2 className="notif-page-title">
                        Notifications
                    </h2>

                    <p className="notif-page-sub">
                        Events, class messages and courses,
                        each with a short AI summary
                    </p>
                </div>

                <div
                    className="notif-filter"
                    ref={filterRef}
                >

                    <button
                        type="button"
                        onClick={() =>
                            setFilterOpen(
                                (open) => !open
                            )
                        }
                        aria-label="Filter notifications"
                        aria-haspopup="menu"
                        aria-expanded={filterOpen}
                        className={`notif-filter-btn ${
                            filterOpen
                                ? "notif-filter-btn-open"
                                : ""
                        }`}
                    >
                        <SlidersHorizontal size={16} />

                        {filter !== "all" && (
                            <span className="notif-filter-dot" />
                        )}
                    </button>

                    {filterOpen && (
                        <div
                            role="menu"
                            aria-label="Notification types"
                            className="notif-filter-menu"
                        >

                            {FILTERS.map((option) => (
                                <button
                                    key={option.id}
                                    type="button"
                                    role="menuitemradio"
                                    aria-checked={
                                        filter ===
                                        option.id
                                    }
                                    onClick={() => {
                                        setFilter(
                                            option.id
                                        );

                                        setFilterOpen(
                                            false
                                        );
                                    }}
                                    className={`notif-filter-option ${
                                        filter === option.id
                                            ? "notif-filter-option-active"
                                            : ""
                                    }`}
                                >
                                    <span>
                                        {option.label}
                                    </span>

                                    <span className="notif-filter-count">
                                        {counts[option.id]}
                                    </span>

                                    {filter ===
                                        option.id && (
                                        <Check size={14} />
                                    )}
                                </button>
                            ))}

                        </div>
                    )}

                </div>

            </div>

            {loading && (
                <div className="notif-loading">
                    Loading your schedule…
                </div>
            )}

            {error && !loading && (
                <div className="notif-error">
                    {error}
                </div>
            )}

            {!loading && !error && feed.length === 0 && (
                <div className="notif-empty">

                    <Bell
                        size={40}
                        className="notif-empty-icon"
                    />

                    <p className="notif-empty-text">
                        Nothing new right now.
                    </p>

                    <p className="notif-empty-hint">
                        {EMPTY_HINTS.all}
                    </p>

                </div>
            )}

            {!loading && !error &&
                feed.length > 0 &&
                visible.length === 0 && (
                    <div className="notif-empty">

                        <Bell
                            size={40}
                            className="notif-empty-icon"
                        />

                        <p className="notif-empty-text">
                            No {filter} notifications yet.
                        </p>

                        <p className="notif-empty-hint">
                            {EMPTY_HINTS[filter]}
                        </p>

                    </div>
                )}

            {!loading && visible.map((item) => {
                if (item.type === "event") {
                    return (
                        <EventCard
                            key={item.key}
                            event={item.event}
                        />
                    );
                }

                if (item.type === "course") {
                    return (
                        <CourseCard
                            key={item.key}
                            course={item.course}
                            onNavigate={onNavigate}
                        />
                    );
                }

                return (
                    <MessageCard
                        key={item.key}
                        notification={item.notification}
                        open={
                            openMessageId ===
                            item.notification._id
                        }
                        onToggle={() =>
                            setOpenMessageId(
                                openMessageId ===
                                    item.notification._id
                                    ? null
                                    : item.notification._id
                            )
                        }
                    />
                );
            })}

        </div>
    );
}

export default ClassNotifications;
