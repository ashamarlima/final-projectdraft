import { motion } from "framer-motion";

import { fadeSlideUp, staggerContainer } from "./variants";

//Skeleton loaders on the student pages.
//
//They are the abrupt-spin replacement the loading states needed: blocks
//that pulse in place, shaped like the content they stand in for, so the
//page never jumps when the real data arrives. All of the shape lives in
//motion.css (`mv-skel*`), so these components only do layout and the
//entry animation.

export function SkeletonPage({ children }) {
    return (
        <motion.div
            variants={staggerContainer()}
            initial="hidden"
            animate="show"
        >
            {children}
        </motion.div>
    );
}

//one pulsing block; width/height come from the class in the caller
export function SkeletonBlock({ className = "" }) {
    return <div className={`mv-skel ${className}`} />;
}

//the hero block of a page: title bar and half-width subtitle bar
export function SkeletonHero() {
    return (
        <motion.div
            variants={fadeSlideUp()}
            className="mv-hero mv-hero-skeleton"
        >
            <SkeletonBlock className="mv-skel-title" />
            <SkeletonBlock className="mv-skel-chip" />
            <SkeletonBlock className="mv-skel-line" />
        </motion.div>
    );
}

//a row shaped like the data rows of a list card
export function SkeletonRow() {
    return (
        <div className="mv-skel-row">
            <SkeletonBlock className="mv-skel-avatar" />
            <div className="min-w-0 flex-1">
                <SkeletonBlock className="mv-skel-line" />
                <SkeletonBlock className="mv-skel-line-short" />
            </div>
            <SkeletonBlock className="mv-skel-badge" />
        </div>
    );
}

//a grid item shaped like a quiz/note card
export function SkeletonCard() {
    return (
        <div className="mv-skel-card">
            <SkeletonBlock className="mv-skel-avatar" />
            <SkeletonBlock className="mv-skel-line" />
            <SkeletonBlock className="mv-skel-line-short" />
            <SkeletonBlock
                className="mv-skel-line-short"
            />
        </div>
    );
}
