import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "../../lib/utils.js";

/**
 * ReactBits-inspired AnimatedList: sequential spring entrance for list items.
 */
export function AnimatedList({ children, className, stagger = 0.08 }) {
  const prefersReducedMotion = useReducedMotion();
  const items = React.Children.toArray(children);

  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      {items.map((child, idx) => (
        <motion.div
          key={child?.key ?? idx}
          initial={
            prefersReducedMotion
              ? false
              : { opacity: 0, y: 12, scale: 0.97 }
          }
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{
            type: "spring",
            stiffness: 340,
            damping: 26,
            delay: idx * stagger,
          }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}
