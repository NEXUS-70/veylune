import { create } from 'zustand';
import {
  setAudioVolumes,
  setCandleDroneLit,
  setRoomToneForArchetype,
} from '../audio/audioEngine';
import { getChunkLayout } from '../lib/world';
import {
  upsertWorldState,
  type BookRecord,
  type Letter,
  type WorldStateRecord,
} from '../lib/supabase';

const AUDIO_STORAGE_KEY = 'veylune.audio.v1';

interface PersistedAudioSettings {
  masterVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  audioMuted: boolean;
}

const DEFAULT_AUDIO_SETTINGS: PersistedAudioSettings = {
  masterVolume: 0.85,
  sfxVolume: 0.9,
  ambienceVolume: 0.75,
  audioMuted: false,
};

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function loadAudioSettings(): PersistedAudioSettings {
  if (typeof window === 'undefined') return DEFAULT_AUDIO_SETTINGS;
  try {
    const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PersistedAudioSettings>;
    return {
      masterVolume:
        typeof parsed.masterVolume === 'number'
          ? clampVolume(parsed.masterVolume)
          : DEFAULT_AUDIO_SETTINGS.masterVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? clampVolume(parsed.sfxVolume)
          : DEFAULT_AUDIO_SETTINGS.sfxVolume,
      ambienceVolume:
        typeof parsed.ambienceVolume === 'number'
          ? clampVolume(parsed.ambienceVolume)
          : DEFAULT_AUDIO_SETTINGS.ambienceVolume,
      audioMuted:
        typeof parsed.audioMuted === 'boolean'
          ? parsed.audioMuted
          : DEFAULT_AUDIO_SETTINGS.audioMuted,
    };
  } catch {
    return DEFAULT_AUDIO_SETTINGS;
  }
}

function persistAudioSettings(next: PersistedAudioSettings): void {
  setAudioVolumes({
    masterVolume: next.masterVolume,
    sfxVolume: next.sfxVolume,
    ambienceVolume: next.ambienceVolume,
    muted: next.audioMuted,
  });
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/private mode errors.
  }
}

function updateAudioFields(
  state: VeyluneState,
  patch: Partial<PersistedAudioSettings>
): PersistedAudioSettings {
  const next: PersistedAudioSettings = {
    masterVolume:
      patch.masterVolume !== undefined ? clampVolume(patch.masterVolume) : state.masterVolume,
    sfxVolume: patch.sfxVolume !== undefined ? clampVolume(patch.sfxVolume) : state.sfxVolume,
    ambienceVolume:
      patch.ambienceVolume !== undefined
        ? clampVolume(patch.ambienceVolume)
        : state.ambienceVolume,
    audioMuted: patch.audioMuted !== undefined ? patch.audioMuted : state.audioMuted,
  };
  persistAudioSettings(next);
  return next;
}

const initialAudio = loadAudioSettings();
setAudioVolumes({
  masterVolume: initialAudio.masterVolume,
  sfxVolume: initialAudio.sfxVolume,
  ambienceVolume: initialAudio.ambienceVolume,
  muted: initialAudio.audioMuted,
});
setCandleDroneLit(true);

export interface PlacementDraft {
  mode: 'placed' | 'drifting';
  position?: [number, number, number];
  rotation?: [number, number, number];
  placementType?: 'surface' | 'floating';
}

export interface SeatedState {
  chairId: string;
  seatPos: [number, number, number];
  lookAt: [number, number];
  returnPos: [number, number];
}

export interface HoveredBookSlot {
  bookKey: string;
  shelfId: string;
  cx: number;
  cz: number;
  side: number;
  row: number;
  col: number;
}

export interface HoveredInteractable {
  type: 'letter' | 'chair' | 'light' | 'drawer' | 'bookshelf';
  id: string;
  label: string;
  data?: Record<string, unknown>;
}

export interface OpenBookState {
  bookKey: string;
  shelfId: string;
  cx: number;
  cz: number;
  side: number;
  row: number;
  col: number;
  title: string;
  author: string;
  content: string;
  isEdited: boolean;
}

export interface TeleportRequest {
  x: number;
  z: number;
  lookAt?: [number, number];
}

interface VeyluneState {
  letters: Letter[];
  secretLetters: Letter[];
  currentChunk: [number, number];
  playerCoords: [number, number];
  teleportRequest: TeleportRequest | null;

  candleLit: boolean;
  isCrouching: boolean;
  noise: number;
  hellActive: boolean;
  seatedChair: SeatedState | null;
  hoveredInteractable: HoveredInteractable | null;
  hoveredBookSlot: HoveredBookSlot | null;

  extinguishedLights: Record<string, boolean>;
  openDrawers: Record<string, boolean>;
  editedBooks: Record<string, BookRecord>;

  readingLetter: Letter | null;
  openBook: OpenBookState | null;
  placementDraft: PlacementDraft | null;
  navigatorOpen: boolean;
  isPointerLocked: boolean;
  debugOverlayOpen: boolean;

  masterVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  audioMuted: boolean;

  mergeLetters: (incoming: Letter[]) => void;
  addLetter: (letter: Letter) => void;
  unlockSecretLetter: (letter: Letter) => void;
  mergeWorldStates: (records: WorldStateRecord[]) => void;
  applyWorldState: (record: WorldStateRecord) => void;
  mergeBooks: (records: BookRecord[]) => void;
  upsertLocalBook: (record: BookRecord) => void;

  setCurrentChunk: (cx: number, cz: number) => void;
  setPlayerCoords: (x: number, z: number) => void;
  requestTeleport: (req: TeleportRequest) => void;
  clearTeleport: () => void;

  toggleCandle: () => void;
  setCrouching: (crouching: boolean) => void;
  setNoise: (noise: number) => void;
  setHellActive: (active: boolean) => void;
  sitOnChair: (chair: SeatedState) => void;
  standUp: () => void;
  setHoveredInteractable: (item: HoveredInteractable | null) => void;
  setHoveredBookSlot: (slot: HoveredBookSlot | null) => void;

  toggleLight: (lightId: string, cx: number, cz: number) => void;
  toggleDrawer: (drawerId: string, cx: number, cz: number) => void;

  openBookModal: (info: OpenBookState) => void;
  closeBook: () => void;

  openLetter: (letter: Letter) => void;
  closeLetter: () => void;
  startWriting: (draft: PlacementDraft) => void;
  cancelWriting: () => void;
  setNavigatorOpen: (open: boolean) => void;
  setPointerLocked: (locked: boolean) => void;
  toggleDebugOverlay: () => void;

  setMasterVolume: (volume: number) => void;
  setSfxVolume: (volume: number) => void;
  setAmbienceVolume: (volume: number) => void;
  setAudioMuted: (muted: boolean) => void;
  toggleAudioMuted: () => void;
}

export const useVeyluneStore = create<VeyluneState>((set, get) => ({
  letters: [],
  secretLetters: [],
  currentChunk: [0, 0],
  playerCoords: [0, 4],
  teleportRequest: null,

  candleLit: true,
  isCrouching: false,
  noise: 0,
  hellActive: false,
  seatedChair: null,
  hoveredInteractable: null,
  hoveredBookSlot: null,

  extinguishedLights: {},
  openDrawers: {},
  editedBooks: {},

  readingLetter: null,
  openBook: null,
  placementDraft: null,
  navigatorOpen: false,
  isPointerLocked: false,
  debugOverlayOpen: false,

  masterVolume: initialAudio.masterVolume,
  sfxVolume: initialAudio.sfxVolume,
  ambienceVolume: initialAudio.ambienceVolume,
  audioMuted: initialAudio.audioMuted,

  mergeLetters: (incoming) =>
    set((state) => {
      const map = new Map(state.letters.map((l) => [l.id, l]));
      for (const l of incoming) map.set(l.id, l);
      return { letters: Array.from(map.values()) };
    }),
  addLetter: (letter) =>
    set((state) =>
      state.letters.some((l) => l.id === letter.id)
        ? state
        : { letters: [...state.letters, letter] }
    ),
  unlockSecretLetter: (letter) =>
    set((state) =>
      state.secretLetters.some((l) => l.id === letter.id)
        ? state
        : { secretLetters: [...state.secretLetters, letter] }
    ),

  mergeWorldStates: (records) =>
    set((state) => {
      const lights = { ...state.extinguishedLights };
      const drawers = { ...state.openDrawers };
      for (const r of records) {
        if (r.kind === 'light') lights[r.object_id] = r.state;
        if (r.kind === 'drawer') drawers[r.object_id] = r.state;
      }
      return { extinguishedLights: lights, openDrawers: drawers };
    }),
  applyWorldState: (r) =>
    set((state) => {
      if (r.kind === 'light') {
        return { extinguishedLights: { ...state.extinguishedLights, [r.object_id]: r.state } };
      }
      return { openDrawers: { ...state.openDrawers, [r.object_id]: r.state } };
    }),

  mergeBooks: (records) =>
    set((state) => {
      const next = { ...state.editedBooks };
      for (const b of records) next[b.book_key] = b;
      return { editedBooks: next };
    }),
  upsertLocalBook: (record) =>
    set((state) => ({
      editedBooks: { ...state.editedBooks, [record.book_key]: record },
      openBook:
        state.openBook?.bookKey === record.book_key
          ? {
              ...state.openBook,
              title: record.title,
              author: record.author || 'Anonymous',
              content: record.content,
              isEdited: true,
            }
          : state.openBook,
    })),

  setCurrentChunk: (cx, cz) =>
    set((state) => {
      if (state.currentChunk[0] === cx && state.currentChunk[1] === cz) {
        return state;
      }
      setRoomToneForArchetype(getChunkLayout(cx, cz).archetype);
      return { currentChunk: [cx, cz] };
    }),
  setPlayerCoords: (x, z) =>
    set((state) =>
      state.playerCoords[0] === x && state.playerCoords[1] === z
        ? state
        : { playerCoords: [x, z] }
    ),
  requestTeleport: (teleportRequest) =>
    set({
      teleportRequest,
      seatedChair: null,
      isCrouching: false,
      noise: 0,
      navigatorOpen: false,
      readingLetter: null,
      openBook: null,
      placementDraft: null,
    }),
  clearTeleport: () => set({ teleportRequest: null }),

  toggleCandle: () =>
    set((s) => {
      const candleLit = !s.candleLit;
      setCandleDroneLit(candleLit);
      return { candleLit };
    }),
  setCrouching: (isCrouching) =>
    set((s) => (s.isCrouching === isCrouching ? s : { isCrouching })),
  setNoise: (noise) =>
    set((s) => {
      const clamped = Number.isFinite(noise) ? Math.max(0, Math.min(1, noise)) : 0;
      const quantized = Math.round(clamped * 100) / 100;
      return Math.abs(s.noise - quantized) < 0.01 ? s : { noise: quantized };
    }),
  setHellActive: (hellActive) => set({ hellActive }),
  sitOnChair: (seatedChair) => set({ seatedChair, isCrouching: false }),
  standUp: () => set({ seatedChair: null }),
  setHoveredInteractable: (hoveredInteractable) =>
    set((state) =>
      state.hoveredInteractable?.id === hoveredInteractable?.id &&
      state.hoveredInteractable?.label === hoveredInteractable?.label
        ? state
        : { hoveredInteractable }
    ),
  setHoveredBookSlot: (hoveredBookSlot) =>
    set((state) =>
      state.hoveredBookSlot?.bookKey === hoveredBookSlot?.bookKey
        ? state
        : { hoveredBookSlot }
    ),

  toggleLight: (lightId, cx, cz) => {
    const nextState = !get().extinguishedLights[lightId];
    set((s) => ({
      extinguishedLights: { ...s.extinguishedLights, [lightId]: nextState },
    }));
    void upsertWorldState({
      object_id: lightId,
      chunk_x: cx,
      chunk_z: cz,
      kind: 'light',
      state: nextState,
    });
  },

  toggleDrawer: (drawerId, cx, cz) => {
    const nextState = !get().openDrawers[drawerId];
    set((s) => ({
      openDrawers: { ...s.openDrawers, [drawerId]: nextState },
    }));
    void upsertWorldState({
      object_id: drawerId,
      chunk_x: cx,
      chunk_z: cz,
      kind: 'drawer',
      state: nextState,
    });
  },

  openBookModal: (openBook) =>
    set({ openBook, readingLetter: null, placementDraft: null, navigatorOpen: false }),
  closeBook: () => set({ openBook: null }),

  openLetter: (readingLetter) =>
    set({ readingLetter, openBook: null, placementDraft: null, navigatorOpen: false }),
  closeLetter: () => set({ readingLetter: null }),
  startWriting: (placementDraft) =>
    set({ placementDraft, readingLetter: null, openBook: null, navigatorOpen: false }),
  cancelWriting: () => set({ placementDraft: null }),
  setNavigatorOpen: (navigatorOpen) =>
    set({
      navigatorOpen,
      ...(navigatorOpen ? { readingLetter: null, openBook: null, placementDraft: null } : {}),
    }),
  setPointerLocked: (isPointerLocked) => set({ isPointerLocked }),
  toggleDebugOverlay: () => set((s) => ({ debugOverlayOpen: !s.debugOverlayOpen })),

  setMasterVolume: (volume) => set((s) => updateAudioFields(s, { masterVolume: volume })),
  setSfxVolume: (volume) => set((s) => updateAudioFields(s, { sfxVolume: volume })),
  setAmbienceVolume: (volume) => set((s) => updateAudioFields(s, { ambienceVolume: volume })),
  setAudioMuted: (audioMuted) => set((s) => updateAudioFields(s, { audioMuted })),
  toggleAudioMuted: () => set((s) => updateAudioFields(s, { audioMuted: !s.audioMuted })),
}));