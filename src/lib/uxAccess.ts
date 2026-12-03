import type { QualityPreset } from './fireQuality';

export const UX_ACCESS_STORAGE_KEY = 'veylune_ux_access_v2';

export const FOV_MIN = 55;
export const FOV_MAX = 90;
export const DEFAULT_FOV = 66;

export const SENSITIVITY_MIN = 0.3;
export const SENSITIVITY_MAX = 2.5;
export const DEFAULT_SENSITIVITY = 1.0;

export const KEYBIND_ACTIONS = [
  'forward',
  'backward',
  'left',
  'right',
  'sprint',
  'crouch',
  'jump',
  'interact',
  'candle',
  'write',
  'ledger',
  'navigator',
  'settings',
] as const;

export type KeybindAction = (typeof KEYBIND_ACTIONS)[number];
export type KeybindMap = Record<KeybindAction, string>;

export const DEFAULT_KEYBINDS: KeybindMap = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  crouch: 'KeyC',
  jump: 'Space',
  interact: 'KeyE',
  candle: 'KeyF',
  write: 'KeyR',
  ledger: 'KeyL',
  navigator: 'KeyG',
  settings: 'KeyO',
};

export const KEYBIND_LABELS: Record<KeybindAction, string> = {
  forward: 'Move forward',
  backward: 'Move backward',
  left: 'Strafe left',
  right: 'Strafe right',
  sprint: 'Sprint',
  crouch: 'Crouch',
  jump: 'Jump / Stand',
  interact: 'Interact / Sit',
  candle: 'Toggle candle',
  write: 'Write letter',
  ledger: 'Ledger of Hours',
  navigator: 'Navigator',
  settings: 'Settings',
};

export interface QualityRenderProfile {
  minDpr: number;
  maxDpr: number;
  shadows: boolean;
  enablePostEffects: boolean;
  antialias: boolean;
}

const RENDER_PROFILES: Record<QualityPreset, QualityRenderProfile> = {
  low: {
    minDpr: 0.65,
    maxDpr: 0.85,
    shadows: false,
    enablePostEffects: false,
    antialias: false,
  },
  medium: {
    minDpr: 0.78,
    maxDpr: 1.05,
    shadows: true,
    enablePostEffects: true,
    antialias: true,
  },
  high: {
    minDpr: 0.9,
    maxDpr: 1.35,
    shadows: true,
    enablePostEffects: true,
    antialias: true,
  },
};

export interface ExtendedUxPreferences {
  fov: number;
  mouseSensitivity: number;
  monoAudio: boolean;
  adaptiveResolution: boolean;
  keybinds: KeybindMap;
}

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

export function clampFov(fov: number): number {
  if (!Number.isFinite(fov)) return DEFAULT_FOV;
  return Math.max(FOV_MIN, Math.min(FOV_MAX, Math.round(fov)));
}

export function clampSensitivity(sens: number): number {
  if (!Number.isFinite(sens)) return DEFAULT_SENSITIVITY;
  return Math.max(SENSITIVITY_MIN, Math.min(SENSITIVITY_MAX, Math.round(sens * 100) / 100));
}

export function getQualityRenderProfile(preset: QualityPreset): QualityRenderProfile {
  return RENDER_PROFILES[preset];
}

/** Step adaptive DPR cleanly to protect >=30 FPS on weak laptops when frame times rise. */
export function stepAdaptiveDpr(
  currentDpr: number,
  frameMs: number,
  preset: QualityPreset,
  adaptiveEnabled: boolean
): number {
  const profile = RENDER_PROFILES[preset];
  if (!adaptiveEnabled) return profile.maxDpr;

  const clamped = Math.max(profile.minDpr, Math.min(profile.maxDpr, currentDpr));
  if (!Number.isFinite(frameMs) || frameMs <= 0) return clamped;

  if (frameMs > 29.0) {
    return Math.max(profile.minDpr, Math.round((clamped - 0.08) * 100) / 100);
  }
  if (frameMs < 19.0) {
    return Math.min(profile.maxDpr, Math.round((clamped + 0.04) * 100) / 100);
  }
  return clamped;
}

/** Format KeyboardEvent.code cleanly for menus and onboarding prompts. */
export function formatKeyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'Space') return 'Space';
  return code;
}

/** Assign a new key code while cleanly swapping any colliding binding. */
export function rebindKeyAction(
  map: KeybindMap,
  action: KeybindAction,
  newCode: string
): KeybindMap {
  if (!newCode || newCode === 'Escape' || newCode === 'F3') return map;
  const previous = map[action];
  if (previous === newCode) return map;

  const next: KeybindMap = { ...map, [action]: newCode };
  for (const k of KEYBIND_ACTIONS) {
    if (k !== action && next[k] === newCode) {
      next[k] = previous;
    }
  }
  return next;
}

export function matchesKeyAction(
  pressedKeys: ReadonlySet<string>,
  action: KeybindAction,
  map: KeybindMap
): boolean {
  const bound = map[action];
  if (pressedKeys.has(bound)) return true;
  if (action === 'sprint' && bound === 'ShiftLeft' && pressedKeys.has('ShiftRight')) return true;
  if (
    action === 'crouch' &&
    bound === 'KeyC' &&
    (pressedKeys.has('ControlLeft') || pressedKeys.has('ControlRight'))
  ) {
    return true;
  }
  return false;
}

export function isCodeForAction(
  code: string,
  action: KeybindAction,
  map: KeybindMap
): boolean {
  if (code === map[action]) return true;
  if (action === 'sprint' && map[action] === 'ShiftLeft' && code === 'ShiftRight') return true;
  if (
    action === 'crouch' &&
    map[action] === 'KeyC' &&
    (code === 'ControlLeft' || code === 'ControlRight')
  ) {
    return true;
  }
  return false;
}

export function loadExtendedUxPreferences(): ExtendedUxPreferences {
  const fallback: ExtendedUxPreferences = {
    fov: DEFAULT_FOV,
    mouseSensitivity: DEFAULT_SENSITIVITY,
    monoAudio: false,
    adaptiveResolution: true,
    keybinds: { ...DEFAULT_KEYBINDS },
  };
  if (!hasLocalStorage()) return fallback;
  try {
    const raw = window.localStorage.getItem(UX_ACCESS_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<ExtendedUxPreferences>;
    return {
      fov: clampFov(p.fov ?? DEFAULT_FOV),
      mouseSensitivity: clampSensitivity(p.mouseSensitivity ?? DEFAULT_SENSITIVITY),
      monoAudio: Boolean(p.monoAudio),
      adaptiveResolution: p.adaptiveResolution !== false,
      keybinds: { ...DEFAULT_KEYBINDS, ...(p.keybinds ?? {}) },
    };
  } catch {
    return fallback;
  }
}

export function saveExtendedUxPreferences(prefs: ExtendedUxPreferences): void {
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.setItem(UX_ACCESS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors
  }
}
