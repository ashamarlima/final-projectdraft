import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { updateVideoDuration } from "../users/userAPI";

//single shared promise for the YouTube IFrame Player API
let youtubeApiPromise = null;

function loadYouTubeApi() {
    if (youtubeApiPromise) {
        return youtubeApiPromise;
    }

    if (window.YT?.Player) {
        youtubeApiPromise =
            Promise.resolve(window.YT);

        return youtubeApiPromise;
    }

    youtubeApiPromise = new Promise(
        (resolve) => {
            window.onYouTubeIframeAPIReady =
                () => resolve(window.YT);

            const tag =
                document.createElement(
                    "script"
                );

            tag.src =
                "https://www.youtube.com/iframe_api";

            tag.async = true;

            document.head.appendChild(tag);
        }
    );

    return youtubeApiPromise;
}

//embeds a recommended video and reports the time actually spent
//watching it (playback seconds, not wall-clock tab time)
function VideoPlayerModal({
    video,
    interactionId,
    onWatched,
    onClose
}) {
    const containerRef =
        useRef(null);

    //held in a ref so the player is not torn down and rebuilt every
    //time the parent re-renders with a fresh inline callback
    const onWatchedRef =
        useRef(onWatched);

    useEffect(() => {
        onWatchedRef.current =
            onWatched;
    });

    useEffect(() => {
        let player = null;
        let disposed = false;
        let lastPosition = 0;
        let watchedSeconds = 0;
        let lastReported = 0;
        let watchedNotified = false;

        const reportWatchTime =
            () => {
                //only send when there is new watch time
                if (
                    watchedSeconds -
                    lastReported <
                    1
                ) {
                    return;
                }

                lastReported =
                    watchedSeconds;

                //a few seconds of real playback is what counts as
                //having watched the video, which is the signal the
                //chat turns into a "Watched" badge
                if (
                    watchedSeconds >= 5 &&
                    !watchedNotified
                ) {
                    watchedNotified = true;

                    onWatchedRef.current?.();
                }

                updateVideoDuration(
                    interactionId,
                    Math.round(
                        watchedSeconds
                    )
                ).catch((error) => {
                    console.error(
                        "Unable to update watch time:",
                        error
                    );
                });
            };

        loadYouTubeApi()
            .then((YT) => {
                if (
                    disposed ||
                    !containerRef.current ||
                    !YT?.Player
                ) {
                    return;
                }

                player = new YT.Player(
                    containerRef.current,
                    {
                        videoId:
                            video.videoId,

                        playerVars: {
                            autoplay: 1,
                            rel: 0
                        },

                        events: {
                            onReady:
                                (event) => {
                                    const iframe =
                                        event
                                            ?.target
                                            ?.getIframe?.();

                                    if (iframe) {
                                        iframe.style.width =
                                            "100%";

                                        iframe.style.height =
                                            "100%";
                                    }
                                },

                            onStateChange:
                                () => {
                                    if (
                                        !player
                                    ) {
                                        return;
                                    }

                                    const state =
                                        player.getPlayerState
                                            ? player.getPlayerState()
                                            : -1;

                                    const time =
                                        player.getCurrentTime
                                            ? player.getCurrentTime()
                                            : 0;

                                    if (
                                        state ===
                                        YT.PlayerState
                                            .PLAYING &&
                                        time >
                                        lastPosition
                                    ) {
                                        watchedSeconds +=
                                            time -
                                            lastPosition;
                                    }

                                    lastPosition =
                                        time;

                                    //send as soon as playback ends
                                    if (
                                        state ===
                                        YT.PlayerState
                                            .ENDED
                                    ) {
                                        reportWatchTime();
                                    }
                                }
                        }
                    }
                );
            })
            .catch((error) => {
                console.error(
                    "Failed to load the YouTube player:",
                    error
                );
            });

        //accumulate real playback time while the modal is open
        const tick = setInterval(
            () => {
                if (
                    disposed ||
                    !player
                ) {
                    return;
                }

                const state =
                    player.getPlayerState
                        ? player.getPlayerState()
                        : -1;

                const time =
                    player.getCurrentTime
                        ? player.getCurrentTime()
                        : 0;

                if (
                    state === 1 &&
                    time > lastPosition
                ) {
                    watchedSeconds +=
                        time - lastPosition;
                }

                lastPosition = time;

                //report every ~5 seconds of watching so little is
                //lost if the tab or browser is closed
                if (
                    watchedSeconds -
                    lastReported >=
                    5
                ) {
                    reportWatchTime();
                }
            },
            2000
        );

        return () => {
            disposed = true;

            clearInterval(tick);

            try {
                player?.destroy();
            } catch {
                //player never started
            }

            //send whatever was watched on close
            reportWatchTime();
        };
    }, [video.videoId, interactionId]);

    return (
        <div
            className="ai-modal"
            onClick={onClose}
        >
            <div
                className="ai-modal-card"
                onClick={(event) =>
                    event.stopPropagation()
                }
            >
                {/* Header */}
                <div className="ai-modal-head">
                    <div className="min-w-0">
                        <p className="ai-modal-title">
                            {video.title}
                        </p>

                        <p className="ai-modal-meta">
                            {video.subject}

                            {video.score
                                ? ` · grade ${video.score}`
                                : ""}

                            {video.channelTitle
                                ? ` · ${video.channelTitle}`
                                : ""}
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={onClose}
                        className="ai-modal-close"
                        aria-label="Close video"
                    >
                        <X size={22} />
                    </button>
                </div>

                {/* Player */}
                <div
                    className="ai-player"
                    style={{
                        aspectRatio: "16 / 9"
                    }}
                >
                    <div
                        ref={containerRef}
                        className="ai-player-inner"
                    />
                </div>

                <p className="ai-modal-foot">
                    Your watch time is measured while the
                    video is playing.
                </p>
            </div>
        </div>
    );
}

export default VideoPlayerModal;
