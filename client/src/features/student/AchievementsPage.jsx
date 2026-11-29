import { useState } from "react";

import {
    motion,
    MotionConfig
} from "framer-motion";

import { Loader2, Trophy } from "lucide-react";

import {
    blurRise,
    staggerContainer,
    useTactile
} from "../../shared/motion/variants";

import useAchievements from "./useAchievements";

import BadgeTile from "./BadgeTile";

const FILTERS = [
    { id: "all", label: "All" },
    { id: "unlocked", label: "Unlocked" },
    { id: "locked", label: "Locked" }
];

//One card of the wall: the tile, the badge's name and its tagline. A locked
//badge dims the whole card; one still in progress also shows its real
//fraction (progress / target from the account's stats).
function BadgeCard({ badge, index }) {
    const tactile = useTactile();

    return (
        <motion.div
            variants={blurRise(0.04 + index * 0.04)}
            {...tactile}
            tabIndex={0}
            className={`achv-card ${
                badge.unlocked ? "" : "achv-card-locked"
            }`}
        >
            {/* the requirement tooltip: revealed by CSS on hover/focus */}
            <span className="achv-tip" role="tooltip">
                {badge.requirement}

                {!badge.unlocked &&
                    badge.target > 1 && (
                        <em>
                            {badge.progress} /{" "}
                            {badge.target}
                        </em>
                    )}
            </span>

            <BadgeTile achievement={badge} />

            <p className="achv-name">{badge.title}</p>

            <p className="achv-tag">{badge.tagline}</p>

            {!badge.unlocked &&
                badge.progress > 0 && (
                    <p className="achv-prog">
                        {badge.progress} /{" "}
                        {badge.target}
                    </p>
                )}
        </motion.div>
    );
}

function AchievementsPage() {
    const [filter, setFilter] = useState("all");

    //the badge catalogue resolved against the account's real stats
    //(GET /api/v1/achievements), shared with the profile section
    const {
        achievements: badges,
        loading,
        error
    } = useAchievements();

    const unlocked = badges.filter(
        (badge) => badge.unlocked
    );

    const lockedCount = badges.length - unlocked.length;

    const fraction = badges.length
        ? unlocked.length / badges.length
        : 0;

    const visible = badges.filter((badge) =>
        filter === "all"
            ? true
            : filter === "unlocked"
              ? badge.unlocked
              : !badge.unlocked
    );

    return (
        <MotionConfig reducedMotion="user">
            <motion.div
                className="achv-page"
                variants={staggerContainer()}
                initial="hidden"
                animate="show"
            >

                {/* hero: the wall's welcome */}
                <motion.div
                    variants={blurRise(0)}
                    className="achv-hero"
                >

                    <span className="achv-kicker">
                        ✦ ACHIEVEMENT SYSTEM
                    </span>

                    <h1 className="achv-title">
                        Tiny badges.{" "}
                        <span className="achv-title-grad">
                            Huge flex.
                        </span>
                    </h1>

                    <p className="achv-sub">
                        Collect achievements. Show off
                        your wins. Every badge tells a
                        story.
                    </p>

                </motion.div>

                {/* the badge wall */}
                <motion.div
                    variants={blurRise(0.1)}
                    className="achv-wall"
                >

                    <div className="achv-wall-head">

                        <div className="achv-wall-info">

                            <p className="achv-wall-label">
                                YOUR BADGE WALL
                            </p>

                            <p className="achv-wall-count">
                                {unlocked.length}{" "}
                                <span>
                                    / {badges.length}{" "}
                                    unlocked
                                </span>
                            </p>

                            <div className="achv-progress">

                                <motion.div
                                    className="achv-progress-fill"
                                    initial={{
                                        width: "0%"
                                    }}
                                    animate={{
                                        width: `${fraction * 100}%`
                                    }}
                                    transition={{
                                        duration: 0.8,
                                        ease: "easeOut",
                                        delay: 0.3
                                    }}
                                />

                            </div>

                        </div>

                        <div
                            className="achv-filters"
                            role="tablist"
                            aria-label="Filter badges"
                        >

                            {FILTERS.map((entry) => (
                                <button
                                    key={entry.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={
                                        filter ===
                                        entry.id
                                    }
                                    onClick={() =>
                                        setFilter(
                                            entry.id
                                        )
                                    }
                                    className={`achv-filter ${
                                        filter ===
                                        entry.id
                                            ? "achv-filter-active"
                                            : ""
                                    }`}
                                >

                                    {entry.label}
                                </button>
                            ))}

                        </div>

                    </div>

                    {loading ? (
                        <div
                            className="achv-loading"
                            role="status"
                        >

                            <Loader2
                                size={26}
                                className="animate-spin"
                            />

                            <p>
                                Loading your badges...
                            </p>

                        </div>
                    ) : error ? (
                        <p
                            className="achv-error"
                            role="alert"
                        >
                            {error}
                        </p>
                    ) : (
                        <div className="achv-grid">

                            {visible.map(
                                (badge, index) => (
                                    <BadgeCard
                                        key={badge.id}
                                        badge={badge}
                                        index={index}
                                    />
                                )
                            )}

                        </div>
                    )}

                </motion.div>

                {/* the closing nudge */}
                <motion.div
                    variants={blurRise(0.2)}
                    className="achv-keepgoing"
                >

                    <Trophy
                        size={34}
                        className="achv-keepgoing-icon"
                    />

                    <p className="achv-keepgoing-title">
                        Keep going.
                    </p>

                    <p className="achv-keepgoing-sub">
                        {lockedCount} badge
                        {lockedCount === 1 ? "" : "s"}{" "}
                        still locked. Each one's a
                        story waiting to happen.
                    </p>

                </motion.div>

            </motion.div>
        </MotionConfig>
    );
}

export default AchievementsPage;
