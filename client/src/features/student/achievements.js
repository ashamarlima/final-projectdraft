//The badge catalogue behind the achievements page and the profile section.
//
//Every badge carries a real unlock rule, evaluated against the stats the
//server computes from the records the actions themselves wrote (see
//GET /api/v1/achievements): level and XP, notes, submitted quizzes, watched
//videos and AI chat messages. A locked badge that is in progress shows its
//real fraction as `progress / target`.
//
//`style` picks the tile's gradient (see styles/achievements.css); `tile` is
//the small caps label printed inside the tile; `tagline` is the line under
//the badge's name on the wall.

import {
    Brain,
    Coffee,
    Eye,
    Flag,
    Flame,
    GlassWater,
    Music2,
    Rocket,
    Skull,
    Sparkles,
    Star,
    Target,
    Trophy,
    Zap
} from "lucide-react";

//A counter rule: unlocked once `stat` reaches `target`, with the progress
//clamped so it never reads past the goal.
const countRule = (stat, target) => (stats) => {
    const value = Math.max(
        0,
        Number(stats?.[stat]) || 0
    );

    return {
        unlocked: value >= target,
        progress: Math.min(value, target),
        target
    };
};

//A yes/no rule for a single fact (a perfect quiz), shown as 1/1 when met.
const flagRule = (stat) => (stats) => {
    const met = stats?.[stat] === true;

    return {
        unlocked: met,
        progress: met ? 1 : 0,
        target: 1
    };
};

export const ACHIEVEMENTS = [
    {
        id: "the-goat",
        title: "THE GOAT",
        tile: "THE GOAT",
        tagline: "Absolutely crushed it.",
        icon: Trophy,
        style: "metallic",
        requirement: "Earn 1,000 XP",
        evaluate: countRule("xp", 1000)
    },
    {
        id: "on-fire",
        title: "ON FIRE",
        tile: "ON FIRE",
        tagline: "3 days. Zero excuses.",
        icon: Flame,
        style: "ember",
        requirement: "Be active on 3 different days",
        evaluate: countRule("daysActive", 3)
    },
    {
        id: "speed-demon",
        title: "SPEED DEMON",
        tile: "SPEED DEMON",
        tagline: "Finished before the deadline.",
        icon: Zap,
        style: "violet",
        requirement: "Submit 3 quizzes",
        evaluate: countRule("quizAttempts", 3)
    },
    {
        //the first "1st time" badge: writing one note unlocks it
        id: "big-brain",
        title: "BIG BRAIN",
        tile: "BIG BRAIN",
        tagline: "Okay, that was actually smart.",
        icon: Brain,
        style: "teal",
        requirement: "Write your first note",
        evaluate: countRule("notesCount", 1)
    },
    {
        id: "main-character",
        title: "MAIN CHARACTER",
        tile: "MAIN CHARACTER",
        tagline: "Made it look effortless.",
        icon: Sparkles,
        style: "magenta",
        requirement: "Reach level 5",
        evaluate: countRule("level", 5)
    },
    {
        //first video watched
        id: "you-did-that",
        title: "YOU DID THAT?",
        tile: "YOU DID THAT?",
        tagline: "Unexpectedly impressive.",
        icon: Eye,
        style: "azure",
        requirement: "Watch your first video",
        evaluate: countRule("videosWatched", 1)
    },
    {
        id: "level-up",
        title: "LEVEL UP",
        tile: "LEVEL UP",
        tagline: "New skill unlocked.",
        icon: Rocket,
        style: "volt",
        requirement: "Reach level 10",
        evaluate: countRule("level", 10)
    },
    {
        //first quiz submitted
        id: "survived",
        title: "SURVIVED",
        tile: "SURVIVED",
        tagline: "Somehow made it through.",
        icon: Skull,
        style: "graphite",
        requirement: "Submit your first quiz",
        evaluate: countRule("quizAttempts", 1)
    },
    {
        //a quiz answered 100% right, graded by the server
        id: "perfectionist",
        title: "PERFECTIONIST",
        tile: "PERFECTIONIST",
        tagline: "100% complete. Obviously.",
        icon: Star,
        style: "holo",
        requirement: "Score 100% on a quiz",
        evaluate: flagRule("quizPerfect")
    },
    {
        //30 minutes of accepted watch time across recommended videos
        id: "caffeinated",
        title: "CAFFEINATED",
        tile: "CAFFEINATED",
        tagline: "Powered entirely by coffee.",
        icon: Coffee,
        style: "bronze",
        requirement: "Watch 30 minutes of videos",
        evaluate: countRule("watchSecondsTotal", 1800)
    },
    {
        //a quiz built from a lesson PDF, not only from a note
        id: "commitment",
        title: "COMMITMENT",
        tile: "COMMITMENT",
        tagline: "Started. Finished. Rare behavior.",
        icon: Flag,
        style: "indigo",
        requirement: "Quiz a lesson PDF",
        evaluate: countRule("lessonsQuizzed", 1)
    },
    {
        id: "locked-in",
        title: "LOCKED IN",
        tile: "LOCKED IN",
        tagline: "Focus mode: activated.",
        icon: Target,
        style: "jade",
        requirement: "Watch 3 different videos",
        evaluate: countRule("videosWatched", 3)
    },
    {
        id: "vibe-check",
        title: "VIBE CHECK",
        tile: "VIBE CHECK",
        tagline: "Certified good energy.",
        icon: Music2,
        style: "violet",
        requirement: "Ask the AI assistant 5 questions",
        evaluate: countRule("aiMessages", 5)
    },
    {
        id: "hydration-hero",
        title: "HYDRATION HERO",
        tile: "HYDRATION HERO",
        tagline: "Drank enough water today.",
        icon: GlassWater,
        style: "azure",
        requirement: "Be active on 7 different days",
        evaluate: countRule("daysActive", 7)
    },
    {
        id: "glow-up",
        title: "GLOW UP",
        tile: "GLOW UP",
        tagline: "Look at that progress.",
        icon: Sparkles,
        style: "holo",
        requirement: "Earn 2,500 XP",
        evaluate: countRule("xp", 2500)
    }
];

//The catalogue with every rule resolved against the given stats, so the wall
//and the profile section always show the same current state. A missing stats
//object evaluates as all zeros, which simply locks the counter badges.
export function achievementsFor(stats) {
    return ACHIEVEMENTS.map((entry) =>
        entry.evaluate
            ? { ...entry, ...entry.evaluate(stats) }
            : entry
    );
}

export function unlockedBadges(list) {
    return (list || []).filter((entry) => entry.unlocked);
}
