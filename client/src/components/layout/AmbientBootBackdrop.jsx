import { motion } from "framer-motion";

/**
 * Shared frosted-glass ambient orb backdrop used during boot splash and boot-error states.
 */
export function AmbientBootBackdrop({
  shouldReduceMotion = false,
  intensity = "boot",
}) {
  const isSubtle = intensity === "subtle";
  const scrimClass = isSubtle
    ? "backdrop-blur-[50px] bg-canvas/75"
    : "backdrop-blur-[50px] bg-white/40";

  return (
    <div
      className="absolute inset-0 pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Google Blue Gradient Orb */}
      <motion.div
        animate={
          shouldReduceMotion
            ? { opacity: isSubtle ? 0.16 : 0.25 }
            : {
                x: [-30, 25, -30],
                y: [-25, 20, -25],
                scale: [1, 1.1, 1],
                opacity: isSubtle ? [0.14, 0.22, 0.14] : [0.22, 0.32, 0.22],
              }
        }
        transition={{
          duration: 9,
          ease: "easeInOut",
          repeat: Infinity,
        }}
        className="absolute -top-24 -left-24 w-[520px] h-[520px] rounded-full bg-gradient-to-br from-blue-400/40 via-blue-500/25 to-transparent blur-[110px]"
      />

      {/* Google Purple / Violet Gradient Orb */}
      <motion.div
        animate={
          shouldReduceMotion
            ? { opacity: isSubtle ? 0.14 : 0.22 }
            : {
                x: [35, -25, 35],
                y: [30, -20, 30],
                scale: [1.08, 0.95, 1.08],
                opacity: isSubtle ? [0.12, 0.2, 0.12] : [0.2, 0.3, 0.2],
              }
        }
        transition={{
          duration: 11,
          ease: "easeInOut",
          repeat: Infinity,
        }}
        className="absolute -bottom-28 -right-24 w-[480px] h-[480px] rounded-full bg-gradient-to-tl from-purple-500/35 via-indigo-500/25 to-transparent blur-[110px]"
      />

      {/* Soft Cyan Ambient Center Glow */}
      <motion.div
        animate={
          shouldReduceMotion
            ? { opacity: isSubtle ? 0.12 : 0.18 }
            : {
                x: [-15, 20, -15],
                y: [15, -25, 15],
                scale: [0.95, 1.05, 0.95],
                opacity: isSubtle ? [0.1, 0.16, 0.1] : [0.15, 0.25, 0.15],
              }
        }
        transition={{
          duration: 8,
          ease: "easeInOut",
          repeat: Infinity,
        }}
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[420px] h-[420px] rounded-full bg-gradient-to-tr from-sky-400/30 via-blue-300/20 to-transparent blur-[100px]"
      />

      {/* Frosted Glass Backdrop Diffusion */}
      <div className={`absolute inset-0 ${scrimClass}`} />
    </div>
  );
}

export default AmbientBootBackdrop;
