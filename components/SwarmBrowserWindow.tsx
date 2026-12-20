/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Globe,
  Layers,
  Lock,
  MousePointer2,
  Radio,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { AgentOrb } from '@/components/AgentOrb';
import {
  type AgentBrowserCursor,
  type AgentBrowserState,
  type SwarmAgent,
  isTerminal,
} from '@/lib/agent-swarm-client';

interface SwarmBrowserWindowProps {
  agent: SwarmAgent;
  browserState: AgentBrowserState | null;
}

const DEFAULT_WORKERS: AgentBrowserCursor[] = [
  {
    id: 'Agent-A',
    role: 'Navigator',
    color: '#00df81',
    x: 280,
    y: 210,
    action: 'idle',
    target: 'Standby',
    url: 'about:blank',
    title: 'Tab 1 · Standby',
    screenshot: null,
    active: false,
    click_seq: 0,
    updated_at: '',
  },
  {
    id: 'Agent-B',
    role: 'Analyst',
    color: '#38bdf8',
    x: 640,
    y: 360,
    action: 'idle',
    target: 'Standby',
    url: 'about:blank',
    title: 'Tab 2 · Standby',
    screenshot: null,
    active: false,
    click_seq: 0,
    updated_at: '',
  },
  {
    id: 'Agent-C',
    role: 'Verifier',
    color: '#a78bfa',
    x: 980,
    y: 470,
    action: 'idle',
    target: 'Standby',
    url: 'about:blank',
    title: 'Tab 3 · Standby',
    screenshot: null,
    active: false,
    click_seq: 0,
    updated_at: '',
  },
];

function formatTabHost(url: string, title: string, fallback: string): string {
  if (title && title !== 'Standby' && title !== 'about:blank') {
    return title.length > 22 ? `${title.slice(0, 20)}…` : title;
  }
  if (url && url !== 'about:blank') {
    try {
      return new URL(url).hostname;
    } catch {
      return url.slice(0, 20);
    }
  }
  return fallback;
}

function AgentCursorSvg({ color }: { color: string }) {
  return (
    <svg
      width="22"
      height="24"
      viewBox="0 0 22 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ filter: `drop-shadow(0 2px 6px ${color}80)` }}
    >
      <path
        d="M3.2 2.4L18.6 10.7C19.6 11.2 19.4 12.7 18.3 13L11.7 14.8L8.8 20.9C8.3 21.9 6.8 21.7 6.5 20.6L2.2 3.7C2.0 2.8 2.5 2.0 3.2 2.4Z"
        fill={color}
        stroke="#090d11"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AgentCursorOverlay({
  cursor,
  viewportWidth,
  viewportHeight,
  compact = false,
}: {
  cursor: AgentBrowserCursor;
  viewportWidth: number;
  viewportHeight: number;
  compact?: boolean;
}) {
  const leftPct = Math.max(3, Math.min(94, (cursor.x / Math.max(1, viewportWidth)) * 100));
  const topPct = Math.max(4, Math.min(92, (cursor.y / Math.max(1, viewportHeight)) * 100));

  return (
    <motion.div
      className="pointer-events-none absolute z-20"
      initial={false}
      animate={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        opacity: 1,
      }}
      transition={{
        type: 'spring',
        stiffness: 240,
        damping: 24,
        mass: 0.7,
      }}
      style={{ transform: 'translate(-4px, -4px)' }}
    >
      {/* Click / Navigation Ripple */}
      <AnimatePresence>
        {cursor.click_seq > 0 && (
          <motion.span
            key={`${cursor.id}-${cursor.click_seq}`}
            initial={{ scale: 0.2, opacity: 0.9 }}
            animate={{ scale: 2.3, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className="absolute -left-2 -top-2 size-6 rounded-full"
            style={{
              border: `2px solid ${cursor.color}`,
              boxShadow: `0 0 12px ${cursor.color}`,
            }}
          />
        )}
      </AnimatePresence>

      {/* Pointer Icon */}
      <div className="relative">
        <AgentCursorSvg color={cursor.color} />

        {/* Agent Label + Live Action Pill */}
        <div
          className="absolute left-4 top-3 flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 shadow-lg backdrop-blur-md"
          style={{
            background: 'rgba(10, 14, 18, 0.9)',
            border: `1px solid ${cursor.color}${cursor.active ? '99' : '45'}`,
            boxShadow: cursor.active ? `0 0 14px ${cursor.color}35` : '0 4px 12px rgba(0,0,0,0.45)',
          }}
        >
          <span
            className={`size-1.5 rounded-full ${cursor.active ? 'animate-pulse' : ''}`}
            style={{ background: cursor.color }}
          />
          <span
            className="font-mono text-[10px] font-bold"
            style={{ color: cursor.color }}
          >
            {cursor.id}
          </span>
          {!compact && (
            <span className="font-mono text-[9.5px] text-white/75">
              {cursor.role}
            </span>
          )}
          {cursor.action !== 'idle' && (
            <span
              className="rounded px-1 py-0 text-[9px] font-mono uppercase"
              style={{
                background: `${cursor.color}20`,
                color: '#fff',
              }}
            >
              {cursor.action}
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export function SwarmBrowserWindow({ agent, browserState }: SwarmBrowserWindowProps) {
  // 'Agent-A' | 'Agent-B' | 'Agent-C' for individual browser tabs, or 'all' for side-by-side split view
  const [selectedTab, setSelectedTab] = useState<string>('Agent-A');

  const maxAgents = Math.min(3, Math.max(1, agent.max_agents || 3));
  const running = !isTerminal(agent.status);

  const cursors = useMemo<AgentBrowserCursor[]>(() => {
    if (browserState?.cursors && browserState.cursors.length > 0) {
      return browserState.cursors;
    }
    return DEFAULT_WORKERS.slice(0, maxAgents);
  }, [browserState?.cursors, maxAgents]);

  // Reset to Tab 1 if selectedTab doesn't exist in current run (e.g. 1-agent run)
  useEffect(() => {
    if (selectedTab !== 'all' && !cursors.some((c: AgentBrowserCursor) => c.id === selectedTab)) {
      setSelectedTab(cursors[0]?.id ?? 'Agent-A');
    }
  }, [cursors, selectedTab]);

  const viewportWidth = browserState?.viewport?.width || 1280;
  const viewportHeight = browserState?.viewport?.height || 720;

  const activeTabCursor = useMemo(() => {
    if (selectedTab === 'all') {
      return (
        cursors.find((c: AgentBrowserCursor) => c.id === browserState?.active_worker) ??
        cursors.find((c: AgentBrowserCursor) => c.active) ??
        cursors[0]
      );
    }
    return cursors.find((c: AgentBrowserCursor) => c.id === selectedTab) ?? cursors[0];
  }, [cursors, selectedTab, browserState?.active_worker]);

  // Each agent tab strictly shows its OWN isolated Playwright tab screenshot & URL
  const displayedScreenshot = activeTabCursor?.screenshot ?? null;
  const displayedUrl = activeTabCursor?.url || 'about:blank';
  const displayedTitle = activeTabCursor?.title || `${activeTabCursor?.id ?? 'Agent'} Tab`;

  const events = browserState?.events ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-4">
      {/* ── Chromium-style Browser Chrome + Switchable Agent Tabs ────────── */}
      <div
        className="overflow-hidden rounded-xl"
        style={{
          border: '1px solid var(--prism-border-card)',
          background: 'rgba(8, 11, 15, 0.94)',
        }}
      >
        {/* Top Row: Traffic Lights + Real Agent Browser Tabs + All-Tabs View Toggle */}
        <div
          className="flex items-center gap-2 px-3 pt-2 pb-0 overflow-x-auto"
          style={{ background: 'rgba(0,0,0,0.45)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}
        >
          <div className="flex items-center gap-1.5 pb-2 pr-2 flex-shrink-0">
            <span className="size-2.5 rounded-full bg-red-400/80" />
            <span className="size-2.5 rounded-full bg-amber-400/80" />
            <span className="size-2.5 rounded-full bg-emerald-400/80" />
          </div>

          {/* Individual Agent Browser Tabs */}
          <div className="flex min-w-0 flex-1 items-end gap-1" role="tablist" aria-label="Agent browser tabs">
            {cursors.map((cursor: AgentBrowserCursor, idx: number) => {
              const isSelected = selectedTab === cursor.id;
              const tabTitle = formatTabHost(cursor.url, cursor.title, `Tab ${idx + 1}`);
              return (
                <button
                  key={cursor.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedTab(cursor.id)}
                  className="group relative flex min-w-[130px] max-w-[230px] flex-1 items-center gap-2 rounded-t-lg px-3 py-2 text-left transition-all cursor-pointer"
                  style={{
                    background: isSelected ? 'rgba(18, 24, 31, 0.98)' : 'rgba(255,255,255,0.02)',
                    borderTop: isSelected ? `2px solid ${cursor.color}` : '2px solid transparent',
                    borderLeft: isSelected ? '1px solid rgba(255,255,255,0.09)' : '1px solid transparent',
                    borderRight: isSelected ? '1px solid rgba(255,255,255,0.09)' : '1px solid transparent',
                    color: isSelected ? '#fff' : 'rgba(255,255,255,0.55)',
                  }}
                >
                  <span
                    className={`size-2 rounded-full flex-shrink-0 ${cursor.active ? 'animate-pulse' : ''}`}
                    style={{
                      background: cursor.color,
                      boxShadow: cursor.active ? `0 0 8px ${cursor.color}` : 'none',
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[10.5px] font-bold" style={{ color: isSelected ? cursor.color : undefined }}>
                        {cursor.id}
                      </span>
                      <span className="text-[9.5px] text-white/40">· {cursor.role}</span>
                    </div>
                    <p className="truncate font-mono text-[9.5px] text-white/60">
                      {tabTitle}
                    </p>
                  </div>
                  {cursor.action !== 'idle' && (
                    <span
                      className="flex-shrink-0 rounded px-1.5 py-0.5 font-mono text-[8.5px] uppercase"
                      style={{
                        background: `${cursor.color}1e`,
                        color: cursor.color,
                      }}
                    >
                      {cursor.action}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* All Tabs (Side-by-side Grid) Toggle + Live Pill */}
          <div className="flex items-center gap-2 pb-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => setSelectedTab((prev: string) => (prev === 'all' ? (cursors[0]?.id ?? 'Agent-A') : 'all'))}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-mono text-[10.5px] font-semibold transition-colors cursor-pointer"
              style={{
                background: selectedTab === 'all' ? 'rgba(56,189,248,0.18)' : 'rgba(255,255,255,0.05)',
                color: selectedTab === 'all' ? '#38bdf8' : 'rgba(255,255,255,0.7)',
                border: selectedTab === 'all' ? '1px solid rgba(56,189,248,0.4)' : '1px solid rgba(255,255,255,0.08)',
              }}
              title="Toggle side-by-side view of all agent tabs"
            >
              <Layers className="size-3" />
              All Tabs ({cursors.length})
            </button>

            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider"
              style={{
                background: running ? 'rgba(0,223,129,0.14)' : 'rgba(255,255,255,0.06)',
                color: running ? '#00df81' : 'rgba(255,255,255,0.6)',
                border: running ? '1px solid rgba(0,223,129,0.35)' : '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <Radio className={`size-2.5 ${running ? 'animate-pulse' : ''}`} />
              {running ? 'Live' : agent.status}
            </span>
          </div>
        </div>

        {/* Bottom Chrome Row: Address Bar for the Currently Selected Tab */}
        <div className="flex items-center gap-2.5 px-3 py-2" style={{ background: 'rgba(18, 24, 31, 0.98)' }}>
          {activeTabCursor && (
            <span
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold flex-shrink-0"
              style={{
                background: `${activeTabCursor.color}1a`,
                color: activeTabCursor.color,
                border: `1px solid ${activeTabCursor.color}40`,
              }}
            >
              {selectedTab === 'all' ? `All ${cursors.length} Tabs` : `${activeTabCursor.id} Tab`}
            </span>
          )}
          <div
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-1"
            style={{
              background: 'rgba(0,0,0,0.45)',
              border: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <Lock className="size-3 flex-shrink-0 text-[#00df81]" />
            <span className="truncate font-mono text-[11px] text-white/85" title={displayedUrl}>
              {selectedTab === 'all' ? 'Multi-Tab Split View — click any tab above or window below to inspect' : displayedUrl}
            </span>
            {selectedTab !== 'all' && (
              <span className="ml-auto hidden md:inline truncate max-w-[180px] text-[10px] text-white/40">
                {displayedTitle}
              </span>
            )}
          </div>
          <span className="hidden sm:inline font-mono text-[10px] text-white/40 flex-shrink-0">
            Playwright MCP · {viewportWidth}×{viewportHeight}
          </span>
        </div>
      </div>

      {/* ── Main Tab Viewport Area ───────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {selectedTab !== 'all' && activeTabCursor ? (
          <div
            className="relative mx-auto aspect-video w-full max-w-[980px] overflow-hidden rounded-xl shadow-2xl"
            style={{
              border: `1px solid ${activeTabCursor.color}45`,
              background:
                'radial-gradient(circle at 50% 30%, rgba(0,223,129,0.08), rgba(7,10,14,0.98) 70%)',
            }}
          >
            {/* Subtle engineering grid when standby */}
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(255,255,255,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.07) 1px, transparent 1px)',
                backgroundSize: '32px 32px',
              }}
            />

            {displayedScreenshot ? (
              <img
                src={displayedScreenshot}
                alt={`${activeTabCursor.id} live Playwright tab (${displayedUrl})`}
                className="relative z-10 h-full w-full object-contain bg-black"
              />
            ) : (
              <div className="relative z-10 flex h-full w-full flex-col items-center justify-center p-6 text-center">
                <div
                  className="mb-3 flex size-12 items-center justify-center rounded-2xl"
                  style={{
                    border: `1px solid ${activeTabCursor.color}45`,
                    background: `${activeTabCursor.color}14`,
                  }}
                >
                  <Globe
                    className={`size-6 ${activeTabCursor.active ? 'animate-spin' : ''}`}
                    style={{ color: activeTabCursor.color, animationDuration: '6s' }}
                  />
                </div>
                <p className="text-sm font-semibold text-white">
                  {activeTabCursor.id} ({activeTabCursor.role}) —{' '}
                  {activeTabCursor.active
                    ? activeTabCursor.action === 'mcp'
                      ? `Executing ${activeTabCursor.target}`
                      : 'Working in tab...'
                    : 'Browser Tab Standby'}
                </p>
                <p className="mt-1 max-w-md font-mono text-[11px] text-white/50">
                  {activeTabCursor.active
                    ? 'This agent has its own isolated browser tab. Switch tabs above anytime to monitor other agents working in parallel.'
                    : 'This tab displays only this agent’s isolated Playwright page and cursor once it navigates.'}
                </p>
              </div>
            )}

            {/* Corresponding Agent Cursor Overlay for This Tab */}
            <AgentCursorOverlay
              cursor={activeTabCursor}
              viewportWidth={viewportWidth}
              viewportHeight={viewportHeight}
            />

            {/* Top-right Viewport HUD */}
            <div className="pointer-events-none absolute right-3 top-3 z-20 flex items-center gap-2 rounded-lg bg-black/75 px-2.5 py-1 font-mono text-[10px] text-white/70 backdrop-blur-md border border-white/10">
              <MousePointer2 className="size-3" style={{ color: activeTabCursor.color }} />
              <span>
                {activeTabCursor.id}: ({Math.round(activeTabCursor.x)}, {Math.round(activeTabCursor.y)})
              </span>
            </div>
          </div>
        ) : (
          /* All-Tabs Split View Grid */
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {cursors.map((cursor: AgentBrowserCursor, idx: number) => {
              const frame = cursor.screenshot ?? null;
              return (
                <button
                  key={cursor.id}
                  type="button"
                  onClick={() => setSelectedTab(cursor.id)}
                  className="flex flex-col overflow-hidden rounded-xl text-left transition-transform hover:scale-[1.01] cursor-pointer"
                  style={{
                    border: `1px solid ${cursor.active ? `${cursor.color}80` : 'var(--prism-border-card)'}`,
                    background: 'rgba(10,14,18,0.95)',
                    boxShadow: cursor.active ? `0 0 20px ${cursor.color}20` : undefined,
                  }}
                  title={`Click to open ${cursor.id} browser tab full-size`}
                >
                  {/* Mini Agent Tab Header */}
                  <div
                    className="flex w-full items-center justify-between gap-2 px-3 py-2"
                    style={{ borderBottom: '1px solid var(--prism-border-card)', background: 'rgba(0,0,0,0.4)' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <AgentOrb seed={cursor.id} size="20px" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-bold" style={{ color: cursor.color }}>
                            Tab {idx + 1} · {cursor.id}
                          </span>
                          <span className="text-[10px] text-white/55">{cursor.role}</span>
                        </div>
                        <p className="truncate font-mono text-[9.5px] text-white/40" title={cursor.url}>
                          {cursor.url}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`size-2 rounded-full flex-shrink-0 ${cursor.active ? 'animate-pulse' : ''}`}
                      style={{ background: cursor.color }}
                    />
                  </div>

                  {/* Mini Agent Tab Viewport (strictly this agent's own screenshot) */}
                  <div className="relative aspect-video w-full overflow-hidden bg-black/80">
                    {frame ? (
                      <img
                        src={frame}
                        alt={`${cursor.id} browser tab`}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                        <Sparkles className="mb-1.5 size-4 opacity-50" style={{ color: cursor.color }} />
                        <span className="font-mono text-[10px] text-white/45">
                          {cursor.action === 'idle' ? 'Tab standby' : cursor.target}
                        </span>
                      </div>
                    )}
                    <AgentCursorOverlay
                      cursor={cursor}
                      viewportWidth={viewportWidth}
                      viewportHeight={viewportHeight}
                      compact
                    />
                  </div>

                  {/* Mini Agent Footer Telemetry */}
                  <div
                    className="flex w-full items-center justify-between gap-2 px-3 py-1.5 font-mono text-[10px]"
                    style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}
                  >
                    <span className="truncate text-white/70" title={cursor.target}>
                      {cursor.action}: {cursor.target || 'ready'}
                    </span>
                    <span className="flex-shrink-0 text-white/40">
                      ({Math.round(cursor.x)}, {Math.round(cursor.y)})
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Bottom Tab Switcher Cards & Recent Browser/MCP Events ────────── */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12 flex-shrink-0">
        {/* 3 Agent Tab Switcher Cards */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:col-span-7">
          {cursors.map((cursor: AgentBrowserCursor, idx: number) => {
            const isTabOpen = selectedTab === cursor.id;
            return (
              <button
                key={cursor.id}
                type="button"
                onClick={() => setSelectedTab(cursor.id)}
                className="flex items-center gap-2.5 rounded-xl p-2.5 text-left transition-all cursor-pointer"
                style={{
                  border: `1px solid ${
                    isTabOpen ? `${cursor.color}88` : cursor.active ? `${cursor.color}55` : 'var(--prism-border-card)'
                  }`,
                  background: isTabOpen ? `${cursor.color}16` : 'rgba(0,0,0,0.35)',
                }}
                title={`Switch to ${cursor.id} browser tab`}
              >
                <AgentOrb seed={cursor.id} size="26px" className="flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[11px] font-bold" style={{ color: cursor.color }}>
                      Tab {idx + 1} · {cursor.id}
                    </span>
                    <span className="font-mono text-[9.5px] text-white/40">
                      {Math.round(cursor.x)},{Math.round(cursor.y)}
                    </span>
                  </div>
                  <p className="truncate font-mono text-[10px] text-white/65">
                    {cursor.action !== 'idle' ? `${cursor.action}: ${cursor.target}` : 'Standby'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Live Action Timeline */}
        <div
          className="lg:col-span-5 max-h-[82px] overflow-y-auto rounded-xl p-2.5 font-mono text-[10px]"
          style={{
            border: '1px solid var(--prism-border-card)',
            background: 'rgba(0,0,0,0.35)',
          }}
        >
          <div className="mb-1 flex items-center justify-between text-white/45">
            <span className="flex items-center gap-1 uppercase tracking-wider text-[9px]">
              <Terminal className="size-3 text-[#00df81]" />
              {selectedTab === 'all' ? 'All Tabs Events' : `${selectedTab} & Swarm Events`}
            </span>
            <span>{events.length} events</span>
          </div>
          {events.length === 0 ? (
            <p className="text-white/35">Waiting for browser / MCP tool actions...</p>
          ) : (
            <div className="space-y-0.5">
              {[...events].reverse().slice(0, 6).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center gap-1.5 truncate"
                  style={{ opacity: selectedTab === 'all' || ev.worker === selectedTab ? 1 : 0.45 }}
                >
                  <span className="text-white/35">[{ev.timestamp}]</span>
                  <span className="font-bold" style={{ color: ev.color }}>
                    {ev.worker}
                  </span>
                  <span className="text-white/60">{ev.action}</span>
                  <span className="truncate text-white/80">{ev.target}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
