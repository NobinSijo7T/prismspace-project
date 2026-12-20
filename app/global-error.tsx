'use client';

import { useEffect } from 'react';
import posthog from 'posthog-js';

export default function GlobalError({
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
    <html lang="en" className="dark">
      <body className="min-h-screen flex items-center justify-center bg-[#090c12] text-white p-6 font-sans">
        <main className="max-w-md w-full rounded-[20px] border border-white/10 bg-[#090c12] p-8 text-center space-y-4 shadow-2xl">
          <span className="inline-block rounded-md bg-black px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-[#00df81]">
            SYSTEM RECOVERY
          </span>
          <h2 className="text-2xl font-bold tracking-tight text-white">Something went wrong</h2>
          <p className="text-sm text-[#cbd5e1] leading-relaxed">
            {error.message || 'A critical workspace error occurred.'}
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#00df81] text-[#06190e] font-bold text-sm hover:brightness-110 active:scale-[0.97] transition-all cursor-pointer"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
