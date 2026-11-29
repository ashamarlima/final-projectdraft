import {
    useCallback,
    useEffect,
    useMemo,
    useState
} from "react";

import {
    BookMarked,
    CheckCircle2,
    ChevronRight,
    FileText,
    Loader2,
    Play,
    RefreshCw
} from "lucide-react";

import { useNavigate } from "react-router-dom";

import { getMyActivity } from "../activity/activityAPI";

import VideoPlayerModal
    from "../ai/VideoPlayerModal";

//The page is read as one category at a time, the way the profile page
//holds its own sections: a tab per kind of activity, only the chosen one
//drawn. A note, a quiz and a video are different records with different
//columns, so a single mixed list made every row compromise.
const SECTIONS = [
    {
        id: "note",
        label: "Study notes",
        sub: "Notes you wrote and saved.",
        empty: "No study notes yet.",
        Icon: FileText,
        tone: "note"
    },
    {
        id: "quiz",
        label: "Quizzes",
        sub: "Graded attempts, from a note or a lesson.",
        empty: "No quizzes taken yet.",
        Icon: CheckCircle2,
        tone: "quiz"
    },
    {
        id: "video",
        label: "Videos",
        sub: "Videos the AI recommended and you watched.",
        empty: "No videos watched yet.",
        Icon: Play,
        tone: "video"
    }
];

//A kind the server adds later falls back to the notes section rather than
//dropping the row from the page.
function sectionIdOf(activity) {
    return SECTIONS.some(
        (section) => section.id === activity.kind
    )
        ? activity.kind
        : "note";
}

//Today's rows keep the time alone; older ones carry the date, because a
//section now spans weeks rather than one day.
function whenLabel(value) {
    const date = new Date(value ?? "");

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    const today = new Date();

    const sameDay =
        date.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate();

    const day = sameDay
        ? "Today"
        : date.toLocaleDateString([], {
            month: "short",
            day: "numeric"
        });

    return `${day}, ${date.toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit"
    })}`;
}

//Learn history: everything the student has actually done, read back from
//the records those actions already wrote -- study notes, graded quizzes
//(from a note or from a lesson PDF) and the videos they watched. There is
//no demo data here and no new tracking: the list is the same data the
//notes, quizzes and video pages hold.
//
//The shell's header already names the page, so this page starts with its
//tabs rather than a second title. The old count-and-XP strip is gone with
//it: each tab carries its own count.
function LearnPage() {
    const [activities, setActivities] = useState([]);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    //a watched video reopens in the same player the assistant uses;
    //the interaction id rides along so the extra watch time is recorded
    const [activeVideo, setActiveVideo] = useState(null);

    const navigate = useNavigate();

    //the category on screen, defaulting to the one students write most
    const [tab, setTab] = useState(SECTIONS[0].id);

    const load = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            setActivities(await getMyActivity());
        } catch (loadError) {
            setError(
                loadError.message ||
                    "Unable to load your learning history"
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        //defer so the effect body performs no synchronous state update
        //(load calls setLoading)
        const timeoutId = setTimeout(() => {
            load();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [load]);

    //One list per category, in the fixed order above. The server already
    //sorted the rows newest first, and filtering keeps that order.
    const sections = useMemo(
        () =>
            SECTIONS.map((section) => ({
                ...section,

                items: activities.filter(
                    (activity) =>
                        sectionIdOf(activity) === section.id
                )
            })),
        [activities]
    );

    const active =
        sections.find((section) => section.id === tab) ||
        sections[0];

    const ActiveIcon = active.Icon;

    //Every row leads back to the record it was read from: a note to its
    //page, a quiz to its lesson or the quizzes page, a video straight
    //into the player.
    const openActivity = (activity) => {
        if (
            activity.kind === "video" &&
            activity.videoId
        ) {
            setActiveVideo({
                video: {
                    videoId: activity.videoId,
                    title: activity.title,
                    subject: activity.subject,
                    score: 0
                },
                interactionId: String(
                    activity.id
                ).replace(/^video-/, "")
            });

            return;
        }

        if (activity.href) {
            navigate(activity.href);
        }
    };

    return (
        <div className="stu-page">

            <div
                className="seg-tabs"
                role="tablist"
                aria-label="Learning history"
            >
                {sections.map((section) => {
                    const selected =
                        section.id === active.id;

                    return (
                        <button
                            key={section.id}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            onClick={() =>
                                setTab(section.id)
                            }
                            className={`seg-tab ${
                                selected
                                    ? "seg-tab-active"
                                    : ""
                            }`}
                        >
                            {section.label}

                            <span className="seg-tab-count">
                                {section.items.length}
                            </span>
                        </button>
                    );
                })}
            </div>

            <section className="stu-history-panel">

                <div className="stu-history-panel-head">

                    <div className="flex items-start gap-3">

                        <span
                            className={`stu-history-icon stu-history-icon-${active.tone}`}
                        >
                            <ActiveIcon size={15} />
                        </span>

                        <div className="min-w-0">

                            <h2 className="stu-history-panel-title">
                                {active.label}
                            </h2>

                            <p className="stu-history-panel-sub">
                                {active.sub}
                            </p>

                        </div>

                    </div>

                    <button
                        type="button"
                        onClick={load}
                        disabled={loading}
                        className="stu-tab-refresh"
                    >
                        <RefreshCw
                            size={12}
                            className={
                                loading
                                    ? "animate-spin"
                                    : ""
                            }
                        />

                        Refresh
                    </button>

                </div>


                {loading && (
                    <div className="stu-history-empty">
                        <Loader2
                            size={26}
                            className="mx-auto mb-3 animate-spin text-[var(--text-h)]"
                        />

                        <p>Loading your history...</p>
                    </div>
                )}


                {!loading && error && (
                    <p
                        role="alert"
                        className="stu-history-error"
                    >
                        {error}
                    </p>
                )}


                {!loading &&
                    !error &&
                    activities.length === 0 && (
                        <div className="stu-history-empty">
                            <BookMarked
                                size={40}
                                className="mx-auto mb-3 text-[var(--text-h)]"
                            />

                            <p>No study history yet.</p>

                            <span>
                                Write a study note, open a
                                lesson or take a quiz and it
                                will appear here.
                            </span>
                        </div>
                    )}


                {!loading &&
                    !error &&
                    activities.length > 0 &&
                    (active.items.length === 0 ? (
                        <p className="stu-history-none">
                            {active.empty}
                        </p>
                    ) : (
                        <div className="stu-history-rows">

                            {active.items.map((activity) => (
                                <button
                                    key={activity.id}
                                    type="button"
                                    onClick={() =>
                                        openActivity(activity)
                                    }
                                    aria-label={`Open ${activity.title}`}
                                    className="stu-history-row"
                                >
                                    <div className="min-w-0 flex-1">
                                        <p className="stu-history-name">
                                            {activity.title}
                                        </p>

                                        <p className="stu-history-meta">
                                            {activity.detail}
                                        </p>
                                    </div>

                                    {activity.xp > 0 && (
                                        <span className="stu-history-xp">
                                            +{activity.xp} XP
                                        </span>
                                    )}

                                    <span className="stu-history-when">
                                        {whenLabel(activity.at)}
                                    </span>

                                    <ChevronRight
                                        size={14}
                                        className="stu-history-go"
                                    />
                                </button>
                            ))}

                        </div>
                    ))}

            </section>

            {activeVideo && (
                <VideoPlayerModal
                    video={activeVideo.video}
                    interactionId={
                        activeVideo.interactionId
                    }
                    onClose={() =>
                        setActiveVideo(null)
                    }
                />
            )}

        </div>
    );
}

export default LearnPage;
