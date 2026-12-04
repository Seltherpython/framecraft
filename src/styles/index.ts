export interface StylePreset {
  id: string;
  name: string;
  tagline: string;
  palette: {
    bg: string;
    surface: string;
    ink: string;
    muted: string;
    accent: string;
    accentSoft: string;
  };
  typography: {
    display: string;
    body: string;
    mono: string;
  };
  cssVars: string;
  motionCss: string;
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'warm-porcelain-espresso',
    name: 'Warm Porcelain & Espresso',
    tagline: 'Unbleached porcelain canvas, deep espresso ink, dark-roast dock, burnt persimmon accent',
    palette: {
      bg: '#FAF7F2',
      surface: '#F3EFE6',
      ink: '#1F1C18',
      muted: '#5F574C',
      accent: '#D95D39',
      accentSoft: 'rgba(217, 93, 57, 0.13)'
    },
    typography: {
      display: "'Cabinet Grotesk', 'Inter', system-ui, sans-serif",
      body: "'Satoshi', 'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace"
    },
    cssVars: `--bg:#FAF7F2;--surface:#F3EFE6;--ink:#1F1C18;--muted:#5F574C;--accent:#D95D39;--accent-soft:rgba(217,93,57,0.13);--font-display:'Cabinet Grotesk','Inter',system-ui,sans-serif;--font-body:'Satoshi','Inter',system-ui,sans-serif;--font-mono:'JetBrains Mono',ui-monospace,monospace;`,
    motionCss: `@keyframes fc-rise{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:translateY(0)}}.fc-rise{animation:fc-rise .6s cubic-bezier(.16,1,.3,1) both}`
  },
  {
    id: 'editorial-dark',
    name: 'Editorial Dark',
    tagline: 'Warm charcoal, crisp mint accent, Swiss kinetic typography',
    palette: {
      bg: '#121314',
      surface: '#1b1d1f',
      ink: '#f4f5f6',
      muted: '#9ca3af',
      accent: '#34d399',
      accentSoft: 'rgba(52, 211, 153, 0.14)'
    },
    typography: {
      display: "'Inter', system-ui, -apple-system, sans-serif",
      body: "'Inter', system-ui, -apple-system, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace"
    },
    cssVars: `--bg:#121314;--surface:#1b1d1f;--ink:#f4f5f6;--muted:#9ca3af;--accent:#34d399;--accent-soft:rgba(52,211,153,0.14);--font-display:'Inter',system-ui,sans-serif;--font-body:'Inter',system-ui,sans-serif;--font-mono:'JetBrains Mono',monospace;`,
    motionCss: `@keyframes fc-rise{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:translateY(0)}}.fc-rise{animation:fc-rise .65s cubic-bezier(.16,1,.3,1) both}`
  },
  {
    id: 'paper-ink',
    name: 'Paper & Ink',
    tagline: 'Warm archival paper, deep ink, vermilion highlight',
    palette: {
      bg: '#f6f3ec',
      surface: '#ffffff',
      ink: '#171717',
      muted: '#57534e',
      accent: '#e14d2a',
      accentSoft: 'rgba(225, 77, 42, 0.12)'
    },
    typography: {
      display: "'Georgia', 'Times New Roman', serif",
      body: "'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace"
    },
    cssVars: `--bg:#f6f3ec;--surface:#ffffff;--ink:#171717;--muted:#57534e;--accent:#e14d2a;--accent-soft:rgba(225,77,42,0.12);--font-display:Georgia,serif;--font-body:'Inter',system-ui,sans-serif;--font-mono:ui-monospace,monospace;`,
    motionCss: `@keyframes fc-rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:translateY(0)}}.fc-rise{animation:fc-rise .7s cubic-bezier(.22,1,.36,1) both}`
  },
  {
    id: 'product-crisp',
    name: 'Product Crisp',
    tagline: 'Clean slate backdrop, cobalt highlight, sharp UI callouts',
    palette: {
      bg: '#0b0f19',
      surface: '#131a2a',
      ink: '#f8fafc',
      muted: '#94a3b8',
      accent: '#38bdf8',
      accentSoft: 'rgba(56, 189, 248, 0.15)'
    },
    typography: {
      display: "'Inter', system-ui, sans-serif",
      body: "'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace"
    },
    cssVars: `--bg:#0b0f19;--surface:#131a2a;--ink:#f8fafc;--muted:#94a3b8;--accent:#38bdf8;--accent-soft:rgba(56,189,248,0.15);--font-display:'Inter',system-ui,sans-serif;--font-body:'Inter',system-ui,sans-serif;--font-mono:ui-monospace,monospace;`,
    motionCss: `@keyframes fc-rise{from{opacity:0;transform:translateY(24px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}.fc-rise{animation:fc-rise .55s cubic-bezier(.16,1,.3,1) both}`
  },
  {
    id: 'kinetic-amber',
    name: 'Kinetic Amber',
    tagline: 'High-contrast obsidian and warm amber for bold explainers',
    palette: {
      bg: '#101010',
      surface: '#1c1917',
      ink: '#fafaf9',
      muted: '#a8a29e',
      accent: '#f59e0b',
      accentSoft: 'rgba(245, 158, 11, 0.16)'
    },
    typography: {
      display: "'Inter', system-ui, sans-serif",
      body: "'Inter', system-ui, sans-serif",
      mono: "'JetBrains Mono', ui-monospace, monospace"
    },
    cssVars: `--bg:#101010;--surface:#1c1917;--ink:#fafaf9;--muted:#a8a29e;--accent:#f59e0b;--accent-soft:rgba(245,158,11,0.16);--font-display:'Inter',system-ui,sans-serif;--font-body:'Inter',system-ui,sans-serif;--font-mono:ui-monospace,monospace;`,
    motionCss: `@keyframes fc-rise{from{opacity:0;transform:translateY(32px)}to{opacity:1;transform:translateY(0)}}.fc-rise{animation:fc-rise .5s cubic-bezier(.22,1,.36,1) both}`
  }
];

export function getStylePreset(id: string): StylePreset {
  return STYLE_PRESETS.find((s) => s.id === id) ?? STYLE_PRESETS[0];
}
