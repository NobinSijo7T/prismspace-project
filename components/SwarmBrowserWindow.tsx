/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Globe,
  Layers,
  Lock,
} from 'lucide-react';
import {
  type AgentBrowserCursor,
  type AgentBrowserState,
  type SwarmAgent,
  isTerminal,
} from '@/lib/agent-swarm-client';
import { cn } from '@/lib/utils';
import { AgentBotAvatar, getAgentDisplayName } from './AgentBotAvatar';

interface SwarmBrowserWindowProps {
  agent: SwarmAgent;
  browserState: AgentBrowserState | null;
}

const DEFAULT_WORKERS: AgentBrowserCursor[] = [
  {
    id: 'Agent-A',
    role: 'Navigator',
    color: '#30d158',
    x: 280,
    y: 210,
    action: 'idle',
    target: 'Standby',
    url: 'about:blank',
    title: 'Tab 1',
    screenshot: null,
    active: false,
    click_seq: 0,
    updated_at: '',
  },
  {
    id: 'Agent-B',
    role: 'Analyst',
    color: '#0a84ff',
    x: 640,
    y: 360,
    action: 'idle',
    target: 'Standby',
    url: 'about:blank',
    title: 'Tab 2',
    screenshot: null,
    active: false,
    click_seq: 0,
    updated_at: '',
  },
  {
    id: 'Agent-C',
    role: 'MCP Manager',
    color: '#ff9f0a',
    x: 860,
    y: 260,
    action: 'idle',
    target: 'Standby',
    url: 'about:blank',
    title: 'Tab 3',
    screenshot: null,
    active: false,
    click_seq: 0,
    updated_at: '',
  },
  {
    id: 'Agent-D',
    role: 'Verifier',
    color: '#bf5af2',
    x: 980,
    y: 470,
    action: 'idle',
    target: 'Standby',
    url: 'about:blank',
    title: 'Tab 4',
    screenshot: null,
    active: false,
    click_seq: 0,
    updated_at: '',
  },
];

function formatTabHost(url: string, title: string, fallback: string): string {
  if (title && title !== 'Standby' && title !== 'about:blank' && !/^Tab \d+ · Standby$/.test(title)) {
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
      width="20"
      height="22"
      viewBox="0 0 22 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.45))' }}
    >
      <path
        d="M3.2 2.4L18.6 10.7C19.6 11.2 19.4 12.7 18.3 13L11.7 14.8L8.8 20.9C8.3 21.9 6.8 21.7 6.5 20.6L2.2 3.7C2.0 2.8 2.5 2.0 3.2 2.4Z"
        fill={color}
        stroke="#0b0d12"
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
        stiffness: 260,
        damping: 26,
        mass: 0.7,
      }}
      style={{ transform: 'translate(-4px, -4px)' }}
    >
      <AnimatePresence>
        {cursor.click_seq > 0 && (
          <motion.span
            key={`${cursor.id}-${cursor.click_seq}`}
            initial={{ scale: 0.2, opacity: 0.85 }}
            animate={{ scale: 2.2, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.65, ease: 'easeOut' }}
            className="absolute -left-2 -top-2 size-6 rounded-full"
            style={{
              border: `2px solid ${cursor.color}`,
            }}
          />
        )}
      </AnimatePresence>

      <div className="relative">
        <AgentCursorSvg color={cursor.color} />

        <div
          className="absolute left-4 top-3 flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 shadow-lg backdrop-blur-xl"
          style={{
            background: 'rgba(20, 22, 28, 0.88)',
            border: '1px solid rgba(255, 255, 255, 0.12)',
          }}
        >
          <AgentBotAvatar
            agent={cursor.id}
            size={14}
            state={cursor.active ? 'working' : 'default'}
          />
          <span className="text-[10.5px] font-medium text-white/95">
            {getAgentDisplayName(cursor.id)}
          </span>
          {!compact && cursor.action !== 'idle' && (
            <span className="text-[10px] text-white/55">
              {cursor.action}
            </span>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export function SwarmBrowserWindow({ agent, browserState }: SwarmBrowserWindowProps) {
  const tabMode = browserState?.tab_mode ?? 'separate_tabs';
  const [selectedTab, setSelectedTab] = useState<string>(
    tabMode === 'same_tab' ? 'shared-tab' : 'Agent-A',
  );
  const manualTabOverrideRef = useRef<string | null>(null);

  useEffect(() => {
    if (manualTabOverrideRef.current === agent.id) return;
    setSelectedTab(tabMode === 'same_tab' ? 'shared-tab' : 'Agent-A');
  }, [agent.id, tabMode]);

  const selectTab = (tabId: string) => {
    manualTabOverrideRef.current = agent.id;
    setSelectedTab(tabId);
  };

  const maxAgents = Math.min(4, Math.max(1, agent.max_agents || 4));
  const running = !isTerminal(agent.status);

  const cursors = useMemo<AgentBrowserCursor[]>(() => {
    if (browserState?.cursors && browserState.cursors.length > 0) {
      return browserState.cursors;
    }
    return DEFAULT_WORKERS.slice(0, maxAgents);
  }, [browserState?.cursors, maxAgents]);

  useEffect(() => {
    if (
      selectedTab !== 'all' &&
      selectedTab !== 'shared-tab' &&
      !cursors.some((c: AgentBrowserCursor) => c.id === selectedTab)
    ) {
      setSelectedTab(tabMode === 'same_tab' ? 'shared-tab' : (cursors[0]?.id ?? 'Agent-A'));
    }
  }, [cursors, selectedTab, tabMode]);

  const viewportWidth = browserState?.viewport?.width || 1280;
  const viewportHeight = browserState?.viewport?.height || 720;

  const activeTabCursor = useMemo(() => {
    if (selectedTab === 'all' || selectedTab === 'shared-tab') {
      return (
        cursors.find((c: AgentBrowserCursor) => c.id === browserState?.active_worker) ??
        cursors.find((c: AgentBrowserCursor) => c.active) ??
        cursors[0]
      );
    }
    return cursors.find((c: AgentBrowserCursor) => c.id === selectedTab) ?? cursors[0];
  }, [cursors, selectedTab, browserState?.active_worker]);

  const displayedScreenshot =
    selectedTab === 'shared-tab'
      ? browserState?.screenshot ?? activeTabCursor?.screenshot ?? null
      : activeTabCursor?.screenshot ?? null;
  const displayedUrl =
    selectedTab === 'shared-tab'
      ? browserState?.active_url || activeTabCursor?.url || 'about:blank'
      : activeTabCursor?.url || 'about:blank';
  const displayedTitle =
    selectedTab === 'shared-tab'
      ? browserState?.active_title || 'Shared Tab'
      : activeTabCursor?.title || `${activeTabCursor?.id ?? 'Agent'}`;

  const events = browserState?.events ?? [];
  const showCursors = Boolean(displayedScreenshot || cursors.some((c) => c.active || c.action !== 'idle'));

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden p-4">
      {/* ── Safari-inspired Window Chrome ────────────────────────────── */}
      <div className="flex-shrink-0 overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.025] backdrop-blur-xl">
        {/* Top Row: Tab Bar */}
        <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-3.5 py-2">

          {tabMode === 'same_tab' ? (
            <div className="flex min-w-0 flex-1 items-center gap-1.5" role="tablist" aria-label="Shared browser tab">
              <button
                type="button"
                role="tab"
                aria-selected={selectedTab === 'shared-tab'}
                onClick={() => selectTab('shared-tab')}
                className={cn(
                  'flex min-w-[200px] max-w-[320px] items-center gap-2 rounded-lg px-3 py-1.5 text-left transition-all cursor-pointer active:scale-[0.985]',
                  selectedTab === 'shared-tab'
                    ? 'bg-white/[0.1] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                    : 'text-white/55 hover:bg-white/[0.05] hover:text-white/85',
                )}
              >
                <div className="flex -space-x-1 flex-shrink-0">
                  {cursors.map((c: AgentBrowserCursor) => (
                    <span
                      key={c.id}
                      className="size-2 rounded-full ring-1 ring-black/60"
                      style={{ background: c.color }}
                    />
                  ))}
                </div>
                <span className="truncate text-xs font-medium">
                  Shared · {formatTabHost(displayedUrl, displayedTitle, `${cursors.length} agents`)}
                </span>
              </button>
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto" role="tablist" aria-label="Agent browser tabs">
              {cursors.map((cursor: AgentBrowserCursor, idx: number) => {
                const isSelected = selectedTab === cursor.id;
                const tabHost = formatTabHost(cursor.url, cursor.title, cursor.role);
                return (
                  <button
                    key={cursor.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => selectTab(cursor.id)}
                    className={cn(
                      'flex min-w-[120px] max-w-[220px] flex-1 items-center gap-2 rounded-lg px-3 py-1.5 text-left transition-all cursor-pointer active:scale-[0.985]',
                      isSelected
                        ? 'bg-white/[0.1] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'text-white/55 hover:bg-white/[0.05] hover:text-white/85',
                    )}
                  >
                    <AgentBotAvatar
                      agent={cursor.id}
                      size={18}
                      state={cursor.active && running ? 'working' : 'default'}
                    />
                    <span className="truncate text-xs font-medium">{getAgentDisplayName(cursor.id)}</span>
                    <span className="truncate text-[11px] text-white/40">{tabHost || `Tab ${idx + 1}`}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Split View Toggle + Status */}
          <div className="flex flex-shrink-0 items-center gap-2">
            {tabMode === 'separate_tabs' && (
              <button
                type="button"
                onClick={() =>
                  selectTab(selectedTab === 'all' ? (cursors[0]?.id ?? 'Agent-A') : 'all')
                }
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all cursor-pointer active:scale-[0.97]',
                  selectedTab === 'all'
                    ? 'bg-white/[0.14] text-white'
                    : 'bg-white/[0.05] text-white/65 hover:bg-white/[0.09] hover:text-white',
                )}
              >
                <Layers className="size-3.5" />
                Split
              </button>
            )}

            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize',
                running
                  ? 'bg-[#30d158]/15 text-[#30d158]'
                  : 'bg-white/[0.06] text-white/55',
              )}
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  running ? 'bg-[#30d158] animate-pulse' : 'bg-white/40',
                )}
              />
              {running ? 'Live' : agent.status}
            </span>
          </div>
        </div>

        {/* Unified Address Bar */}
        <div className="flex items-center gap-2.5 px-3.5 py-2">
          <div className="mx-auto flex w-full max-w-2xl items-center gap-2 rounded-lg bg-black/30 px-3 py-1.5 ring-1 ring-white/[0.06]">
            <Lock className="size-3 flex-shrink-0 text-white/35" />
            <span className="truncate font-mono text-[11.5px] text-white/75" title={displayedUrl}>
              {selectedTab === 'all' ? `${cursors.length} tabs` : displayedUrl}
            </span>
            {selectedTab !== 'all' && displayedTitle && !/^Tab \d+/.test(displayedTitle) && (
              <span className="ml-auto hidden truncate text-[11px] text-white/35 md:inline max-w-[180px]">
                {displayedTitle}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Main Viewport ────────────────────────────────────────────── */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {selectedTab !== 'all' && activeTabCursor ? (
          <div className="relative mx-auto aspect-video w-full max-w-[960px] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0d12] shadow-2xl">
            {displayedScreenshot ? (
              <img
                src={displayedScreenshot}
                alt={`Browser tab (${displayedUrl})`}
                className="relative z-10 h-full w-full object-contain bg-black"
              />
            ) : (
              <div className="relative z-10 flex h-full w-full flex-col items-center justify-center p-6 text-center">
                <div className="mb-3 flex size-11 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.03]">
                  <Globe
                    className={cn('size-5 text-white/45', running && 'animate-spin')}
                    style={{ animationDuration: '6s' }}
                  />
                </div>
                <p className="text-[13px] font-medium text-white/80">
                  {selectedTab === 'shared-tab'
                    ? 'Shared browser tab'
                    : `${getAgentDisplayName(activeTabCursor.id)} · ${activeTabCursor.role}`}
                </p>
                <p className="mt-1 text-xs text-white/40">
                  {activeTabCursor.active ? 'Navigating…' : 'Standby'}
                </p>
              </div>
            )}

            {showCursors &&
              (selectedTab === 'shared-tab' ? cursors : [activeTabCursor]).map(
                (cursor: AgentBrowserCursor) => (
                  <AgentCursorOverlay
                    key={cursor.id}
                    cursor={cursor}
                    viewportWidth={viewportWidth}
                    viewportHeight={viewportHeight}
                  />
                ),
              )}
          </div>
        ) : (
          /* Split View Grid */
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {cursors.map((cursor: AgentBrowserCursor) => {
              const frame = cursor.screenshot ?? null;
              const botName = getAgentDisplayName(cursor.id);
              return (
                <button
                  key={cursor.id}
                  type="button"
                  onClick={() => selectTab(cursor.id)}
                  className="flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-white/[0.025] text-left transition-all hover:border-white/[0.16] hover:bg-white/[0.04] active:scale-[0.985] cursor-pointer"
                >
                  <div className="flex w-full items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <AgentBotAvatar
                        agent={cursor.id}
                        size={18}
                        state={cursor.active && running ? 'working' : 'default'}
                      />
                      <span className="text-xs font-medium text-white">{botName}</span>
                      <span className="text-[11px] text-white/45">{cursor.role}</span>
                    </div>
                    <span className="truncate font-mono text-[10.5px] text-white/35 max-w-[110px]">
                      {formatTabHost(cursor.url, cursor.title, 'Standby')}
                    </span>
                  </div>

                  <div className="relative aspect-video w-full overflow-hidden bg-[#0b0d12]">
                    {frame ? (
                      <img
                        src={frame}
                        alt={`${botName} browser tab`}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center p-4">
                        <span className="text-xs text-white/35">
                          {cursor.action === 'idle' ? 'Standby' : cursor.target}
                        </span>
                      </div>
                    )}
                    {showCursors && (
                      <AgentCursorOverlay
                        cursor={cursor}
                        viewportWidth={viewportWidth}
                        viewportHeight={viewportHeight}
                        compact
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Bottom Worker Strip & Activity Feed ──────────────────────── */}
      <div className="grid flex-shrink-0 grid-cols-1 gap-2.5 lg:grid-cols-12">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:col-span-7">
          {cursors.map((cursor: AgentBrowserCursor) => {
            const isTabOpen =
              selectedTab === 'shared-tab' ? cursor.active : selectedTab === cursor.id;
            return (
              <button
                key={cursor.id}
                type="button"
                onClick={() =>
                  selectTab(tabMode === 'same_tab' ? 'shared-tab' : cursor.id)
                }
                className={cn(
                  'flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all cursor-pointer active:scale-[0.985]',
                  isTabOpen
                    ? 'border-white/[0.16] bg-white/[0.08]'
                    : 'border-white/[0.07] bg-white/[0.025] hover:bg-white/[0.05]',
                )}
              >
                <AgentBotAvatar
                  agent={cursor.id}
                  size={22}
                  state={cursor.active && running ? 'working' : 'default'}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium text-white">{getAgentDisplayName(cursor.id)}</span>
                    <span className="text-[11px] text-white/40">{cursor.role}</span>
                  </div>
                  <p className="truncate text-[11px] text-white/50">
                    {cursor.action !== 'idle'
                      ? cursor.target || cursor.action
                      : 'Standby'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="max-h-[74px] overflow-y-auto rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-[11px] lg:col-span-5">
          <div className="mb-1 flex items-center justify-between text-white/40">
            <span className="font-medium">Activity</span>
            <span className="tabular-nums">{events.length}</span>
          </div>
          {events.length === 0 ? (
            <p className="text-white/35">No browser events</p>
          ) : (
            <div className="space-y-0.5">
              {[...events].reverse().slice(0, 5).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center gap-1.5 truncate"
                  style={{
                    opacity:
                      selectedTab === 'all' ||
                      selectedTab === 'shared-tab' ||
                      ev.worker === selectedTab
                        ? 1
                        : 0.45,
                  }}
                >
                  <span className="font-mono text-[10px] text-white/35 tabular-nums">{ev.timestamp}</span>
                  <span className="font-medium" style={{ color: ev.color }}>
                    {ev.worker}
                  </span>
                  <span className="truncate text-white/65">{ev.target || ev.action}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
