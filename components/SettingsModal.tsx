/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import {
  Clock as ClockIcon,
  Palette,
  SlidersHorizontal,
  User,
  X,
  Upload,
  Check,
  RotateCcw,
  Plus,
} from 'lucide-react';
import { ClockStyle, clockStyleClasses } from './Clock';
import { ClockPreview } from './ClockPreview';
import { AvatarPicker } from './AvatarPicker';
import { AppleSwitch } from '@/components/unlumen-ui/apple-switch';
import ExposureSlider from '@/components/ui/smoothui/exposure-slider';
import { db } from '@/lib/db';
import {
  generateLanyardTexture,
  generateLanyardTextureAsync,
  generateLanyardBackTexture,
} from '@/lib/generateLanyardTexture';
import { BYOK_PROVIDERS, getAllStoredApiKeys } from '@/lib/byok-storage';
import { getTodoStats } from '@/lib/indexeddb/todo-db';

const Lanyard = dynamic(() => import('@/components/Lanyard'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[480px] w-full flex-col items-center justify-center gap-3 rounded-xl bg-[#070a0f]">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/15 border-t-[#00df81]" />
      <span className="text-xs text-slate-400">Loading 3D badge…</span>
    </div>
  ),
});

type SettingsSection = 'general' | 'clock' | 'appearance' | 'profile';
type BackgroundMediaType = 'image' | 'video';

interface BackgroundChoice {
  name: string;
  path: string;
  mediaType: BackgroundMediaType;
}

interface StoredBackgroundSetting {
  source: 'static' | 'custom';
  mediaType: BackgroundMediaType;
  path?: string;
  fileKey?: string;
  name?: string;
}

const BACKGROUND_SETTING_KEY = 'selected_background';
const CUSTOM_WALLPAPER_KEY = 'custom-wallpaper';

const PRESET_CLOCK_COLORS = [
  '#ffffff',
  '#00df81',
  '#38bdf8',
  '#fbbf24',
  '#f43f5e',
  '#cbd5e1',
];

const clockStyles: { name: string; value: ClockStyle }[] = [
  { name: 'Default', value: 'default' },
  { name: 'Minimal', value: 'minimal' },
  { name: 'Serif', value: 'serif' },
  { name: 'Handwritten', value: 'handwritten' },
  { name: 'Permanent Marker', value: 'minimal-light' },
  { name: 'Serif Condensed', value: 'serif-condensed' },
  { name: 'Bitcount Grid', value: 'bitcount' },
  { name: 'Corpta', value: 'corpta' },
  { name: 'Fenotype Wonder', value: 'fenotype' },
  { name: 'NCL Kemgor', value: 'nclkemgor' },
  { name: 'Westiva', value: 'westiva' },
  { name: 'Ammonite', value: 'ammonite' },
  { name: 'Crude', value: 'crude' },
  { name: 'Zombiess', value: 'zombiess' },
  { name: 'Xolonium', value: 'xolonium' },
  { name: 'Nemoy', value: 'nemoy' },
];

const backgrounds: BackgroundChoice[] = [
  { name: 'Default', path: '/bg.png', mediaType: 'image' },
  { name: 'Animated 1', path: '/images/bg-gifs/1.gif', mediaType: 'image' },
  { name: 'Animated 2', path: '/images/bg-gifs/2.gif', mediaType: 'image' },
  { name: 'Wallpaper 1', path: '/images/Wallpapers/1 (1).jpg', mediaType: 'image' },
  { name: 'Wallpaper 2', path: '/images/Wallpapers/1 (1).png', mediaType: 'image' },
  { name: 'Wallpaper 3', path: '/images/Wallpapers/1 (2).jpg', mediaType: 'image' },
  { name: 'Wallpaper 4', path: '/images/Wallpapers/1 (2).png', mediaType: 'image' },
  { name: 'Wallpaper 5', path: '/images/Wallpapers/1 (3).jpg', mediaType: 'image' },
  { name: 'Wallpaper 6', path: '/images/Wallpapers/1 (3).png', mediaType: 'image' },
  { name: 'Wallpaper 7', path: '/images/Wallpapers/1 (4).png', mediaType: 'image' },
];

const navItems: {
  id: SettingsSection;
  label: string;
  description: string;
  icon: typeof SlidersHorizontal;
}[] = [
  { id: 'general', label: 'General', description: 'Dashboard greeting and local storage', icon: SlidersHorizontal },
  { id: 'clock', label: 'Clock', description: 'Time format, color, and display typeface', icon: ClockIcon },
  { id: 'appearance', label: 'Appearance', description: 'Wallpaper source and surface opacity', icon: Palette },
  { id: 'profile', label: 'Profile', description: 'Workspace identity and 3D badge details', icon: User },
];

function getMediaTypeFromMime(mimeType: string): BackgroundMediaType {
  return mimeType.startsWith('video/') ? 'video' : 'image';
}

function getMediaTypeFromPath(path: string): BackgroundMediaType {
  return /\.(mp4|webm|ogg)$/i.test(path) ? 'video' : 'image';
}

function toSelectedBackground(value: string): StoredBackgroundSetting {
  if (value === 'custom') {
    return {
      source: 'custom',
      mediaType: 'image',
      fileKey: CUSTOM_WALLPAPER_KEY,
    };
  }

  return {
    source: 'static',
    mediaType: getMediaTypeFromPath(value),
    path: value,
  };
}

function getSelectionId(setting: StoredBackgroundSetting | null | undefined) {
  if (!setting) return '/bg.png';
  if (setting.source === 'custom') return 'custom';
  if (setting.path === '/images/BG.png' || setting.path === '/bg.png') return '/bg.png';
  return setting.path || '/bg.png';
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const [activeSection, setActiveSection] = useState<SettingsSection>('general');
  const [clockFormat, setClockFormat] = useState<'12' | '24'>('24');
  const [clockStyle, setClockStyle] = useState<ClockStyle>('default');
  const [clockColor, setClockColor] = useState('#ffffff');
  const [colorHistory, setColorHistory] = useState<string[]>([]);
  const [selectedBg, setSelectedBg] = useState('/bg.png');
  const [customPreviewUrl, setCustomPreviewUrl] = useState<string | null>(null);
  const [customMediaType, setCustomMediaType] = useState<BackgroundMediaType>('image');
  const [dynamicGreetings, setDynamicGreetings] = useState(true);
  const [showGreetings, setShowGreetings] = useState(true);
  const [wallpaperOpacity, setWallpaperOpacity] = useState(100);
  const [devtoolsOpacity, setDevtoolsOpacity] = useState(100);

  // Profile states
  const [username, setUsername] = useState('User');
  const [avatar, setAvatar] = useState('modern:cyber');
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [tempUsername, setTempUsername] = useState('');
  const [profileDates, setProfileDates] = useState<{ created: string; updated: string }>({
    created: '—',
    updated: '—',
  });
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [workspaceStats, setWorkspaceStats] = useState({
    bookmarks: 0,
    todosPending: 0,
    todosDone: 0,
    notes: 0,
    swarmChats: 0,
    byokConfigured: 0,
  });

  // Profile card extra fields
  const [cardHandle, setCardHandle] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem('profile_card_handle') || '' : ''
  );
  const [cardTitle, setCardTitle] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem('profile_card_title') || 'PrismSpace User' : 'PrismSpace User'
  );
  const [cardTagline, setCardTagline] = useState(() =>
    typeof window !== 'undefined' ? localStorage.getItem('profile_card_tagline') || 'You code it. Now orchestrate.' : 'You code it. Now orchestrate.'
  );
  const [cardAvatarUrl, setCardAvatarUrl] = useState('');
  const [cardTags, setCardTags] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('profile_card_tags');
        if (stored) return JSON.parse(stored);
      } catch {
        // ignore
      }
    }
    return ['AI/ML', 'Cybersecurity', 'Full-stack'];
  });
  const [newTagInput, setNewTagInput] = useState('');

  const handleAddTag = (tagToAdd: string) => {
    const trimmed = tagToAdd.trim().replace(/^#/, '');
    if (!trimmed) return;
    if (cardTags.some((t) => t.toLowerCase() === trimmed.toLowerCase())) return;
    if (cardTags.length >= 8) return;
    const updated = [...cardTags, trimmed];
    setCardTags(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('profile_card_tags', JSON.stringify(updated));
    }
    setNewTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const updated = cardTags.filter((t) => t !== tagToRemove);
    setCardTags(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('profile_card_tags', JSON.stringify(updated));
    }
  };

  const resolvedCardAvatar = cardAvatarUrl || avatar || 'modern:zenith';
  const resolvedCardHandle = cardHandle || username.toLowerCase().replace(/\s+/g, '');

  const lanyardFrontSync = useMemo(() => {
    if (activeSection !== 'profile' || typeof window === 'undefined') return '';
    return generateLanyardTexture({
      name: username,
      title: cardTitle,
      tagline: cardTagline,
      tags: cardTags,
      handle: resolvedCardHandle,
      avatar: resolvedCardAvatar,
    });
  }, [activeSection, username, cardTitle, cardTagline, cardTags, resolvedCardHandle, resolvedCardAvatar]);

  const [lanyardFrontAsync, setLanyardFrontAsync] = useState('');

  useEffect(() => {
    if (activeSection !== 'profile' || typeof window === 'undefined') return;
    let cancelled = false;
    generateLanyardTextureAsync({
      name: username,
      title: cardTitle,
      tagline: cardTagline,
      tags: cardTags,
      handle: resolvedCardHandle,
      avatar: resolvedCardAvatar,
    }).then((dataUrl) => {
      if (!cancelled && dataUrl) setLanyardFrontAsync(dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [activeSection, username, cardTitle, cardTagline, cardTags, resolvedCardHandle, resolvedCardAvatar]);

  const lanyardFrontImage = lanyardFrontAsync || lanyardFrontSync;

  const lanyardBackImage = useMemo(() => {
    if (activeSection !== 'profile' || typeof window === 'undefined') return '';
    return generateLanyardBackTexture(resolvedCardHandle);
  }, [activeSection, resolvedCardHandle]);

  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = 0;
    }
  }, [activeSection]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isEditingUsername) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, isEditingUsername]);

  useEffect(() => {
    return () => {
      if (customPreviewUrl) URL.revokeObjectURL(customPreviewUrl);
    };
  }, [customPreviewUrl]);

  useEffect(() => {
    const savedFormat = (localStorage.getItem('clockFormat') || '24') as '12' | '24';
    const savedStyle = (localStorage.getItem('clockStyle') || 'default') as ClockStyle;
    const savedColor = localStorage.getItem('clockColor') || '#ffffff';
    const savedHistory = JSON.parse(localStorage.getItem('colorHistory') || '[]');
    const savedDynamicGreetings = localStorage.getItem('dynamicGreetings') !== 'false';
    const savedShowGreetings = localStorage.getItem('showGreetings') !== 'false';

    setClockFormat(savedFormat);
    setClockStyle(savedStyle);
    setClockColor(savedColor);
    setColorHistory(savedHistory);
    setDynamicGreetings(savedDynamicGreetings);
    setShowGreetings(savedShowGreetings);

    const savedOpacity = localStorage.getItem('wallpaper_opacity');
    if (savedOpacity !== null) {
      setWallpaperOpacity(Math.max(0, Math.min(100, Number(savedOpacity))));
    }
    const savedDevtoolsOpacity = localStorage.getItem('devtools_opacity');
    if (savedDevtoolsOpacity !== null) {
      setDevtoolsOpacity(Math.max(10, Math.min(100, Number(savedDevtoolsOpacity))));
    }

    const loadProfile = async () => {
      try {
        const profile = await db.user_profile.get('current');
        if (profile) {
          setUsername(profile.username);
          setAvatar(profile.avatar === '👤' ? 'modern:cyber' : profile.avatar);
          setProfileDates({
            created: profile.createdAt ? new Date(profile.createdAt).toLocaleDateString() : '—',
            updated: profile.updatedAt ? new Date(profile.updatedAt).toLocaleDateString() : '—',
          });
        } else {
          const now = new Date();
          await db.user_profile.put({
            key: 'current',
            username: 'User',
            avatar: 'modern:cyber',
            createdAt: now,
            updatedAt: now,
          });
          setProfileDates({
            created: now.toLocaleDateString(),
            updated: now.toLocaleDateString(),
          });
        }
      } catch (err) {
        console.error('Failed to load profile:', err);
      }
    };

    const loadStats = async () => {
      try {
        const [bookmarks, todoStats, swarmChats] = await Promise.all([
          db.bookmarks.count(),
          getTodoStats(),
          db.agent_chat_sessions.count(),
        ]);
        const notesRaw = localStorage.getItem('notepadTabs');
        const notesCount = notesRaw ? (JSON.parse(notesRaw) as unknown[]).length : 1;
        const storedKeys = getAllStoredApiKeys();
        const byokConfigured = Object.keys(storedKeys).filter((k) => Boolean(storedKeys[k]?.trim())).length;

        setWorkspaceStats({
          bookmarks,
          todosPending: todoStats.pending,
          todosDone: todoStats.completed,
          notes: notesCount,
          swarmChats,
          byokConfigured,
        });
      } catch {
        // ignore stats errors
      }
    };

    loadProfile();
    loadStats();

    let isMounted = true;
    let previewUrl: string | null = null;

    const loadBackgroundSetting = async () => {
      try {
        const savedSetting = await db.settings.get(BACKGROUND_SETTING_KEY);
        const parsedSetting = savedSetting
          ? (JSON.parse(savedSetting.value) as StoredBackgroundSetting)
          : null;
        const legacyBg = localStorage.getItem('selectedBackground');
        const nextSetting = parsedSetting || toSelectedBackground(legacyBg || '/bg.png');

        if (!parsedSetting && legacyBg) {
          await db.settings.put({
            key: BACKGROUND_SETTING_KEY,
            value: JSON.stringify(nextSetting),
          });
        }

        if (nextSetting.source === 'custom') {
          const file = await db.files.get(nextSetting.fileKey || CUSTOM_WALLPAPER_KEY);
          if (file?.blob) {
            previewUrl = URL.createObjectURL(file.blob);
            if (isMounted) {
              setCustomPreviewUrl(previewUrl);
              setCustomMediaType(getMediaTypeFromMime(file.mimeType));
            }
          }
        }

        if (isMounted) {
          setSelectedBg(getSelectionId(nextSetting));
        }
      } catch (err) {
        console.error('Failed to load background setting:', err);
      }
    };

    loadBackgroundSetting();

    return () => {
      isMounted = false;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, []);

  const handleFormatChange = (format: '12' | '24') => {
    setClockFormat(format);
    localStorage.setItem('clockFormat', format);
    window.dispatchEvent(new CustomEvent('prism:clock-settings'));
  };

  const handleStyleChange = (style: ClockStyle) => {
    setClockStyle(style);
    localStorage.setItem('clockStyle', style);
    window.dispatchEvent(new CustomEvent('prism:clock-settings'));
  };

  const handleColorChange = (color: string) => {
    setClockColor(color);
    localStorage.setItem('clockColor', color);

    const newHistory = [color, ...colorHistory.filter((c) => c !== color)].slice(0, 8);
    setColorHistory(newHistory);
    localStorage.setItem('colorHistory', JSON.stringify(newHistory));

    window.dispatchEvent(new CustomEvent('prism:clock-settings'));
  };

  const clearColorHistory = () => {
    setColorHistory([]);
    localStorage.removeItem('colorHistory');
  };

  const handleWallpaperOpacityChange = (val: number) => {
    setWallpaperOpacity(val);
    localStorage.setItem('wallpaper_opacity', val.toString());
    window.dispatchEvent(new CustomEvent('prism:background-change'));
  };

  const handleDevtoolsOpacityChange = (val: number) => {
    setDevtoolsOpacity(val);
    localStorage.setItem('devtools_opacity', val.toString());
    window.dispatchEvent(new CustomEvent('prism:devtools-opacity-change'));
  };

  const handleBackgroundChange = async (bgPath: string) => {
    const background = backgrounds.find((item) => item.path === bgPath);
    const setting: StoredBackgroundSetting = background
      ? {
          source: 'static',
          mediaType: background.mediaType,
          path: background.path,
          name: background.name,
        }
      : toSelectedBackground(bgPath);

    setSelectedBg(getSelectionId(setting));
    localStorage.setItem('selectedBackground', bgPath);
    await db.settings.put({
      key: BACKGROUND_SETTING_KEY,
      value: JSON.stringify(setting),
    });
    window.dispatchEvent(new CustomEvent('prism:background-change'));
  };

  const handleCustomBackgroundSelect = async () => {
    const file = await db.files.get(CUSTOM_WALLPAPER_KEY);
    if (!file?.blob) return;

    const setting: StoredBackgroundSetting = {
      source: 'custom',
      mediaType: getMediaTypeFromMime(file.mimeType),
      fileKey: CUSTOM_WALLPAPER_KEY,
    };

    setSelectedBg('custom');
    localStorage.setItem('selectedBackground', 'custom');
    setCustomMediaType(setting.mediaType);
    await db.settings.put({
      key: BACKGROUND_SETTING_KEY,
      value: JSON.stringify(setting),
    });
    window.dispatchEvent(new CustomEvent('prism:background-change'));
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      setUploadError('Please upload an image, GIF, or video file.');
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setUploadError('File is too large. Please upload a file smaller than 50MB.');
      return;
    }

    try {
      await db.files.put({
        key: CUSTOM_WALLPAPER_KEY,
        blob: file,
        mimeType: file.type,
      });
      await db.settings.put({
        key: BACKGROUND_SETTING_KEY,
        value: JSON.stringify({
          source: 'custom',
          mediaType: getMediaTypeFromMime(file.type),
          fileKey: CUSTOM_WALLPAPER_KEY,
          name: file.name,
        } satisfies StoredBackgroundSetting),
      });

      localStorage.setItem('selectedBackground', 'custom');
      if (customPreviewUrl) URL.revokeObjectURL(customPreviewUrl);
      setCustomPreviewUrl(URL.createObjectURL(file));
      setCustomMediaType(getMediaTypeFromMime(file.type));
      setSelectedBg('custom');
      window.dispatchEvent(new CustomEvent('prism:background-change'));
    } catch (err) {
      console.error('Failed to save custom wallpaper:', err);
      setUploadError('Failed to save custom wallpaper.');
    }
  };

  const activeNav = navItems.find((n) => n.id === activeSection) || navItems[0];

  return (
    <motion.div
      data-translucent="true"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-2 backdrop-blur-md sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        data-motion-sensitive="true"
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{
          opacity: 0,
          scale: 0.96,
          y: 10,
          transition: { duration: 0.15, ease: [0.32, 0, 0.67, 0] },
        }}
        transition={{ type: 'spring', stiffness: 360, damping: 26, mass: 0.8 }}
        style={{ willChange: 'transform, opacity', backfaceVisibility: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(88vh,720px)] w-full max-w-[960px] flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0f17] text-slate-100 shadow-[0_32px_90px_rgba(0,0,0,0.75)] md:flex-row"
      >
        {/* ── Sidebar Navigation ── */}
        <aside className="flex w-full flex-shrink-0 flex-col border-b border-white/[0.07] bg-[#070a0f] px-3 py-3 md:w-[216px] md:border-b-0 md:border-r md:px-3.5 md:py-5">
          <div className="mb-2.5 flex items-center justify-between px-2 md:mb-6">
            <div className="flex items-center gap-2.5">
              <Image
                src="/Logo/new_logo_wide.png"
                alt="PrismSpace"
                width={116}
                height={28}
                priority
                className="h-[22px] w-auto object-contain"
              />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white md:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav
            aria-label="Settings sections"
            className="flex flex-row gap-1 overflow-x-auto pb-0.5 md:flex-col md:overflow-visible"
            style={{ scrollbarWidth: 'none' }}
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00df81] ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="settings-nav-active"
                      transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                      className="pointer-events-none absolute inset-0 rounded-lg bg-white/[0.07] ring-1 ring-inset ring-white/[0.08]"
                    />
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-1/2 hidden h-4 w-[2px] -translate-y-1/2 rounded-full bg-[#00df81] md:block"
                    />
                  )}
                  <Icon
                    className={`relative z-10 h-4 w-4 shrink-0 transition-colors ${
                      isActive ? 'text-[#00df81]' : 'text-slate-500'
                    }`}
                  />
                  <span className="relative z-10 whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* ── Main Settings Pane ── */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Persistent Section Header */}
          <header className="flex shrink-0 items-center justify-between border-b border-white/[0.07] px-5 py-4 md:px-7">
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-white">
                {activeNav.label}
              </h2>
              <p className="mt-0.5 truncate text-xs text-slate-400">
                {activeNav.description}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              title="Close settings (Esc)"
              aria-label="Close settings"
              className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03] text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white active:scale-95 cursor-pointer md:flex"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          {/* Scrollable Body */}
          <div
            ref={contentRef}
            className="custom-scrollbar flex-1 overflow-y-auto px-5 py-6 md:px-7"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeSection}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{
                  opacity: 0,
                  y: -6,
                  transition: { duration: 0.11, ease: [0.32, 0, 0.67, 0] },
                }}
                transition={{ type: 'spring', stiffness: 420, damping: 28, mass: 0.7 }}
                style={{ willChange: 'opacity, transform', backfaceVisibility: 'hidden' }}
              >
                {/* ═══════ GENERAL ═══════ */}
                {activeSection === 'general' && (
                  <div className="max-w-[640px] space-y-7">
                    {/* Greetings & Quotes Group */}
                    <section>
                      <h3 className="mb-2.5 text-xs font-medium text-slate-400">
                        Dashboard &amp; Greetings
                      </h3>
                      <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-white/[0.015]">
                        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                          <div>
                            <div className="text-[13px] font-medium text-slate-100">
                              Show greeting header
                            </div>
                            <div className="mt-0.5 text-xs text-slate-400">
                              Display the daily greeting block above the clock
                            </div>
                          </div>
                          <AppleSwitch
                            checked={showGreetings}
                            onCheckedChange={(checked) => {
                              setShowGreetings(checked);
                              localStorage.setItem('showGreetings', checked.toString());
                              window.dispatchEvent(new CustomEvent('prism:greeting-settings'));
                            }}
                            size="sm"
                            aria-label="Show greeting header"
                          />
                        </div>

                        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                          <div>
                            <div className="text-[13px] font-medium text-slate-100">
                              Daily wisdom quote
                            </div>
                            <div className="mt-0.5 text-xs text-slate-400">
                              Show rotating quotes in the top-right corner on desktop
                            </div>
                          </div>
                          <AppleSwitch
                            checked={dynamicGreetings}
                            onCheckedChange={(checked) => {
                              setDynamicGreetings(checked);
                              localStorage.setItem('dynamicGreetings', checked.toString());
                              window.dispatchEvent(new CustomEvent('prism:greeting-settings'));
                            }}
                            size="sm"
                            aria-label="Daily wisdom quote"
                          />
                        </div>
                      </div>
                    </section>

                    {/* Local Workspace Summary */}
                    <section>
                      <div className="mb-2.5 flex items-center justify-between">
                        <h3 className="text-xs font-medium text-slate-400">
                          Local Workspace Data
                        </h3>
                        <span className="text-[11px] text-slate-500">
                          Stored in IndexedDB &amp; browser storage
                        </span>
                      </div>
                      <div className="grid grid-cols-2 divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.015] sm:grid-cols-3 sm:divide-y-0">
                        {[
                          { label: 'Bookmarks', value: workspaceStats.bookmarks },
                          { label: 'Pending tasks', value: workspaceStats.todosPending },
                          { label: 'Completed tasks', value: workspaceStats.todosDone },
                          { label: 'Notepad tabs', value: workspaceStats.notes },
                          { label: 'Swarm chats', value: workspaceStats.swarmChats },
                          { label: 'API keys active', value: `${workspaceStats.byokConfigured}/${BYOK_PROVIDERS.length}` },
                        ].map((item, idx) => (
                          <div
                            key={item.label}
                            className={`px-4 py-3 ${
                              idx % 3 !== 2 ? 'sm:border-r sm:border-white/[0.06]' : ''
                            } ${idx < 3 ? 'sm:border-b sm:border-white/[0.06]' : ''}`}
                          >
                            <div className="text-[11px] text-slate-400">{item.label}</div>
                            <div
                              className="mt-0.5 text-base font-semibold text-white"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                              {item.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                )}

                {/* ═══════ CLOCK ═══════ */}
                {activeSection === 'clock' && (
                  <div className="max-w-[660px] space-y-7">
                    {/* Live Preview Strip */}
                    <div className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-[#070a0f] px-5 py-4">
                      <div>
                        <div className="text-xs font-medium text-slate-400">Live preview</div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {clockStyles.find((s) => s.value === clockStyle)?.name} · {clockFormat}-hour
                        </div>
                      </div>
                      <div
                        className={`text-4xl leading-none ${clockStyleClasses[clockStyle] || clockStyleClasses.default}`}
                        style={{ color: clockColor, fontVariantNumeric: 'tabular-nums' }}
                      >
                        {clockFormat === '12' ? '2:24' : '14:24'}
                      </div>
                    </div>

                    {/* Format & Color Group */}
                    <section>
                      <h3 className="mb-2.5 text-xs font-medium text-slate-400">
                        Format &amp; Color
                      </h3>
                      <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-white/[0.015]">
                        {/* Format Segmented Control */}
                        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
                          <div>
                            <div className="text-[13px] font-medium text-slate-100">Time format</div>
                            <div className="mt-0.5 text-xs text-slate-400">
                              Applies to dashboard clock
                            </div>
                          </div>
                          <div
                            role="radiogroup"
                            aria-label="Time format"
                            className="inline-flex rounded-lg border border-white/[0.08] bg-black/40 p-0.5"
                          >
                            {(['12', '24'] as const).map((fmt) => {
                              const selected = clockFormat === fmt;
                              return (
                                <button
                                  key={fmt}
                                  type="button"
                                  role="radio"
                                  aria-checked={selected}
                                  onClick={() => handleFormatChange(fmt)}
                                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                    selected
                                      ? 'bg-white/[0.12] text-white'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {fmt}-hour
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Color Picker Row */}
                        <div className="space-y-3 px-4 py-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <div className="text-[13px] font-medium text-slate-100">Clock color</div>
                              <div className="mt-0.5 text-xs text-slate-400">
                                Choose a preset or enter any hex color
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <div className="flex items-center gap-1.5">
                                {PRESET_CLOCK_COLORS.map((preset) => {
                                  const active = clockColor.toLowerCase() === preset.toLowerCase();
                                  return (
                                    <button
                                      key={preset}
                                      type="button"
                                      onClick={() => handleColorChange(preset)}
                                      aria-label={`Set clock color ${preset}`}
                                      className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                                        active
                                          ? 'border-white ring-2 ring-[#00df81]/60'
                                          : 'border-white/20'
                                      }`}
                                      style={{ backgroundColor: preset }}
                                    />
                                  );
                                })}
                              </div>

                              <div className="mx-1 h-5 w-px bg-white/[0.08]" />

                              <label className="relative flex h-7 w-7 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-white/15">
                                <input
                                  type="color"
                                  aria-label="Pick custom clock color"
                                  value={clockColor}
                                  onChange={(e) => handleColorChange(e.target.value)}
                                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                                />
                                <span
                                  className="h-full w-full"
                                  style={{ backgroundColor: clockColor }}
                                />
                              </label>

                              <input
                                type="text"
                                aria-label="Clock color hex code"
                                value={clockColor}
                                onChange={(e) => handleColorChange(e.target.value)}
                                maxLength={7}
                                placeholder="#ffffff"
                                className="w-[78px] rounded-md border border-white/[0.08] bg-black/40 px-2 py-1 font-mono text-xs text-slate-200 focus:border-[#00df81]/50 focus:outline-none"
                              />

                              <button
                                type="button"
                                onClick={() => handleColorChange('#ffffff')}
                                title="Reset to white"
                                aria-label="Reset clock color"
                                className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-white/[0.03] text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {colorHistory.length > 0 && (
                            <div className="flex items-center justify-between border-t border-white/[0.05] pt-2.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="mr-1 text-[11px] text-slate-500">Recent</span>
                                {colorHistory.map((color, i) => (
                                  <button
                                    key={`${color}-${i}`}
                                    type="button"
                                    onClick={() => handleColorChange(color)}
                                    title={color}
                                    aria-label={`Use recent color ${color}`}
                                    className="h-5 w-5 rounded border border-white/15 transition-transform hover:scale-110 cursor-pointer"
                                    style={{ backgroundColor: color }}
                                  />
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={clearColorHistory}
                                className="text-[11px] text-slate-500 transition-colors hover:text-slate-300 cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </section>

                    {/* Typography Grid */}
                    <section>
                      <h3 className="mb-2.5 text-xs font-medium text-slate-400">
                        Typeface
                      </h3>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {clockStyles.map((style) => {
                          const isSelected = clockStyle === style.value;
                          return (
                            <button
                              key={style.value}
                              type="button"
                              onClick={() => handleStyleChange(style.value)}
                              className={`group relative aspect-[16/10] overflow-hidden rounded-xl border text-left transition-all cursor-pointer ${
                                isSelected
                                  ? 'border-[#00df81] ring-1 ring-[#00df81]/40'
                                  : 'border-white/[0.08] hover:border-white/25'
                              }`}
                            >
                              <div className="pointer-events-none absolute inset-0">
                                <ClockPreview style={style.value} color={clockColor} />
                              </div>
                              {isSelected && (
                                <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#00df81] text-[#06190e]">
                                  <Check className="h-3 w-3 stroke-[3]" />
                                </span>
                              )}
                              <div
                                className={`absolute inset-x-0 bottom-0 px-2.5 py-1.5 text-[11px] font-medium backdrop-blur-sm ${
                                  isSelected
                                    ? 'bg-black/75 text-[#00df81]'
                                    : 'bg-black/60 text-slate-300'
                                }`}
                              >
                                {style.name}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  </div>
                )}

                {/* ═══════ APPEARANCE ═══════ */}
                {activeSection === 'appearance' && (
                  <div className="max-w-[660px] space-y-7">
                    {/* Wallpaper Selection */}
                    <section>
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-medium text-slate-400">
                          Wallpaper
                        </h3>
                        <label
                          htmlFor="wallpaperUpload"
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white"
                        >
                          <Upload className="h-3.5 w-3.5 text-slate-400" />
                          <span>Upload custom</span>
                          <input
                            type="file"
                            accept="image/*,image/gif,video/mp4,video/webm,video/ogg"
                            onChange={handleFileUpload}
                            className="hidden"
                            id="wallpaperUpload"
                          />
                        </label>
                      </div>

                      {uploadError && (
                        <p role="alert" className="mb-3 text-xs text-rose-400">
                          {uploadError}
                        </p>
                      )}

                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                        {customPreviewUrl && (
                          <button
                            type="button"
                            onClick={handleCustomBackgroundSelect}
                            title="Custom wallpaper"
                            className={`relative aspect-video overflow-hidden rounded-xl border transition-all cursor-pointer ${
                              selectedBg === 'custom'
                                ? 'border-[#00df81] ring-1 ring-[#00df81]/40'
                                : 'border-white/[0.08] hover:border-white/25'
                            }`}
                          >
                            {customMediaType === 'video' ? (
                              <video
                                src={customPreviewUrl}
                                autoPlay
                                muted
                                loop
                                playsInline
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Image
                                src={customPreviewUrl}
                                alt="Custom wallpaper"
                                width={160}
                                height={90}
                                unoptimized
                                className="h-full w-full object-cover"
                              />
                            )}
                            <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-medium text-[#00df81]">
                              Custom
                            </span>
                          </button>
                        )}
                        {backgrounds.map((bg) => {
                          const isSelected = selectedBg === bg.path;
                          return (
                            <button
                              key={bg.path}
                              type="button"
                              onClick={() => handleBackgroundChange(bg.path)}
                              title={bg.name}
                              className={`relative aspect-video overflow-hidden rounded-xl border transition-all cursor-pointer ${
                                isSelected
                                  ? 'border-[#00df81] ring-1 ring-[#00df81]/40'
                                  : 'border-white/[0.08] hover:border-white/25'
                              }`}
                            >
                              {bg.mediaType === 'video' ? (
                                <video
                                  src={bg.path}
                                  muted
                                  loop
                                  playsInline
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <Image
                                  src={bg.path}
                                  alt={bg.name}
                                  width={160}
                                  height={90}
                                  className="h-full w-full object-cover"
                                />
                              )}
                              {isSelected && (
                                <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#00df81] text-[#06190e]">
                                  <Check className="h-2.5 w-2.5 stroke-[3]" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </section>

                    {/* Opacity Controls */}
                    <section>
                      <h3 className="mb-2.5 text-xs font-medium text-slate-400">
                        Surface Opacity
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-xl border border-white/[0.07] bg-white/[0.015] p-4">
                          <div className="mb-3 flex items-center justify-between">
                            <div>
                              <div className="text-[13px] font-medium text-slate-100">
                                Wallpaper opacity
                              </div>
                              <div className="text-[11px] text-slate-400">
                                Dim background for higher contrast
                              </div>
                            </div>
                            <span
                              className="font-mono text-xs font-semibold text-slate-200"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                              {wallpaperOpacity}%
                            </span>
                          </div>
                          <div className="flex justify-center overflow-hidden">
                            <ExposureSlider
                              min={0}
                              max={100}
                              step={5}
                              value={wallpaperOpacity}
                              onChange={handleWallpaperOpacityChange}
                              accentColor="#00df81"
                              showIndicator={true}
                            />
                          </div>
                        </div>

                        <div className="rounded-xl border border-white/[0.07] bg-white/[0.015] p-4">
                          <div className="mb-3 flex items-center justify-between">
                            <div>
                              <div className="text-[13px] font-medium text-slate-100">
                                Panel opacity
                              </div>
                              <div className="text-[11px] text-slate-400">
                                DevTools &amp; drawer translucency
                              </div>
                            </div>
                            <span
                              className="font-mono text-xs font-semibold text-slate-200"
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                              {devtoolsOpacity}%
                            </span>
                          </div>
                          <div className="flex justify-center overflow-hidden">
                            <ExposureSlider
                              min={10}
                              max={100}
                              step={5}
                              value={devtoolsOpacity}
                              onChange={handleDevtoolsOpacityChange}
                              accentColor="#00df81"
                              showIndicator={true}
                            />
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>
                )}

                {/* ═══════ PROFILE ═══════ */}
                {activeSection === 'profile' && (
                  <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_320px]">
                    {/* Left Column: Form */}
                    <div className="space-y-6">
                      {/* Identity */}
                      <section>
                        <h3 className="mb-2.5 text-xs font-medium text-slate-400">
                          Identity
                        </h3>
                        <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-white/[0.015]">
                          {/* Avatar */}
                          <div className="flex items-center gap-4 px-4 py-4">
                            <AvatarPicker
                              currentAvatar={avatar}
                              onAvatarChange={async (newAvatar) => {
                                setAvatar(newAvatar);
                                setCardAvatarUrl('');
                                await db.user_profile.update('current', {
                                  avatar: newAvatar,
                                  updatedAt: new Date(),
                                });
                              }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-medium text-slate-100">
                                Profile avatar
                              </div>
                              <p className="mt-0.5 mb-2.5 text-xs text-slate-400">
                                Click the avatar to choose a preset or emoji, or upload a badge photo.
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <label
                                  htmlFor="profile-card-img-upload"
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08]"
                                >
                                  <Upload className="h-3.5 w-3.5 text-slate-400" />
                                  <span>Upload badge photo</span>
                                  <input
                                    id="profile-card-img-upload"
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => {
                                      const file = e.target.files?.[0];
                                      if (!file) return;
                                      const reader = new FileReader();
                                      reader.onload = (ev) => {
                                        setCardAvatarUrl(ev.target?.result as string);
                                      };
                                      reader.readAsDataURL(file);
                                    }}
                                  />
                                </label>
                                {cardAvatarUrl && (
                                  <button
                                    type="button"
                                    onClick={() => setCardAvatarUrl('')}
                                    className="text-xs text-slate-400 transition-colors hover:text-rose-400 cursor-pointer"
                                  >
                                    Remove photo
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Display Name */}
                          <div className="px-4 py-3.5">
                            <label className="mb-1.5 block text-xs font-medium text-slate-300">
                              Display name
                            </label>
                            <div className="flex items-center gap-2">
                              {isEditingUsername ? (
                                <>
                                  <input
                                    type="text"
                                    value={tempUsername}
                                    onChange={(e) => setTempUsername(e.target.value)}
                                    onKeyDown={async (e) => {
                                      if (e.key === 'Enter') {
                                        const trimmed = tempUsername.trim();
                                        if (trimmed) {
                                          setUsername(trimmed);
                                          await db.user_profile.update('current', {
                                            username: trimmed,
                                            updatedAt: new Date(),
                                          });
                                          setIsEditingUsername(false);
                                        }
                                      } else if (e.key === 'Escape') {
                                        setIsEditingUsername(false);
                                      }
                                    }}
                                    placeholder="Enter display name"
                                    autoFocus
                                    className="flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-[13px] text-white outline-none focus:border-[#00df81]"
                                  />
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const t = tempUsername.trim();
                                      if (t) {
                                        setUsername(t);
                                        await db.user_profile.update('current', {
                                          username: t,
                                          updatedAt: new Date(),
                                        });
                                        setIsEditingUsername(false);
                                      }
                                    }}
                                    className="rounded-lg bg-[#00df81] px-3 py-1.5 text-xs font-semibold text-[#06190e] transition-opacity hover:opacity-90 cursor-pointer"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setIsEditingUsername(false)}
                                    className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.08] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <>
                                  <div className="flex-1 rounded-lg border border-white/[0.07] bg-black/30 px-3 py-1.5 text-[13px] text-slate-100">
                                    {username}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTempUsername(username);
                                      setIsEditingUsername(true);
                                    }}
                                    className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </section>

                      {/* Badge Details */}
                      <section>
                        <h3 className="mb-2.5 text-xs font-medium text-slate-400">
                          Badge Details
                        </h3>
                        <div className="space-y-3.5 rounded-xl border border-white/[0.07] bg-white/[0.015] p-4">
                          <div>
                            <label htmlFor="sm-handle" className="mb-1.5 block text-xs font-medium text-slate-300">
                              Handle
                            </label>
                            <div className="flex items-center overflow-hidden rounded-lg border border-white/[0.09] bg-black/40 focus-within:border-[#00df81]">
                              <span className="border-r border-white/[0.07] px-2.5 py-1.5 font-mono text-xs text-slate-500">
                                @
                              </span>
                              <input
                                id="sm-handle"
                                type="text"
                                value={cardHandle}
                                placeholder={username.toLowerCase().replace(/\s+/g, '')}
                                onChange={(e) => {
                                  const next = e.target.value.replace(/\s+/g, '').toLowerCase();
                                  setCardHandle(next);
                                  localStorage.setItem('profile_card_handle', next);
                                }}
                                className="flex-1 bg-transparent px-3 py-1.5 text-[13px] text-white outline-none placeholder:text-slate-600"
                              />
                            </div>
                          </div>

                          <div>
                            <label htmlFor="sm-title" className="mb-1.5 block text-xs font-medium text-slate-300">
                              Role
                            </label>
                            <input
                              id="sm-title"
                              type="text"
                              value={cardTitle}
                              onChange={(e) => {
                                setCardTitle(e.target.value);
                                localStorage.setItem('profile_card_title', e.target.value);
                              }}
                              placeholder="e.g. Software Engineer"
                              className="w-full rounded-lg border border-white/[0.09] bg-black/40 px-3 py-1.5 text-[13px] text-white outline-none placeholder:text-slate-600 focus:border-[#00df81]"
                            />
                          </div>

                          <div>
                            <label htmlFor="sm-tagline" className="mb-1.5 block text-xs font-medium text-slate-300">
                              Tagline
                            </label>
                            <input
                              id="sm-tagline"
                              type="text"
                              value={cardTagline}
                              onChange={(e) => {
                                setCardTagline(e.target.value);
                                localStorage.setItem('profile_card_tagline', e.target.value);
                              }}
                              placeholder="e.g. You code it. Now orchestrate."
                              className="w-full rounded-lg border border-white/[0.09] bg-black/40 px-3 py-1.5 text-[13px] text-white outline-none placeholder:text-slate-600 focus:border-[#00df81]"
                            />
                          </div>
                        </div>
                      </section>

                      {/* Skills & Tags */}
                      <section>
                        <div className="mb-2.5 flex items-center justify-between">
                          <h3 className="text-xs font-medium text-slate-400">
                            Skills &amp; Tags
                          </h3>
                          <span className="font-mono text-[11px] text-slate-500">
                            {cardTags.length}/8
                          </span>
                        </div>
                        <div className="space-y-3 rounded-xl border border-white/[0.07] bg-white/[0.015] p-4">
                          <div className="flex flex-wrap gap-1.5">
                            {cardTags.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs text-slate-200"
                              >
                                <span className="text-[#00df81]">#</span>
                                {tag}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveTag(tag)}
                                  title={`Remove ${tag}`}
                                  aria-label={`Remove ${tag}`}
                                  className="ml-0.5 text-slate-400 transition-colors hover:text-rose-400 cursor-pointer"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                            {cardTags.length === 0 && (
                              <span className="text-xs text-slate-500">
                                No tags added yet.
                              </span>
                            )}
                          </div>

                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={newTagInput}
                              onChange={(e) => setNewTagInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddTag(newTagInput);
                                }
                              }}
                              placeholder="Add a skill (e.g. Rust, UI/UX)…"
                              maxLength={20}
                              className="flex-1 rounded-lg border border-white/[0.09] bg-black/40 px-3 py-1.5 text-xs text-white outline-none placeholder:text-slate-600 focus:border-[#00df81]"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddTag(newTagInput)}
                              disabled={!newTagInput.trim() || cardTags.length >= 8}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#00df81] px-3 py-1.5 text-xs font-semibold text-[#06190e] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              Add
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {['React', 'Next.js', 'TypeScript', 'AI/ML', 'Full-stack', 'Python', 'Cybersecurity', 'Rust', 'UI/UX', 'Cloud']
                              .filter((s) => !cardTags.some((t) => t.toLowerCase() === s.toLowerCase()))
                              .map((suggestion) => (
                                <button
                                  key={suggestion}
                                  type="button"
                                  onClick={() => handleAddTag(suggestion)}
                                  className="rounded-md border border-dashed border-white/15 px-2 py-0.5 text-[11px] text-slate-400 transition-colors hover:border-[#00df81]/50 hover:text-[#00df81] cursor-pointer"
                                >
                                  + {suggestion}
                                </button>
                              ))}
                          </div>
                        </div>
                      </section>

                      {/* Metadata */}
                      <section className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.015] px-4 py-3 text-xs text-slate-400">
                        <span>Created {profileDates.created}</span>
                        <span>Updated {profileDates.updated}</span>
                      </section>
                    </div>

                    {/* Right Column: Live 3D Lanyard Preview */}
                    <div className="flex flex-col lg:sticky lg:top-0">
                      <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                        <span>3D ID Badge</span>
                      </div>
                      <div className="relative h-[520px] w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[#070a0f]">
                        <Lanyard
                          frontImage={lanyardFrontImage}
                          backImage={lanyardBackImage}
                          transparent={true}
                          position={[0, -1.25, 15.5]}
                          cardScale={2.75}
                          lanyardWidth={1.3}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
