'use client';

export interface CoinMetaOverride {
  logoDataUrl?: string;
  description?: string;
}

const SAFE_HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/;
const SAFE_ADDR_KEY = /^0x[0-9a-f]{40}$/;
const ALLOWED_UPLOAD_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB cap prevents browser OOM DoS
const SAFE_DATA_IMG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeSvgLogo(bg1: string, bg2: string, accent: string, glyph: string): string {
  const c1 = SAFE_HEX_COLOR.test(bg1) ? bg1 : '#2A1D08';
  const c2 = SAFE_HEX_COLOR.test(bg2) ? bg2 : '#09090B';
  const ac = SAFE_HEX_COLOR.test(accent) ? accent : '#F5C400';
  const safeGlyph = xmlEscape((glyph || 'JC').replace(/[^A-Za-z0-9$Ø]/g, '').slice(0, 2) || 'JC');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <circle cx="60" cy="60" r="44" fill="none" stroke="${ac}" stroke-width="2.5" opacity="0.45"/>
    <text x="60" y="72" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-weight="700" font-size="38" fill="${ac}">${safeGlyph}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const LOGO_PRESETS: { id: string; label: string; dataUrl: string }[] = [
  { id: 'juice-gold', label: 'Juice Gold', dataUrl: makeSvgLogo('#2A1D08', '#09090B', '#F5C400', 'JC') },
  { id: 'bnb-prism', label: 'BNB Amber', dataUrl: makeSvgLogo('#322004', '#09090B', '#FFE14D', '4S') },
  { id: 'obsidian-gold', label: 'Obsidian Gold', dataUrl: makeSvgLogo('#18181B', '#050506', '#F0B90B', 'BN') },
  { id: 'emerald-zk', label: 'Emerald ZK', dataUrl: makeSvgLogo('#092820', '#060C0B', '#34D399', 'ZK') },
  { id: 'crimson-flame', label: 'Amber Flame', dataUrl: makeSvgLogo('#2E1409', '#0A0706', '#FB923C', '🔥') },
  { id: 'obsidian-x', label: 'Obsidian X', dataUrl: makeSvgLogo('#18181B', '#050507', '#FAFAFA', 'Ø') },
];

const PRESET_SET = new Set(LOGO_PRESETS.map((p) => p.dataUrl));

function isSafeLogoUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  return PRESET_SET.has(url) || SAFE_DATA_IMG.test(url);
}

export function defaultLogoForSymbol(symbol: string): string {
  const s = (symbol || 'JC').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'JC';
  return makeSvgLogo('#2A1D08', '#0D0818', '#F5B942', s);
}

const META_STORAGE_KEY = 'juice_onchain_coin_meta_v1';
const LEGACY_META_STORAGE_KEY = 'veilfour_onchain_coin_meta_v1';

export function loadCoinMetaMap(): Record<string, CoinMetaOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw =
      window.localStorage.getItem(META_STORAGE_KEY) ||
      window.localStorage.getItem(LEGACY_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, CoinMetaOverride> = Object.create(null);
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      const key = k.toLowerCase();
      if (!SAFE_ADDR_KEY.test(key) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const rec = v as Record<string, unknown>;
      clean[key] = {
        logoDataUrl: isSafeLogoUrl(rec.logoDataUrl) ? rec.logoDataUrl : undefined,
        description:
          typeof rec.description === 'string' ? rec.description.slice(0, 500) : undefined,
      };
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveCoinMeta(tokenAddress: string, meta: CoinMetaOverride): boolean {
  if (typeof window === 'undefined') return false;
  const key = tokenAddress.toLowerCase();
  if (!SAFE_ADDR_KEY.test(key)) return false;
  try {
    const existing = loadCoinMetaMap();
    existing[key] = {
      logoDataUrl: isSafeLogoUrl(meta.logoDataUrl) ? meta.logoDataUrl : undefined,
      description: meta.description ? meta.description.slice(0, 500) : undefined,
    };
    // Cap stored entries to avoid QuotaExceededError
    const entries = Object.entries(existing).slice(-40);
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    return true;
  } catch {
    return false;
  }
}

export function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!ALLOWED_UPLOAD_MIME.has(file.type)) {
      reject(new Error('Only PNG, JPEG, WEBP, or GIF images are allowed (SVG blocked for security).'));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error('Image exceeds 2 MB limit. Please upload a smaller logo.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid raster image file.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context unavailable to sanitize image.'));
          return;
        }
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        resolve(canvas.toDataURL('image/webp', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
