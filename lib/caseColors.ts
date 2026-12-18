export interface CaseColorDef {
  accent: string;     // saturated rail / icon color
  bg: string;         // surface tint
  glow: string;       // soft ambient glow
  border: string;     // card border tint
  text: string;       // readable type-label color
  highlight: string;  // top inset shine
  shadow: string;     // ambient drop shadow tint
}

// ─── Premium 5-color glass palette (Apple-style) ──────────────────────────────
// Each color uses saturated accent + layered glass tint + ambient glow so the
// cards read like frosted acrylic rather than flat rectangles. Alphas tuned for
// dark backgrounds; light-mode override in globals.css re-tints if needed.

const PINK: CaseColorDef = {
  accent:    '#F472B6',
  bg:        'rgba(244, 114, 182, 0.055)',
  glow:      'rgba(244, 114, 182, 0.14)',
  border:    'rgba(244, 114, 182, 0.24)',
  text:      '#F9A8D4',
  highlight: 'rgba(251, 207, 232, 0.16)',
  shadow:    'rgba(244, 114, 182, 0.18)',
};

const BLUE: CaseColorDef = {
  accent:    '#60A5FA',
  bg:        'rgba(96, 165, 250, 0.055)',
  glow:      'rgba(96, 165, 250, 0.14)',
  border:    'rgba(96, 165, 250, 0.24)',
  text:      '#93C5FD',
  highlight: 'rgba(191, 219, 254, 0.16)',
  shadow:    'rgba(59, 130, 246, 0.18)',
};

const GREEN: CaseColorDef = {
  accent:    '#34D399',
  bg:        'rgba(52, 211, 153, 0.055)',
  glow:      'rgba(52, 211, 153, 0.14)',
  border:    'rgba(52, 211, 153, 0.24)',
  text:      '#6EE7B7',
  highlight: 'rgba(167, 243, 208, 0.16)',
  shadow:    'rgba(16, 185, 129, 0.18)',
};

const YELLOW: CaseColorDef = {
  accent:    '#FBBF24',
  bg:        'rgba(251, 191, 36, 0.06)',
  glow:      'rgba(251, 191, 36, 0.16)',
  border:    'rgba(251, 191, 36, 0.26)',
  text:      '#FCD34D',
  highlight: 'rgba(254, 240, 138, 0.18)',
  shadow:    'rgba(245, 158, 11, 0.20)',
};

const WHITE: CaseColorDef = {
  accent:    '#F3F4F6',
  bg:        'rgba(255, 255, 255, 0.05)',
  glow:      'rgba(255, 255, 255, 0.12)',
  border:    'rgba(255, 255, 255, 0.22)',
  text:      '#F9FAFB',
  highlight: 'rgba(255, 255, 255, 0.20)',
  shadow:    'rgba(255, 255, 255, 0.10)',
};

// ─── Secondary accents for unmentioned types ─────────────────────────────────
// Kept unique so they read distinctly but tuned to match the new glass system.

const VIOLET: CaseColorDef = {
  accent:    '#A78BFA',
  bg:        'rgba(167, 139, 250, 0.055)',
  glow:      'rgba(167, 139, 250, 0.14)',
  border:    'rgba(167, 139, 250, 0.24)',
  text:      '#C4B5FD',
  highlight: 'rgba(221, 214, 254, 0.16)',
  shadow:    'rgba(139, 92, 246, 0.18)',
};

const TEAL: CaseColorDef = {
  accent:    '#2DD4BF',
  bg:        'rgba(45, 212, 191, 0.055)',
  glow:      'rgba(45, 212, 191, 0.14)',
  border:    'rgba(45, 212, 191, 0.24)',
  text:      '#5EEAD4',
  highlight: 'rgba(153, 246, 228, 0.16)',
  shadow:    'rgba(20, 184, 166, 0.18)',
};

const ROSE: CaseColorDef = {
  accent:    '#FB7185',
  bg:        'rgba(251, 113, 133, 0.055)',
  glow:      'rgba(251, 113, 133, 0.14)',
  border:    'rgba(251, 113, 133, 0.24)',
  text:      '#FDA4AF',
  highlight: 'rgba(254, 205, 211, 0.16)',
  shadow:    'rgba(244, 63, 94, 0.18)',
};

// ─── Type → Color assignment ─────────────────────────────────────────────────

export const CASE_TYPE_COLORS: Record<string, CaseColorDef> = {
  // Pink — stage lights
  'Pinspot':    PINK,
  'Dacore':     PINK,

  // Yellow — premium moving heads / pixel fixtures
  'Pixel Brick': YELLOW,
  'AX2':         YELLOW,
  'AX5':         YELLOW,

  // White — LED
  'LED':         WHITE,
  'LED Strips':  WHITE,

  // Green — carts
  'Carts':       GREEN,
  'Cart':        GREEN, // singular alias

  // Blue — tools, rigging, brackets, accessories, mounting
  'Tools':               BLUE,
  'AX5 ETC':             BLUE,
  'AX5 Etc':             BLUE,
  'AX5 etc':             BLUE,
  'Poles':               BLUE,
  'Pole':                BLUE, // singular alias
  'Rigging Kit':         BLUE,
  'Rigging Kit A':       BLUE,
  'Rigging Kit B':       BLUE,
  'Pulley':              BLUE,
  'Pulley A':            BLUE,
  'Circle Brackets':     BLUE,
  'Circle brackets':     BLUE,
  'Clamp Brackets Tree': BLUE,
  'Clamp brackets tree': BLUE,
  'Air Wall Track':      BLUE,

  // Unmentioned but needed — keep distinct, styled to match the system
  'Dual Beam':   TEAL,
  'Gobo':        VIOLET,
  'Super Spot':  ROSE,
  'Pixel Tube':  YELLOW,
  'Plutos':      YELLOW,
  'Chandelier':  YELLOW,
  'Dome Lights': TEAL,
  'Haze':        VIOLET,
  'Charging':    ROSE,
  'First Aid':   ROSE,
  'Tabletop':    GREEN,
};

export const DEFAULT_CASE_COLOR: CaseColorDef = {
  accent:    'rgba(255,255,255,0.55)',
  bg:        'rgba(255,255,255,0.04)',
  glow:      'rgba(255,255,255,0.08)',
  border:    'rgba(255,255,255,0.14)',
  text:      'rgba(255,255,255,0.72)',
  highlight: 'rgba(255,255,255,0.10)',
  shadow:    'rgba(255,255,255,0.06)',
};

export function getCaseColor(type: string, customColor?: string): CaseColorDef {
  if (customColor) {
    return {
      accent:    customColor,
      bg:        `${customColor}0E`,
      glow:      `${customColor}22`,
      border:    `${customColor}3A`,
      text:      customColor,
      highlight: `${customColor}28`,
      shadow:    `${customColor}30`,
    };
  }
  return CASE_TYPE_COLORS[type] ?? DEFAULT_CASE_COLOR;
}

// ─── Display label helpers ───────────────────────────────────────────────────
// DB stores plural type names (Poles, Carts). UI shows singular ("Pole 1").

const SINGULAR_TYPE: Record<string, string> = {
  'Poles': 'Pole',
  'Carts': 'Cart',
};

export function displayType(type: string): string {
  return SINGULAR_TYPE[type] ?? type;
}

// ─── Stage colors (unchanged) ────────────────────────────────────────────────

export const STAGE_COLORS = {
  invoice: {
    accent: 'rgba(255,255,255,0.55)',
    bg:     'rgba(255,255,255,0.03)',
    border: 'rgba(255,255,255,0.1)',
    label:  'Invoice',
    dot:    'rgba(255,255,255,0.4)',
  },
  charging: {
    accent: 'rgba(100,160,230,0.85)',
    bg:     'rgba(60,100,180,0.06)',
    border: 'rgba(100,160,230,0.18)',
    label:  'Charging',
    dot:    'rgba(120,170,240,0.7)',
  },
  prepped: {
    accent: 'rgba(100,200,130,0.85)',
    bg:     'rgba(40,120,70,0.06)',
    border: 'rgba(100,200,130,0.18)',
    label:  'Prepped',
    dot:    'rgba(120,210,150,0.7)',
  },
  loaded: {
    accent: 'rgba(220,190,90,0.92)',
    bg:     'rgba(160,120,20,0.06)',
    border: 'rgba(220,190,90,0.20)',
    label:  'Loaded',
    dot:    'rgba(230,200,100,0.8)',
  },
};
