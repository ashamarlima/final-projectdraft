import {
    Bot,
    Check,
    Play,
    Send,
    Sparkles,
    Video
} from "lucide-react";
import {
    useCallback,
    useEffect,
    useRef,
    useState
} from "react";
import {
    sendStudentAIMessage,
    trackVideoInteraction,
    updateVideoDuration
} from "../users/userAPI";
import VideoPlayerModal
    from "./VideoPlayerModal";
import VideoThumbnail
    from "./VideoThumbnail";
import AiMarkdown
    from "../../shared/markdown/AiMarkdown";
 
function StudentAIChat({ student }) {
    const [messages, setMessages] =
        useState([]);

    //the question box is uncontrolled: its value is read when the form
    //is submitted, so typing does not re-render the whole chat
    const inputRef = useRef(null);

    const [
        videoRecommendations,
        setVideoRecommendations
    ] = useState([]);

    const [loading, setLoading] =
        useState(false);

    const [error, setError] =
        useState("");

    //real video currently playing in the embedded player
    //({ video, interactionId } | null)
    const [activeVideo, setActiveVideo] =
        useState(null);

    //Ids of recommended videos the student genuinely watched
    //(at least a few seconds of playback). Purely cosmetic: it tells
    //the student which suggestions they have already used, while the
    //watch time itself is what the admin insight reads.
    const [watchedVideos, setWatchedVideos] =
        useState(() => new Set());

    const markWatched = useCallback(
        (videoId) => {
            if (!videoId) {
                return;
            }

            setWatchedVideos(
                (currentVideos) => {
                    if (
                        currentVideos.has(videoId)
                    ) {
                        return currentVideos;
                    }

                    const nextVideos = new Set(
                        currentVideos
                    );

                    nextVideos.add(videoId);

                    return nextVideos;
                }
            );
        },
        []
    );

    const messagesEndRef =
        useRef(null);

    //recommended videos opened in another tab that still need
    //their watched duration reported when the student returns
    //(interactionId -> { videoId, openedAt })
    const activeVideosRef =
        useRef(new Map());

    //scroll to newest message

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({
            behavior: "smooth"
        });
    }, [
        messages,
        loading,
        error
    ]);

    //report how long the student watched each opened video: the
    //links open in a new tab, so the watch time is approximated by
    //the time between the click and this window regaining focus
    const flushWatchedDurations =
        useCallback(() => {
            const activeVideos =
                activeVideosRef.current;

            if (activeVideos.size === 0) {
                return;
            }

            const now = Date.now();

            activeVideos.forEach(
                (
                    {
                        videoId,
                        openedAt
                    },
                    interactionId
                ) => {
                    activeVideos.delete(
                        interactionId
                    );

                    const durationSeconds =
                        Math.max(
                            0,
                            Math.round(
                                (now - openedAt) /
                                1000
                            )
                        );

                    if (durationSeconds === 0) {
                        return;
                    }

                    //a new-tab video only counts as watched once the
                    //student has actually spent time on it
                    if (durationSeconds >= 5) {
                        markWatched(videoId);
                    }

                    updateVideoDuration(
                        interactionId,
                        durationSeconds
                    ).catch((error) => {
                        console.error(
                            `Unable to update duration for video ${videoId}:`,
                            error
                        );
                    });
                }
            );
        }, [markWatched]);

    //flush durations when the student comes back from the video tab

    useEffect(() => {
        const handleWindowFocus =
            () => {
                if (
                    document.visibilityState ===
                    "visible"
                ) {
                    flushWatchedDurations();
                }
            };

        window.addEventListener(
            "focus",
            handleWindowFocus
        );

        document.addEventListener(
            "visibilitychange",
            handleWindowFocus
        );

        return () => {
            window.removeEventListener(
                "focus",
                handleWindowFocus
            );

            document.removeEventListener(
                "visibilitychange",
                handleWindowFocus
            );

            //report any remaining durations on unmount
            flushWatchedDurations();
        };
    }, [
        flushWatchedDurations
    ]);

    //send message to AI

    const sendMessage = useCallback(async (
        messageText,
        showStudentMessage = true
    ) => {
        const cleanedMessage =
            messageText.trim();

        if (
            !cleanedMessage ||
            loading
        ) {
            return;
        }

        setError("");

        if (showStudentMessage) {
            setMessages(
                (currentMessages) => [
                    ...currentMessages,
                    {
                        role: "student",
                        content:
                            cleanedMessage
                    }
                ]
            );
        }

        setLoading(true);

        try {
            const data =
                await sendStudentAIMessage(
                    cleanedMessage
                );

            setMessages(
                (currentMessages) => [
                    ...currentMessages,
                    {
                        role: "assistant",
                        content:
                            data.reply
                    }
                ]
            );

            setVideoRecommendations(
                data.videoRecommendations ||
                []
            );

        } catch (error) {
            console.error(
                "Student AI error:",
                error
            );

            setError(
                error.message ||
                "The AI assistant is currently unavailable"
            );

        } finally {
            setLoading(false);
        }
    }, [loading]);

    //automatically analyze grades after login

    useEffect(() => {
        if (!student?._id) {
            return;
        }

        //The token lives in an httpOnly cookie now, so there is no
        //login identifier to read here: the welcome analysis is made
        //once per tab session instead of once per login.
        const storageKey =
            `student-ai-welcome-${student._id}`;

        const alreadyGenerated =
            sessionStorage.getItem(
                storageKey
            );

        if (alreadyGenerated) {
            return;
        }

        sessionStorage.setItem(
            storageKey,
            "true"
        );

        //defer until after paint so the effect body performs no
        //synchronous state updates; the sessionStorage flag above
        //also stops StrictMode's double-invocation from sending the
        //welcome message twice
        setTimeout(() => {
            sendMessage(
                `
Analyze all of my grades.

Tell me:
1. My strongest subject
2. My weakest subject
3. Which subject I should study first
4. A simple study plan
5. Encouraging advice
                `,
                false
            );
        }, 0);

    }, [student?._id, sendMessage]);

    //submit student message

    const handleSubmit = async (e) => {
        e.preventDefault();

        const currentMessage = (
            inputRef.current?.value || ""
        ).trim();

        if (
            !currentMessage ||
            loading
        ) {
            return;
        }

        //clear the box as soon as the message has been taken
        inputRef.current.value = "";

        await sendMessage(
            currentMessage
        );
    };

    //retry automatic analysis

    const handleRetry = async () => {
        await sendMessage(
            "Analyze my grades and give me a simple study plan.",
            false
        );
    };

    //record a click on a recommended video. Real videos open in
    //the embedded player (playback time is tracked there); search
    //links open in a new tab and use the focus-based approximation
    const handleVideoClick = async (
        video,
        openedAt
    ) => {
        try {
            const data =
                await trackVideoInteraction({
                    studentId: student._id,
                    eventType: "click",
                    videoTitle: video.title,
                    videoUrl: video.url,
                    videoId: video.videoId,
                    subject: video.subject,
                    score: video.score
                });

            const interactionId =
                data.interaction?._id;

            if (!interactionId) {
                return;
            }

            if (video.source === "youtube") {
                setActiveVideo({
                    video,
                    interactionId
                });

            } else {
                activeVideosRef.current.set(
                    interactionId,
                    {
                        videoId:
                            video.videoId,
                        openedAt
                    }
                );
            }

        } catch (error) {
            console.error(
                "Unable to record click:",
                error
            );
        }
    };

    return (
        <>
        <section className="ai-chat">

            {/* AI Header */}
            <div className="ai-chat-head">

                <div className="ai-chat-brand">
                    <div className="ai-chat-logo">
                        <Bot size={22} />
                    </div>

                    <div>
                        <h2 className="ai-chat-title">
                            AI Study Assistant
                        </h2>

                        <p className="ai-chat-sub">
                            Personalized advice based on your grades
                        </p>
                    </div>
                </div>

                <p className="ai-chat-status">
                    <Sparkles size={14} />
                    Gemini · reads your marks & marked papers
                </p>

            </div>

            {/* Messages */}
            <div className="ai-chat-log">

                {messages.length === 0 &&
                    !loading &&
                    !error && (
                        <div className="ai-chat-empty">

                            <Bot
                                size={42}
                                className="ai-chat-empty-icon"
                            />

                            <p className="ai-chat-empty-text">
                                Ask the AI assistant about your grades.
                            </p>

                            <p className="ai-chat-empty-hint">
                                You can ask for study advice,
                                explanations, or a study plan.
                            </p>

                        </div>
                    )}

                {messages.map(
                    (
                        chatMessage,
                        index
                    ) => (
                        <div
                            key={index}
                            className={
                                chatMessage.role ===
                                "student"
                                    ? "ai-row ai-row-student"
                                    : "ai-row ai-row-assistant"
                            }
                        >
                            {chatMessage.role !==
                                "student" && (
                                <div className="ai-avatar ai-avatar-bot">
                                    <Bot size={16} />
                                </div>
                            )}

                            <div
                                className={
                                    chatMessage.role ===
                                    "student"
                                        ? "ai-bubble ai-bubble-student"
                                        : "ai-bubble ai-bubble-assistant"
                                }
                            >
                                <AiMarkdown
                                    className="ai-text"
                                    text={
                                        chatMessage.content
                                    }
                                />
                            </div>

                            {chatMessage.role ===
                                "student" && (
                                <div className="ai-avatar ai-avatar-user">
                                    {student?.name
                                        ?.charAt(0)
                                        ?.toUpperCase() ||
                                        "U"}
                                </div>
                            )}
                        </div>
                    )
                )}

                {loading && (
                    <div className="ai-row ai-row-assistant">
                        <div className="ai-typing">

                            <div className="ai-typing-row">

                                <span className="ai-typing-dot" />

                                <span className="ai-typing-dot" />

                                <span className="ai-typing-dot" />

                                <span className="ml-2 text-sm">
                                    Reviewing your grades...
                                </span>

                            </div>
                        </div>
                    </div>
                )}

                {error && (
                    <div className="ai-alert">

                        <p className="text-sm">
                            {error}
                        </p>

                        <button
                            type="button"
                            onClick={handleRetry}
                            disabled={loading}
                            className="ai-retry"
                        >
                            Try again
                        </button>

                    </div>
                )}

                <div
                    ref={messagesEndRef}
                />

            </div>

            {/* YouTube Recommendations */}
            {videoRecommendations.length >
                0 && (
                    <div className="ai-recos">

                        <div className="ai-recos-head">

                            <Video
                                size={20}
                                className="text-red-500"
                            />

                            <h3 className="ai-recos-title">
                                {videoRecommendations.some(
                                    (video) =>
                                        video.source ===
                                        "youtube"
                                )
                                    ? "Recommended Videos"
                                    : "Recommended Video Searches"}
                            </h3>

                        </div>

                        <div className="ai-recos-grid">

                            {videoRecommendations.map(
                                (video) =>
                                    video.source ===
                                    "youtube" ? (
                                        <button
                                            key={
                                                video.videoId
                                            }
                                            type="button"
                                            onClick={() =>
                                                handleVideoClick(
                                                    video,
                                                    Date.now()
                                                )
                                            }
                                            className="ai-video-card"
                                        >
                                            <div className="ai-video-thumb">

                                                {/* the video's own picture,
                                                    recovered from its link
                                                    when YouTube sent none */}
                                                <VideoThumbnail
                                                    video={video}
                                                />

                                                <span className="ai-video-play">
                                                    <span className="ai-video-play-inner">
                                                        <Play
                                                            size={15}
                                                            className="text-white"
                                                            fill="white"
                                                        />
                                                    </span>
                                                </span>

                                                {/* once the student has actually
                                                    watched it, the card says so */}
                                                {watchedVideos.has(
                                                    video.videoId
                                                ) && (
                                                    <span className="ai-watched">
                                                        <Check
                                                            size={12}
                                                        />
                                                        Watched
                                                    </span>
                                                )}

                                            </div>

                                            <div className="ai-video-body">
                                                <p className="ai-video-title">
                                                    {
                                                        video.title
                                                    }
                                                </p>

                                                <p className="ai-video-meta">
                                                    {
                                                        video.channelTitle
                                                    }
                                                    {video.channelTitle
                                                        ? " · "
                                                        : ""}
                                                    {
                                                        video.subject
                                                    }{" "}
                                                    grade:{" "}
                                                    {
                                                        video.score
                                                    }{" "}
                                                    · Watch in app
                                                </p>
                                            </div>
                                        </button>

                                    ) : (
                                        <a
                                            key={
                                                video.videoId
                                            }
                                            href={
                                                video.url
                                            }
                                            target="_blank"
                                            rel="noreferrer"
                                            onClick={() =>
                                                handleVideoClick(
                                                    video,
                                                    Date.now()
                                                )
                                            }
                                            className="ai-search-card"
                                        >
                                            <div>
                                                <p className="ai-search-title">
                                                    {
                                                        video.title
                                                    }
                                                </p>

                                                <p className="ai-search-meta">
                                                    {
                                                        video.subject
                                                    }{" "}
                                                    grade:{" "}
                                                    {
                                                        video.score
                                                    }
                                                </p>
                                            </div>

                                            <Video
                                                size={24}
                                                className="shrink-0 text-red-500"
                                            />
                                        </a>
                                    )
                            )}

                        </div>
                    </div>
                )}

            {/* Chat Input */}
            <form
                onSubmit={handleSubmit}
                className="ai-input-row"
            >
                <input
                    ref={inputRef}
                    type="text"
                    defaultValue=""
                    placeholder="Ask about your grades or study plan..."
                    maxLength={1000}
                    disabled={loading}
                    required
                    className="ai-input"
                />

                <button
                    type="submit"
                    disabled={loading}
                    className="ai-send"
                >
                    <Send size={18} />

                    <span className="hidden sm:inline">
                        Send
                    </span>
                </button>
            </form>

        </section>

        {activeVideo && (
            <VideoPlayerModal
                video={activeVideo.video}
                interactionId={
                    activeVideo.interactionId
                }
                onWatched={() =>
                    markWatched(
                        activeVideo.video
                            .videoId
                    )
                }
                onClose={() =>
                    setActiveVideo(null)
                }
            />
        )}
        </>
    );
}

export default StudentAIChat;
