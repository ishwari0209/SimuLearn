import { motion } from "framer-motion";
import { EASE_OUT } from "../lib/motion";

/**
 * Scroll-triggered reveal wrapper. Fades + slides its children in once
 * when they enter the viewport. Does not alter layout (renders one div).
 */
export function Reveal({
  children,
  className = "",
  delay = 0,
  x = 0,
  y = 28,
  scale = 1,
  amount = 0.2,
  duration = 0.6,
}) {
  return (
    <motion.div
      initial={{ opacity: 0, x, y, scale: scale === 1 ? 1 : 0.94 }}
      whileInView={{ opacity: 1, x: 0, y: 0, scale: 1 }}
      viewport={{ once: true, amount }}
      transition={{ duration, delay, ease: EASE_OUT }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
