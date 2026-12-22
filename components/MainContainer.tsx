/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Clock } from './Clock';
import { SearchBar } from './SearchBar';
import quotesData from '@/quotes.json';

interface DailyQuotes {
  primary: string;
  secondary: string;
}

const dailyQuotes = quotesData as Record<string, DailyQuotes>;

const fallbackQuotes: Record<string, DailyQuotes> = {
  sunday: { primary: "Rest and recharge, PRISM", secondary: "User, Serene Sunday!" },
  monday: { primary: "Start your week strong, PRISM", secondary: "User, Happy Monday!" },
  tuesday: { primary: "Build momentum today, PRISM", secondary: "User, Terrific Tuesday!" },
  wednesday: { primary: "You're halfway there, PRISM", secondary: "User, Wonderful Wednesday!" },
  thursday: { primary: "Push through with power, PRISM", secondary: "User, Thriving Thursday!" },
  friday: { primary: "Celebrate your success, PRISM", secondary: "User, Happy Friday!" },
  saturday: { primary: "Enjoy your achievements, PRISM", secondary: "User, Spectacular Saturday!" },
};

const staggerContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.15,
      delayChildren: 0.1,
    },
  },
};

const staggerItem = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.6,
      ease: [0.16, 1, 0.3, 1] as [number, number, number, number],
    },
  },
};

export function MainContainer() {
  const [quotes, setQuotes] = useState<DailyQuotes>(fallbackQuotes.friday);
  const [showGreetings, setShowGreetings] = useState(true);

  useEffect(() => {
    const syncPrefs = () => {
      const savedShowGreetings = localStorage.getItem('showGreetings') !== 'false';
      setShowGreetings(savedShowGreetings);
    };

    syncPrefs();

    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const today = new Date().getDay();
    const currentDay = days[today];

    setQuotes(dailyQuotes[currentDay] || fallbackQuotes[currentDay]);

    window.addEventListener('prism:greeting-settings', syncPrefs);
    window.addEventListener('storage', syncPrefs);
    return () => {
      window.removeEventListener('prism:greeting-settings', syncPrefs);
      window.removeEventListener('storage', syncPrefs);
    };
  }, []);

  /**
   * Agent Swarm submit handler.
   * Opens the AgentSwarm panel and pre-fills the objective from the search bar.
   * Uses a custom event so we don't need to thread props down through page.tsx.
   */
  const handleAgentSubmit = (query: string, model?: string, provider?: string) => {
    window.dispatchEvent(new CustomEvent('prism:open-agent-swarm', { detail: { query, model, provider } }));
  };

  const scrollToDevSpace = () => {
    const el = document.getElementById('dev-space');
    if (!el) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <main
      className="min-h-screen flex flex-col items-center justify-center text-center sticky top-0 z-[1] pt-20 pb-24 sm:pt-24 sm:pb-24"
    >
      <motion.div
        className="flex flex-col items-center gap-4 sm:gap-5 w-full px-4 sm:px-6"
        variants={staggerContainer}
        initial="hidden"
        animate="visible"
      >
        {showGreetings && (
          <motion.div className="text-center mb-1 sm:mb-2 max-w-[92vw]" variants={staggerItem}>
            <h1 className="sr-only">PrismSpace AI developer workspace</h1>
            <p
              className="font-sans text-[clamp(1.35rem,3.4vw,2.4rem)] font-[900] tracking-[-0.04em] leading-[1.05] lowercase mb-2.5 sm:mb-3 text-white drop-shadow-[0_2px_15px_rgba(0,0,0,0.6)]"
            >
              {quotes.primary}
            </p>
            <div className="cutout-box">
              <p className="cutout-text !text-[clamp(1.2rem,3vw,2rem)]" style={{ fontWeight: 800 }}>
                {quotes.secondary}
              </p>
            </div>
          </motion.div>
        )}

        <motion.div variants={staggerItem}>
          <Clock />
        </motion.div>

        {/* Search bar placed directly below the clock */}
        <motion.div variants={staggerItem} className="w-full flex justify-center">
          <SearchBar onAgentSubmit={handleAgentSubmit} />
        </motion.div>
      </motion.div>

      {/* Wayfinding cue for Dev Space below the fold */}
      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[90] hidden justify-center sm:flex">
        <motion.button
          type="button"
          onClick={scrollToDevSpace}
          aria-label="Scroll to Dev Space tools"
          className="obsidian-glass pointer-events-auto inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[11px] font-mono font-semibold text-slate-300 hover:text-[#00df81] hover:border-[#00df81]/40 transition-colors cursor-pointer active:scale-95"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        >
          <span>dev space</span>
          <span aria-hidden="true" className="text-[#00df81]">↓</span>
        </motion.button>
      </div>
    </main>
  );
}
