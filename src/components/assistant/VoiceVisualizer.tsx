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
      {/* Background Glow */}
      <motion.div
        animate={{
          scale: state === "listening" ? [1, 1.1, 1] : state === "processing" ? [1, 1.05, 1] : 1,
          opacity: state === "idle" ? 0.3 : 0.6,
        }}
        transition={{
          duration: state === "processing" ? 1.5 : 2,
          repeat: Infinity,
          ease: "easeInOut",
        }}
        className={cn(
          "absolute size-64 rounded-full blur-3xl transition-colors duration-500",
          state === "listening" ? "bg-emerald-500/20" : 
          state === "processing" ? "bg-amber-500/20" :
          state === "speaking" ? "bg-neon/30" : "bg-white/5"
        )}
      />

      {/* Outer Shimmering Ring (Processing) */}
      <AnimatePresence>
        {state === "processing" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.1 }}
            className="absolute size-72 rounded-full border-2 border-amber-500/30 border-t-amber-500"
            style={{ 
              animation: 'spin 2s linear infinite',
            }}
          />
        )}
      </AnimatePresence>

      {/* Main Circle */}
      <motion.div
        animate={{
          scale: state === "listening" ? 1 + level * 0.2 : 
                 state === "speaking" ? 1 + level * 0.15 : 1,
          borderColor: state === "listening" ? "rgba(52, 211, 153, 0.5)" :
                       state === "speaking" ? "rgba(var(--neon-rgb), 0.5)" :
                       state === "processing" ? "rgba(251, 191, 36, 0.5)" : "rgba(255, 255, 255, 0.1)",
        }}
        transition={{ type: "spring", stiffness: 300, damping: 20 }}
        className={cn(
          "relative flex size-56 items-center justify-center rounded-full border-4 bg-black/40 backdrop-blur-xl shadow-2xl",
          "after:absolute after:inset-0 after:rounded-full after:bg-gradient-to-b after:from-white/10 after:to-transparent"
        )}
      >
        {/* Interior Visualization */}
        <div className="flex items-center justify-center gap-1.5 h-12">
          {state === "idle" ? (
            <motion.div 
              animate={{ opacity: [0.2, 0.5, 0.2] }}
              transition={{ duration: 3, repeat: Infinity }}
              className="size-3 rounded-full bg-white/40"
            />
          ) : (
            [0, 1, 2, 3, 4, 5, 6].map((i) => (
              <motion.div
                key={i}
                animate={{
                  height: state === "listening" ? [8, level * 40 * (i % 2 ? 0.8 : 1.2) + 8, 8] :
                          state === "speaking" ? [8, level * 30 * (i % 3 === 0 ? 1.5 : 0.6) + 8, 8] :
                          state === "processing" ? [8, 16, 8] : 8,
                }}
                transition={{
                  duration: state === "processing" ? 0.5 : 0.15,
                  repeat: state === "processing" ? Infinity : 0,
                  delay: state === "processing" ? i * 0.1 : 0,
                }}
                className={cn(
                  "w-1.5 rounded-full transition-colors duration-300",
                  state === "listening" ? "bg-emerald-400" :
                  state === "speaking" ? "bg-neon" :
                  state === "processing" ? "bg-amber-400" : "bg-white/20"
                )}
              />
            ))
          )}
        </div>
      </motion.div>

      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}} />
    </div>
  );
}
