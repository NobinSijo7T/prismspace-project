/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { useState } from 'react';
import {
  Bot,
  Database,
  GitBranch,
  Globe,
  ShieldCheck,
  Sparkles,
  Target,
  Terminal,
} from 'lucide-react';
import type { SwarmAgent } from '@/lib/agent-swarm-client';

interface SwarmDagGraphProps {
  agent: SwarmAgent;
  logLines: string[];
}

export interface DagNode {
  id: string;
  label: string;
  sublabel: string;
  type: 'root' | 'planner' | 'agent' | 'approval' | 'mcp' | 'synthesizer';
  mcpType?: 'figma' | 'github' | 'database' | 'browser' | 'terminal';
  status: 'idle' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled';
  seed?: string;
  x: number;
  y: number;
}

export interface DagEdge {
  from: string;
  to: string;
  active: boolean;
}

const NODE_COLORS: Record<DagNode['status'], string> = {
  idle: '#636366',
  running: '#30d158',
  awaiting_approval: '#ffd60a',
  completed: '#0a84ff',
  failed: '#ff453a',
  cancelled: '#636366',
};

const WORKER_ACCENTS: Record<string, string> = {
  'Agent-A': '#30d158',
  'Agent-B': '#0a84ff',
  'Agent-C': '#bf5af2',
};

export function SwarmDagGraph({ agent, logLines }: SwarmDagGraphProps) {
  const [hoveredNode, setHoveredNode] = useState<DagNode | null>(null);

  const fullText = (agent.objective + ' ' + logLines.join(' ')).toLowerCase();
  const lastLine = logLines[logLines.length - 1] ?? '';
  const isTerminated = ['completed', 'failed', 'cancelled'].includes(agent.status);

  const hasFigma = /figma/i.test(fullText);
  const hasGithub = /github|commit|repo|pull request|pr\b/i.test(fullText);
  const hasDatabase = /database|postgres|sqlite|sql|db\b/i.test(fullText);
  const hasBrowser = /browser|web|scrape|search|playwright|navigate|click|url|https?:\/\//i.test(fullText);
  const hasTerminal = /terminal|bash|shell|command/i.test(fullText);

  const detectedMcps: Array<{
    id: string;
    label: string;
    sublabel: string;
    type: 'figma' | 'github' | 'database' | 'browser' | 'terminal';
  }> = [];
  if (hasFigma) detectedMcps.push({ id: 'mcp-figma', label: 'Figma', sublabel: 'Design', type: 'figma' });
  if (hasGithub) detectedMcps.push({ id: 'mcp-github', label: 'GitHub', sublabel: 'Repo', type: 'github' });
  if (hasDatabase) detectedMcps.push({ id: 'mcp-database', label: 'Database', sublabel: 'SQL', type: 'database' });
  if (hasBrowser) detectedMcps.push({ id: 'mcp-browser', label: 'Browser', sublabel: 'Playwright', type: 'browser' });
  if (hasTerminal) detectedMcps.push({ id: 'mcp-terminal', label: 'Terminal', sublabel: 'Shell', type: 'terminal' });

  if (detectedMcps.length === 0 && (fullText.includes('mcp') || fullText.includes('tool'))) {
    detectedMcps.push({ id: 'mcp-generic', label: 'Tools', sublabel: 'MCP', type: 'terminal' });
  }

  const maxAgents = Math.min(3, Math.max(1, agent.max_agents || 1));
  const subAgents = Array.from({ length: maxAgents }, (_, i) => `Agent-${String.fromCharCode(65 + i)}`);

  const rootStatus: DagNode['status'] = 'completed';
  const plannerStatus: DagNode['status'] =
    agent.status === 'initialising'
      ? 'running'
      : ['planning', 'running', 'awaiting_approval', 'completed'].includes(agent.status)
      ? 'completed'
      : agent.status === 'failed'
      ? 'failed'
      : 'idle';

  const approvalStatus: DagNode['status'] = !agent.human_in_loop
    ? 'completed'
    : agent.status === 'awaiting_approval'
    ? 'awaiting_approval'
    : ['running', 'completed'].includes(agent.status)
    ? 'completed'
    : agent.status === 'cancelled'
    ? 'cancelled'
    : 'idle';

  const synthesizerStatus: DagNode['status'] =
    agent.status === 'completed'
      ? 'completed'
      : agent.status === 'failed'
      ? 'failed'
      : agent.status === 'cancelled'
      ? 'cancelled'
      : agent.status === 'running'
      ? 'running'
      : 'idle';

  let currentX = 64;
  const nodes: DagNode[] = [
    {
      id: 'root',
      label: 'Objective',
      sublabel: agent.objective
        ? agent.objective.length > 18
          ? `${agent.objective.slice(0, 16)}…`
          : agent.objective
        : 'Goal',
      type: 'root',
      status: rootStatus,
      x: currentX,
      y: 110,
    },
  ];

  currentX += 150;
  nodes.push({
    id: 'planner',
    label: 'Planner',
    sublabel: 'Route',
    type: 'planner',
    status: plannerStatus,
    x: currentX,
    y: 110,
  });

  currentX += 160;
  const subAgentYOffsets =
    maxAgents === 1 ? [110] : maxAgents === 2 ? [66, 154] : [46, 110, 174];

  subAgents.forEach((name, i) => {
    const isActive = agent.status === 'running' && lastLine.includes(name);
    let subStatus: DagNode['status'] = 'idle';
    if (agent.status === 'completed') subStatus = 'completed';
    else if (agent.status === 'failed') subStatus = 'failed';
    else if (agent.status === 'cancelled') subStatus = 'cancelled';
    else if (isActive) subStatus = 'running';
    else if (agent.status === 'running' || agent.status === 'awaiting_approval') subStatus = 'running';

    nodes.push({
      id: name,
      label: name,
      sublabel: ['Navigator', 'Analyst', 'Verifier'][i] ?? `Worker ${i + 1}`,
      type: 'agent',
      seed: name,
      status: subStatus,
      x: currentX,
      y: subAgentYOffsets[i],
    });
  });

  if (detectedMcps.length > 0) {
    currentX += 170;
    const mcpYOffsets =
      detectedMcps.length === 1 ? [110] : detectedMcps.length === 2 ? [66, 154] : [46, 110, 174];

    detectedMcps.forEach((mcp, i) => {
      const isMcpActive = agent.status === 'running' || agent.status === 'completed';

      nodes.push({
        id: mcp.id,
        label: mcp.label,
        sublabel: mcp.sublabel,
        type: 'mcp',
        mcpType: mcp.type,
        status: isMcpActive ? (agent.status === 'completed' ? 'completed' : 'running') : 'idle',
        x: currentX,
        y: mcpYOffsets[i] ?? 110,
      });
    });
  }

  if (agent.human_in_loop) {
    currentX += 160;
    nodes.push({
      id: 'approval',
      label: 'Approval',
      sublabel: 'Gate',
      type: 'approval',
      status: approvalStatus,
      x: currentX,
      y: 110,
    });
  }

  currentX += 160;
  nodes.push({
    id: 'synthesizer',
    label: 'Output',
    sublabel: 'Synthesis',
    type: 'synthesizer',
    status: synthesizerStatus,
    x: currentX,
    y: 110,
  });

  const edges: DagEdge[] = [];
  edges.push({ from: 'root', to: 'planner', active: plannerStatus !== 'idle' });

  subAgents.forEach((sa) => {
    edges.push({
      from: 'planner',
      to: sa,
      active: agent.status === 'running' || agent.status === 'completed',
    });
  });

  if (detectedMcps.length > 0) {
    subAgents.forEach((sa) => {
      detectedMcps.forEach((mcp) => {
        edges.push({
          from: sa,
          to: mcp.id,
          active: agent.status === 'running' || agent.status === 'completed',
        });
      });
    });

    const mcpNextTarget = agent.human_in_loop ? 'approval' : 'synthesizer';
    detectedMcps.forEach((mcp) => {
      edges.push({
        from: mcp.id,
        to: mcpNextTarget,
        active: approvalStatus === 'completed' || agent.status === 'completed',
      });
    });
  } else {
    const nextTarget = agent.human_in_loop ? 'approval' : 'synthesizer';
    subAgents.forEach((sa) => {
      edges.push({
        from: sa,
        to: nextTarget,
        active: approvalStatus === 'completed' || agent.status === 'completed',
      });
    });
  }

  if (agent.human_in_loop) {
    edges.push({ from: 'approval', to: 'synthesizer', active: agent.status === 'completed' });
  }

  const svgWidth = currentX + 80;
  const svgHeight = 220;

  return (
    <div className="relative w-full select-none overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
      <svg
        className="h-[216px] w-full min-w-[720px]"
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        fill="none"
      >
        <defs>
          <linearGradient id="dagFlow" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#30d158" stopOpacity="0.85" />
            <stop offset="50%" stopColor="#0a84ff" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#30d158" stopOpacity="0.85" />
          </linearGradient>
        </defs>

        {edges.map((edge, idx) => {
          const source = nodes.find((n) => n.id === edge.from);
          const target = nodes.find((n) => n.id === edge.to);
          if (!source || !target) return null;

          const dx = target.x - source.x;
          const pathD = `M ${source.x} ${source.y} C ${source.x + dx / 2} ${source.y}, ${target.x - dx / 2} ${target.y}, ${target.x} ${target.y}`;

          return (
            <g key={`edge-${idx}`}>
              <path
                d={pathD}
                stroke={edge.active ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.08)'}
                strokeWidth={edge.active ? 1.75 : 1.25}
                strokeDasharray={edge.active ? 'none' : '3 4'}
              />
              {edge.active && !isTerminated && (
                <path
                  d={pathD}
                  stroke="url(#dagFlow)"
                  strokeWidth="2"
                  strokeDasharray="7 12"
                >
                  <animate
                    attributeName="stroke-dashoffset"
                    from="38"
                    to="0"
                    dur="1.3s"
                    repeatCount="indefinite"
                  />
                </path>
              )}
            </g>
          );
        })}

        {nodes.map((node) => {
          const isHovered = hoveredNode?.id === node.id;
          const isRunning = node.status === 'running';
          const statusColor =
            node.type === 'agent' && node.status !== 'failed' && node.status !== 'cancelled'
              ? WORKER_ACCENTS[node.id] || NODE_COLORS[node.status]
              : NODE_COLORS[node.status];

          return (
            <g
              key={node.id}
              transform={`translate(${node.x}, ${node.y})`}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredNode(node)}
              onMouseLeave={() => setHoveredNode(null)}
            >
              {isRunning && (
                <circle
                  r="23"
                  fill="none"
                  stroke={statusColor}
                  strokeWidth="1.25"
                  opacity="0.45"
                >
                  <animate
                    attributeName="r"
                    values="21;27;21"
                    dur="2.2s"
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="opacity"
                    values="0.5;0;0.5"
                    dur="2.2s"
                    repeatCount="indefinite"
                  />
                </circle>
              )}

              <circle
                r="19"
                fill="rgba(28, 31, 38, 0.96)"
                stroke={isHovered ? '#ffffff' : statusColor}
                strokeWidth={isHovered || isRunning ? 2 : 1.5}
              />

              {node.type === 'mcp' && node.mcpType === 'figma' ? (
                <foreignObject x="-9" y="-9" width="18" height="18" className="pointer-events-none">
                  <svg width="18" height="18" viewBox="0 0 38 57" fill="none">
                    <path d="M19 28.5C19 23.2533 23.2533 19 28.5 19C33.7467 19 38 23.2533 38 28.5C38 33.7467 33.7467 38 28.5 38C23.2533 38 19 33.7467 19 28.5Z" fill="#1ABCFE"/>
                    <path d="M0 47.5C0 42.2533 4.25329 38 9.5 38H19V47.5C19 52.7467 14.7467 57 9.5 57C4.25329 57 0 52.7467 0 47.5Z" fill="#0ACF83"/>
                    <path d="M19 0V19H28.5C33.7467 19 38 14.7467 38 9.5C38 4.25329 33.7467 0 28.5 0H19Z" fill="#FF7262"/>
                    <path d="M0 9.5C0 14.7467 4.25329 19 9.5 19H19V0H9.5C4.25329 0 0 4.25329 0 9.5Z" fill="#F24E1E"/>
                    <path d="M0 28.5C0 33.7467 4.25329 38 9.5 38H19V19H9.5C4.25329 19 0 23.2533 0 28.5Z" fill="#A259FF"/>
                  </svg>
                </foreignObject>
              ) : node.type === 'mcp' && node.mcpType === 'github' ? (
                <foreignObject x="-9" y="-9" width="18" height="18" className="pointer-events-none">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="#ffffff">
                    <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"/>
                  </svg>
                </foreignObject>
              ) : (
                <foreignObject x="-9" y="-9" width="18" height="18" className="pointer-events-none">
                  <div className="flex h-full w-full items-center justify-center">
                    {node.type === 'root' ? (
                      <Target className="size-4 text-white/85" strokeWidth={1.75} />
                    ) : node.type === 'planner' ? (
                      <GitBranch className="size-4 text-white/85" strokeWidth={1.75} />
                    ) : node.type === 'agent' ? (
                      <Bot className="size-4" style={{ color: statusColor }} strokeWidth={1.75} />
                    ) : node.type === 'approval' ? (
                      <ShieldCheck className="size-4" style={{ color: statusColor }} strokeWidth={1.75} />
                    ) : node.mcpType === 'database' ? (
                      <Database className="size-4 text-white/85" strokeWidth={1.75} />
                    ) : node.mcpType === 'browser' ? (
                      <Globe className="size-4 text-white/85" strokeWidth={1.75} />
                    ) : node.mcpType === 'terminal' ? (
                      <Terminal className="size-4 text-white/85" strokeWidth={1.75} />
                    ) : (
                      <Sparkles className="size-4" style={{ color: statusColor }} strokeWidth={1.75} />
                    )}
                  </div>
                </foreignObject>
              )}

              <text
                textAnchor="middle"
                y="34"
                fill={isHovered ? '#ffffff' : 'rgba(255,255,255,0.88)'}
                fontSize="11.5"
                fontWeight="500"
                className="pointer-events-none select-none"
              >
                {node.label}
              </text>
              <text
                textAnchor="middle"
                y="47"
                fill="rgba(255,255,255,0.42)"
                fontSize="10"
                className="pointer-events-none select-none"
              >
                {node.sublabel}
              </text>
            </g>
          );
        })}
      </svg>

      {hoveredNode && (
        <div className="pointer-events-none absolute left-4 top-3 rounded-xl border border-white/[0.12] bg-[#1c1f26]/90 px-3 py-1.5 text-xs shadow-xl backdrop-blur-xl">
          <div className="flex items-center gap-2">
            <span className="font-medium text-white">{hoveredNode.label}</span>
            <span className="text-[11px] capitalize text-white/55">
              {hoveredNode.status.replace('_', ' ')}
            </span>
          </div>
          <p className="mt-0.5 text-[11px] text-white/50">{hoveredNode.sublabel}</p>
        </div>
      )}
    </div>
  );
}
