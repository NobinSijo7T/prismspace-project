/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
import { capturePrismEvent } from '@/lib/posthog-client';
/**
 * lib/agent-swarm-client.ts
 * ─────────────────────────
 * Typed TypeScript client for the Agent Swarm API.
 * Communicates with Next.js API routes which proxy to the Python backend.
 */

export type AgentStatus =
  | 'initialising'
  | 'planning'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type ModelProvider =
  | 'groq'
  | 'nvidia'
  | 'openai'
  | 'anthropic'
  | 'google'
  | 'openrouter'
  | 'deepseek';

export interface SwarmAgent {
  id: string;
  objective: string;
  model: string;
  provider: ModelProvider;
  max_agents: number;
  human_in_loop: boolean;
  status: AgentStatus;
  created_at: string;
  updated_at: string;
  result: string | null;
  approved: boolean | null;
  resumable?: boolean;
  graph_node?: string | null;
  reward_score?: number | null;
  orpo_mode?: string | null;
  reward_feedback?: string | null;
  retry_count?: number;
  tool_errors?: number;
  worker_models?: Array<{ model: string; provider: ModelProvider }>;
  semantic_plan?: {
    tab_mode?: string;
    program_kind?: string;
    reason?: string;
    assignments?: Array<Record<string, unknown>>;
  };
  pending_approval?: {
    id: string;
    tool: string;
    arguments: Record<string, unknown>;
    reason: string;
  } | null;
}

export interface AgentChatContextMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface McpEnvVarStatus {
  key: string;
  configured: boolean;
}

export interface McpServerStatus {
  name: string;
  transport: string;
  command: string;
  args: string[];
  description: string;
  env: McpEnvVarStatus[];
}

export interface McpTokenStatus {
  key: string;
  configured: boolean;
  masked: string;
  used_by: string[];
}

export interface McpServerListResponse {
  servers: McpServerStatus[];
  tokens: McpTokenStatus[];
  env_file?: string;
}

export interface SwarmSkill {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  source: 'builtin' | 'custom';
  char_count: number;
  preview: string;
}

export interface CreateAgentPayload {
  objective: string;
  model?: string;
  provider?: ModelProvider;
  api_key?: string;
  max_agents?: number;
  human_in_loop?: boolean;
  chat_history?: AgentChatContextMessage[];
  user_id?: string;
  github_user_id?: string;
  worker_models?: Array<{ model: string; provider: ModelProvider; api_key?: string }>;
  selected_skills?: string[];
}

export interface SwarmIntelligence {
  intent?: string | null;
  recommended_provider?: ModelProvider;
  recommended_agent?: string | null;
  recommended_workers?: number;
  provider_confidence?: number;
  models_loaded?: number;
}

export interface AgentBrowserCursor {
  id: string;
  role: string;
  color: string;
  tab_id?: string;
  subtask?: string;
  x: number;
  y: number;
  action: string;
  target: string;
  url: string;
  title: string;
  screenshot: string | null;
  active: boolean;
  click_seq: number;
  updated_at: string;
}

export interface SemanticTaskAssignment {
  worker: string;
  role: string;
  subtask: string;
  target_url: string | null;
  tab_id: string;
  tab_label: string;
  semantic_top_score?: number;
}

export interface SemanticPlan {
  tab_mode: 'same_tab' | 'separate_tabs';
  reason: string;
  urls: string[];
  clauses: string[];
  assignments: SemanticTaskAssignment[];
  semantic_model: {
    backend: string;
    index_vectors: number;
    top_corpus_score?: number;
    cross_task_similarity?: number;
    faiss_neighbor_overlap?: number;
    semantic_cohesion?: number;
  };
}

export interface AgentBrowserEvent {
  id: string;
  worker: string;
  role: string;
  color: string;
  action: string;
  target: string;
  url: string;
  x: number;
  y: number;
  timestamp: string;
}

export interface AgentBrowserState {
  run_id: string;
  active: boolean;
  browser_used: boolean;
  tab_mode?: 'same_tab' | 'separate_tabs';
  tab_reason?: string;
  semantic_plan?: SemanticPlan | null;
  viewport: { width: number; height: number };
  active_worker: string;
  active_url: string;
  active_title: string;
  screenshot: string | null;
  cursors: AgentBrowserCursor[];
  workers: Record<string, AgentBrowserCursor>;
  events: AgentBrowserEvent[];
  updated_at: string;
}

// Per-user Gmail owner stored after OAuth callback (?gmail_user_id=...)
export function getGmailUserId(): string | null {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search).get('gmail_user_id');
  if (q) localStorage.setItem('prism_gmail_user_id', q);
  return localStorage.getItem('prism_gmail_user_id');
}

export async function connectGmail(): Promise<void> {
  const res = await fetch('/api/auth/google/login', { cache: 'no-store' });
  const data = await res.json();
  if (data.url) window.location.href = data.url;
  else throw new Error(data.detail ?? 'Login URL failed');
}

export async function gmailStatus(user_id: string) {
  const res = await fetch(`/api/auth/google/status?user_id=${encodeURIComponent(user_id)}`, { cache: 'no-store' });
  return res.json();
}

// Per-user GitHub owner stored after OAuth callback (?github_user_id=...)
export function getGithubUserId(): string | null {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search).get('github_user_id');
  if (q) localStorage.setItem('prism_github_user_id', q);
  return localStorage.getItem('prism_github_user_id');
}

export async function connectGithub(): Promise<void> {
  const res = await fetch('/api/auth/github/login', { cache: 'no-store' });
  const data = await res.json();
  if (data.url) window.location.href = data.url;
  else throw new Error(data.detail ?? 'GitHub login URL failed');
}

export async function githubStatus(user_id: string) {
  const res = await fetch(`/api/auth/github/status?user_id=${encodeURIComponent(user_id)}`, { cache: 'no-store' });
  return res.json();
}

const BASE = '/api/agent-swarm';

// ── CRUD ─────────────────────────────────────────────────────────────────────

export async function listAgents(): Promise<SwarmAgent[]> {
  const res = await fetch(`${BASE}/agents`);
  if (!res.ok) throw new Error(`Failed to list agents: ${res.status}`);
  const data = await res.json();
  return data.agents as SwarmAgent[];
}

export async function createAgent(payload: CreateAgentPayload): Promise<SwarmAgent> {
  const res = await fetch(`${BASE}/agents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      objective: payload.objective,
      model: payload.model ?? 'nvidia/nemotron-3.5-lightning-30b-a3b',
      provider: payload.provider ?? 'nvidia',
      api_key: payload.api_key ?? undefined,
      max_agents: payload.max_agents ?? 4,
      human_in_loop: payload.human_in_loop ?? true,
      chat_history: payload.chat_history ?? [],
      user_id: payload.user_id ?? getGmailUserId() ?? undefined,
      github_user_id: payload.github_user_id ?? getGithubUserId() ?? undefined,
      worker_models: payload.worker_models ?? undefined,
      selected_skills: payload.selected_skills?.length ? payload.selected_skills : undefined,
    }),
  });
  if (!res.ok) throw new Error(`Failed to create agent: ${res.status}`);
  return res.json();
}

export async function getAgent(id: string): Promise<SwarmAgent> {
  const res = await fetch(`${BASE}/agents/${id}`);
  if (!res.ok) throw new Error(`Agent not found: ${id}`);
  return res.json();
}

export interface AgentWorkspaceFile {
  path: string;
  language: string;
  content: string;
  updated_by?: string;
  updated_at?: string;
  action?: 'created' | 'updated';
  size?: number;
}

export interface AgentWorkspaceWorker {
  id: string;
  role: string;
  color: string;
  status: string;
  action: string;
  active_file: string | null;
  updated_at: string;
}

export interface AgentWorkspaceEvent {
  id: string;
  timestamp: string;
  worker: string;
  color: string;
  type: 'file' | 'command' | 'check' | 'debug' | 'status';
  summary: string;
  detail?: string | null;
  ok?: boolean | null;
}

export interface AgentWorkspaceTerminalLine {
  id: string;
  timestamp: string;
  worker: string;
  type: 'cmd' | 'stdout' | 'stderr' | 'check' | 'info';
  text: string;
}

export interface AgentWorkspaceState {
  run_id: string;
  enabled: boolean;
  active: boolean;
  objective: string;
  files: AgentWorkspaceFile[];
  workers: AgentWorkspaceWorker[];
  events: AgentWorkspaceEvent[];
  terminal: AgentWorkspaceTerminalLine[];
  active_file: string | null;
  preview_ready: boolean;
  checks_passed: boolean | null;
  updated_at: string;
}

export async function getAgentBrowserState(id: string): Promise<AgentBrowserState> {
  const res = await fetch(`${BASE}/agents/${id}/browser`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Browser state unavailable: ${res.status}`);
  return res.json() as Promise<AgentBrowserState>;
}

export async function getAgentWorkspaceState(id: string): Promise<AgentWorkspaceState> {
  const res = await fetch(`${BASE}/agents/${id}/workspace`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Workspace state unavailable: ${res.status}`);
  return res.json() as Promise<AgentWorkspaceState>;
}

export async function saveAgentWorkspaceFile(
  id: string,
  path: string,
  content: string,
): Promise<{ ok: boolean; workspace: AgentWorkspaceState }> {
  const res = await fetch(`${BASE}/agents/${id}/workspace`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, content }),
  });
  if (!res.ok) throw new Error(`Workspace save failed: ${res.status}`);
  return res.json() as Promise<{ ok: boolean; workspace: AgentWorkspaceState }>;
}

export async function analyzeSwarmIntelligence(text: string): Promise<SwarmIntelligence> {
  const res = await fetch(`${BASE}/intelligence?text=${encodeURIComponent(text)}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Intelligence analysis failed: ${res.status}`);
  return res.json() as Promise<SwarmIntelligence>;
}

export async function approveAgent(
  id: string,
  approved: boolean,
  message?: string,
): Promise<void> {
  const res = await fetch(`${BASE}/agents/${id}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ approved, message }),
  });
  if (!res.ok) throw new Error(`Approval failed: ${res.status}`);
  capturePrismEvent('agent_approval_decided', { approved });
}

export interface SwarmAttachment {
  name: string;
  mime_type: string;
  size: number;
  kind: 'image' | 'text' | 'binary';
  data_url?: string;
  text_content?: string;
  base64?: string;
}

export async function replyToAgent(
  id: string,
  payload: {
    message: string;
    attachments?: SwarmAttachment[];
    api_key?: string;
    worker_models?: Array<{ model: string; provider: ModelProvider; api_key?: string }>;
  },
): Promise<SwarmAgent> {
  const res = await fetch(`${BASE}/agents/${id}/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Reply failed: ${res.status}`);
  capturePrismEvent('agent_reply_sent', {
    attachments: payload.attachments?.length ?? 0,
  });
  return data as SwarmAgent;
}

export interface SwarmCheckpoint {
  checkpoint_id: string;
  step: number;
  last_node: string;
  next: string[];
  tab_mode?: string | null;
  has_plan?: boolean;
  has_out_a?: boolean;
  has_out_b?: boolean;
  has_out_c?: boolean;
  has_out_d?: boolean;
  has_final?: boolean;
  created_at?: string | null;
}

export async function resumeAgent(
  id: string,
  payload?: {
    checkpoint_id?: string;
    api_key?: string;
    worker_models?: Array<{ model: string; provider: ModelProvider; api_key?: string }>;
  },
): Promise<SwarmAgent> {
  const res = await fetch(`${BASE}/agents/${id}/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  });
  if (!res.ok) throw new Error(`Resume failed: ${res.status}`);
  const data = (await res.json()) as SwarmAgent;
  capturePrismEvent('agent_resumed', { time_travel: Boolean(payload?.checkpoint_id) });
  return data;
}

export async function listAgentCheckpoints(id: string): Promise<SwarmCheckpoint[]> {
  const res = await fetch(`${BASE}/agents/${id}/checkpoints`, { cache: 'no-store' });
  if (!res.ok) return [];
  const data = (await res.json()) as { checkpoints?: SwarmCheckpoint[] };
  return data.checkpoints ?? [];
}

export async function deleteAgent(id: string): Promise<void> {
  const res = await fetch(`${BASE}/agents/${id}`, { method: 'DELETE' });
  if (res.status === 404) return;
  if (!res.ok) throw new Error(`Delete failed: ${res.status}`);
  capturePrismEvent('agent_deleted');
}

export async function cancelAgentOperation(id: string): Promise<boolean> {
  const res = await fetch(`${BASE}/agents/${id}/cancel-operation`, { method: 'POST' });
  if (!res.ok) throw new Error(`Operation cancellation failed: ${res.status}`);
  const data = await res.json();
  capturePrismEvent('agent_operation_cancelled', { cancelled: Boolean(data.cancelled) });
  return Boolean(data.cancelled);
}

// ── MCP server/token management ─────────────────────────────────────────────

export async function listMcpServers(): Promise<McpServerListResponse> {
  const res = await fetch(`${BASE}/mcp`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to list MCP servers: ${res.status}`);
  const data = (await res.json()) as McpServerListResponse;
  return data;
}

export async function saveMcpToken(payload: {
  server_name?: string;
  env_key: string;
  token: string;
}): Promise<void> {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to save MCP token: ${res.status}`);
}

export async function removeMcpToken(payload: {
  server_name?: string;
  env_key: string;
}): Promise<void> {
  const res = await fetch(`${BASE}/mcp`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`Failed to remove MCP token: ${res.status}`);
}

export async function pickMcpDirectory(): Promise<{
  path: string | null;
  cancelled: boolean;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 125_000);
  try {
    const res = await fetch(`${BASE}/mcp/pick-directory`, {
      method: 'POST',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      let detail = `Failed to open folder picker: ${res.status}`;
      try {
        const body = (await res.json()) as { detail?: string; error?: string };
        detail = body.detail || body.error || detail;
      } catch {
        // ignore JSON parse errors
      }
      throw new Error(detail);
    }
    return (await res.json()) as { path: string | null; cancelled: boolean };
  } finally {
    clearTimeout(timer);
  }
}

// ── Health ────────────────────────────────────────────────────────────────────

export async function checkSwarmHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/health`, { cache: 'no-store' });
    return res.ok;
  } catch {
    return false;
  }
}

// ── SSE log streaming ────────────────────────────────────────────────────────

export interface LogSnapshotResponse {
  entries: { index: number; line: string }[];
  next_index: number;
  done: boolean;
  status?: AgentStatus;
}

export async function getAgentLogsSnapshot(agentId: string, since = 0): Promise<LogSnapshotResponse> {
  const res = await fetch(`${BASE}/agents/${agentId}/logs?format=json&since=${since}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch logs: ${res.status}`);
  }
  return res.json();
}

/**
 * Loads the current log snapshot immediately, then streams live Server-Sent
 * Events from `next_index` with automatic polling fallback if SSE drops.
 *
 * Returns a cleanup function that closes any active EventSource or timer.
 */
export function streamAgentLogs(
  agentId: string,
  onLine: (line: string, index: number) => void,
  onDone: () => void,
): () => void {
  let closed = false;
  let nextIndex = 0;
  const seen = new Set<number>();
  let es: EventSource | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  const emitEntry = (line: string, index: number) => {
    if (closed || seen.has(index)) return;
    seen.add(index);
    if (index >= nextIndex) nextIndex = index + 1;
    onLine(line, index);
  };

  const stopAll = () => {
    closed = true;
    es?.close();
    es = null;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const startPollingFallback = () => {
    if (closed || pollTimer) return;
    pollTimer = setInterval(async () => {
      if (closed) return;
      try {
        const snap = await getAgentLogsSnapshot(agentId, nextIndex);
        for (const entry of snap.entries ?? []) {
          emitEntry(entry.line, entry.index);
        }
        if (snap.done) {
          stopAll();
          onDone();
        }
      } catch {
        // retry on next tick while mounted
      }
    }, 1500);
  };

  const openStream = () => {
    if (closed) return;
    es = new EventSource(`${BASE}/agents/${agentId}/logs?since=${nextIndex}`);

    es.onmessage = (evt) => {
      try {
        const payload = JSON.parse(evt.data);
        if (payload.done) {
          stopAll();
          onDone();
        } else if (payload.line !== undefined && typeof payload.index === 'number') {
          emitEntry(payload.line as string, payload.index as number);
        }
      } catch {
        // ignore malformed frames
      }
    };

    es.onerror = () => {
      es?.close();
      es = null;
      startPollingFallback();
    };
  };

  // Fetch immediate snapshot first so existing logs appear instantly even if SSE warms up
  getAgentLogsSnapshot(agentId, 0)
    .then((snap) => {
      if (closed) return;
      for (const entry of snap.entries ?? []) {
        emitEntry(entry.line, entry.index);
      }
      if (snap.next_index > nextIndex) nextIndex = snap.next_index;
      if (snap.done) {
        stopAll();
        onDone();
      } else {
        openStream();
      }
    })
    .catch(() => {
      if (!closed) openStream();
    });

  return stopAll;
}

// ── Status helpers ────────────────────────────────────────────────────────────

export const STATUS_LABELS: Record<AgentStatus, string> = {
  initialising: 'Initialising',
  planning: 'Planning DAG',
  running: 'Running',
  awaiting_approval: 'Awaiting Approval',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

export const STATUS_COLORS: Record<AgentStatus, string> = {
  initialising: '#94a3b8',
  planning: '#60a5fa',
  running: '#34d399',
  awaiting_approval: '#fbbf24',
  completed: '#4ade80',
  failed: '#f87171',
  cancelled: '#6b7280',
};

export function isTerminal(status: AgentStatus): boolean {
  return ['completed', 'failed', 'cancelled'].includes(status);
}

// ── Agent Skills ──────────────────────────────────────────────────────────────

export async function listSwarmSkills(): Promise<SwarmSkill[]> {
  const res = await fetch(`${BASE}/skills`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to list skills: ${res.status}`);
  const data = await res.json();
  return (data.skills ?? []) as SwarmSkill[];
}

export async function uploadCustomSkill(payload: {
  filename: string;
  content: string;
  name?: string;
  description?: string;
}): Promise<{ skill: SwarmSkill; skills: SwarmSkill[] }> {
  const res = await fetch(`${BASE}/skills`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Failed to upload skill: ${res.status}`);
  return { skill: data.skill as SwarmSkill, skills: (data.skills ?? []) as SwarmSkill[] };
}

export async function deleteCustomSkill(skillId: string): Promise<SwarmSkill[]> {
  const res = await fetch(`${BASE}/skills/${encodeURIComponent(skillId)}`, {
    method: 'DELETE',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Failed to delete skill: ${res.status}`);
  return (data.skills ?? []) as SwarmSkill[];
}

export interface WorkspaceRunResult {
  ok: boolean;
  exit_code: number;
  language: string;
  entry_file?: string;
  stdout: string;
  stderr: string;
  duration_ms: number;
}

export interface OrpoStatus {
  active_mode: 'hybrid_local' | 'unavailable';
  stats: {
    mistakes?: number;
    total_mistake_hits?: number;
    preference_pairs?: number;
    scored_outputs?: number;
    avg_reward?: number | null;
  };
}

export interface OrpoMistake {
  id: number;
  prompt: string;
  task_mode: string;
  worker: string;
  provider: string;
  model: string;
  failed_path: string;
  error_signature: string;
  error_summary: string;
  fix_hint: string;
  reward_score: number;
  hits: number;
  similarity?: number;
  created_at: string;
  updated_at: string;
}

export async function getOrpoStatus(): Promise<OrpoStatus> {
  const res = await fetch(`${BASE}/orpo?view=status`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`ORPO status unavailable: ${res.status}`);
  return res.json() as Promise<OrpoStatus>;
}

export async function listOrpoMistakes(query?: string, limit = 20): Promise<OrpoMistake[]> {
  const params = new URLSearchParams({ view: 'mistakes', limit: String(limit) });
  if (query?.trim()) params.set('q', query.trim());
  const res = await fetch(`${BASE}/orpo?${params.toString()}`, { cache: 'no-store' });
  if (!res.ok) return [];
  const data = (await res.json()) as { mistakes?: OrpoMistake[] };
  return data.mistakes ?? [];
}

export async function submitOrpoFeedback(payload: {
  prompt: string;
  rating: 'good' | 'bad';
  run_id?: string;
  note?: string;
  chosen?: string;
  rejected?: string;
  task_mode?: string;
  provider?: string;
  model?: string;
}): Promise<{ ok: boolean; rating?: string; mistake_id?: number | null; preference_pair_id?: number | null }> {
  const res = await fetch(`${BASE}/orpo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Feedback failed: ${res.status}`);
  capturePrismEvent('orpo_feedback_submitted', { rating: payload.rating });
  return data;
}

export async function runCodeWorkspace(payload: {
  files: Array<{ path: string; content: string }>;
  entry_file?: string;
  stdin?: string;
  command?: string;
}): Promise<WorkspaceRunResult> {
  const res = await fetch(`${BASE}/workspace/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}
