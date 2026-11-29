//An event is posted as a window: it starts at one moment and ends at
//another. Every card reads that window the same way, so the noticeboard,
//the poster's profile and the poster dialog all agree on when an event is
//upcoming, live, or finished.

function validDate(value) {
  const date = new Date(value ?? "");

  return Number.isNaN(date.getTime()) ? null : date;
}

export function eventStartsAt(event) {
  return validDate(event?.startsAt);
}

//Records written before events had an end are read as a single moment, so
//they still sort and label without a special case in every card.
export function eventEndsAt(event) {
  return validDate(event?.endsAt) || eventStartsAt(event);
}

//"ended" is the one phase the noticeboard hides; a card that lists a
//teacher's whole history still shows it, with the label.
export function eventPhase(event) {
  const start = eventStartsAt(event);
  const end = eventEndsAt(event);

  if (!end) {
    return "unknown";
  }

  const now = Date.now();

  if (end.getTime() < now) {
    return "ended";
  }

  return start && start.getTime() > now
    ? "upcoming"
    : "live";
}

export const EVENT_PHASE_LABEL = {
  live: "Live now",
  upcoming: "Upcoming",
  ended: "Ended",
  unknown: ""
};

//"Wed, Nov 25 · 5:10 PM – 6:10 PM" for a window inside one day, and the
//end date spelled out when the event runs across days.
export function formatEventRange(event) {
  const start = eventStartsAt(event);
  const end = eventEndsAt(event);

  if (!start) {
    return "Date to be announced";
  }

  const startLabel = start.toLocaleString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });

  if (!end || end.getTime() === start.getTime()) {
    return startLabel;
  }

  const endLabel =
    start.toDateString() === end.toDateString()
      ? end.toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit"
        })
      : end.toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit"
        });

  return `${startLabel} – ${endLabel}`;
}

//The short stamp a thumbnail has room for: the day, then the hours.
export function formatEventShort(event) {
  const start = eventStartsAt(event);
  const end = eventEndsAt(event);

  if (!start) {
    return "Date to be announced";
  }

  const dayLabel = start.toLocaleDateString([], {
    month: "short",
    day: "numeric"
  });

  if (!end || end.getTime() === start.getTime()) {
    return dayLabel;
  }

  const hours =
    start.toDateString() === end.toDateString()
      ? `${start.toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit"
        })} – ${end.toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit"
        })}`
      : `${start.toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit"
        })} – ${end.toLocaleDateString([], {
          month: "short",
          day: "numeric"
        })}`;

  return `${dayLabel} · ${hours}`;
}
