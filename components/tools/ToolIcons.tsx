/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import React from 'react';

interface ToolIconProps {
  size?: number;
  className?: string;
  glow?: boolean;
}

/**
 * Minimal studio icons (24x24 grid, 1.6px stroke).
 * Follows monochrome-first clarity with a subtle single mint accent.
 */

export function WebScraperIcon({ size = 24, className = '' }: ToolIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <ellipse cx="12" cy="12" rx="4" ry="9" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3.5 9.5H20.5M3.5 14.5H20.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="18.5" cy="5.5" r="2" fill="#00df81" />
    </svg>
  );
}

export function ColorGenIcon({ size = 24, className = '' }: ToolIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path
        d="M12 3.2C12 3.2 6.5 9.6 6.5 14.2A5.5 5.5 0 0 0 17.5 14.2C17.5 9.6 12 3.2 12 3.2Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="14.5" r="2" fill="#00df81" />
    </svg>
  );
}

export function PomodoroIcon({ size = 24, className = '' }: ToolIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path d="M10 2.5H14M12 2.5V5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M17.5 7.5L19 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="13.5" r="7.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 13.5L15.2 10.3" stroke="#00df81" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="13.5" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function SQLIcon({ size = 24, className = '' }: ToolIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <ellipse cx="12" cy="6" rx="7.5" ry="2.8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4.5 6V12C4.5 13.55 7.86 14.8 12 14.8C16.14 14.8 19.5 13.55 19.5 12V6" stroke="currentColor" strokeWidth="1.6" />
      <path d="M4.5 12V18C4.5 19.55 7.86 20.8 12 20.8C16.14 20.8 19.5 19.55 19.5 18V12" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="16.5" cy="10.2" r="1.1" fill="#00df81" />
    </svg>
  );
}

export function BookmarkIcon({ size = 24, className = '' }: ToolIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path
        d="M6.5 4.5C6.5 3.67 7.17 3 8 3H16C16.83 3 17.5 3.67 17.5 4.5V20.5L12 16.5L6.5 20.5V4.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M9.5 8.5H14.5" stroke="#00df81" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function AgentSwarmIcon({ size = 24, className = '' }: ToolIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path d="M12 12L12 6.5M12 12L6.8 16.5M12 12L17.2 16.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12" cy="4.8" r="2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="5.4" cy="17.6" r="2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="18.6" cy="17.6" r="2" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="2.3" fill="#00df81" />
    </svg>
  );
}

export function NotepadIcon({ size = 24, className = '' }: ToolIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <path
        d="M6.5 3.5H14.5L18.5 7.5V19.5C18.5 20.05 18.05 20.5 17.5 20.5H6.5C5.95 20.5 5.5 20.05 5.5 19.5V4.5C5.5 3.95 5.95 3.5 6.5 3.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M14.5 3.5V7.5H18.5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 11.5H15M9 15.5H13" stroke="#00df81" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function TodoIcon({ size = 24, className = '' }: ToolIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      <rect x="4" y="4" width="16" height="16" rx="4" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8.5 12.2L11 14.7L15.8 9.6" stroke="#00df81" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
