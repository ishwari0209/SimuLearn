/** Shared Framer Motion presets for consistent, accessible UI transitions (200–350ms). */

export const EASE_OUT = [0.22, 1, 0.36, 1];

export const PAGE_TRANSITION = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: { duration: 0.24, ease: EASE_OUT },
};

export const STAGGER_CONTAINER = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
    },
  },
};

export const STAGGER_ITEM = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.26, ease: EASE_OUT },
  },
};

export const MODAL_BACKDROP = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.2, ease: "easeOut" },
};

export const MODAL_PANEL = {
  initial: { opacity: 0, scale: 0.97, y: 8 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, y: 6 },
  transition: { duration: 0.22, ease: EASE_OUT },
};

export const COLLAPSE_PANEL = {
  initial: { opacity: 0, height: 0 },
  animate: { opacity: 1, height: "auto" },
  exit: { opacity: 0, height: 0 },
  transition: { duration: 0.22, ease: EASE_OUT },
};

export const ALERT_FADE = {
  initial: { opacity: 0, y: -4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: 0.2, ease: EASE_OUT },
};

/* ------------------------------------------------------------------ */
/* Extended presets — richer feature-page and scroll animations        */
/* ------------------------------------------------------------------ */

export const SPRING_SOFT = { type: "spring", stiffness: 140, damping: 20, mass: 0.8 };
export const SPRING_SNAPPY = { type: "spring", stiffness: 420, damping: 28 };

/** Route / page-level entrance for feature pages. */
export const PAGE_ENTER = {
  initial: { opacity: 0, y: 18, scale: 0.992 },
  animate: { opacity: 1, y: 0, scale: 1 },
  transition: { duration: 0.5, ease: EASE_OUT },
};

/** Tab / panel content swap. */
export const TAB_PANEL = {
  initial: { opacity: 0, y: 14, scale: 0.99 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -8, scale: 0.995 },
  transition: { duration: 0.3, ease: EASE_OUT },
};

/** Direction-aware wizard / step slide. Use with `custom={dir}` (1 = forward, -1 = back). */
export const STEP_VARIANTS = {
  enter: (dir = 1) => ({ opacity: 0, x: dir * 36, scale: 0.985 }),
  center: { opacity: 1, x: 0, scale: 1, transition: { duration: 0.38, ease: EASE_OUT } },
  exit: (dir = 1) => ({ opacity: 0, x: dir * -28, scale: 0.985, transition: { duration: 0.22, ease: EASE_OUT } }),
};

/** Scroll-triggered reveal (spread onto a motion element). */
export const REVEAL = {
  initial: { opacity: 0, y: 32 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.2 },
  transition: { duration: 0.65, ease: EASE_OUT },
};

/** Scroll-triggered stagger: container + items. */
export const REVEAL_STAGGER = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
};
export const REVEAL_ITEM = {
  hidden: { opacity: 0, y: 28, scale: 0.97 },
  visible: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.55, ease: EASE_OUT } },
};

/** Gentle lift for cards / tiles. */
export const HOVER_LIFT = {
  whileHover: { y: -6, transition: SPRING_SNAPPY },
  whileTap: { scale: 0.985 },
};

/** Tactile press for buttons. */
export const BUTTON_MOTION = {
  whileHover: { scale: 1.035, transition: SPRING_SNAPPY },
  whileTap: { scale: 0.95 },
};

/** Items inside an AnimatePresence list. */
export const LIST_ITEM = {
  initial: { opacity: 0, scale: 0.94, y: 10 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.92, transition: { duration: 0.18 } },
  transition: { duration: 0.32, ease: EASE_OUT },
};
