import { desc, eq } from 'drizzle-orm';
import { db, isDatabaseConfigured } from './index.ts';
import { users, worldPlayers, worlds, worldStructures } from './schema.ts';

export interface PersistedStructureInput {
  structureId: string;
  type: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  hp: number;
  maxHp: number;
  ownerUid: string;
  ownerName: string;
}

export interface PersistedPlayerInput {
  playerKey: string;
  playerName: string;
  outfitColor: string;
  hatStyle: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  health: number;
  hunger: number;
  thirst: number;
  stamina: number;
  inventoryJson: string;
  discoveredPoisJson: string;
}

export interface WorldSnapshotPayload {
  roomCode: string;
  roomName: string;
  hostUid: string;
  worldTime: number;
  dayCount: number;
  weather: string;
  escaped: boolean;
  objectivesJson: string;
  structures: PersistedStructureInput[];
  players: PersistedPlayerInput[];
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
) {
  if (!isDatabaseConfigured()) {
    return null;
  }
  try {
    const safeName = (displayName || email.split('@')[0] || 'Survivor').slice(
      0,
      24,
    );
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: safeName,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to load survivor profile. Please try again later.', {
      cause: error,
    });
  }
}

export async function updateUserProfile(
  uid: string,
  data: {
    displayName?: string;
    outfitColor?: string;
    hatStyle?: string;
    preferencesJson?: string;
  },
) {
  if (!isDatabaseConfigured()) {
    return null;
  }
  try {
    const updatePayload: Record<string, unknown> = {
      updatedAt: new Date(),
    };
    if (data.displayName !== undefined) {
      updatePayload.displayName = data.displayName.slice(0, 24);
    }
    if (data.outfitColor !== undefined) {
      updatePayload.outfitColor = data.outfitColor.slice(0, 16);
    }
    if (data.hatStyle !== undefined) {
      updatePayload.hatStyle = data.hatStyle.slice(0, 24);
    }
    if (data.preferencesJson !== undefined) {
      updatePayload.preferencesJson = data.preferencesJson;
    }

    const result = await db
      .update(users)
      .set(updatePayload)
      .where(eq(users.uid, uid))
      .returning();
    return result[0] ?? null;
  } catch (error) {
    console.error('Database query failed in updateUserProfile:', error);
    throw new Error('Failed to update survivor profile.', { cause: error });
  }
}

export async function listSavedWorlds(hostUid: string) {
  if (!isDatabaseConfigured()) {
    return [];
  }
  try {
    const rows = await db
      .select()
      .from(worlds)
      .where(eq(worlds.hostUid, hostUid))
      .orderBy(desc(worlds.updatedAt))
      .limit(12);
    return rows;
  } catch (error) {
    console.error('Database query failed in listSavedWorlds:', error);
    throw new Error('Failed to list saved islands.', { cause: error });
  }
}

export async function loadWorldSnapshot(roomCode: string) {
  if (!isDatabaseConfigured()) {
    return null;
  }
  try {
    const normalized = roomCode.trim().toUpperCase();
    const worldRows = await db
      .select()
      .from(worlds)
      .where(eq(worlds.roomCode, normalized))
      .limit(1);

    const world = worldRows[0];
    if (!world) return null;

    const [structures, players] = await Promise.all([
      db
        .select()
        .from(worldStructures)
        .where(eq(worldStructures.worldId, world.id)),
      db.select().from(worldPlayers).where(eq(worldPlayers.worldId, world.id)),
    ]);

    return {
      world,
      structures,
      players,
    };
  } catch (error) {
    console.error('Database query failed in loadWorldSnapshot:', error);
    throw new Error('Failed to load island state.', { cause: error });
  }
}

export async function saveWorldSnapshot(payload: WorldSnapshotPayload) {
  if (!isDatabaseConfigured()) {
    return null;
  }
  try {
    const normalizedCode = payload.roomCode.trim().toUpperCase();
    const worldRows = await db
      .insert(worlds)
      .values({
        roomCode: normalizedCode,
        roomName: payload.roomName.slice(0, 40),
        hostUid: payload.hostUid,
        worldTime: payload.worldTime,
        dayCount: payload.dayCount,
        weather: payload.weather,
        escaped: payload.escaped,
        objectivesJson: payload.objectivesJson,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: worlds.roomCode,
        set: {
          roomName: payload.roomName.slice(0, 40),
          worldTime: payload.worldTime,
          dayCount: payload.dayCount,
          weather: payload.weather,
          escaped: payload.escaped,
          objectivesJson: payload.objectivesJson,
          updatedAt: new Date(),
        },
      })
      .returning();

    const world = worldRows[0];
    if (!world) return null;

    for (const s of payload.structures) {
      await db
        .insert(worldStructures)
        .values({
          worldId: world.id,
          structureId: s.structureId,
          type: s.type,
          x: s.x,
          y: s.y,
          z: s.z,
          rotationY: s.rotationY,
          hp: s.hp,
          maxHp: s.maxHp,
          ownerUid: s.ownerUid,
          ownerName: s.ownerName,
        })
        .onConflictDoUpdate({
          target: [worldStructures.worldId, worldStructures.structureId],
          set: {
            hp: s.hp,
            x: s.x,
            y: s.y,
            z: s.z,
            rotationY: s.rotationY,
          },
        });
    }

    for (const p of payload.players) {
      if (!p.playerKey) continue;
      await db
        .insert(worldPlayers)
        .values({
          worldId: world.id,
          playerKey: p.playerKey,
          playerName: p.playerName.slice(0, 24),
          outfitColor: p.outfitColor,
          hatStyle: p.hatStyle,
          x: p.x,
          y: p.y,
          z: p.z,
          rotationY: p.rotationY,
          health: p.health,
          hunger: p.hunger,
          thirst: p.thirst,
          stamina: p.stamina,
          inventoryJson: p.inventoryJson,
          discoveredPoisJson: p.discoveredPoisJson,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [worldPlayers.worldId, worldPlayers.playerKey],
          set: {
            playerName: p.playerName.slice(0, 24),
            outfitColor: p.outfitColor,
            hatStyle: p.hatStyle,
            x: p.x,
            y: p.y,
            z: p.z,
            rotationY: p.rotationY,
            health: p.health,
            hunger: p.hunger,
            thirst: p.thirst,
            stamina: p.stamina,
            inventoryJson: p.inventoryJson,
            discoveredPoisJson: p.discoveredPoisJson,
            updatedAt: new Date(),
          },
        });
    }

    return world;
  } catch (error) {
    console.error('Database query failed in saveWorldSnapshot:', error);
    throw new Error('Failed to save island state.', { cause: error });
  }
}
