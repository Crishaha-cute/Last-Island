import { create } from 'zustand';
import type {
  CharacterCustomization,
  ChatEntry,
  EnemyData,
  GameSettings,
  PlayerSnapshot,
  ResourceNodeData,
  RoomListing,
  StructureData,
  StructureType,
  WeatherType,
} from '../shared/types.ts';

export type ScreenMode = 'menu' | 'lobby' | 'playing';
export type ActiveModal =
  | 'none'
  | 'multiplayer'
  | 'character'
  | 'settings'
  | 'about'
  | 'inventory'
  | 'crafting'
  | 'building'
  | 'map'
  | 'players'
  | 'pause';

export interface ToastNotice {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error' | 'loot';
}

export interface PoiBanner {
  id: string;
  name: string;
  clue: string;
}

export interface InteractionPrompt {
  label: string;
  action: 'gather' | 'drink' | 'fish';
  targetId?: string;
}

export interface SavedWorldSummary {
  roomCode: string;
  roomName: string;
  dayCount: number;
  escaped: boolean;
  updatedAt: string;
}

export interface AuthState {
  uid: string | null;
  email: string | null;
  displayName: string | null;
  idToken: string | null;
  loading: boolean;
}

interface GameStoreState {
  screen: ScreenMode;
  modal: ActiveModal;
  connecting: boolean;
  connectionError: string | null;

  auth: AuthState;
  character: CharacterCustomization;
  settings: GameSettings;
  savedWorlds: SavedWorldSummary[];
  activeRooms: RoomListing[];

  // Live authoritative multiplayer room state
  roomId: string | null;
  roomCode: string;
  roomName: string;
  localSessionId: string | null;
  hostSessionId: string;
  phase: 'lobby' | 'playing';
  worldTime: number;
  dayCount: number;
  weather: WeatherType;
  escaped: boolean;
  objectives: Record<string, boolean>;
  players: Record<string, PlayerSnapshot>;
  resources: Record<string, ResourceNodeData>;
  structures: Record<string, StructureData>;
  enemies: Record<string, EnemyData>;
  messages: ChatEntry[];

  // Local client HUD / interaction state
  selectedHotbarIndex: number;
  buildModeStructure: StructureType | null;
  buildRotation: number;
  interactionPrompt: InteractionPrompt | null;
  nearCampfire: boolean;
  nearWorkbench: boolean;
  nearFreshwater: boolean;
  pointerLocked: boolean;
  toasts: ToastNotice[];
  poiBanner: PoiBanner | null;
  damageFlash: number;

  // Actions
  setScreen: (screen: ScreenMode) => void;
  setModal: (modal: ActiveModal) => void;
  toggleModal: (modal: ActiveModal) => void;
  setConnecting: (connecting: boolean, error?: string | null) => void;
  setAuth: (auth: Partial<AuthState>) => void;
  setCharacter: (character: Partial<CharacterCustomization>) => void;
  setSettings: (settings: Partial<GameSettings>) => void;
  setSavedWorlds: (worlds: SavedWorldSummary[]) => void;
  setActiveRooms: (rooms: RoomListing[]) => void;
  applyRoomState: (patch: {
    roomId: string;
    roomCode: string;
    roomName: string;
    localSessionId: string;
    hostSessionId: string;
    phase: 'lobby' | 'playing';
    worldTime: number;
    dayCount: number;
    weather: WeatherType;
    escaped: boolean;
    objectives: Record<string, boolean>;
    players: Record<string, PlayerSnapshot>;
    resources: Record<string, ResourceNodeData>;
    structures: Record<string, StructureData>;
    enemies: Record<string, EnemyData>;
    messages: ChatEntry[];
  }) => void;
  resetRoomState: () => void;
  setSelectedHotbarIndex: (idx: number) => void;
  setBuildMode: (type: StructureType | null) => void;
  rotateBuildMode: () => void;
  setInteractionPrompt: (prompt: InteractionPrompt | null) => void;
  setNearbyStations: (s: {
    nearCampfire: boolean;
    nearWorkbench: boolean;
    nearFreshwater: boolean;
  }) => void;
  setPointerLocked: (locked: boolean) => void;
  pushToast: (text: string, tone?: ToastNotice['tone']) => void;
  setPoiBanner: (banner: PoiBanner | null) => void;
  triggerDamageFlash: () => void;
}

const DEFAULT_SETTINGS: GameSettings = {
  masterVolume: 0.72,
  ambientVolume: 0.55,
  sfxVolume: 0.85,
  muted: false,
  mouseSensitivity: 1.0,
  cameraMode: 'third_person',
  showControlsHint: true,
  mobileControls: 'auto',
};

let toastSeq = 0;

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: 'menu',
  modal: 'none',
  connecting: false,
  connectionError: null,

  auth: {
    uid: null,
    email: null,
    displayName: null,
    idToken: null,
    loading: false,
  },
  character: {
    name: 'Castaway',
    outfitColor: '#d97706',
    hatStyle: 'bandana',
  },
  settings: DEFAULT_SETTINGS,
  savedWorlds: [],
  activeRooms: [],

  roomId: null,
  roomCode: '',
  roomName: '',
  localSessionId: null,
  hostSessionId: '',
  phase: 'lobby',
  worldTime: 0.32,
  dayCount: 1,
  weather: 'clear',
  escaped: false,
  objectives: {},
  players: {},
  resources: {},
  structures: {},
  enemies: {},
  messages: [],

  selectedHotbarIndex: 0,
  buildModeStructure: null,
  buildRotation: 0,
  interactionPrompt: null,
  nearCampfire: false,
  nearWorkbench: false,
  nearFreshwater: false,
  pointerLocked: false,
  toasts: [],
  poiBanner: null,
  damageFlash: 0,

  setScreen: (screen) => set({ screen }),
  setModal: (modal) =>
    set((s) => ({
      modal,
      buildModeStructure: modal !== 'none' ? null : s.buildModeStructure,
    })),
  toggleModal: (modal) => {
    const current = get().modal;
    set({
      modal: current === modal ? 'none' : modal,
      buildModeStructure: null,
    });
  },
  setConnecting: (connecting, error = null) =>
    set({ connecting, connectionError: error }),
  setAuth: (patch) => set((s) => ({ auth: { ...s.auth, ...patch } })),
  setCharacter: (patch) =>
    set((s) => ({ character: { ...s.character, ...patch } })),
  setSettings: (patch) =>
    set((s) => ({ settings: { ...s.settings, ...patch } })),
  setSavedWorlds: (savedWorlds) => set({ savedWorlds }),
  setActiveRooms: (activeRooms) => set({ activeRooms }),

  applyRoomState: (patch) =>
    set((s) => ({
      ...patch,
      screen: patch.phase === 'playing' ? 'playing' : 'lobby',
      modal:
        s.screen !== 'playing' && patch.phase === 'playing' ? 'none' : s.modal,
    })),

  resetRoomState: () =>
    set({
      screen: 'menu',
      modal: 'none',
      roomId: null,
      roomCode: '',
      roomName: '',
      localSessionId: null,
      hostSessionId: '',
      phase: 'lobby',
      worldTime: 0.32,
      dayCount: 1,
      weather: 'clear',
      escaped: false,
      objectives: {},
      players: {},
      resources: {},
      structures: {},
      enemies: {},
      messages: [],
      buildModeStructure: null,
      interactionPrompt: null,
      pointerLocked: false,
    }),

  setSelectedHotbarIndex: (selectedHotbarIndex) => set({ selectedHotbarIndex }),
  setBuildMode: (buildModeStructure) =>
    set({
      buildModeStructure,
      modal: buildModeStructure ? 'none' : get().modal,
    }),
  rotateBuildMode: () =>
    set((s) => ({ buildRotation: (s.buildRotation + Math.PI / 4) % (Math.PI * 2) })),
  setInteractionPrompt: (interactionPrompt) => set({ interactionPrompt }),
  setNearbyStations: (stations) => set(stations),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),

  pushToast: (text, tone = 'info') => {
    const id = `t_${++toastSeq}`;
    set((s) => ({
      toasts: [...s.toasts.slice(-4), { id, text, tone }],
    }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3400);
  },

  setPoiBanner: (poiBanner) => {
    set({ poiBanner });
    if (poiBanner) {
      const targetId = poiBanner.id;
      window.setTimeout(() => {
        if (get().poiBanner?.id === targetId) {
          set({ poiBanner: null });
        }
      }, 5200);
    }
  },

  triggerDamageFlash: () => {
    set({ damageFlash: 1 });
    window.setTimeout(() => set({ damageFlash: 0 }), 280);
  },
}));
