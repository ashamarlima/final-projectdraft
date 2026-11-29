import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  MapPin,
  Users
} from "lucide-react";

import {
  EVENT_PHASE_LABEL,
  eventPhase,
  formatEventRange
} from "./eventTime";

//The small disc a sub-post uses for a person, the same one the featured
//card draws at its own size.
function SubpostAvatar({ person, className }) {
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

function PhaseChip({ phase }) {
  if (!phase || phase === "unknown") {
    return null;
  }

  return (
    <span
      className={`ev-subpost-phase ev-subpost-phase-${phase}`}
    >
      {EVENT_PHASE_LABEL[phase]}
    </span>
  );
}

//Who posted it. The featured card shows the pill over its picture; a
//sub-post has no room there, so the same pill sits in the card's footer
//and still opens the poster's profile.
function SubpostPoster({ poster, onOpen }) {
  const name = poster?.name || "Teacher";

  const content = (
    <>
      <SubpostAvatar
        person={poster}
        className="ev-subpost-poster-avatar"
      />

      <span className="ev-subpost-poster-text">
        <span className="ev-subpost-poster-label">
          Posted by
        </span>
        <span className="ev-subpost-poster-name">
          {name}
        </span>
      </span>

      <span className="ev-subpost-poster-arrow">
        <ArrowRight size={13} />
      </span>
    </>
  );

  return onOpen ? (
    <button
      type="button"
      className="ev-subpost-poster"
      onClick={() => onOpen(poster)}
      aria-label={`Open ${name}'s profile`}
    >
      {content}
    </button>
  ) : (
    <div className="ev-subpost-poster">{content}</div>
  );
}

//One event on the board: the featured card's paper/slate split at a third
//of its size, so a row of them reads as a shelf of thumbnails rather than
//a second featured event.
//
//`action` is the card's own control, if its page has one: the register
//button a student sees on the dashboard, or the delete button on the
//teacher's activity page. It sits at the far end of the footer.
function EventSubpost({
  event,
  poster,
  showPoster = true,
  action = null,
  onOpenPoster
}) {
  const teacher =
    poster ||
    (event.teacher && typeof event.teacher === "object"
      ? event.teacher
      : null);

  const isOnline = event.mode === "online";
  const phase = eventPhase(event);

  return (
    <article className="ev-subpost">

      <div className="ev-subpost-main">

        <div className="ev-subpost-copy">

          <span className="ev-mode-chip ev-subpost-chip">
            {isOnline ? "Online" : "On campus"}
          </span>

          <h3 className="ev-subpost-title">
            {event.title}
          </h3>

          <p className="ev-subpost-when">
            <CalendarDays size={12} />
            {formatEventRange(event)}
          </p>

          <div className="ev-subpost-actions">
            {isOnline && event.meetingUrl ? (
              <a
                href={event.meetingUrl}
                target="_blank"
                rel="noreferrer"
                className="ev-subpost-link"
              >
                Join now!
                <ArrowUpRight size={12} />
              </a>
            ) : (
              <span className="ev-subpost-place">
                <MapPin size={12} />
                {event.location || "Venue to be announced"}
              </span>
            )}
          </div>

        </div>

        <div className="ev-subpost-picture">

          <SubpostAvatar
            person={teacher}
            className="ev-subpost-avatar"
          />

          <PhaseChip phase={phase} />

        </div>

      </div>

      {(showPoster || action) && (
        <div className="ev-subpost-foot">
          <div className="ev-subpost-foot-row">
            {showPoster && (
              <SubpostPoster
                poster={teacher}
                onOpen={onOpenPoster}
              />
            )}

            {action}
          </div>
        </div>
      )}

    </article>
  );
}

//A course in the same shape. The slate panel keeps the teacher's portrait
//and the student's standing, so a course sits in the same shelf as the
//events without borrowing their join button.
function CourseSubpost({
  course,
  poster,
  label,
  note,
  status,
  action = null,
  onOpenPoster
}) {
  const enrollments = Array.isArray(course.enrollments)
    ? course.enrollments
    : [];

  const count =
    course.approvedCount ??
    course.enrollmentCount ??
    enrollments.filter(
      (enrollment) =>
        enrollment.status === "approved"
    ).length;

  return (
    <article className="ev-subpost ev-subpost-course">

      <div className="ev-subpost-main">

        <div className="ev-subpost-copy">

          <span className="ev-mode-chip ev-subpost-chip">
            {label}
          </span>

          <h3 className="ev-subpost-title">
            {course.name}
          </h3>

          <p className="ev-subpost-desc">
            {course.term1?.description ||
              course.term2?.description ||
              "Course description coming soon."}
          </p>

          <p className="ev-subpost-when">
            <Users size={12} />
            {count} student{count === 1 ? "" : "s"}
          </p>

          {note && (
            <p className="ev-subpost-note">{note}</p>
          )}

        </div>

        <div className="ev-subpost-picture">

          <SubpostAvatar
            person={poster}
            className="ev-subpost-avatar"
          />

          {status && (
            <span
              className={`dashboard-status ev-media-status ${
                status === "approved"
                  ? "dashboard-status-approved"
                  : status === "pending"
                    ? "dashboard-status-pending"
                    : "dashboard-status-denied"
              }`}
            >
              {status === "approved"
                ? "Enrolled"
                : status === "pending"
                  ? "Waiting"
                  : "Not approved"}
            </span>
          )}

        </div>

      </div>

      <div className="ev-subpost-foot">
        <div className="ev-subpost-foot-row">
          <SubpostPoster
            poster={poster}
            onOpen={onOpenPoster}
          />

          {action}
        </div>
      </div>

    </article>
  );
}

export { CourseSubpost, EventSubpost };
