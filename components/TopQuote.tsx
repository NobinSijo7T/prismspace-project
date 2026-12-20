/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { useEffect, useState } from 'react';
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';

const quotes = [
  { quote: "Innovation distinguishes between a leader and a follower.", author: "Steve Jobs" },
  { quote: "Your most unhappy customers are your greatest source of learning.", author: "Bill Gates" },
  { quote: "The people who are crazy enough to think they can change the world are the ones who do.", author: "Steve Jobs" },
  { quote: "If something is important enough, even if the odds are against you, you should still do it.", author: "Elon Musk" },
  { quote: "Move fast and break things. Unless you are breaking stuff, you are not moving fast enough.", author: "Mark Zuckerberg" },
  { quote: "The best way to predict the future is to invent it.", author: "Alan Kay" },
  { quote: "The only way to do great work is to love what you do.", author: "Steve Jobs" },
  { quote: "Stay hungry, stay foolish.", author: "Steve Jobs" },
];

const SCROLL_FADE_START = 16;
const SCROLL_FADE_END = 220;

export function TopQuote() {
  const [quote, setQuote] = useState(quotes[0]);
  const [showDynamic, setShowDynamic] = useState(true);
  const [isScrolledPast, setIsScrolledPast] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  const rawScrollProgress = useMotionValue(0);
  const smoothScrollProgress = useSpring(rawScrollProgress, {
    stiffness: 280,
    damping: 32,
    mass: 0.6,
  });
  const scrollProgress = shouldReduceMotion ? rawScrollProgress : smoothScrollProgress;

  const scrollOpacity = useTransform(scrollProgress, [0, 1], [1, 0]);
  const scrollY = useTransform(scrollProgress, [0, 1], [0, shouldReduceMotion ? 0 : -14]);
  const scrollScale = useTransform(scrollProgress, [0, 1], [1, shouldReduceMotion ? 1 : 0.97]);

  useEffect(() => {
    const syncPrefs = () => {
      const savedDynamicGreetings = localStorage.getItem('dynamicGreetings') !== 'false';
      setShowDynamic(savedDynamicGreetings);
      if (savedDynamicGreetings) {
        setQuote((prev) => {
          if (prev !== quotes[0]) return prev;
          const randomIndex = Math.floor(Math.random() * quotes.length);
          return quotes[randomIndex];
        });
      }
    };

    syncPrefs();
    window.addEventListener('prism:greeting-settings', syncPrefs);
    window.addEventListener('storage', syncPrefs);
    return () => {
      window.removeEventListener('prism:greeting-settings', syncPrefs);
      window.removeEventListener('storage', syncPrefs);
    };
  }, []);

  useEffect(() => {
    const getScrollTop = () =>
      Math.max(
        window.scrollY || 0,
        document.documentElement?.scrollTop || 0,
        document.body?.scrollTop || 0,
      );

    let rafId = 0;
    const updateScrollState = () => {
      rafId = 0;
      const top = getScrollTop();
      const progress = Math.min(
        1,
        Math.max(0, (top - SCROLL_FADE_START) / (SCROLL_FADE_END - SCROLL_FADE_START)),
      );
      rawScrollProgress.set(progress);
      setIsScrolledPast(progress >= 0.95);
    };

    const handleScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(updateScrollState);
    };

    updateScrollState();
    window.addEventListener('scroll', handleScroll, { passive: true });
    document.body.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
      document.body.removeEventListener('scroll', handleScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [rawScrollProgress]);

  return (
    <AnimatePresence>
      {showDynamic && (
        <motion.aside
          key="daily-wisdom-quote"
          aria-label="Daily wisdom quote"
          aria-hidden={isScrolledPast}
          className="fixed top-[72px] right-[40px] max-w-[340px] text-right z-[100] hidden lg:block"
          style={{ pointerEvents: isScrolledPast ? 'none' : 'auto' }}
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 16 }}
          transition={{ duration: 0.45, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
        >
          <motion.div
            style={{
              opacity: scrollOpacity,
              y: scrollY,
              scale: scrollScale,
              transformOrigin: 'top right',
              willChange: 'opacity, transform',
            }}
          >
            <div className="editorial-badge mb-2" style={{ marginLeft: 'auto' }}>
              DAILY WISDOM
            </div>
            <p
              className="font-sans text-[15px] font-[600] italic leading-relaxed text-white/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]"
            >
              &quot;{quote.quote}&quot;
            </p>
            <p
              className="font-mono text-[11px] font-[700] mt-1 uppercase tracking-[0.05em] text-slate-300 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
            >
              — {quote.author}
            </p>
          </motion.div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
