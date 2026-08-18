import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";

interface VoiceVisualizerProps {
  state: "idle" | "listening" | "processing" | "speaking";
  level: number; // 0 to 1
  className?: string;
}

export function VoiceVisualizer({ state, level, className }: VoiceVisualizerProps) {
  return (
    <div className={cn("relative flex items-center justify-center", className)}>
      {/* Dynamic Background Glow */}
      <motion.div
        animate={{
          scale: state === "listening" ? [1, 1.2 + level * 0.3, 1] : 
                 state === "speaking" ? [1, 1.1 + level * 0.2, 1] : 
                 state === "processing" ? [1, 1.05, 1] : 1,
          opacity: state === "idle" ? 0.2 : 0.5 + level * 0.3,
        }}
        transition={{
          duration: state === "processing" ? 2 : 3,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        className={cn(
          "absolute size-72 rounded-full blur-[80px] transition-colors duration-700",
          state === "listening" ? "bg-emerald-500/30" : 
          state === "processing" ? "bg-amber-500/30" :
          state === "speaking" ? "bg-neon/40" : "bg-white/5"
        )}
      />

      {/* Outer Rotating Ring (Processing/Thinking State) */}
      <AnimatePresence>
        {state === "processing" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8, rotate: 0 }}
            animate={{ opacity: 1, scale: 1, rotate: 360 }}
            exit={{ opacity: 0, scale: 1.1 }}
            transition={{ rotate: { duration: 3, repeat: Infinity, ease: "linear" }, opacity: { duration: 0.5 } }}
            className="absolute size-[280px] rounded-full border-[1px] border-amber-500/20 border-t-amber-500/80"
          />
        )}
      </AnimatePresence>

      {/* Main Organic Orb */}
      <motion.div
        animate={{
          scale: state === "listening" ? 1 + level * 0.4 : 
                 state === "speaking" ? 1 + level * 0.25 : 1,
          boxShadow: state === "listening" 
            ? `0 0 ${40 + level * 100}px rgba(52, 211, 153, ${0.2 + level * 0.4})`
            : state === "speaking"
            ? `0 0 ${40 + level * 80}px rgba(var(--neon-rgb), ${0.2 + level * 0.3})`
            : "0 0 20px rgba(255, 255, 255, 0.05)",
        }}
        transition={{ type: "spring", stiffness: 200, damping: 15, mass: 1 }}
        className={cn(
          "relative flex size-60 items-center justify-center rounded-full border border-white/10 bg-black/60 backdrop-blur-3xl overflow-hidden",
          "before:absolute before:inset-0 before:bg-[radial-gradient(circle_at_50%_0%,rgba(255,255,255,0.1),transparent_70%)]",
          "after:absolute after:inset-0 after:rounded-full after:shadow-[inset_0_0_30px_rgba(255,255,255,0.05)]"
        )}
      >
        {/* Abstract Fluid Visualization (Real-time Audio Reactive) */}
        <div className="absolute inset-0 flex items-center justify-center opacity-40">
           <motion.div 
             animate={{
               scale: state === "listening" ? [1, 1.1, 1] : 1,
               rotate: [0, 90, 180, 270, 360],
             }}
             transition={{ rotate: { duration: 20, repeat: Infinity, ease: "linear" } }}
             className={cn(
               "size-full rounded-full blur-2xl transition-colors duration-1000",
               state === "listening" ? "bg-emerald-500/20" : 
               state === "speaking" ? "bg-neon/20" : 
               state === "processing" ? "bg-amber-500/20" : "bg-transparent"
             )}
           />
        </div>

        {/* Core Indicator Dot/Pulse */}
        <div className="relative flex items-center justify-center">
          <AnimatePresence mode="wait">
            {state === "idle" && (
              <motion.div 
                key="idle"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0.3, 0.6, 0.3] }}
                exit={{ opacity: 0 }}
                transition={{ duration: 3, repeat: Infinity }}
                className="size-4 rounded-full bg-white/20"
              />
            )}
            
            {state === "listening" && (
              <motion.div
                key="listening"
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1 + level * 0.5, opacity: 1 }}
                exit={{ scale: 1.5, opacity: 0 }}
                className="size-6 rounded-full bg-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.8)]"
              />
            )}

            {state === "processing" && (
              <motion.div
                key="processing"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: [0.8, 1, 0.8], opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.5, repeat: Infinity }}
                className="size-5 rounded-full bg-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.8)]"
              />
            )}

            {state === "speaking" && (
              <motion.div
                key="speaking"
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1 + level * 0.3, opacity: 1 }}
                exit={{ scale: 1.2, opacity: 0 }}
                className="size-6 rounded-full bg-neon shadow-[0_0_20px_rgba(var(--neon-rgb),0.8)]"
              />
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
  );
}
