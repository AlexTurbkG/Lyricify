'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';

// Picks an accent colour from an album cover so the UI can take on its mood
// (the way Spotify tints a page from the artwork).

export interface AlbumTheme {
  accent: string; // #rrggbb
  rgb: string; // "r g b"  (for rgb(var(--accent-rgb) / 0.2) style usage)
}

export const DEFAULT_THEME: AlbumTheme = { accent: '#1DB954', rgb: '29 185 84' };

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const hue = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue(p, q, h + 1 / 3), hue(p, q, h), hue(p, q, h - 1 / 3)].map((v) => Math.round(v * 255)) as [number, number, number];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const hex = (n: number) => n.toString(16).padStart(2, '0');

// Pure: takes RGBA pixel data (as from canvas getImageData), returns a theme.
export function pickAccent(data: ArrayLike<number>): AlbumTheme {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 125) continue; // transparent
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bucket = buckets.get(key);
    if (bucket) { bucket.n++; bucket.r += r; bucket.g += g; bucket.b += b; }
    else buckets.set(key, { n: 1, r, g, b });
  }

  let best: [number, number, number] | null = null;
  let bestScore = -1;
  let common: [number, number, number] | null = null;
  let commonN = 0;

  for (const bk of buckets.values()) {
    const r = bk.r / bk.n, g = bk.g / bk.n, b = bk.b / bk.n;
    const [, s, l] = rgbToHsl(r, g, b);
    if (bk.n > commonN) { commonN = bk.n; common = [r, g, b]; }
    if (l < 0.15 || l > 0.9) continue; // ignore near-black / near-white backdrops
    const score = bk.n * (0.2 + s); // frequent AND colourful wins
    if (score > bestScore) { bestScore = score; best = [r, g, b]; }
  }

  const chosen = best ?? common;
  if (!chosen) return DEFAULT_THEME;
  const [h, s, l] = rgbToHsl(...chosen);
  if (!best && (l < 0.15 || l > 0.9)) return DEFAULT_THEME; // all-black / all-white cover

  // Make it readable on the dark UI: keep hue, force a lively saturation and
  // a mid-high lightness.
  const [r, g, b] = hslToRgb(h, s < 0.08 ? s : Math.max(s, 0.45), clamp(l, 0.5, 0.66));
  return { accent: `#${hex(r)}${hex(g)}${hex(b)}`, rgb: `${r} ${g} ${b}` };
}

const cache = new Map<string, AlbumTheme>();

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('cover failed to load'));
    img.src = src;
  });
}

// Goes through /api/cover (same-origin proxy) so the canvas is never "tainted"
// by cross-origin pixels, whatever CORS headers the image CDN sends.
export async function extractTheme(coverUrl: string): Promise<AlbumTheme> {
  const hit = cache.get(coverUrl);
  if (hit) return hit;
  try {
    const img = await loadImage(`/api/cover?url=${encodeURIComponent(coverUrl)}`);
    const size = 40;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return DEFAULT_THEME;
    ctx.drawImage(img, 0, 0, size, size);
    const theme = pickAccent(ctx.getImageData(0, 0, size, size).data);
    cache.set(coverUrl, theme);
    return theme;
  } catch {
    return DEFAULT_THEME;
  }
}

// Keeps the previous theme while the next cover is still loading, so the page
// doesn't flash back to green between rounds.
export function useAlbumTheme(coverUrl?: string | null): AlbumTheme {
  const [theme, setTheme] = useState<AlbumTheme>(DEFAULT_THEME);
  useEffect(() => {
    if (!coverUrl) return;
    let cancelled = false;
    extractTheme(coverUrl).then((t) => {
      if (!cancelled) setTheme(t);
    });
    return () => { cancelled = true; };
  }, [coverUrl]);
  return theme;
}

export function themeStyle(theme: AlbumTheme): CSSProperties {
  return { '--accent': theme.accent, '--accent-rgb': theme.rgb } as CSSProperties;
}
