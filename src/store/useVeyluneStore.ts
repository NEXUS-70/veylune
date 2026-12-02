import { create } from 'zustand';
import {
  upsertWorldState,
  type BookRecord,
  type Letter,
  type WorldStateRecord,
} from '../lib/supabase';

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
}

export const useVeyluneStore = create<VeyluneState>((set, get) => ({
  letters: [],
  secretLetters: [],
  currentChunk: [0, 0],
  playerCoords: [0, 4],
  teleportRequest: null,

  candleLit: true,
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
    set((state) =>
      state.currentChunk[0] === cx && state.currentChunk[1] === cz
        ? state
        : { currentChunk: [cx, cz] }
    ),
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
      navigatorOpen: false,
      readingLetter: null,
      openBook: null,
      placementDraft: null,
    }),
  clearTeleport: () => set({ teleportRequest: null }),

  toggleCandle: () => set((s) => ({ candleLit: !s.candleLit })),
  setHellActive: (hellActive) => set({ hellActive }),
  sitOnChair: (seatedChair) => set({ seatedChair }),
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
}));