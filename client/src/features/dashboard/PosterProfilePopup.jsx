import {
    useEffect,
    useState
} from "react";

import {
    BookOpen,
    CalendarDays,
    Loader2,
    Mail,
    MapPin,
    School,
    User,
    Users,
    X
} from "lucide-react";

import { getPublicProfile } from "../users/userAPI";

import { formatEventRange } from "../events/eventTime";

import {
    profileHandle,
    profileJoined,
    profileLocation,
    profileRoleLabel
} from "../../shared/profile/profileIdentity";

//The profile dialog behind a card's "Posted by" pill. The card already
//carries the poster's display fields, so the identity is drawn at once and
//the rest of the profile -- how many events and courses the teacher has
//posted, and what they are -- fills in when the read returns.
function PosterProfilePopup({
    poster,
    onClose
}) {
    const posterId = poster?._id || poster?.id || "";

    const [profile, setProfile] = useState(null);

    const [loading, setLoading] = useState(
        Boolean(posterId)
    );

    const [error, setError] = useState("");

    useEffect(() => {
        if (!posterId) {
            return undefined;
        }

        let cancelled = false;

        //deferred so the effect body performs no synchronous state update
        const timeoutId = setTimeout(async () => {
            try {
                const data = await getPublicProfile(
                    posterId
                );

                if (!cancelled) {
                    setProfile(data);
                }
            } catch (loadError) {
                if (!cancelled) {
                    setError(
                        loadError.message ||
                            "Unable to load that profile"
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }, 0);

        return () => {
            cancelled = true;

            clearTimeout(timeoutId);
        };
    }, [posterId]);

    if (!poster) {
        return null;
    }

    //the card's copy first, then anything the full read adds
    const member = {
        ...poster,
        ...(profile || {})
    };

    const isTeacher = member.role === "teacher";

    const events = profile?.events || [];
    const courses = profile?.courses || [];

    return (
        <div
            className="crm-overlay profile-detail-overlay"
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    onClose();
                }
            }}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={`${member.name || "Poster"} profile`}
                className="crm-modal profile-detail-modal profile-poster-modal"
            >
                <div
                    className={`profile-detail-cover profile-poster-cover ${
                        isTeacher
                            ? "profile-detail-cover-staff"
                            : ""
                    }`}
                >
                    {member.cover && (
                        <img
                            src={member.cover}
                            alt=""
                            className="profile-poster-cover-img"
                        />
                    )}

                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="profile-detail-close"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="profile-detail-body profile-poster-body">

                    {/* the identity sits under the cover rather than riding
                        over it, so the posted background stays visible */}
                    <div className="profile-poster-identity">

                        <div className="profile-poster-avatar">
                            {member.avatar ? (
                                <img
                                    src={member.avatar}
                                    alt={
                                        member.name ||
                                        "Poster"
                                    }
                                    className="h-full w-full object-cover"
                                />
                            ) : (
                                <div className="flex h-full w-full items-center justify-center">
                                    <User size={34} />
                                </div>
                            )}
                        </div>

                        <div className="min-w-0">
                            <h2 className="profile-detail-name">
                                {member.name ||
                                    "Unnamed account"}
                            </h2>

                            <p className="profile-detail-handle">
                                @{profileHandle(member)}
                            </p>

                            <p className="profile-detail-role">
                                {profileRoleLabel(
                                    member.role
                                )}
                                {member.classroom &&
                                member.role !== "admin"
                                    ? ` · Grade ${member.classroom}`
                                    : ""}
                            </p>
                        </div>

                    </div>

                    <div className="profile-detail-meta">
                        {member.email && (
                            <span className="min-w-0">
                                <Mail size={14} />

                                <span className="truncate">
                                    {member.email}
                                </span>
                            </span>
                        )}

                        <span>
                            <MapPin size={14} />
                            {profileLocation(member)}
                        </span>

                        {profileJoined(member) && (
                            <span>
                                <CalendarDays size={14} />
                                Joined {profileJoined(member)}
                            </span>
                        )}
                    </div>

                    {loading && (
                        <p className="profile-poster-loading">
                            <Loader2
                                size={14}
                                className="animate-spin"
                            />
                            Loading the rest of this profile...
                        </p>
                    )}

                    {error && (
                        <p
                            role="alert"
                            className="crm-alert crm-alert-error mt-4"
                        >
                            {error}
                        </p>
                    )}

                    {profile && isTeacher && (
                        <>
                            <div className="profile-detail-facts">
                                <span>
                                    <strong>{events.length}</strong>{" "}
                                    {events.length === 1
                                        ? "event"
                                        : "events"}{" "}
                                    posted
                                </span>

                                <span>
                                    <strong>
                                        {courses.length}
                                    </strong>{" "}
                                    {courses.length === 1
                                        ? "course"
                                        : "courses"}{" "}
                                    posted
                                </span>
                            </div>

                            <section className="profile-poster-section">
                                <div className="profile-poster-section-head">
                                    <h3 className="profile-poster-section-title">
                                        <CalendarDays
                                            size={14}
                                        />
                                        Events posted
                                    </h3>

                                    <span className="profile-poster-count">
                                        {events.length}
                                    </span>
                                </div>

                                {events.length === 0 ? (
                                    <p className="profile-poster-none">
                                        No events posted yet.
                                    </p>
                                ) : (
                                    <div className="profile-poster-list">
                                        {events.map((event) => (
                                            <div
                                                key={event._id}
                                                className="profile-poster-item"
                                            >
                                                <p className="profile-poster-item-title">
                                                    {event.title}
                                                </p>

                                                <p className="profile-poster-item-meta">
                                                    {formatEventRange(
                                                        event
                                                    )}
                                                    {" · "}
                                                    {event.mode ===
                                                    "online"
                                                        ? "Online"
                                                        : event.location ||
                                                          "On campus"}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>

                            <section className="profile-poster-section">
                                <div className="profile-poster-section-head">
                                    <h3 className="profile-poster-section-title">
                                        <BookOpen size={14} />
                                        Courses posted
                                    </h3>

                                    <span className="profile-poster-count">
                                        {courses.length}
                                    </span>
                                </div>

                                {courses.length === 0 ? (
                                    <p className="profile-poster-none">
                                        No courses posted yet.
                                    </p>
                                ) : (
                                    <div className="profile-poster-list">
                                        {courses.map((course) => (
                                            <div
                                                key={course._id}
                                                className="profile-poster-item"
                                            >
                                                <p className="profile-poster-item-title">
                                                    {course.name}
                                                </p>

                                                <p className="profile-poster-item-meta">
                                                    <Users
                                                        size={12}
                                                    />
                                                    {
                                                        course.students
                                                    }{" "}
                                                    student
                                                    {course.students ===
                                                    1
                                                        ? ""
                                                        : "s"}
                                                    {course.description
                                                        ? ` · ${course.description}`
                                                        : ""}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </section>
                        </>
                    )}

                    {profile && !isTeacher && (
                        <div className="profile-detail-facts">
                            <span>
                                <School size={14} />
                                {profileRoleLabel(
                                    member.role
                                )}{" "}
                                at SmartEdu
                            </span>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default PosterProfilePopup;
