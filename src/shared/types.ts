export type ItemCategory =
  | 'resource'
  | 'food'
  | 'tool'
  | 'weapon'
  | 'survival'
  | 'building';

export type StationType = 'none' | 'campfire' | 'workbench';

export type WeatherType = 'clear' | 'breeze' | 'tropical_rain';

export type HatStyle = 'bandana' | 'straw_hat' | 'explorer' | 'none';

export type PlayerAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'gather'
  | 'attack';

export interface ItemDefinition {
  id: string;
  name: string;
  description: string;
  category: ItemCategory;
  maxStack: number;
  iconKey: string;
  color: string;
  damage?: number;
  gatherBonus?: Partial<Record<ResourceKind, number>>;
  heal?: number;
  hungerRestore?: number;
  thirstRestore?: number;
  structureType?: StructureType;
  equippable?: boolean;
}

export interface InventorySlot {
  itemId: string;
  quantity: number;
}

export interface CraftingRecipe {
  id: string;
  resultItemId: string;
  resultQty: number;
  category: 'tools' | 'weapons' | 'survival' | 'utilities' | 'building' | 'escape';
  description: string;
  station: StationType;
  ingredients: Array<{ itemId: string; quantity: number }>;
  unlockPoi?: string;
}

export type ResourceKind =
  | 'palm_tree'
  | 'jungle_tree'
  | 'stone_rock'
  | 'fiber_bush'
  | 'berry_bush'
  | 'crystal_vein'
  | 'supply_crate';

export interface ResourceNodeData {
  id: string;
  kind: ResourceKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  depleted: boolean;
}

export type StructureType =
  | 'wood_foundation'
  | 'wood_floor'
  | 'wood_wall'
  | 'wood_door'
  | 'wood_roof'
  | 'campfire'
  | 'storage_chest'
  | 'workbench'
  | 'wood_palisade'
  | 'signal_beacon';

export interface StructureDefinition {
  type: StructureType;
  name: string;
  description: string;
  maxHp: number;
  radius: number;
  height: number;
  ingredients: Array<{ itemId: string; quantity: number }>;
  lightRadius?: number;
}

export interface StructureData {
  id: string;
  type: StructureType;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  ownerName: string;
}

export type EnemyKind = 'wild_boar' | 'night_stalker';

export interface EnemyData {
  id: string;
  kind: EnemyKind;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  state: 'idle' | 'patrol' | 'chase' | 'windup' | 'attack' | 'dead';
  attackFlash: number;
}

export interface PointOfInterest {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
  color: string;
  clue: string;
}

export interface ObjectiveStep {
  id: string;
  title: string;
  description: string;
  hint: string;
}

export interface PlayerSnapshot {
  sessionId: string;
  uid: string;
  name: string;
  outfitColor: string;
  hatStyle: HatStyle;
  isHost: boolean;
  ready: boolean;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  animState: PlayerAnimState;
  equippedItemId: string;
  health: number;
  hunger: number;
  thirst: number;
  stamina: number;
  temperature: number;
  alive: boolean;
  inventory: InventorySlot[];
  discoveredPois: string[];
}

export interface ChatEntry {
  id: string;
  sender: string;
  text: string;
  system: boolean;
  timestamp: number;
}

export interface RoomListing {
  roomId: string;
  roomCode: string;
  roomName: string;
  clients: number;
  maxClients: number;
  phase: 'lobby' | 'playing';
  dayCount: number;
}

export interface GameSettings {
  masterVolume: number;
  ambientVolume: number;
  sfxVolume: number;
  muted: boolean;
  mouseSensitivity: number;
  cameraMode: 'third_person' | 'first_person';
  showControlsHint: boolean;
  mobileControls: 'auto' | 'always' | 'off';
}

export interface CharacterCustomization {
  name: string;
  outfitColor: string;
  hatStyle: HatStyle;
}
