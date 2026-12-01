import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Survivor'),
  outfitColor: text('outfit_color').notNull().default('#d97706'),
  hatStyle: text('hat_style').notNull().default('bandana'),
  preferencesJson: text('preferences_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const worlds = pgTable('worlds', {
  id: serial('id').primaryKey(),
  roomCode: text('room_code').notNull().unique(),
  roomName: text('room_name').notNull(),
  hostUid: text('host_uid').notNull().default(''),
  worldTime: doublePrecision('world_time').notNull().default(0.32),
  dayCount: integer('day_count').notNull().default(1),
  weather: text('weather').notNull().default('clear'),
  escaped: boolean('escaped').notNull().default(false),
  objectivesJson: text('objectives_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const worldStructures = pgTable(
  'world_structures',
  {
    id: serial('id').primaryKey(),
    worldId: integer('world_id')
      .references(() => worlds.id, { onDelete: 'cascade' })
      .notNull(),
    structureId: text('structure_id').notNull(),
    type: text('type').notNull(),
    x: doublePrecision('x').notNull(),
    y: doublePrecision('y').notNull(),
    z: doublePrecision('z').notNull(),
    rotationY: doublePrecision('rotation_y').notNull().default(0),
    hp: integer('hp').notNull().default(100),
    maxHp: integer('max_hp').notNull().default(100),
    ownerUid: text('owner_uid').notNull().default(''),
    ownerName: text('owner_name').notNull().default('Survivor'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('world_structures_world_struct_idx').on(
      table.worldId,
      table.structureId,
    ),
  ],
);

export const worldPlayers = pgTable(
  'world_players',
  {
    id: serial('id').primaryKey(),
    worldId: integer('world_id')
      .references(() => worlds.id, { onDelete: 'cascade' })
      .notNull(),
    playerKey: text('player_key').notNull(),
    playerName: text('player_name').notNull().default('Survivor'),
    outfitColor: text('outfit_color').notNull().default('#d97706'),
    hatStyle: text('hat_style').notNull().default('bandana'),
    x: doublePrecision('x').notNull().default(0),
    y: doublePrecision('y').notNull().default(2),
    z: doublePrecision('z').notNull().default(56),
    rotationY: doublePrecision('rotation_y').notNull().default(0),
    health: doublePrecision('health').notNull().default(100),
    hunger: doublePrecision('hunger').notNull().default(100),
    thirst: doublePrecision('thirst').notNull().default(100),
    stamina: doublePrecision('stamina').notNull().default(100),
    inventoryJson: text('inventory_json').notNull().default('[]'),
    discoveredPoisJson: text('discovered_pois_json').notNull().default('[]'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('world_players_world_key_idx').on(
      table.worldId,
      table.playerKey,
    ),
  ],
);

export const worldsRelations = relations(worlds, ({ many }) => ({
  structures: many(worldStructures),
  players: many(worldPlayers),
}));

export const worldStructuresRelations = relations(
  worldStructures,
  ({ one }) => ({
    world: one(worlds, {
      fields: [worldStructures.worldId],
      references: [worlds.id],
    }),
  }),
);

export const worldPlayersRelations = relations(worldPlayers, ({ one }) => ({
  world: one(worlds, {
    fields: [worldPlayers.worldId],
    references: [worlds.id],
  }),
}));
