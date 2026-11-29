//Reusable Framer Motion variants for the student pages.
//
//The design philosophy is "approachable, focused, rewarding": entries
//settle quickly (200-300ms, ease-out) so they read as slide-in rather
//than as loading, interactions are tactile but small (<=2px of travel),
//and celebration moments are the only deliberately springy moves.
//
//Animation is switched off — or sits on the plain value — whenever the
//user has asked the OS for reduced motion, via useReducedMotion below.
//Reduced motion is read once per component with framer-motion's own hook;
//screens that render plain HTML get the same courtesy from motion.css.

import {
    useEffect,
    useRef,
    useState
} from "react";

import {
    useReducedMotion
} from "framer-motion";

//---- Jitter-style tokens -----------------------------------------------

//The snappy shared spring the Notes page's layout and interactive moves
//ride on: quick to answer, a touch under-damped so stops read as soft.
export const noteSpring = {
    type: "spring",
    stiffness: 380,
    damping: 28,
    mass: 0.8
};

//Blur-to-clear entry, the card version of a shutter settling into
//focus: the element rises 18px while the blur dissolves, riding the
//shared spring. `custom` offsets the per-item delay (seconds) for the
//wave stagger.
export const blurRise = (custom = 0) => ({
    hidden: {
        opacity: 0,
        y: 18,
        filter: "blur(8px)"
    },

    show: {
        opacity: 1,
        y: 0,
        filter: "blur(0px)",

        transition: {
            ...noteSpring,

            delay: 0.08 + custom
        }
    }
});

//---- page entry ---------------------------------------------------------

//The list/grid parent: reveals its children one after another, in a gap
//small enough that a full page settles in under half a second.
export const staggerContainer = () => ({
    hidden: {},

    show: {
        transition: {
            staggerChildren: 0.06
        }
    }
});

//One item of a staggered page: up from 16px, in 250ms, ease-out.
//`custom` may carry an extra per-item delay (seconds) for the tiered
//entries (hero first, then cards, then lists).
export const fadeSlideUp = custom => ({
    hidden: {
        opacity: 0,
        y: 16
    },

    show: {
        opacity: 1,
        y: 0,

        transition: {
            duration: 0.25,
            ease: "easeOut",

            delay: 0.12 + (custom ?? 0)
        }
    }
});

//---- interaction ---------------------------------------------------------

//Hover lift + press feedback for cards and buttons. Floating is genuine
//signal (this element reacts), so reduced-motion keeps opacity and shadow
//cues but drops the movement.
export function useTactile() {
    const reduced = useReducedMotion();

    return reduced
        ? {
            whileHover: {
                boxShadow:
                    "0 4px 12px -2px rgb(0 0 0 / 0.08)"
            },

            whileTap: {}
        }
        : {
            whileHover: {
                y: -2,
                scale: 1.015,

                boxShadow:
                    "0 10px 24px -8px rgb(27 95 168 / 0.15)"
            },

            //tactile press: a dip, not a disappearance
            whileTap: {
                scale: 0.97,
                y: 0
            },

            transition: {
                type: "spring",
                stiffness: 400,
                damping: 26
            }
        };
}

//---- quiz answer validation ----------------------------------------------

//A gentle horizontal rock for a wrong answer -- "not this one", not
//"you failed".
export const shake = {
    x: [0, -6, 6, -4, 4, -1, 0],

    transition: {
        duration: 0.4,
        ease: "easeOut"
    }
};

//A springy overshoot for a correct answer: the option presses its own
//edges in for a beat, then settles slightly larger than started.
export const springPop = {
    scale: [1, 0.96, 1.04, 1],

    transition: {
        duration: 0.45,
        ease: "easeOut"
    }
};

//One beat of a green colour pulse on the correct option.
export const correctPulse = {
    backgroundColor: [
        "rgb(239 246 255)",
        "rgb(220 252 231)",
        "rgb(239 246 255)"
    ],

    transition: {
        duration: 0.6
    }
};

//---- progress -------------------------------------------------------------

//A number that counts up to `value` when the value changes. Returns the
//plain value whenever reduced motion is on (or `enabled` is false), so the
//caller can render it directly.
//
//XP and streak figures are real values the server reports; nothing here
//invents one.
export function useCountUp(value, enabled = true) {
    const reduced = useReducedMotion();

    const [display, setDisplay] = useState(value);

    //what the last render was worth, so a re-enabled animation counts from
    //there rather than from zero
    const previous = useRef(value);

    const animate = enabled && !reduced;

    useEffect(() => {
        if (!animate) {
            previous.current = value;

            return;
        }

        const from = Number(previous.current);

        const to = Number(value);

        if (
            !Number.isFinite(from) ||
            !Number.isFinite(to) ||
            from === to
        ) {
            return;
        }

        const start = performance.now();

        const durationMs = 600;

        let frame;

        //a rAF callback, so the setState below is asynchronous to the
        //effect body and not a cascading render
        const tick = now => {
            const progress = Math.min(
                (now - start) / durationMs,
                1
            );

            const eased =
                1 - Math.pow(1 - progress, 3);

            const shown = Math.round(
                from + (to - from) * eased
            );

            previous.current = shown;

            setDisplay(shown);

            if (progress < 1) {
                frame = requestAnimationFrame(tick);
            }
        };

        frame = requestAnimationFrame(tick);

        return () => cancelAnimationFrame(frame);
    }, [value, animate]);

    //reduced motion renders the settled number, never a mid-flight one
    return animate ? display : value;
}
