/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
"use client";

import { ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

export interface CardFlipProps {
  title?: string;
  subtitle?: string;
  description?: string;
  features?: string[];
  icon?: React.ReactNode;
}

const CARD_SPRING = {
  type: "spring" as const,
  stiffness: 380,
  damping: 26,
  mass: 0.75,
};

const ICON_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 22,
  mass: 0.7,
};

export default function CardFlip({
  title = "Design Systems",
  subtitle = "Explore the fundamentals",
  icon,
}: CardFlipProps) {
  const [hovered, setHovered] = useState(false);
  const [canHover, setCanHover] = useState(false);
  const [mounted, setMounted] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setCanHover(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const reduceMotion = mounted && Boolean(shouldReduceMotion);
  const isActive = canHover && hovered;

  return (
    <motion.div
      onMouseEnter={() => canHover && setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      animate={
        reduceMotion
          ? undefined
          : {
              y: isActive ? -5 : 0,
              scale: isActive ? 1.015 : 1,
            }
      }
      transition={CARD_SPRING}
      style={{ willChange: "transform" }}
      className="group relative flex h-[240px] w-full flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0a0d14] p-5"
    >
      {/* Subtle top-edge highlight on hover (opacity only) */}
      <motion.div
        aria-hidden="true"
        animate={{ opacity: isActive ? 1 : 0 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        className="pointer-events-none absolute inset-x-0 top-0 h-px"
        style={{
          background:
            "linear-gradient(90deg, transparent, rgba(0, 223, 129, 0.55), transparent)",
        }}
      />

      {/* Ambient surface wash on hover (opacity only) */}
      <motion.div
        aria-hidden="true"
        animate={{ opacity: isActive ? 1 : 0 }}
        transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
        className="pointer-events-none absolute inset-0 rounded-2xl border border-[#00df81]/25 bg-white/[0.02]"
      />

      {/* Top row: centered-left large minimal icon + springy arrow cue */}
      <div className="relative z-10 flex items-start justify-between">
        <motion.div
          animate={
            reduceMotion
              ? undefined
              : {
                  y: isActive ? -3 : 0,
                  scale: isActive ? 1.08 : 1,
                }
          }
          transition={ICON_SPRING}
          className="flex size-[68px] items-center justify-center rounded-2xl border border-white/[0.07] bg-white/[0.03] text-slate-200 transition-colors duration-200 group-hover:border-[#00df81]/30 group-hover:bg-[#00df81]/[0.06] group-hover:text-white"
        >
          {icon}
        </motion.div>

        <motion.div
          aria-hidden="true"
          animate={
            reduceMotion
              ? { opacity: isActive ? 1 : 0.35 }
              : {
                  opacity: isActive ? 1 : 0.35,
                  x: isActive ? 0 : -3,
                  y: isActive ? 0 : 3,
                }
          }
          transition={ICON_SPRING}
          className="flex size-8 items-center justify-center rounded-lg text-slate-400 group-hover:text-[#00df81]"
        >
          <ArrowUpRight className="size-4" />
        </motion.div>
      </div>

      {/* Bottom copy block */}
      <motion.div
        animate={
          reduceMotion
            ? undefined
            : {
                y: isActive ? -2 : 0,
              }
        }
        transition={CARD_SPRING}
        className="relative z-10 space-y-1.5"
      >
        <h3 className="font-sans text-[17px] font-semibold leading-snug tracking-[-0.015em] text-white">
          {title}
        </h3>
        <p className="line-clamp-2 text-[13px] leading-relaxed text-slate-400">
          {subtitle}
        </p>
      </motion.div>
    </motion.div>
  );
}
