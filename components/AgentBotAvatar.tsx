/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { BotAvatar, type BotAvatarState, type BotAvatarType } from 'bot-avatars';

export type WorkerId = 'Agent-A' | 'Agent-B' | 'Agent-C' | 'Agent-D';

export interface AgentPersona {
  id: WorkerId;
  name: string;
  role: string;
  codeRole: string;
  color: string;
  botType: BotAvatarType;
  seed: number;
}

export const AGENT_PERSONAS: Record<WorkerId, AgentPersona> = {
  'Agent-A': {
    id: 'Agent-A',
    name: 'Scout',
    role: 'Navigator',
    codeRole: 'Architect',
    color: '#30d158',
    botType: 'droid',
    seed: 0.14,
  },
  'Agent-B': {
    id: 'Agent-B',
    name: 'Forge',
    role: 'Analyst',
    codeRole: 'Builder',
    color: '#0a84ff',
    botType: 'mech',
    seed: 0.39,
  },
  'Agent-C': {
    id: 'Agent-C',
    name: 'Relay',
    role: 'MCP Manager',
    codeRole: 'MCP Manager',
    color: '#ff9f0a',
    botType: 'hexagon',
    seed: 0.63,
  },
  'Agent-D': {
    id: 'Agent-D',
    name: 'Vera',
    role: 'Verifier',
    codeRole: 'Tester',
    color: '#bf5af2',
    botType: 'star',
    seed: 0.87,
  },
};

const WORKER_ORDER: WorkerId[] = ['Agent-A', 'Agent-B', 'Agent-C', 'Agent-D'];

export function getAgentPersona(workerOrIndex: string | number): AgentPersona {
  if (typeof workerOrIndex === 'number') {
    const id = WORKER_ORDER[workerOrIndex] ?? 'Agent-A';
    return AGENT_PERSONAS[id];
  }
  const exact = AGENT_PERSONAS[workerOrIndex as WorkerId];
  if (exact) return exact;
  const lower = String(workerOrIndex || '').toLowerCase();
  const byName = WORKER_ORDER.find((id) => AGENT_PERSONAS[id].name.toLowerCase() === lower);
  return byName ? AGENT_PERSONAS[byName] : AGENT_PERSONAS['Agent-A'];
}

export function getAgentDisplayName(workerOrIndex: string | number): string {
  return getAgentPersona(workerOrIndex).name;
}

interface AgentBotAvatarProps {
  agent: string | number;
  size?: number;
  state?: BotAvatarState;
  interactive?: boolean;
  className?: string;
}

export function AgentBotAvatar({
  agent,
  size = 24,
  state = 'default',
  interactive = false,
  className = '',
}: AgentBotAvatarProps) {
  const persona = getAgentPersona(agent);
  return (
    <span
      className={`inline-flex flex-shrink-0 items-center justify-center leading-none ${className}`}
      style={{ width: size, height: size }}
    >
      <BotAvatar
        type={persona.botType}
        color={persona.color}
        state={state}
        size={size}
        seed={persona.seed}
        face="mouth"
        shading="plastic"
        theme="dark"
        interactive={interactive}
        aria-label={persona.name}
      />
    </span>
  );
}
