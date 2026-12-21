/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
/**
 * app/api/agent-swarm/agents/[id]/logs/route.ts
 * GET /api/agent-swarm/agents/:id/logs
 *
 * Streams SSE log frames from the Python backend without buffering,
 * and also supports `?format=json` snapshot reads for instant hydration/fallback.
 */
import { NextRequest, NextResponse } from 'next/server';

const SWARM_URL = process.env.HIVE_API_URL ?? 'http://localhost:7433';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const since = req.nextUrl.searchParams.get('since') ?? '0';
  const format = req.nextUrl.searchParams.get('format');

  if (format === 'json') {
    try {
      const res = await fetch(
        `${SWARM_URL}/api/agents/${id}/logs/snapshot?since=${encodeURIComponent(since)}`,
        { cache: 'no-store' },
      );
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    } catch {
      return NextResponse.json({ error: 'Agent Swarm backend unavailable' }, { status: 503 });
    }
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${SWARM_URL}/api/agents/${id}/logs?since=${encodeURIComponent(since)}`, {
      headers: {
        Accept: 'text/event-stream',
        'Accept-Encoding': 'identity',
      },
      cache: 'no-store',
      signal: req.signal,
    });
  } catch {
    return new Response('data: {"error":"Agent Swarm backend unavailable"}\n\n', {
      status: 503,
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
    });
  }

  if (!upstream.ok || !upstream.body) {
    return new Response('data: {"error":"Log stream unavailable"}\n\n', {
      status: upstream.status,
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
    });
  }

  const reader = upstream.body.getReader();
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        if (value) {
          controller.enqueue(value);
        }
      } catch {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });

  return new Response(stream, {
    status: upstream.status,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Content-Encoding': 'none',
      'X-Accel-Buffering': 'no',
    },
  });
}
