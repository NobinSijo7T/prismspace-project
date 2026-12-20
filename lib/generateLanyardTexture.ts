/**
 * Copyright 2026 Prism AI Labs.
 * SPDX-License-Identifier: Apache-2.0
 */
import { getModernIconSvgDataUri } from '@/components/ui/ModernUserIcon';

export interface LanyardCardData {
  name?: string;
  title?: string;
  tagline?: string;
  tags?: string[];
  handle?: string;
  avatar?: string;
}

const imageCache = new Map<string, HTMLImageElement>();

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || !src) return Promise.resolve(null);
  const cached = imageCache.get(src);
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function resolveAvatarSource(avatar?: string): { type: 'image' | 'emoji'; value: string } {
  const val = (avatar || '').trim();
  if (!val || val === '👤' || val === 'default' || val === 'user') {
    return { type: 'image', value: getModernIconSvgDataUri('zenith') };
  }
  if (val.startsWith('modern:')) {
    return { type: 'image', value: getModernIconSvgDataUri(val) };
  }
  if (val.startsWith('data:image/') || val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/')) {
    return { type: 'image', value: val };
  }
  return { type: 'emoji', value: val };
}

function drawCardShell(ctx: CanvasRenderingContext2D, w: number, h: number) {
  // Deep matte obsidian chassis
  const bgGrad = ctx.createLinearGradient(0, 0, w * 0.4, h);
  bgGrad.addColorStop(0, '#0d121a');
  bgGrad.addColorStop(0.45, '#080b11');
  bgGrad.addColorStop(1, '#040609');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural studio key light (top-left)
  const keyLight = ctx.createRadialGradient(180, 140, 10, 180, 140, 560);
  keyLight.addColorStop(0, 'rgba(0, 223, 129, 0.09)');
  keyLight.addColorStop(0.55, 'rgba(0, 223, 129, 0.025)');
  keyLight.addColorStop(1, 'transparent');
  ctx.fillStyle = keyLight;
  ctx.fillRect(0, 0, w, h);

  // Precision 32px hardware micro-grid
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.024)';
  ctx.lineWidth = 1;
  const step = 32;
  for (let x = step; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 28);
    ctx.lineTo(x, h - 28);
    ctx.stroke();
  }
  for (let y = step; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(28, y);
    ctx.lineTo(w - 28, y);
    ctx.stroke();
  }
  ctx.restore();

  // Inset perimeter bezel
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(28, 28, w - 56, h - 56, 28);
  ctx.stroke();

  // Corner fiducial L-brackets
  const m = 44;
  const arm = 18;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'square';
  const corners: [number, number, number, number][] = [
    [m, m, 1, 1],
    [w - m, m, -1, 1],
    [m, h - m, 1, -1],
    [w - m, h - m, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * arm);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWrappedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Ellipsize final line if truncated
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(last + '…').width > maxWidth && last.length > 1) {
      last = last.slice(0, -1);
    }
    const reconstructed = lines.join(' ');
    if (reconstructed.length < text.trim().length) {
      lines[maxLines - 1] = `${last.trimEnd()}…`;
    }
  }

  lines.forEach((line, idx) => {
    ctx.fillText(line, centerX, startY + idx * lineHeight);
  });
}

function renderFrontCanvas(
  data: LanyardCardData,
  loadedAvatarImg: HTMLImageElement | null
): string {
  if (typeof document === 'undefined') return '';
  const {
    name = 'User',
    title = 'PrismSpace User',
    tagline = 'You code it. Now orchestrate.',
    tags = ['AI/ML', 'Cybersecurity', 'Full-stack'],
    handle = 'user',
    avatar = 'modern:zenith',
  } = data;

  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const w = 800;
  const h = 1200;

  drawCardShell(ctx, w, h);

  // ── Zone 1: Top Registration Header (below lanyard clip clearance) ──
  ctx.save();
  ctx.fillStyle = '#00df81';
  ctx.fillRect(62, 86, 10, 10);

  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'left';
  ctx.fillText('P R I S M S P A C E', 84, 97);

  ctx.font = '500 16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  ctx.fillText('PASS // 01', w - 62, 97);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(56, 126);
  ctx.lineTo(w - 56, 126);
  ctx.stroke();
  ctx.restore();

  // ── Zone 2: Studio Avatar Medallion ──
  const avatarCenterX = w / 2;
  const avatarCenterY = 286;
  const outerRadius = 104;
  const innerRadius = 94;

  ctx.save();
  // Recessed well
  ctx.fillStyle = '#05070b';
  ctx.beginPath();
  ctx.arc(avatarCenterX, avatarCenterY, outerRadius, 0, Math.PI * 2);
  ctx.fill();

  // Outer fine bezel ring
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(avatarCenterX, avatarCenterY, outerRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Inner mint precision ring
  ctx.strokeStyle = 'rgba(0, 223, 129, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(avatarCenterX, avatarCenterY, innerRadius + 2, 0, Math.PI * 2);
  ctx.stroke();

  // Clipped avatar content
  ctx.beginPath();
  ctx.arc(avatarCenterX, avatarCenterY, innerRadius, 0, Math.PI * 2);
  ctx.clip();

  if (loadedAvatarImg && loadedAvatarImg.naturalWidth > 0) {
    const size = innerRadius * 2;
    const scale = Math.max(size / loadedAvatarImg.naturalWidth, size / loadedAvatarImg.naturalHeight);
    const dw = loadedAvatarImg.naturalWidth * scale;
    const dh = loadedAvatarImg.naturalHeight * scale;
    ctx.drawImage(
      loadedAvatarImg,
      avatarCenterX - dw / 2,
      avatarCenterY - dh / 2,
      dw,
      dh
    );
  } else {
    const resolved = resolveAvatarSource(avatar);
    ctx.fillStyle = '#0b1017';
    ctx.fillRect(
      avatarCenterX - innerRadius,
      avatarCenterY - innerRadius,
      innerRadius * 2,
      innerRadius * 2
    );
    if (resolved.type === 'emoji') {
      ctx.font = '92px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(resolved.value, avatarCenterX, avatarCenterY + 5);
    } else {
      // Crisp geometric prism placeholder while SVG decodes
      ctx.fillStyle = '#00df81';
      ctx.beginPath();
      ctx.moveTo(avatarCenterX, avatarCenterY - 46);
      ctx.lineTo(avatarCenterX + 42, avatarCenterY + 34);
      ctx.lineTo(avatarCenterX, avatarCenterY + 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(avatarCenterX, avatarCenterY - 46);
      ctx.lineTo(avatarCenterX - 42, avatarCenterY + 34);
      ctx.lineTo(avatarCenterX, avatarCenterY + 18);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();

  // ── Zone 3: Identity Block ──
  ctx.save();
  const displayName = (name || 'User').trim();
  let nameFontSize = 60;
  ctx.font = `800 ${nameFontSize}px "Space Grotesk", -apple-system, BlinkMacSystemFont, sans-serif`;
  while (ctx.measureText(displayName).width > w - 120 && nameFontSize > 34) {
    nameFontSize -= 2;
    ctx.font = `800 ${nameFontSize}px "Space Grotesk", -apple-system, BlinkMacSystemFont, sans-serif`;
  }
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(displayName, w / 2, 462);

  // Role
  const displayTitle = (title || 'PrismSpace User').trim();
  ctx.font = '600 24px "Space Grotesk", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#00df81';
  ctx.fillText(displayTitle, w / 2, 506);

  // Tagline (cleanly wrapped up to 2 lines)
  const displayTagline = (tagline || 'You code it. Now orchestrate.').trim();
  ctx.font = '400 22px "Space Grotesk", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#94a3b8';
  drawWrappedCenteredText(ctx, displayTagline, w / 2, 558, w - 140, 32, 2);
  ctx.restore();

  // ── Zone 4: Focus Tags ──
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(56, 650);
  ctx.lineTo(w - 56, 650);
  ctx.stroke();

  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.fillText('F O C U S', w / 2, 690);

  const activeTags = (tags && tags.length > 0 ? tags : ['AI/ML', 'Cybersecurity', 'Full-stack']).slice(0, 6);
  ctx.font = '500 18px "JetBrains Mono", monospace';

  // Lay out tags into centered rows
  const pillH = 44;
  const pillPadX = 20;
  const gapX = 12;
  const gapY = 14;
  const maxRowW = w - 120;

  const rows: { label: string; width: number }[][] = [[]];
  let rowW = 0;

  activeTags.forEach((tag) => {
    const label = tag.trim();
    if (!label) return;
    const pillW = Math.ceil(ctx.measureText(`# ${label}`).width + pillPadX * 2);
    if (rows[rows.length - 1].length > 0 && rowW + gapX + pillW > maxRowW) {
      rows.push([{ label, width: pillW }]);
      rowW = pillW;
    } else {
      if (rows[rows.length - 1].length > 0) rowW += gapX;
      rows[rows.length - 1].push({ label, width: pillW });
      rowW += pillW;
    }
  });

  rows.slice(0, 3).forEach((row, rIdx) => {
    const totalW = row.reduce((acc, item) => acc + item.width, 0) + Math.max(0, row.length - 1) * gapX;
    let curX = (w - totalW) / 2;
    const curY = 724 + rIdx * (pillH + gapY);

    row.forEach((item) => {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.beginPath();
      ctx.roundRect(curX, curY, item.width, pillH, 10);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = '#00df81';
      ctx.fillText('#', curX + pillPadX, curY + 28);
      const hashW = ctx.measureText('# ').width;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(item.label, curX + pillPadX + hashW, curY + 28);

      curX += item.width + gapX;
    });
  });
  ctx.restore();

  // ── Zone 5: Hardware Pass Footer ──
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(56, 984);
  ctx.lineTo(w - 56, 984);
  ctx.stroke();

  const cleanHandle = (handle || 'user').replace(/^@/, '');
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(`@${cleanHandle}`, 62, 1054);

  ctx.font = '500 14px "JetBrains Mono", monospace';
  ctx.fillStyle = '#64748b';
  ctx.fillText('VERIFIED WORKSPACE', 62, 1088);

  // Precision optical barcode motif on right
  const barWidths = [4, 2, 6, 3, 2, 5, 4, 2, 7, 3, 2, 4, 6, 2];
  const barGap = 4;
  const totalBarW = barWidths.reduce((a, b) => a + b, 0) + (barWidths.length - 1) * barGap;
  let bx = w - 62 - totalBarW;
  const by = 1024;
  const bh = 38;

  barWidths.forEach((bw, idx) => {
    ctx.fillStyle = idx === 8 ? '#00df81' : 'rgba(226, 232, 240, 0.72)';
    ctx.fillRect(bx, by, bw, bh);
    bx += bw + barGap;
  });

  // Active pip + label under barcode
  ctx.fillStyle = '#00df81';
  ctx.beginPath();
  ctx.arc(w - 134, 1083, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillStyle = '#00df81';
  ctx.textAlign = 'right';
  ctx.fillText('ACTIVE', w - 62, 1088);
  ctx.restore();

  return canvas.toDataURL('image/png');
}

export function generateLanyardTexture(data: LanyardCardData = {}): string {
  const resolved = resolveAvatarSource(data.avatar);
  const cached = resolved.type === 'image' ? imageCache.get(resolved.value) ?? null : null;
  return renderFrontCanvas(data, cached);
}

export async function generateLanyardTextureAsync(data: LanyardCardData = {}): Promise<string> {
  const resolved = resolveAvatarSource(data.avatar);
  const img = resolved.type === 'image' ? await loadImage(resolved.value) : null;
  return renderFrontCanvas(data, img);
}

export function generateLanyardBackTexture(handle: string = 'user'): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const w = 800;
  const h = 1200;

  drawCardShell(ctx, w, h);

  // Matte magnetic / NFC strip near top
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.fillRect(28, 168, w - 56, 86);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(28, 168);
  ctx.lineTo(w - 28, 168);
  ctx.moveTo(28, 254);
  ctx.lineTo(w - 28, 254);
  ctx.stroke();
  ctx.restore();

  // Centered geometric Prism mark
  const cx = w / 2;
  const cy = 540;
  ctx.save();
  ctx.fillStyle = 'rgba(226, 232, 240, 0.14)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 88);
  ctx.lineTo(cx - 82, cy + 68);
  ctx.lineTo(cx, cy + 34);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(0, 223, 129, 0.25)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 88);
  ctx.lineTo(cx + 82, cy + 68);
  ctx.lineTo(cx, cy + 34);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 82, cy + 68);
  ctx.lineTo(cx, cy - 88);
  ctx.lineTo(cx + 82, cy + 68);
  ctx.lineTo(cx, cy + 34);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = '#00df81';
  ctx.beginPath();
  ctx.arc(cx, cy - 88, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'center';
  ctx.fillText('P R I S M S P A C E', cx, cy + 132);

  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillStyle = '#64748b';
  ctx.fillText('DEVELOPER WORKSPACE OS', cx, cy + 166);
  ctx.restore();

  // Footer
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(56, 984);
  ctx.lineTo(w - 56, 984);
  ctx.stroke();

  const cleanHandle = (handle || 'user').replace(/^@/, '');
  ctx.font = '600 20px "JetBrains Mono", monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'left';
  ctx.fillText(`@${cleanHandle}`, 62, 1068);

  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  ctx.fillText('CREDENTIAL // BACK', w - 62, 1068);
  ctx.restore();

  return canvas.toDataURL('image/png');
}
