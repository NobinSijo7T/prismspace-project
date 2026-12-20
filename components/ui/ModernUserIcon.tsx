/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import React, { useId } from 'react';

export type ModernIconVariant =
  | 'zenith'
  | 'prism'
  | 'mono'
  | 'minimal'
  | 'matrix'
  | 'phantom'
  | 'cyber'
  | 'aurora';

export interface ModernUserIconProps {
  variant?: ModernIconVariant | string;
  size?: number | string;
  className?: string;
}

export function ModernUserIcon({
  variant = 'zenith',
  size = 36,
  className = 'w-full h-full',
}: ModernUserIconProps) {
  const rawId = useId();
  const id = rawId.replace(/[:/]/g, '-');
  const normalizedVariant = (
    variant?.startsWith('modern:') ? variant.replace('modern:', '') : variant
  ) as ModernIconVariant;

  switch (normalizedVariant) {
    case 'prism':
      return (
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} width={size} height={size}>
          <defs>
            <radialGradient id={`${id}-bg`} cx="35%" cy="25%" r="80%">
              <stop offset="0%" stopColor="#16142e" />
              <stop offset="100%" stopColor="#07070f" />
            </radialGradient>
            <linearGradient id={`${id}-left`} x1="14" y1="14" x2="32" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00df81" />
              <stop offset="100%" stopColor="#0ea5e9" />
            </linearGradient>
            <linearGradient id={`${id}-right`} x1="32" y1="14" x2="50" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#a855f7" />
            </linearGradient>
            <linearGradient id={`${id}-base`} x1="16" y1="42" x2="48" y2="50" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#065f46" />
              <stop offset="100%" stopColor="#4c1d95" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="32" fill={`url(#${id}-bg)`} />
          <polygon points="32,12 14,44 32,37" fill={`url(#${id}-left)`} fillOpacity="0.92" />
          <polygon points="32,12 50,44 32,37" fill={`url(#${id}-right)`} fillOpacity="0.88" />
          <polygon points="14,44 32,37 50,44 32,51" fill={`url(#${id}-base)`} fillOpacity="0.95" />
          <polyline points="14,44 32,12 50,44" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="1" strokeLinejoin="round" />
          <line x1="32" y1="12" x2="32" y2="37" stroke="#ffffff" strokeOpacity="0.6" strokeWidth="0.9" />
        </svg>
      );

    case 'mono':
      return (
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} width={size} height={size}>
          <defs>
            <radialGradient id={`${id}-bg`} cx="50%" cy="50%" r="65%">
              <stop offset="0%" stopColor="#141820" />
              <stop offset="100%" stopColor="#06080c" />
            </radialGradient>
            <linearGradient id={`${id}-sun`} x1="18" y1="16" x2="46" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="65%" stopColor="#cbd5e1" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="32" fill={`url(#${id}-bg)`} />
          <circle cx="32" cy="32" r="21" stroke="#ffffff" strokeOpacity="0.1" strokeWidth="0.8" />
          <circle cx="30" cy="32" r="15.5" fill={`url(#${id}-sun)`} />
          <circle cx="36" cy="30" r="13.5" fill="#07090e" />
          <circle cx="30" cy="32" r="15.5" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="0.8" />
        </svg>
      );

    case 'minimal':
      return (
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} width={size} height={size}>
          <defs>
            <radialGradient id={`${id}-bg`} cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#171d26" />
              <stop offset="100%" stopColor="#090c11" />
            </radialGradient>
            <radialGradient id={`${id}-orb`} cx="36%" cy="30%" r="68%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="35%" stopColor="#cbd5e1" />
              <stop offset="72%" stopColor="#475569" />
              <stop offset="100%" stopColor="#0f172a" />
            </radialGradient>
            <radialGradient id={`${id}-rim`} cx="75%" cy="80%" r="55%">
              <stop offset="0%" stopColor="#00df81" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#00df81" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="32" cy="32" r="32" fill={`url(#${id}-bg)`} />
          <circle cx="32" cy="32" r="17.5" fill={`url(#${id}-orb)`} />
          <circle cx="32" cy="32" r="17.5" fill={`url(#${id}-rim)`} />
          <ellipse cx="26" cy="24" rx="5.5" ry="3.2" transform="rotate(-28 26 24)" fill="#ffffff" fillOpacity="0.55" />
          <circle cx="32" cy="32" r="24" stroke="#ffffff" strokeOpacity="0.08" strokeWidth="0.8" />
        </svg>
      );

    case 'matrix':
      return (
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} width={size} height={size}>
          <defs>
            <radialGradient id={`${id}-bg`} cx="50%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#082418" />
              <stop offset="100%" stopColor="#030a07" />
            </radialGradient>
            <linearGradient id={`${id}-top`} x1="17" y1="14" x2="47" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#00df81" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="32" fill={`url(#${id}-bg)`} />
          <polygon points="32,14 48,23 32,32 16,23" fill={`url(#${id}-top)`} fillOpacity="0.85" />
          <polygon points="16,23 32,32 32,50 16,41" fill="#064e3b" fillOpacity="0.92" />
          <polygon points="48,23 32,32 32,50 48,41" fill="#022c22" fillOpacity="0.95" />
          <polygon points="32,14 48,23 48,41 32,50 16,41 16,23" stroke="#00df81" strokeOpacity="0.7" strokeWidth="1" strokeLinejoin="round" />
          <polyline points="16,23 32,32 48,23" stroke="#a7f3d0" strokeOpacity="0.7" strokeWidth="1" />
          <line x1="32" y1="32" x2="32" y2="50" stroke="#00df81" strokeOpacity="0.7" strokeWidth="1" />
        </svg>
      );

    case 'phantom':
      return (
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} width={size} height={size}>
          <defs>
            <radialGradient id={`${id}-bg`} cx="50%" cy="20%" r="80%">
              <stop offset="0%" stopColor="#0f2342" />
              <stop offset="100%" stopColor="#050914" />
            </radialGradient>
            <clipPath id={`${id}-clip`}>
              <circle cx="32" cy="32" r="24" />
            </clipPath>
          </defs>
          <circle cx="32" cy="32" r="32" fill={`url(#${id}-bg)`} />
          <g clipPath={`url(#${id}-clip)`}>
            <circle cx="32" cy="32" r="24" fill="#091529" />
            <circle cx="40" cy="21" r="5" fill="#bae6fd" fillOpacity="0.85" />
            <path d="M 4 36 Q 18 26 32 34 T 60 32 L 60 58 L 4 58 Z" fill="#1d4ed8" fillOpacity="0.55" />
            <path d="M 4 42 Q 20 34 34 40 T 60 38 L 60 58 L 4 58 Z" fill="#0ea5e9" fillOpacity="0.6" />
            <path d="M 4 47 Q 22 41 36 46 T 60 44 L 60 58 L 4 58 Z" fill="#38bdf8" fillOpacity="0.85" />
          </g>
          <circle cx="32" cy="32" r="24" stroke="#7dd3fc" strokeOpacity="0.3" strokeWidth="1" />
        </svg>
      );

    case 'cyber':
      return (
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} width={size} height={size}>
          <defs>
            <radialGradient id={`${id}-bg`} cx="50%" cy="35%" r="70%">
              <stop offset="0%" stopColor="#161d27" />
              <stop offset="100%" stopColor="#070a0f" />
            </radialGradient>
            <radialGradient id={`${id}-core`} cx="45%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#6ee7b7" />
              <stop offset="55%" stopColor="#00df81" />
              <stop offset="100%" stopColor="#047857" />
            </radialGradient>
          </defs>
          <circle cx="32" cy="32" r="32" fill={`url(#${id}-bg)`} />
          <circle cx="32" cy="32" r="21" stroke="#cbd5e1" strokeOpacity="0.22" strokeWidth="1.2" />
          <g stroke="#94a3b8" strokeOpacity="0.65" strokeWidth="1.2" strokeLinecap="round">
            <line x1="32" y1="11" x2="39" y2="27" />
            <line x1="50.2" y1="21.5" x2="37" y2="35" />
            <line x1="50.2" y1="42.5" x2="32" y2="39" />
            <line x1="32" y1="53" x2="25" y2="37" />
            <line x1="13.8" y1="42.5" x2="27" y2="29" />
            <line x1="13.8" y1="21.5" x2="32" y2="25" />
          </g>
          <circle cx="32" cy="32" r="8.2" fill={`url(#${id}-core)`} />
          <circle cx="29.5" cy="29.5" r="2.2" fill="#ffffff" fillOpacity="0.65" />
        </svg>
      );

    case 'aurora':
      return (
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} width={size} height={size}>
          <defs>
            <radialGradient id={`${id}-bg`} cx="50%" cy="35%" r="75%">
              <stop offset="0%" stopColor="#1b1322" />
              <stop offset="100%" stopColor="#09080e" />
            </radialGradient>
            <linearGradient id={`${id}-a`} x1="14" y1="16" x2="38" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
            <linearGradient id={`${id}-b`} x1="26" y1="22" x2="50" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#0ea5e9" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="32" fill={`url(#${id}-bg)`} />
          <circle cx="26" cy="29" r="14" fill={`url(#${id}-a)`} fillOpacity="0.82" />
          <circle cx="38" cy="35" r="14" fill={`url(#${id}-b)`} fillOpacity="0.72" />
          <circle cx="26" cy="29" r="14" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="0.8" />
          <circle cx="38" cy="35" r="14" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="0.8" />
        </svg>
      );

    case 'zenith':
    default:
      return (
        <svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} width={size} height={size}>
          <defs>
            <radialGradient id={`${id}-bg`} cx="50%" cy="25%" r="75%">
              <stop offset="0%" stopColor="#12211b" />
              <stop offset="100%" stopColor="#06090e" />
            </radialGradient>
            <linearGradient id={`${id}-peak-a`} x1="32" y1="13" x2="17" y2="49" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#334155" />
            </linearGradient>
            <linearGradient id={`${id}-peak-b`} x1="32" y1="13" x2="47" y2="49" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00df81" />
              <stop offset="100%" stopColor="#064e3b" />
            </linearGradient>
          </defs>
          <circle cx="32" cy="32" r="32" fill={`url(#${id}-bg)`} />
          <circle cx="32" cy="32" r="24" stroke="#ffffff" strokeOpacity="0.08" strokeWidth="0.8" />
          <polygon points="32,14 15,47 32,40" fill={`url(#${id}-peak-a)`} />
          <polygon points="32,14 49,47 32,40" fill={`url(#${id}-peak-b)`} />
          <line x1="32" y1="14" x2="32" y2="40" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="0.9" />
          <circle cx="32" cy="14" r="2" fill="#00df81" />
        </svg>
      );
  }
}

export function getModernIconSvgDataUri(variant: string = 'zenith'): string {
  const norm = variant?.startsWith('modern:') ? variant.replace('modern:', '') : variant;
  let inner = '';

  switch (norm) {
    case 'prism':
      inner = `<defs><radialGradient id="bg" cx="35%" cy="25%" r="80%"><stop offset="0%" stop-color="#16142e"/><stop offset="100%" stop-color="#07070f"/></radialGradient><linearGradient id="l" x1="14" y1="14" x2="32" y2="50" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#00df81"/><stop offset="100%" stop-color="#0ea5e9"/></linearGradient><linearGradient id="r" x1="32" y1="14" x2="50" y2="50" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#a855f7"/></linearGradient><linearGradient id="b" x1="16" y1="42" x2="48" y2="50" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#065f46"/><stop offset="100%" stop-color="#4c1d95"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#bg)"/><polygon points="32,12 14,44 32,37" fill="url(#l)" fill-opacity="0.92"/><polygon points="32,12 50,44 32,37" fill="url(#r)" fill-opacity="0.88"/><polygon points="14,44 32,37 50,44 32,51" fill="url(#b)" fill-opacity="0.95"/><polyline points="14,44 32,12 50,44" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="1" stroke-linejoin="round"/><line x1="32" y1="12" x2="32" y2="37" stroke="#ffffff" stroke-opacity="0.6" stroke-width="0.9"/>`;
      break;

    case 'mono':
      inner = `<defs><radialGradient id="bg" cx="50%" cy="50%" r="65%"><stop offset="0%" stop-color="#141820"/><stop offset="100%" stop-color="#06080c"/></radialGradient><linearGradient id="s" x1="18" y1="16" x2="46" y2="48" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#ffffff"/><stop offset="65%" stop-color="#cbd5e1"/><stop offset="100%" stop-color="#64748b"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#bg)"/><circle cx="32" cy="32" r="21" fill="none" stroke="#ffffff" stroke-opacity="0.1" stroke-width="0.8"/><circle cx="30" cy="32" r="15.5" fill="url(#s)"/><circle cx="36" cy="30" r="13.5" fill="#07090e"/><circle cx="30" cy="32" r="15.5" fill="none" stroke="#ffffff" stroke-opacity="0.25" stroke-width="0.8"/>`;
      break;

    case 'minimal':
      inner = `<defs><radialGradient id="bg" cx="50%" cy="35%" r="70%"><stop offset="0%" stop-color="#171d26"/><stop offset="100%" stop-color="#090c11"/></radialGradient><radialGradient id="o" cx="36%" cy="30%" r="68%"><stop offset="0%" stop-color="#ffffff"/><stop offset="35%" stop-color="#cbd5e1"/><stop offset="72%" stop-color="#475569"/><stop offset="100%" stop-color="#0f172a"/></radialGradient><radialGradient id="r" cx="75%" cy="80%" r="55%"><stop offset="0%" stop-color="#00df81" stop-opacity="0.45"/><stop offset="100%" stop-color="#00df81" stop-opacity="0"/></radialGradient></defs><circle cx="32" cy="32" r="32" fill="url(#bg)"/><circle cx="32" cy="32" r="17.5" fill="url(#o)"/><circle cx="32" cy="32" r="17.5" fill="url(#r)"/><ellipse cx="26" cy="24" rx="5.5" ry="3.2" transform="rotate(-28 26 24)" fill="#ffffff" fill-opacity="0.55"/><circle cx="32" cy="32" r="24" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="0.8"/>`;
      break;

    case 'matrix':
      inner = `<defs><radialGradient id="bg" cx="50%" cy="30%" r="75%"><stop offset="0%" stop-color="#082418"/><stop offset="100%" stop-color="#030a07"/></radialGradient><linearGradient id="t" x1="17" y1="14" x2="47" y2="30" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#34d399"/><stop offset="100%" stop-color="#00df81"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#bg)"/><polygon points="32,14 48,23 32,32 16,23" fill="url(#t)" fill-opacity="0.85"/><polygon points="16,23 32,32 32,50 16,41" fill="#064e3b" fill-opacity="0.92"/><polygon points="48,23 32,32 32,50 48,41" fill="#022c22" fill-opacity="0.95"/><polygon points="32,14 48,23 48,41 32,50 16,41 16,23" fill="none" stroke="#00df81" stroke-opacity="0.7" stroke-width="1" stroke-linejoin="round"/><polyline points="16,23 32,32 48,23" fill="none" stroke="#a7f3d0" stroke-opacity="0.7" stroke-width="1"/><line x1="32" y1="32" x2="32" y2="50" stroke="#00df81" stroke-opacity="0.7" stroke-width="1"/>`;
      break;

    case 'phantom':
      inner = `<defs><radialGradient id="bg" cx="50%" cy="20%" r="80%"><stop offset="0%" stop-color="#0f2342"/><stop offset="100%" stop-color="#050914"/></radialGradient><clipPath id="cl"><circle cx="32" cy="32" r="24"/></clipPath></defs><circle cx="32" cy="32" r="32" fill="url(#bg)"/><g clip-path="url(#cl)"><circle cx="32" cy="32" r="24" fill="#091529"/><circle cx="40" cy="21" r="5" fill="#bae6fd" fill-opacity="0.85"/><path d="M 4 36 Q 18 26 32 34 T 60 32 L 60 58 L 4 58 Z" fill="#1d4ed8" fill-opacity="0.55"/><path d="M 4 42 Q 20 34 34 40 T 60 38 L 60 58 L 4 58 Z" fill="#0ea5e9" fill-opacity="0.6"/><path d="M 4 47 Q 22 41 36 46 T 60 44 L 60 58 L 4 58 Z" fill="#38bdf8" fill-opacity="0.85"/></g><circle cx="32" cy="32" r="24" fill="none" stroke="#7dd3fc" stroke-opacity="0.3" stroke-width="1"/>`;
      break;

    case 'cyber':
      inner = `<defs><radialGradient id="bg" cx="50%" cy="35%" r="70%"><stop offset="0%" stop-color="#161d27"/><stop offset="100%" stop-color="#070a0f"/></radialGradient><radialGradient id="c" cx="45%" cy="40%" r="60%"><stop offset="0%" stop-color="#6ee7b7"/><stop offset="55%" stop-color="#00df81"/><stop offset="100%" stop-color="#047857"/></radialGradient></defs><circle cx="32" cy="32" r="32" fill="url(#bg)"/><circle cx="32" cy="32" r="21" fill="none" stroke="#cbd5e1" stroke-opacity="0.22" stroke-width="1.2"/><g stroke="#94a3b8" stroke-opacity="0.65" stroke-width="1.2" stroke-linecap="round"><line x1="32" y1="11" x2="39" y2="27"/><line x1="50.2" y1="21.5" x2="37" y2="35"/><line x1="50.2" y1="42.5" x2="32" y2="39"/><line x1="32" y1="53" x2="25" y2="37"/><line x1="13.8" y1="42.5" x2="27" y2="29"/><line x1="13.8" y1="21.5" x2="32" y2="25"/></g><circle cx="32" cy="32" r="8.2" fill="url(#c)"/><circle cx="29.5" cy="29.5" r="2.2" fill="#ffffff" fill-opacity="0.65"/>`;
      break;

    case 'aurora':
      inner = `<defs><radialGradient id="bg" cx="50%" cy="35%" r="75%"><stop offset="0%" stop-color="#1b1322"/><stop offset="100%" stop-color="#09080e"/></radialGradient><linearGradient id="a" x1="14" y1="16" x2="38" y2="42" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#fb7185"/><stop offset="100%" stop-color="#f59e0b"/></linearGradient><linearGradient id="b" x1="26" y1="22" x2="50" y2="48" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#34d399"/><stop offset="100%" stop-color="#0ea5e9"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#bg)"/><circle cx="26" cy="29" r="14" fill="url(#a)" fill-opacity="0.82"/><circle cx="38" cy="35" r="14" fill="url(#b)" fill-opacity="0.72"/><circle cx="26" cy="29" r="14" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="0.8"/><circle cx="38" cy="35" r="14" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="0.8"/>`;
      break;

    case 'zenith':
    default:
      inner = `<defs><radialGradient id="bg" cx="50%" cy="25%" r="75%"><stop offset="0%" stop-color="#12211b"/><stop offset="100%" stop-color="#06090e"/></radialGradient><linearGradient id="pa" x1="32" y1="13" x2="17" y2="49" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#334155"/></linearGradient><linearGradient id="pb" x1="32" y1="13" x2="47" y2="49" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#00df81"/><stop offset="100%" stop-color="#064e3b"/></linearGradient></defs><circle cx="32" cy="32" r="32" fill="url(#bg)"/><circle cx="32" cy="32" r="24" fill="none" stroke="#ffffff" stroke-opacity="0.08" stroke-width="0.8"/><polygon points="32,14 15,47 32,40" fill="url(#pa)"/><polygon points="32,14 49,47 32,40" fill="url(#pb)"/><line x1="32" y1="14" x2="32" y2="40" stroke="#ffffff" stroke-opacity="0.55" stroke-width="0.9"/><circle cx="32" cy="14" r="2" fill="#00df81"/>`;
      break;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 64 64">${inner}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
