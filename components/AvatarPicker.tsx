/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import { ModernUserIcon, ModernIconVariant } from './ui/ModernUserIcon';

interface AvatarPickerProps {
  currentAvatar: string;
  onAvatarChange: (avatar: string) => void;
}

export const MODERN_AVATARS: { id: string; name: string; variant: ModernIconVariant }[] = [
  { id: 'modern:zenith', name: 'Apex', variant: 'zenith' },
  { id: 'modern:prism', name: 'Refract', variant: 'prism' },
  { id: 'modern:mono', name: 'Eclipse', variant: 'mono' },
  { id: 'modern:minimal', name: 'Pearl', variant: 'minimal' },
  { id: 'modern:matrix', name: 'Hexgrid', variant: 'matrix' },
  { id: 'modern:phantom', name: 'Horizon', variant: 'phantom' },
  { id: 'modern:cyber', name: 'Aperture', variant: 'cyber' },
  { id: 'modern:aurora', name: 'Solstice', variant: 'aurora' },
];

const EMOJI_AVATARS = [
  '😀', '😎', '🤓', '😜', '🤩', '😇', '🥳', '🤗',
  '🚀', '⭐', '🔥', '💎', '🎨', '🎭', '🎮', '🎯',
  '🦄', '🦊', '🐱', '🐶', '🐼', '🐧', '🦁', '🐯',
  '👾', '🤖', '👽', '🌈', '⚡', '💫', '✨', '🌟',
];

export function AvatarPicker({ currentAvatar, onAvatarChange }: AvatarPickerProps) {
  const [showPicker, setShowPicker] = useState(false);
  const isImage = currentAvatar?.startsWith('data:image/') || currentAvatar?.startsWith('/') || currentAvatar?.startsWith('http');
  const isModern = !currentAvatar || currentAvatar === '👤' || currentAvatar === 'default' || currentAvatar === 'user' || currentAvatar.startsWith('modern:');
  const modernVariant = currentAvatar?.startsWith('modern:') ? currentAvatar.replace('modern:', '') : 'zenith';
  const isEmoji = !isImage && !isModern && (currentAvatar?.length <= 4);

  const [tab, setTab] = useState<'modern' | 'emoji' | 'upload'>(isModern ? 'modern' : isImage ? 'upload' : 'emoji');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!showPicker) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setShowPicker(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showPicker]);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setUploadError(null);
      if (!file.type.startsWith('image/')) {
        setUploadError('Please upload a PNG, JPG, or GIF image file.');
        return;
      }

      if (file.size > 5 * 1024 * 1024) {
        setUploadError('File is too large. Upload an image smaller than 5MB.');
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        onAvatarChange(result);
        setShowPicker(false);
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="relative">
      {/* Avatar Display */}
      <button
        type="button"
        onClick={() => setShowPicker(!showPicker)}
        aria-label="Change avatar"
        aria-expanded={showPicker}
        className="relative w-24 h-24 rounded-full overflow-hidden border-2 border-white/20 hover:border-[#00df81]/60 transition-[border-color,transform] duration-150 ease-out active:scale-[0.97] group shadow-lg cursor-pointer"
      >
        {isImage ? (
          <Image
            src={currentAvatar}
            alt="Avatar"
            width={96}
            height={96}
            unoptimized
            className="w-full h-full object-cover"
          />
        ) : isModern ? (
          <div className="w-full h-full flex items-center justify-center bg-[#090d16]">
            <ModernUserIcon variant={modernVariant} className="w-full h-full" />
          </div>
        ) : isEmoji ? (
          <div className="w-full h-full flex items-center justify-center text-5xl bg-[#00df81]/10 border border-[#00df81]/25">
            {currentAvatar}
          </div>
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-[#090d16]">
            <ModernUserIcon variant="zenith" className="w-full h-full" />
          </div>
        )}

        {/* Edit Overlay */}
        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-[2px]">
          <span className="text-xs font-semibold text-[#00df81] tracking-wide uppercase">Edit</span>
        </div>
      </button>

      {/* Picker Modal */}
      <AnimatePresence>
        {showPicker && (
          <motion.div
            key="avatar-picker-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-40"
            onClick={() => setShowPicker(false)}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showPicker && (
          <motion.div
            key="avatar-picker-popover"
            data-translucent="true"
            initial={{ opacity: 0, scale: 0.94, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{
              opacity: 0,
              scale: 0.95,
              y: -4,
              transition: { duration: 0.12, ease: [0.32, 0, 0.67, 0] },
            }}
            transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.7 }}
            style={{ transformOrigin: 'top left', willChange: 'transform, opacity' }}
            className="absolute left-0 top-28 z-50 w-[min(22rem,calc(100vw-3rem))] bg-[#090c12] border border-white/10 rounded-xl shadow-2xl p-4 backdrop-blur-xl"
          >
            {/* Tabs */}
            <div className="mb-3.5 flex gap-1 rounded-lg border border-white/[0.06] bg-black/40 p-1">
              <button
                type="button"
                onClick={() => setTab('modern')}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  tab === 'modern'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Avatars
              </button>
              <button
                type="button"
                onClick={() => setTab('emoji')}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  tab === 'emoji'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Emoji
              </button>
              <button
                type="button"
                onClick={() => setTab('upload')}
                className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  tab === 'upload'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Upload
              </button>
            </div>

            {/* Modern Avatars Grid */}
            {tab === 'modern' && (
              <div className="grid grid-cols-4 gap-2">
                {MODERN_AVATARS.map((item) => {
                  const isSelected = isModern && modernVariant === item.variant;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onAvatarChange(item.id);
                        setShowPicker(false);
                      }}
                      className={`group flex flex-col items-center gap-1.5 rounded-xl border p-2 text-center transition-[background-color,border-color,transform] duration-150 active:scale-[0.96] cursor-pointer ${
                        isSelected
                          ? 'border-[#00df81]/60 bg-[#00df81]/10'
                          : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.06]'
                      }`}
                    >
                      <div className={`h-11 w-11 overflow-hidden rounded-full ring-1 transition-transform duration-150 group-hover:scale-105 ${
                        isSelected ? 'ring-[#00df81]/70' : 'ring-white/10'
                      }`}>
                        <ModernUserIcon variant={item.variant} className="h-full w-full" />
                      </div>
                      <span className={`text-[11px] font-medium leading-tight ${
                        isSelected ? 'text-[#00df81]' : 'text-slate-300'
                      }`}>
                        {item.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Emoji Grid */}
            {tab === 'emoji' && (
              <div className="grid grid-cols-8 gap-2 max-h-64 overflow-y-auto">
                {EMOJI_AVATARS.map((emoji, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      onAvatarChange(emoji);
                      setShowPicker(false);
                    }}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center text-xl transition-all hover:bg-white/10 ${
                      currentAvatar === emoji ? 'bg-[#00df81]/25 ring-2 ring-[#00df81]' : 'bg-[#0f141b]'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {/* Upload Tab */}
            {tab === 'upload' && (
              <div className="space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full px-4 py-3 bg-[#00df81] hover:bg-[#00f590] text-[#06190e] font-semibold rounded-lg transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#00df81]/20 cursor-pointer"
                >
                  <span>Choose Image</span>
                </button>
                {uploadError && (
                  <p role="alert" className="text-xs font-mono text-rose-400 text-center">
                    {uploadError}
                  </p>
                )}
                <p className="text-xs text-slate-400 text-center">
                  Max 5MB • PNG, JPG, GIF
                </p>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
