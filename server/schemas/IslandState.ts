import { schema, t } from '@colyseus/schema';

export const PlayerSchema = schema({
  sessionId: t.string(),
  uid: t.string(),
  name: t.string(),
  outfitColor: t.string(),
  hatStyle: t.string(),
  isHost: t.boolean(),
  ready: t.boolean(),
  x: t.float32(),
  y: t.float32(),
  z: t.float32(),
  rotationY: t.float32(),
  animState: t.string(),
  equippedItemId: t.string(),
  health: t.float32(),
  hunger: t.float32(),
  thirst: t.float32(),
  stamina: t.float32(),
  temperature: t.float32(),
  alive: t.boolean(),
  inventoryJson: t.string(),
  discoveredPoisJson: t.string(),
});

export type PlayerSchemaType = InstanceType<typeof PlayerSchema>;

export const ResourceNodeSchema = schema({
  id: t.string(),
  kind: t.string(),
  x: t.float32(),
  y: t.float32(),
  z: t.float32(),
  scale: t.float32(),
  rotationY: t.float32(),
  hp: t.uint8(),
  maxHp: t.uint8(),
  depleted: t.boolean(),
});

export type ResourceNodeSchemaType = InstanceType<typeof ResourceNodeSchema>;

export const StructureSchema = schema({
  id: t.string(),
  type: t.string(),
  x: t.float32(),
  y: t.float32(),
  z: t.float32(),
  rotationY: t.float32(),
  hp: t.uint16(),
  maxHp: t.uint16(),
  ownerName: t.string(),
});

export type StructureSchemaType = InstanceType<typeof StructureSchema>;

export const EnemySchema = schema({
  id: t.string(),
  kind: t.string(),
  x: t.float32(),
  y: t.float32(),
  z: t.float32(),
  rotationY: t.float32(),
  hp: t.uint16(),
  maxHp: t.uint16(),
  state: t.string(),
  attackFlash: t.float32(),
});

export type EnemySchemaType = InstanceType<typeof EnemySchema>;

export const ChatMessageSchema = schema({
  id: t.string(),
  sender: t.string(),
  text: t.string(),
  system: t.boolean(),
  timestamp: t.float64(),
});

export type ChatMessageSchemaType = InstanceType<typeof ChatMessageSchema>;

export const IslandRoomState = schema({
  roomCode: t.string(),
  roomName: t.string(),
  hostSessionId: t.string(),
  phase: t.string(),
  worldTime: t.float32(),
  dayCount: t.uint16(),
  weather: t.string(),
  escaped: t.boolean(),
  objectivesJson: t.string(),
  players: t.map(PlayerSchema),
  resources: t.map(ResourceNodeSchema),
  structures: t.map(StructureSchema),
  enemies: t.map(EnemySchema),
  messages: t.array(ChatMessageSchema),
});

export type IslandRoomStateType = InstanceType<typeof IslandRoomState>;
