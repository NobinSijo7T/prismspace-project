'use client';

import { useEffect } from 'react';
import posthog from 'posthog-js';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    posthog.captureException(error);
  }, [error]);

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#090c12] text-white p-6">
      <div className="architecture-board micro-grid max-w-md w-full text-center space-y-4 p-8">
        <span className="editorial-badge">SYSTEM RECOVERY</span>
        <h2 className="text-2xl font-bold tracking-tight text-white">Something went wrong</h2>
        <p className="text-sm text-[#cbd5e1] leading-relaxed">
          {error.message || 'An unexpected error interrupted the workspace.'}
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#00df81] text-[#06190e] font-bold text-sm hover:brightness-110 active:scale-[0.97] transition-all cursor-pointer"
        >
          Try again
        </button>
      </div>
    </main>
  );
}
