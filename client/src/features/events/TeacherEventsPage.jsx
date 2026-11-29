import {
    useCallback,
    useEffect,
    useState
} from "react";

import {
    CalendarDays,
    Loader2,
    RefreshCw,
    Trash2
} from "lucide-react";

import DeleteEventModal from "./DeleteEventModal";
import EventComposer from "./EventComposer";

import { EventSubpost } from "./EventSubpost";

import {
    deleteEvent,
    getMyEvents
} from "./eventsAPI";

//The teacher's own events: everything they posted, finished ones
//included, with the composer and the delete action on the same page.
//
//The noticeboard cannot serve as this list: it drops an event the moment
//its window closes, while a teacher still needs to see (and remove) what
//they shared last term. That is why this reads /events/mine.
//
//Courses have their own tab, which owns posting, deleting and the
//registration queue, so this page stays about announcements.
function TeacherEventsPage() {
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    //{ tone: "success" | "error", text } | null
    const [feedback, setFeedback] = useState(null);

    //the event whose delete dialog is open
    const [pendingDelete, setPendingDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const loadEvents = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            setEvents(await getMyEvents());
        } catch (loadError) {
            setError(
                loadError.message ||
                    "Unable to load your events"
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        //defer so the effect body performs no synchronous state update
        const timeoutId = setTimeout(() => {
            loadEvents();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [loadEvents]);

    //a posted event is prepended so the composer never has to refetch the
    //list it just added to
    const handlePosted = (created) => {
        setEvents((current) => [created, ...current]);
    };

    const confirmDelete = async () => {
        if (!pendingDelete) {
            return;
        }

        const target = pendingDelete;

        setDeleting(true);

        try {
            await deleteEvent(target._id);

            setEvents((current) =>
                current.filter(
                    (event) => event._id !== target._id
                )
            );

            setFeedback({
                tone: "success",
                text: "Event deleted"
            });
        } catch (deleteError) {
            setFeedback({
                tone: "error",
                text:
                    deleteError.message ||
                    "Unable to delete that event"
            });
        } finally {
            setDeleting(false);
            setPendingDelete(null);
        }
    };

    return (
        <div className="space-y-6">

            {/* The count and the refresh, so the list is read on demand
                rather than only when the page mounts. */}
            <div className="crm-card overflow-hidden">

                <div className="crm-card-head">

                    <div>
                        <h2 className="crm-section-title">
                            My events
                        </h2>

                        <p className="crm-section-subtitle">
                            Every announcement you posted,
                            including the ones that have
                            finished.
                        </p>
                    </div>

                    <div className="flex items-center gap-2">

                        <span className="crm-badge crm-badge-info">
                            {events.length} posted
                        </span>

                        <button
                            type="button"
                            onClick={loadEvents}
                            disabled={loading}
                            className="crm-btn crm-btn-secondary"
                        >
                            <RefreshCw
                                size={18}
                                className={
                                    loading
                                        ? "animate-spin"
                                        : ""
                                }
                            />
                            <span className="hidden sm:inline">
                                Refresh
                            </span>
                        </button>

                    </div>

                </div>

            </div>


            <EventComposer onPosted={handlePosted} />


            {feedback && (
                <div
                    role="status"
                    className={`crm-alert ${
                        feedback.tone === "success"
                            ? "crm-alert-success"
                            : "crm-alert-error"
                    }`}
                >
                    {feedback.text}
                </div>
            )}


            {loading ? (
                <div className="crm-empty text-slate-500">
                    <Loader2
                        size={26}
                        className="mx-auto mb-3 animate-spin"
                    />
                    Loading your events...
                </div>
            ) : error ? (
                <div className="crm-card p-6">
                    <p className="text-sm text-red-600">
                        {error}
                    </p>

                    <button
                        type="button"
                        onClick={loadEvents}
                        className="crm-btn crm-btn-secondary mt-4"
                    >
                        <RefreshCw size={15} />
                        Try again
                    </button>
                </div>
            ) : events.length === 0 ? (
                <div className="crm-empty">
                    <CalendarDays
                        size={46}
                        className="crm-empty-icon"
                    />
                    <p className="text-slate-500">
                        You have not posted an event yet.
                        Use the form above to put the first
                        one on the noticeboard.
                    </p>
                </div>
            ) : (
                <div className="event-grid">

                    {events.map((event) => (
                        <EventSubpost
                            key={event._id}
                            event={event}
                            showPoster={false}
                            action={
                                <button
                                    type="button"
                                    onClick={() => {
                                        setFeedback(null);
                                        setPendingDelete(
                                            event
                                        );
                                    }}
                                    aria-label={`Delete ${event.title}`}
                                    className="inline-flex items-center gap-1 rounded-full border border-red-200 px-2.5 py-1 text-[10px] font-bold text-red-600 transition-colors hover:bg-red-50"
                                >
                                    <Trash2 size={12} />
                                    Delete
                                </button>
                            }
                        />
                    ))}

                </div>
            )}


            {pendingDelete && (
                <DeleteEventModal
                    event={pendingDelete}
                    deleting={deleting}
                    onConfirm={confirmDelete}
                    onCancel={() =>
                        setPendingDelete(null)
                    }
                />
            )}

        </div>
    );
}

export default TeacherEventsPage;
