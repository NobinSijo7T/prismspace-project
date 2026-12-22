/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { PanelType } from './panel-types';
import { NotepadPanel } from './tools/NotepadPanel';
import { TodoPanel } from './tools/TodoPanel';
import { ColorGenerator } from './tools/ColorGenerator';
import { WebScraperTool } from './tools/WebScraperTool';
import { PomodoroTimer } from './tools/PomodoroTimer';
import { SQLPlayground } from './tools/SQLPlayground';
import { AgentSwarm } from './AgentSwarm';

interface PanelConfig {
  type: PanelType;
  title: string;
  position: 'left' | 'right' | 'full' | 'center';
  width?: string;
  maxWidth?: string;
  maxHeight?: string;
  component?: React.ComponentType<{ onClose: () => void }>;
  iframeSrc?: string;
}

const panelConfigs: Record<PanelType, PanelConfig> = {
  'notepad': {
    type: 'notepad',
    title: 'Notepad',
    position: 'left',
    width: '500px',
    component: NotepadPanel,
  },
  'todo': {
    type: 'todo',
    title: 'To-Do List',
    position: 'left',
    width: '480px',
    component: TodoPanel,
  },

  'color-gen': {
    type: 'color-gen',
    title: 'Color Generator',
    position: 'right',
    width: '600px',
    component: ColorGenerator,
  },
  'web-scraper': {
    type: 'web-scraper',
    title: 'Web Scraper',
    position: 'right',
    width: '82%',
    component: WebScraperTool,
  },
  'pomodoro-timer': {
    type: 'pomodoro-timer',
    title: 'Pomodoro Timer',
    position: 'right',
    width: '82%',
    component: PomodoroTimer,
  },
  'sql-playground': {
    type: 'sql-playground',
    title: 'SQL Playground',
    position: 'right',
    width: '88%',
    component: SQLPlayground,
  },
  'prompt-synthesizer': {
    type: 'prompt-synthesizer',
    title: 'Prompt Synthesizer',
    position: 'right',
    width: '80%',
    iframeSrc: '/dev-space/prompt-synthesizer.html',
  },
  'writing-assistant': {
    type: 'writing-assistant',
    title: 'Writing Assistant',
    position: 'right',
    width: '90%',
    iframeSrc: '/dev-space/writing-assistant.html',
  },

  'code-explainer': {
    type: 'code-explainer',
    title: 'Code Explainer',
    position: 'right',
    width: '90%',
    iframeSrc: '/dev-space/code-explainer.html',
  },
  'code-translator': {
    type: 'code-translator',
    title: 'Code Translator',
    position: 'right',
    width: '90%',
    iframeSrc: '/dev-space/code-translator.html',
  },
  'decision-analyzer': {
    type: 'decision-analyzer',
    title: 'Decision Analyzer',
    position: 'right',
    width: '90%',
    iframeSrc: '/dev-space/decision-analyzer.html',
  },
  'agent-swarm': {
    type: 'agent-swarm',
    title: 'Agent Swarm',
    position: 'center',
    width: '100%',
    maxWidth: '1600px',
    maxHeight: '95vh',
    component: AgentSwarm,
  },
};

// Critically-damped Apple-style fluid curve & spring — zero overshoot, zero blink.
// Same spatial axis and curve for both opening and closing so motion feels continuous.
const FLUID_EASE = [0.32, 0.72, 0, 1] as [number, number, number, number];

const windowOpenSpring = {
  type: 'spring' as const,
  bounce: 0,
  duration: 0.4,
};

const windowExitTransition = {
  duration: 0.26,
  ease: FLUID_EASE,
};

// Animation variants for panel positions — enter and exit along the exact same spatial axis
const getPanelVariants = (targetOpacity: number) => ({
  left: {
    initial: { x: '-100%', opacity: 0.001 },
    animate: { x: 0, opacity: targetOpacity, transition: windowOpenSpring },
    exit: { x: '-100%', opacity: 0.001, transition: windowExitTransition },
  },
  right: {
    initial: { x: '100%', opacity: 0.001 },
    animate: { x: 0, opacity: targetOpacity, transition: windowOpenSpring },
    exit: { x: '100%', opacity: 0.001, transition: windowExitTransition },
  },
  full: {
    initial: { scale: 0.985, opacity: 0.001 },
    animate: { scale: 1, opacity: targetOpacity, transition: windowOpenSpring },
    exit: { scale: 0.985, opacity: 0.001, transition: windowExitTransition },
  },
  center: {
    initial: { scale: 0.965, opacity: 0.001, y: 14 },
    animate: { scale: 1, opacity: targetOpacity, y: 0, transition: windowOpenSpring },
    exit: { scale: 0.97, opacity: 0.001, y: 10, transition: windowExitTransition },
  },
});

interface PanelManagerProps {
  activePanel: PanelType | null;
  onClose: () => void;
}

export function PanelManager({ activePanel, onClose }: PanelManagerProps) {
  const [opacity, setOpacity] = useState(100);

  useEffect(() => {
    const loadOpacity = () => {
      const saved = localStorage.getItem('devtools_opacity');
      if (saved !== null) {
        setOpacity(Math.max(10, Math.min(100, Number(saved))));
      }
    };
    loadOpacity();
    window.addEventListener('prism:devtools-opacity-change', loadOpacity);
    return () => window.removeEventListener('prism:devtools-opacity-change', loadOpacity);
  }, []);

  const config = activePanel ? panelConfigs[activePanel] : null;

  useEffect(() => {
    if (!activePanel) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activePanel, onClose]);

  const positionClasses: Record<string, string> = {
    left: 'left-0',
    right: 'right-0',
    full: 'inset-0',
    center: 'inset-0',
  };

  const targetOpacity = Math.max(0.1, opacity / 100);
  const allVariants = getPanelVariants(targetOpacity);
  const Component = config?.component;
  const variants = config ? allVariants[config.position] : null;

  return (
    <>
      {/* Separate overlay presence so switching between windows keeps the backdrop steady */}
      <AnimatePresence>
        {activePanel && config && (
          <motion.div
            key="panel-overlay"
            data-translucent="true"
            className="fixed inset-0 z-[1000]"
            style={{
              backgroundColor: `rgba(0, 0, 0, ${0.6 * (opacity / 100)})`,
              backdropFilter: `blur(${Math.round(8 * (opacity / 100))}px)`,
              WebkitBackdropFilter: `blur(${Math.round(8 * (opacity / 100))}px)`,
              willChange: 'opacity',
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: FLUID_EASE }}
            onClick={onClose}
          />
        )}
      </AnimatePresence>

      {/* Window container — concurrent AnimatePresence avoids blank blink when switching panels */}
      <AnimatePresence>
        {activePanel && config && variants && (
          config.position === 'center' ? (
            <motion.div
              key={`panel-${activePanel}`}
              role="dialog"
              aria-modal="true"
              aria-label={config.title}
              data-translucent="true"
              data-motion-sensitive="true"
              className="fixed inset-0 z-[1001] flex items-center justify-center p-2 sm:p-3 pointer-events-none"
              style={{
                willChange: 'transform, opacity',
                transform: 'translate3d(0, 0, 0)',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
              initial={variants.initial}
              animate={variants.animate}
              exit={variants.exit}
            >
              <div
                className="pointer-events-auto relative flex flex-col w-full rounded-2xl overflow-hidden shadow-2xl border"
                style={{
                  maxWidth: config.maxWidth || '1600px',
                  width: '98vw',
                  height: config.maxHeight || '95vh',
                  maxHeight: '96vh',
                  background: `rgba(18, 20, 26, ${Math.max(0.92, opacity / 100)})`,
                  borderColor: 'rgba(255, 255, 255, 0.12)',
                  boxShadow: '0 24px 80px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(255, 255, 255, 0.08)',
                  contain: 'layout paint style',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="h-full overflow-hidden flex flex-col min-h-0">
                  {Component ? (
                    <Component onClose={onClose} />
                  ) : config.iframeSrc ? (
                    <iframe
                      src={config.iframeSrc}
                      className="w-full h-full border-0 block"
                      title={config.title}
                    />
                  ) : (
                    <div className="p-8">
                      <h2 className="text-2xl font-sans font-[700] text-white mb-4 tracking-[-0.02em]">{config.title}</h2>
                      <p className="font-mono text-[12px]" style={{ color: '#94a3b8' }}>Loading...</p>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={`panel-${activePanel}`}
              role="dialog"
              aria-modal="true"
              aria-label={config.title}
              data-translucent="true"
              data-motion-sensitive="true"
              className={`fixed top-0 h-screen z-[1001] ${positionClasses[config.position]}
                         ${config.position === 'left' ? 'border-r' : ''}
                         ${config.position === 'right' ? 'border-l' : ''}`}
              style={{
                width: config.position === 'full' ? '100%' : `min(100vw, ${config.width || '500px'})`,
                maxWidth: '100vw',
                overflowX: 'hidden',
                background: `rgba(9, 12, 18, ${Math.max(0.94, opacity / 100)})`,
                borderColor: 'rgba(255, 255, 255, 0.08)',
                boxShadow: '0 0 80px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.04)',
                willChange: 'transform, opacity',
                transform: 'translate3d(0, 0, 0)',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                contain: 'layout paint style',
              }}
              initial={variants.initial}
              animate={variants.animate}
              exit={variants.exit}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Panel content */}
              <div className="h-full overflow-auto">
                {Component ? (
                  <Component onClose={onClose} />
                ) : config.iframeSrc ? (
                  <iframe
                    src={config.iframeSrc}
                    className="w-full h-full border-0 block"
                    title={config.title}
                  />
                ) : (
                  <div className="p-8">
                    <h2 className="text-2xl font-sans font-[700] text-white mb-4 tracking-[-0.02em]">{config.title}</h2>
                    <p className="font-mono text-[12px]" style={{ color: '#94a3b8' }}>Loading...</p>
                  </div>
                )}
              </div>
            </motion.div>
          )
        )}
      </AnimatePresence>
    </>
  );
}
