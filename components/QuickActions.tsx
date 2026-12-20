/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { motion } from 'motion/react';
import { FileEdit, CheckSquare2, Maximize2 } from 'lucide-react';
import ProfileDropdown from '@/components/kokonutui/profile-dropdown';
import { useUserProfile } from '@/lib/hooks/useUserProfile';

interface QuickActionsProps {
  onSettingsClick?: () => void;
  onNotepadClick?: () => void;
  onTodoClick?: () => void;
}

export function QuickActions({
  onSettingsClick,
  onNotepadClick,
  onTodoClick,
}: QuickActionsProps) {
  const { profile } = useUserProfile();

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
    } else {
      document.exitFullscreen();
    }
  };

  return (
    <>
      {/* ── Bottom-left: Notepad & To-Do ── */}
      <motion.div
        className="fixed bottom-4 left-4 sm:bottom-[30px] sm:left-[30px] flex gap-2.5 sm:gap-3 items-center z-[100]"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.25, ease: [0.16, 1, 0.3, 1] }}
      >
        <motion.button
          type="button"
          onClick={onNotepadClick}
          className="prism-btn flex items-center justify-center w-12 h-12 text-slate-300 hover:text-[#00df81] transition-colors cursor-pointer"
          title="Notepad"
          aria-label="Open Notepad"
          whileHover={{ scale: 1.04, borderColor: '#00df81' }}
          whileTap={{ scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        >
          <FileEdit size={20} />
        </motion.button>
        
        <motion.button
          type="button"
          onClick={onTodoClick}
          className="prism-btn flex items-center justify-center w-12 h-12 text-slate-300 hover:text-[#00df81] transition-colors cursor-pointer"
          title="To-Do List"
          aria-label="Open To-Do List"
          whileHover={{ scale: 1.04, borderColor: '#00df81' }}
          whileTap={{ scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        >
          <CheckSquare2 size={20} />
        </motion.button>
      </motion.div>

      {/* ── Bottom-right: Profile | Fullscreen ── */}
      <motion.div
        className="fixed bottom-4 right-4 sm:bottom-[30px] sm:right-[30px] flex gap-2.5 sm:gap-3 items-center z-[100]"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.3, ease: [0.16, 1, 0.3, 1] }}
      >
        <ProfileDropdown
          data={{
            name: profile?.username || 'User',
            avatar: profile?.avatar || 'modern:zenith',
          }}
          onSettingsClick={onSettingsClick}
        />

        <motion.button
          type="button"
          onClick={toggleFullscreen}
          className="prism-btn flex items-center justify-center w-12 h-12 text-slate-300 hover:text-[#00df81] transition-colors cursor-pointer"
          title="Toggle Fullscreen"
          aria-label="Toggle Fullscreen"
          whileHover={{ scale: 1.04, borderColor: '#00df81' }}
          whileTap={{ scale: 0.95 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        >
          <Maximize2 size={18} />
        </motion.button>
      </motion.div>
    </>
  );
}
