'use client';

export interface CoinMetaOverride {
  logoDataUrl?: string;
  description?: string;
}

function makeSvgLogo(bg1: string, bg2: string, accent: string, glyph: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="28" fill="url(#g)"/>
    <circle cx="60" cy="60" r="44" fill="none" stroke="${accent}" stroke-width="2.5" opacity="0.45"/>
    <text x="60" y="72" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-weight="700" font-size="38" fill="${accent}">${glyph}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const LOGO_PRESETS: { id: string; label: string; dataUrl: string }[] = [
  { id: 'violet-prism', label: 'Violet Prism', dataUrl: makeSvgLogo('#1E1038', '#090714', '#A78BFA', 'V4') },
  { id: 'gold-vault', label: 'Gold Vault', dataUrl: makeSvgLogo('#2A1D08', '#0B0907', '#F5B942', '4S') },
  { id: 'cyber-dragon', label: 'Cyber Dragon', dataUrl: makeSvgLogo('#2E0F24', '#0A0710', '#F472B6', 'DR') },
  { id: 'emerald-zk', label: 'Emerald ZK', dataUrl: makeSvgLogo('#092820', '#060C0B', '#34D399', 'ZK') },
  { id: 'cyan-nym', label: 'Cyan Mix', dataUrl: makeSvgLogo('#092230', '#060B10', '#22D3EE', 'NM') },
  { id: 'obsidian-x', label: 'Obsidian X', dataUrl: makeSvgLogo('#18181B', '#050507', '#FAFAFA', 'Ø') },
];

export function defaultLogoForSymbol(symbol: string): string {
  const s = (symbol || 'V4').slice(0, 2).toUpperCase();
  return makeSvgLogo('#1E1038', '#090714', '#A78BFA', s);
}

const META_STORAGE_KEY = 'veilfour_onchain_coin_meta_v1';

export function loadCoinMetaMap(): Record<string, CoinMetaOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(META_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, CoinMetaOverride>) : {};
  } catch {
    return {};
  }
}

export function saveCoinMeta(tokenAddress: string, meta: CoinMetaOverride) {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadCoinMetaMap();
    existing[tokenAddress.toLowerCase()] = meta;
    window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    // ignore quota error
  }
}

export function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        resolve(canvas.toDataURL('image/png', 0.9));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
