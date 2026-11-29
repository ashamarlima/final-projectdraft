import {
    useCallback,
    useEffect,
    useState
} from "react";

import {
    motion,
    MotionConfig
} from "framer-motion";

import {
    Coins,
    Loader2,
    Medal,
    RefreshCw,
    Trophy,
    Zap
} from "lucide-react";

import {
    getLeaderboard,
    getPublicProfile
} from "../users/userAPI";

import {
    blurRise,
    staggerContainer,
    useCountUp,
    useTactile
} from "../../shared/motion/variants";

import UserDetailPopup
    from "../../shared/pop-up-notification/UserDetailPopup";

//A stable per-name colour for the initials avatar when a student has no
//profile picture: the name's char codes folded into a hue.
function avatarHue(name) {
    const sum = String(name || "?")
        .split("")
        .reduce((total, char) => total + char.charCodeAt(0), 0);

    return (Math.abs(sum) * 137) % 360;
}

function initials(name) {
    return (
        name
            ?.split(" ")
            .map((part) => part[0])
            .join("")
            .toUpperCase()
            .slice(0, 2) ?? "?"
    );
}

function Avatar({ entry, className }) {
    if (entry.avatar) {
        return (
            <img
                src={entry.avatar}
                alt={entry.name}
                className={className}
            />
        );
    }

    return (
        <span
            className={className}
            style={{
                background: `linear-gradient(135deg, hsl(${avatarHue(entry.name)} 70% 55%), hsl(${(avatarHue(entry.name) + 40) % 360} 70% 40%))`
            }}
        >
            {initials(entry.name)}
        </span>
    );
}

//One podium step: avatar, name, coin XP and level above the block, the big
//rank number on the block face. Clicking opens the full profile popup.
function PodiumEntry({ entry, current }) {
    const tactile = useTactile();
    const xpDisplay = useCountUp(entry.xp ?? 0, true);
    const rank = entry.rank ?? 0;

    return (
        <motion.button
            type="button"
            onClick={() => entry.onOpen(entry)}
            aria-label={`View ${entry.name}'s profile`}
            className={`lb-podium-col ${
                current ? "lb-current" : ""
            }`}
            variants={blurRise(rank * 0.08)}
            {...tactile}
        >
            <span className="lb-avatar">
                <Avatar entry={entry} className="h-full w-full object-cover" />
            </span>

            <span className="lb-name">{entry.name}</span>

            <span className="lb-xp">
                <Coins size={14} className="lb-coin" />
                <span>{xpDisplay.toLocaleString()}</span>
            </span>

            <span className="lb-level">
                <Zap size={11} />
                Lv {entry.level ?? 1}
            </span>

            <span className={`lb-block lb-block-${rank}`}>
                <span className="lb-block-num">{rank}</span>
            </span>
        </motion.button>
    );
}

//One row of the rest-of-the-grade list below the podium.
function RankRow({ entry, current }) {
    const tactile = useTactile();
    const xpDisplay = useCountUp(entry.xp ?? 0, true);
    const rank = entry.rank ?? 0;

    return (
        <motion.button
            type="button"
            onClick={() => entry.onOpen(entry)}
            aria-label={`View ${entry.name}'s profile`}
            className={`lb-row ${
                current ? "lb-row-current" : ""
            }`}
            variants={blurRise(0.12 + rank * 0.03)}
            {...tactile}
        >
            <span className="lb-row-rank">{rank}</span>

            <span className="lb-row-avatar">
                <Avatar
                    entry={entry}
                    className="h-full w-full object-cover"
                />
            </span>

            <span className="lb-row-name">
                {entry.name}

                <span className="lb-row-sub">
                    Grade {entry.classroom ?? "—"}
                </span>
            </span>

            <span className="lb-level">
                <Zap size={11} />
                Lv {entry.level ?? 1}
            </span>

            <span className="lb-row-xp">
                <Coins size={14} className="lb-coin" />
                <span>{xpDisplay.toLocaleString()}</span>
            </span>
        </motion.button>
    );
}

function LeaderboardPage({ student }) {
    const [entries, setEntries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [detailUser, setDetailUser] = useState(null);

    const loadLeaderboard = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            setEntries(await getLeaderboard());
        } catch (err) {
            setError(
                err.message ||
                    "Unable to load the leaderboard"
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timeoutId = setTimeout(() => {
            loadLeaderboard();
        }, 0);

        return () => clearTimeout(timeoutId);
    }, [loadLeaderboard]);

    const isCurrent = (entry) =>
        entry.isCurrentUser ||
        (student?._id &&
            String(entry._id) === String(student._id));

    //Open the full public profile in the detail popup, with the
    //leaderboard figures (XP, level, rank) merged in as extra facts. On a
    //failed fetch the leaderboard row itself still opens the window.
    const openUserDetail = useCallback(async (entry) => {
        try {
            const profile = await getPublicProfile(entry._id);

            setDetailUser({
                ...profile,
                xp: entry.xp,
                level: entry.level,
                rank: entry.rank
            });
        } catch {
            setDetailUser({
                ...entry,
                role: "student"
            });
        }
    }, []);

    const withOpen = (entry) => ({
        ...entry,
        onOpen: openUserDetail
    });

    const podium = entries.slice(0, 3);

    //display order: #2 left, #1 center (tallest), #3 right
    const orderedPodium = podium
        .slice()
        .sort((a, b) => {
            const order = (rank) =>
                rank === 2
                    ? 0
                    : rank === 1
                      ? 1
                      : rank === 3
                        ? 2
                        : 99;

            return order(a.rank) - order(b.rank);
        });

    const rest = entries.slice(3);
    const myEntry = entries.find((entry) => isCurrent(entry));

    return (
        <MotionConfig reducedMotion="user">
            <motion.div
                className="lb-page"
                variants={staggerContainer()}
                initial="hidden"
                animate="show"
            >

                {/* hero: the ranking at a glance */}
                <motion.div variants={blurRise(0)}>
                    <div className="lb-hero">

                        <div>

                            <h1 className="lb-hero-title">
                                Leaderboard
                            </h1>

                            <p className="lb-hero-sub">
                                Your XP against Grade{" "}
                                {student?.classroom ||
                                    "your grade"}
                                .
                            </p>

                        </div>

                        <div className="lb-hero-insight">

                            <div className="min-w-0">

                                {myEntry ? (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            openUserDetail(
                                                myEntry
                                            )
                                        }
                                        className="cursor-pointer border-0 bg-transparent p-0 text-left"
                                        aria-label="View your profile"
                                    >

                                        <p className="lb-hero-insight-text">
                                            You are #
                                            {myEntry.rank} ·
                                            Level{" "}
                                            {myEntry.level}
                                        </p>

                                        <p className="lb-hero-insight-sub">
                                            {(
                                                myEntry.xp ?? 0
                                            ).toLocaleString()}{" "}
                                            XP
                                        </p>

                                    </button>
                                ) : (
                                    <p className="lb-hero-insight-text">
                                        Ranked by XP across
                                        the grade
                                    </p>
                                )}

                            </div>

                            <span className="lb-hero-spark">
                                <Trophy size={20} />
                            </span>

                        </div>

                    </div>
                </motion.div>

                {error && (
                    <motion.div
                        variants={blurRise(0.05)}
                        className="lb-error"
                        role="alert"
                    >

                        <p>{error}</p>

                        <button
                            type="button"
                            onClick={loadLeaderboard}
                            className="lb-retry"
                        >

                            <RefreshCw size={14} />
                            Try again
                        </button>

                    </motion.div>
                )}

                {loading ? (
                    <div
                        className="lb-loading"
                        role="status"
                    >

                        <Loader2
                            size={26}
                            className="animate-spin"
                        />

                        <p>Ranking your grade...</p>

                    </div>
                ) : (
                    !error &&
                    entries.length > 0 && (
                        <>
                            {/* the podium: #2 left, #1 center, #3 right */}
                            <motion.div
                                className="lb-podium"
                                variants={blurRise(0.1)}
                            >

                                {orderedPodium.map(
                                    (entry) => (
                                        <PodiumEntry
                                            key={entry._id}
                                            entry={withOpen(
                                                entry
                                            )}
                                            current={isCurrent(
                                                entry
                                            )}
                                        />
                                    )
                                )}

                            </motion.div>

                            {rest.length > 0 && (
                                <motion.div
                                    variants={blurRise(0.15)}
                                >

                                    <div className="lb-rest">

                                        <div className="lb-rest-head">

                                            <Medal size={16} />
                                            The rest of the
                                            grade
                                        </div>

                                        {rest.map((entry) => (
                                            <RankRow
                                                key={entry._id}
                                                entry={withOpen(
                                                    entry
                                                )}
                                                current={isCurrent(
                                                    entry
                                                )}
                                            />
                                        ))}

                                    </div>

                                </motion.div>
                            )}
                        </>
                    )
                )}

                {!loading &&
                    entries.length === 0 &&
                    !error && (
                        <div className="lb-empty">
                            No students in your grade
                            level yet.
                        </div>
                    )}

                {/* the full profile popup, opened from any entry */}
                {detailUser && (
                    <UserDetailPopup
                        key={detailUser._id}
                        user={detailUser}
                        hideStudentDetails
                        extraFacts={[
                            {
                                label: "XP",
                                value: (
                                    detailUser.xp ?? 0
                                ).toLocaleString()
                            },
                            {
                                label: "Level",
                                value: String(
                                    detailUser.level ?? 1
                                )
                            },
                            {
                                label: "Rank",
                                value: String(
                                    detailUser.rank ?? "—"
                                )
                            }
                        ]}
                        onClose={() => setDetailUser(null)}
                    />
                )}

            </motion.div>
        </MotionConfig>
    );
}

export default LeaderboardPage;
