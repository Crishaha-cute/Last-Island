import crypto from 'node:crypto';
import { type Client, Room } from 'colyseus';
import {
  CRAFTING_RECIPES,
  INVENTORY_SIZE,
  ITEMS,
  MAX_PLAYERS_PER_ROOM,
  OUTFIT_COLORS,
  POINTS_OF_INTEREST,
  STRUCTURES,
} from '../../src/shared/gameData.ts';
import type {
  EnemyKind,
  InventorySlot,
  ResourceKind,
  StructureType,
  WeatherType,
} from '../../src/shared/types.ts';
import {
  getInitialResourceNodes,
  getTerrainHeight,
  ISLAND_RADIUS,
  isFreshwaterAt,
  LAGOON_CENTER,
} from '../../src/shared/worldMath.ts';
import {
  loadWorldSnapshot,
  saveWorldSnapshot,
} from '../../src/db/repository.ts';
import { verifyIdTokenSafe } from '../../src/middleware/auth.ts';
import {
  ChatMessageSchema,
  EnemySchema,
  IslandRoomState,
  type IslandRoomStateType,
  PlayerSchema,
  type PlayerSchemaType,
  ResourceNodeSchema,
  StructureSchema,
} from '../schemas/IslandState.ts';

interface JoinOptions {
  roomName?: string;
  roomCode?: string;
  quickStart?: boolean;
  playerName?: string;
  outfitColor?: string;
  hatStyle?: string;
  idToken?: string;
  guestId?: string;
}

interface EnemyRuntime {
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  patrolTimer: number;
  attackCooldown: number;
  windupTimer: number;
  targetSessionId: string | null;
  respawnTimer: number;
}

const VALID_HATS = new Set(['bandana', 'straw_hat', 'explorer', 'none']);
const VALID_COLORS = new Set(OUTFIT_COLORS.map((c) => c.id));
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function parseInventory(json: string): InventorySlot[] {
  try {
    const parsed = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s) =>
        s &&
        typeof s.itemId === 'string' &&
        typeof s.quantity === 'number' &&
        s.quantity > 0 &&
        Boolean(ITEMS[s.itemId]),
    );
  } catch {
    return [];
  }
}

function parseStringArray(json: string): string[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed)
      ? parsed.filter((v) => typeof v === 'string')
      : [];
  } catch {
    return [];
  }
}

function parseObjectives(json: string): Record<string, boolean> {
  try {
    const parsed = JSON.parse(json);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export class IslandRoom extends Room {
  maxClients = MAX_PLAYERS_PER_ROOM;

  private resourceRespawnTimers = new Map<string, number>();
  private enemyRuntimes = new Map<string, EnemyRuntime>();
  private actionTimestamps = new Map<string, Record<string, number>>();
  private playerKeys = new Map<string, string>();
  private hostUid = '';
  private objectives: Record<string, boolean> = {};
  private savedPlayerCache = new Map<
    string,
    {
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
  >();
  private weatherTimer = 95;
  private persistTimer = 0;
  private structureCounter = 0;
  private chatCounter = 0;

  async onCreate(options: JoinOptions) {
    const roomState = new IslandRoomState();
    const requestedCode =
      typeof options.roomCode === 'string' &&
      /^[A-Z0-9]{4,8}$/i.test(options.roomCode.trim())
        ? options.roomCode.trim().toUpperCase()
        : generateRoomCode();

    roomState.roomCode = requestedCode;
    roomState.roomName =
      typeof options.roomName === 'string' && options.roomName.trim()
        ? options.roomName.trim().slice(0, 36)
        : `Island ${requestedCode}`;
    roomState.hostSessionId = '';
    roomState.phase = options.quickStart ? 'playing' : 'lobby';
    roomState.worldTime = 0.32; // Bright tropical morning
    roomState.dayCount = 1;
    roomState.weather = 'clear';
    roomState.escaped = false;
    roomState.objectivesJson = '{}';

    this.setState(roomState);

    // Seed deterministic island resources
    const initialResources = getInitialResourceNodes();
    for (const node of initialResources) {
      const r = new ResourceNodeSchema();
      r.id = node.id;
      r.kind = node.kind;
      r.x = node.x;
      r.y = node.y;
      r.z = node.z;
      r.scale = node.scale;
      r.rotationY = node.rotationY;
      r.hp = node.hp;
      r.maxHp = node.maxHp;
      r.depleted = false;
      roomState.resources.set(r.id, r);
    }

    // Load saved PostgreSQL world snapshot if resuming an existing code
    if (options.roomCode) {
      try {
        const snapshot = await loadWorldSnapshot(requestedCode);
        if (snapshot) {
          roomState.roomName = snapshot.world.roomName || roomState.roomName;
          roomState.worldTime = snapshot.world.worldTime;
          roomState.dayCount = snapshot.world.dayCount;
          roomState.weather = snapshot.world.weather || 'clear';
          roomState.escaped = snapshot.world.escaped;
          roomState.objectivesJson = snapshot.world.objectivesJson || '{}';
          this.objectives = parseObjectives(roomState.objectivesJson);
          this.hostUid = snapshot.world.hostUid || '';

          for (const st of snapshot.structures) {
            const s = new StructureSchema();
            s.id = st.structureId;
            s.type = st.type;
            s.x = st.x;
            s.y = st.y;
            s.z = st.z;
            s.rotationY = st.rotationY;
            s.hp = st.hp;
            s.maxHp = st.maxHp;
            s.ownerName = st.ownerName;
            roomState.structures.set(s.id, s);
            this.structureCounter++;
          }

          for (const p of snapshot.players) {
            this.savedPlayerCache.set(p.playerKey, {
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
            });
          }
        }
      } catch (err) {
        console.error('Could not load saved world snapshot:', err);
      }
    }

    this.spawnInitialEnemies();
    await this.syncRoomMetadata();
    this.registerMessageHandlers();

    // 20 Hz server-authoritative game loop
    this.setSimulationInterval((dtMs) => {
      const dt = Math.min(dtMs / 1000, 0.1);
      this.tickSimulation(dt);
    }, 50);

    this.pushSystemMessage(
      `Island session "${roomState.roomName}" created. Share room code ${roomState.roomCode} to invite survivors.`,
    );
  }

  private get islandState(): IslandRoomStateType {
    return this.state as IslandRoomStateType;
  }

  private async syncRoomMetadata() {
    const st = this.islandState;
    await this.setMetadata({
      roomCode: st.roomCode,
      roomName: st.roomName,
      phase: st.phase,
      dayCount: st.dayCount,
    });
  }

  private spawnInitialEnemies() {
    const spawns: Array<{ id: string; kind: EnemyKind; x: number; z: number }> = [
      { id: 'enemy_boar_1', kind: 'wild_boar', x: -16, z: 24 },
      { id: 'enemy_boar_2', kind: 'wild_boar', x: 24, z: 18 },
      { id: 'enemy_boar_3', kind: 'wild_boar', x: -8, z: -26 },
      { id: 'enemy_boar_4', kind: 'wild_boar', x: 30, z: -22 },
      { id: 'enemy_stalker_1', kind: 'night_stalker', x: -34, z: -18 },
      { id: 'enemy_stalker_2', kind: 'night_stalker', x: 26, z: -34 },
      { id: 'enemy_stalker_3', kind: 'night_stalker', x: 6, z: -42 },
    ];

    for (const sp of spawns) {
      const e = new EnemySchema();
      e.id = sp.id;
      e.kind = sp.kind;
      e.x = sp.x;
      e.y = getTerrainHeight(sp.x, sp.z);
      e.z = sp.z;
      e.rotationY = 0;
      e.maxHp = sp.kind === 'night_stalker' ? 90 : 55;
      e.hp = e.maxHp;
      e.state = 'patrol';
      e.attackFlash = 0;
      this.islandState.enemies.set(e.id, e);
      this.enemyRuntimes.set(e.id, {
        homeX: sp.x,
        homeZ: sp.z,
        targetX: sp.x,
        targetZ: sp.z,
        patrolTimer: 2 + Math.random() * 4,
        attackCooldown: 0,
        windupTimer: 0,
        targetSessionId: null,
        respawnTimer: 0,
      });
    }
  }

  async onJoin(client: Client, options: JoinOptions) {
    const st = this.islandState;
    const verifiedUser = await verifyIdTokenSafe(options.idToken);
    const uid = verifiedUser?.uid ?? '';
    const playerKey =
      uid ||
      (typeof options.guestId === 'string' && options.guestId.trim()
        ? `guest_${options.guestId.trim().slice(0, 32)}`
        : `sess_${client.sessionId}`);
    this.playerKeys.set(client.sessionId, playerKey);

    const rawName =
      typeof options.playerName === 'string' && options.playerName.trim()
        ? options.playerName.trim()
        : verifiedUser?.name || `Survivor ${st.players.size + 1}`;
    const safeName = rawName.replace(/[<>]/g, '').slice(0, 22) || 'Survivor';
    const safeColor =
      options.outfitColor && VALID_COLORS.has(options.outfitColor)
        ? options.outfitColor
        : OUTFIT_COLORS[st.players.size % OUTFIT_COLORS.length].id;
    const safeHat =
      options.hatStyle && VALID_HATS.has(options.hatStyle)
        ? options.hatStyle
        : 'bandana';

    const player = new PlayerSchema();
    player.sessionId = client.sessionId;
    player.uid = uid;
    player.name = safeName;
    player.outfitColor = safeColor;
    player.hatStyle = safeHat;

    const isFirst = st.players.size === 0 || !st.hostSessionId;
    player.isHost = isFirst;
    player.ready = isFirst;
    if (isFirst) {
      st.hostSessionId = client.sessionId;
      if (uid && !this.hostUid) {
        this.hostUid = uid;
      }
    }

    const saved = this.savedPlayerCache.get(playerKey);
    if (saved) {
      player.x = saved.x;
      player.y = saved.y;
      player.z = saved.z;
      player.rotationY = saved.rotationY;
      player.health = Math.max(25, saved.health);
      player.hunger = Math.max(20, saved.hunger);
      player.thirst = Math.max(20, saved.thirst);
      player.stamina = saved.stamina;
      player.inventoryJson = saved.inventoryJson;
      player.discoveredPoisJson = saved.discoveredPoisJson;
    } else {
      const spreadAngle = st.players.size * 1.15;
      const sx = Math.cos(spreadAngle) * 3.2;
      const sz = 55.5 + Math.sin(spreadAngle) * 2.5;
      player.x = sx;
      player.z = sz;
      player.y = getTerrainHeight(sx, sz);
      player.rotationY = Math.PI;
      player.health = 100;
      player.hunger = 95;
      player.thirst = 95;
      player.stamina = 100;
      const starterInv: InventorySlot[] = [
        { itemId: 'torch', quantity: 1 },
        { itemId: 'berries', quantity: 4 },
        { itemId: 'coconut', quantity: 2 },
        { itemId: 'bandage', quantity: 1 },
      ];
      player.inventoryJson = JSON.stringify(starterInv);
      player.discoveredPoisJson = JSON.stringify(['shipwreck']);
    }

    player.animState = 'idle';
    player.equippedItemId = 'torch';
    player.temperature = 27;
    player.alive = true;

    st.players.set(client.sessionId, player);
    this.actionTimestamps.set(client.sessionId, {});

    this.pushSystemMessage(`${player.name} washed ashore on the island.`);
    await this.syncRoomMetadata();
  }

  async onLeave(client: Client) {
    const st = this.islandState;
    const player = st.players.get(client.sessionId);
    if (player) {
      const key = this.playerKeys.get(client.sessionId);
      if (key) {
        this.savedPlayerCache.set(key, {
          x: player.x,
          y: player.y,
          z: player.z,
          rotationY: player.rotationY,
          health: player.health,
          hunger: player.hunger,
          thirst: player.thirst,
          stamina: player.stamina,
          inventoryJson: player.inventoryJson,
          discoveredPoisJson: player.discoveredPoisJson,
        });
      }
      this.pushSystemMessage(`${player.name} left the island.`);
      st.players.delete(client.sessionId);
    }

    this.actionTimestamps.delete(client.sessionId);

    // Reassign host if host left
    if (st.hostSessionId === client.sessionId) {
      let nextHost: PlayerSchemaType | null = null;
      st.players.forEach((p) => {
        if (!nextHost) nextHost = p;
      });
      if (nextHost) {
        (nextHost as PlayerSchemaType).isHost = true;
        (nextHost as PlayerSchemaType).ready = true;
        st.hostSessionId = (nextHost as PlayerSchemaType).sessionId;
        this.pushSystemMessage(
          `${(nextHost as PlayerSchemaType).name} is now the expedition host.`,
        );
      } else {
        st.hostSessionId = '';
      }
    }

    await this.persistToDatabase();
    await this.syncRoomMetadata();
  }

  async onDispose() {
    await this.persistToDatabase();
  }

  private checkRateLimit(sessionId: string, action: string, minMs: number): boolean {
    const bucket = this.actionTimestamps.get(sessionId);
    if (!bucket) return false;
    const now = Date.now();
    const last = bucket[action] ?? 0;
    if (now - last < minMs) return false;
    bucket[action] = now;
    return true;
  }

  private registerMessageHandlers() {
    this.onMessage('ready', (client, payload: { ready?: boolean }) => {
      const player = this.islandState.players.get(client.sessionId);
      if (!player || this.islandState.phase !== 'lobby') return;
      player.ready = Boolean(payload?.ready);
    });

    this.onMessage('startGame', async (client) => {
      const st = this.islandState;
      if (st.hostSessionId !== client.sessionId) {
        client.send('toast', {
          type: 'error',
          text: 'Only the room host can start the expedition.',
        });
        return;
      }
      if (st.phase === 'playing') return;
      st.phase = 'playing';
      this.pushSystemMessage(
        'Expedition started! Gather resources, craft tools, and survive together.',
      );
      await this.syncRoomMetadata();
    });

    this.onMessage(
      'move',
      (
        client,
        payload: {
          x?: number;
          y?: number;
          z?: number;
          rotationY?: number;
          animState?: string;
          sprinting?: boolean;
        },
      ) => {
        const player = this.islandState.players.get(client.sessionId);
        if (!player || !player.alive || this.islandState.phase !== 'playing') return;
        if (
          typeof payload?.x !== 'number' ||
          typeof payload?.z !== 'number' ||
          !Number.isFinite(payload.x) ||
          !Number.isFinite(payload.z)
        ) {
          return;
        }

        const nx = clamp(payload.x, -(ISLAND_RADIUS + 8), ISLAND_RADIUS + 8);
        const nz = clamp(payload.z, -(ISLAND_RADIUS + 8), ISLAND_RADIUS + 8);

        // Sanity cap max teleport delta per packet
        const stepDist = Math.hypot(nx - player.x, nz - player.z);
        if (stepDist > 8.5) return;

        const groundY = getTerrainHeight(nx, nz);
        const requestedY =
          typeof payload.y === 'number' && Number.isFinite(payload.y)
            ? payload.y
            : groundY;
        const ny = clamp(requestedY, Math.max(-0.4, groundY - 0.1), groundY + 4.5);

        player.x = nx;
        player.y = ny;
        player.z = nz;

        if (typeof payload.rotationY === 'number' && Number.isFinite(payload.rotationY)) {
          player.rotationY = payload.rotationY;
        }

        const allowedAnims = new Set([
          'idle',
          'walk',
          'run',
          'sprint',
          'jump',
          'gather',
          'attack',
        ]);
        if (typeof payload.animState === 'string' && allowedAnims.has(payload.animState)) {
          player.animState = payload.animState;
        }

        if (payload.sprinting && stepDist > 0.05) {
          player.stamina = Math.max(0, player.stamina - 0.85);
        }
      },
    );

    this.onMessage('equip', (client, payload: { itemId?: string }) => {
      const player = this.islandState.players.get(client.sessionId);
      if (!player) return;
      const itemId = typeof payload?.itemId === 'string' ? payload.itemId : '';
      if (!itemId) {
        player.equippedItemId = '';
        return;
      }
      const inv = parseInventory(player.inventoryJson);
      if (inv.some((s) => s.itemId === itemId && s.quantity > 0)) {
        player.equippedItemId = itemId;
      }
    });

    this.onMessage('gather', (client, payload: { nodeId?: string }) => {
      if (!this.checkRateLimit(client.sessionId, 'gather', 380)) return;
      const player = this.islandState.players.get(client.sessionId);
      if (!player || !player.alive || this.islandState.phase !== 'playing') return;

      const nodeId = typeof payload?.nodeId === 'string' ? payload.nodeId : '';
      const node = this.islandState.resources.get(nodeId);
      if (!node || node.depleted) return;

      const dist = Math.hypot(player.x - node.x, player.z - node.z);
      if (dist > 6.5) return;

      // Apply tool gather bonus authoritatively
      const equipped = ITEMS[player.equippedItemId];
      const bonus =
        equipped?.gatherBonus?.[node.kind as ResourceKind] ?? 1.0;
      const damage = bonus >= 2 ? 2 : 1;

      node.hp = Math.max(0, node.hp - damage);
      player.stamina = Math.max(0, player.stamina - 4);
      player.animState = 'gather';

      const rewards = this.computeGatherReward(
        node.kind as ResourceKind,
        node.hp === 0,
        bonus,
      );
      const inv = parseInventory(player.inventoryJson);
      const gained: Array<{ itemId: string; quantity: number }> = [];

      for (const reward of rewards) {
        if (this.addItemToInventory(inv, reward.itemId, reward.quantity)) {
          gained.push(reward);
        }
      }
      player.inventoryJson = JSON.stringify(inv);

      if (node.hp <= 0) {
        node.depleted = true;
        const respawnSeconds =
          node.kind === 'crystal_vein' || node.kind === 'supply_crate' ? 85 : 55;
        this.resourceRespawnTimers.set(node.id, respawnSeconds);
      }

      this.broadcast('worldEffect', {
        kind: 'gather',
        x: node.x,
        y: node.y + 1.1,
        z: node.z,
        resourceKind: node.kind,
        depleted: node.depleted,
      });

      if (gained.length > 0) {
        client.send('gatherResult', { gained, nodeId: node.id });
        this.evaluateObjectives();
      }
    });

    this.onMessage('drinkFreshwater', (client) => {
      if (!this.checkRateLimit(client.sessionId, 'drink', 900)) return;
      const player = this.islandState.players.get(client.sessionId);
      if (!player || !player.alive || this.islandState.phase !== 'playing') return;

      if (!isFreshwaterAt(player.x, player.z)) {
        client.send('toast', {
          type: 'info',
          text: 'Move closer to Emerald Lagoon to drink fresh water.',
        });
        return;
      }

      player.thirst = Math.min(100, player.thirst + 34);
      const inv = parseInventory(player.inventoryJson);
      let caughtFish = false;
      if (player.equippedItemId === 'fishing_rod') {
        if (this.addItemToInventory(inv, 'raw_meat', 1)) {
          player.inventoryJson = JSON.stringify(inv);
          caughtFish = true;
        }
      }

      client.send('toast', {
        type: 'success',
        text: caughtFish
          ? 'Drank freshwater and caught a fresh Lagoon Fish (+1 Raw Meat)!'
          : 'Drank crisp freshwater from Emerald Lagoon (+34 Thirst).',
      });
    });

    this.onMessage('craft', (client, payload: { recipeId?: string }) => {
      if (!this.checkRateLimit(client.sessionId, 'craft', 300)) return;
      const player = this.islandState.players.get(client.sessionId);
      if (!player || !player.alive || this.islandState.phase !== 'playing') return;

      const recipe = CRAFTING_RECIPES.find((r) => r.id === payload?.recipeId);
      if (!recipe) return;

      // Verify required nearby station
      if (recipe.station !== 'none') {
        const hasStation = this.isNearStructure(player, recipe.station, 7.5);
        if (!hasStation) {
          client.send('toast', {
            type: 'error',
            text: `Stand near a ${recipe.station === 'campfire' ? 'Campfire' : 'Workbench'} to craft this.`,
          });
          return;
        }
      }

      const inv = parseInventory(player.inventoryJson);
      for (const ing of recipe.ingredients) {
        if (this.countItem(inv, ing.itemId) < ing.quantity) {
          client.send('toast', {
            type: 'error',
            text: 'Insufficient materials to craft item.',
          });
          return;
        }
      }

      for (const ing of recipe.ingredients) {
        this.removeItemFromInventory(inv, ing.itemId, ing.quantity);
      }

      const added = this.addItemToInventory(inv, recipe.resultItemId, recipe.resultQty);
      if (!added) {
        // Rollback if inventory full
        for (const ing of recipe.ingredients) {
          this.addItemToInventory(inv, ing.itemId, ing.quantity);
        }
        client.send('toast', {
          type: 'error',
          text: 'Inventory is full. Drop or use an item first.',
        });
        return;
      }

      player.inventoryJson = JSON.stringify(inv);
      const itemDef = ITEMS[recipe.resultItemId];
      if (itemDef?.equippable && !player.equippedItemId) {
        player.equippedItemId = itemDef.id;
      }

      if (
        recipe.resultItemId === 'stone_axe' ||
        recipe.resultItemId === 'stone_pickaxe' ||
        recipe.resultItemId === 'wooden_spear' ||
        recipe.resultItemId === 'basic_knife'
      ) {
        this.completeObjective('craft_tool');
      }

      client.send('craftResult', {
        itemId: recipe.resultItemId,
        quantity: recipe.resultQty,
      });
    });

    this.onMessage('useItem', (client, payload: { itemId?: string }) => {
      if (!this.checkRateLimit(client.sessionId, 'useItem', 350)) return;
      const player = this.islandState.players.get(client.sessionId);
      if (!player || !player.alive || this.islandState.phase !== 'playing') return;

      const itemId = typeof payload?.itemId === 'string' ? payload.itemId : '';
      const def = ITEMS[itemId];
      if (!def) return;

      const inv = parseInventory(player.inventoryJson);
      if (this.countItem(inv, itemId) < 1) return;

      if (def.equippable) {
        player.equippedItemId = itemId;
        return;
      }

      if (def.heal || def.hungerRestore || def.thirstRestore) {
        if (def.heal) {
          player.health = clamp(player.health + def.heal, 1, 100);
        }
        if (def.hungerRestore) {
          player.hunger = clamp(player.hunger + def.hungerRestore, 0, 100);
        }
        if (def.thirstRestore) {
          player.thirst = clamp(player.thirst + def.thirstRestore, 0, 100);
        }
        // Water container is reusable (only consumes 1 if not water_container)
        if (itemId !== 'water_container') {
          this.removeItemFromInventory(inv, itemId, 1);
          player.inventoryJson = JSON.stringify(inv);
        }
        client.send('toast', {
          type: 'success',
          text: `Used ${def.name}.`,
        });
      }
    });

    this.onMessage('dropItem', (client, payload: { itemId?: string; quantity?: number }) => {
      const player = this.islandState.players.get(client.sessionId);
      if (!player || !player.alive) return;
      const itemId = typeof payload?.itemId === 'string' ? payload.itemId : '';
      const qty = Math.max(1, Math.min(50, Math.floor(Number(payload?.quantity) || 1)));
      const inv = parseInventory(player.inventoryJson);
      this.removeItemFromInventory(inv, itemId, qty);
      player.inventoryJson = JSON.stringify(inv);
      if (player.equippedItemId === itemId && this.countItem(inv, itemId) === 0) {
        player.equippedItemId = '';
      }
    });

    this.onMessage(
      'build',
      (
        client,
        payload: {
          type?: string;
          x?: number;
          z?: number;
          rotationY?: number;
        },
      ) => {
        if (!this.checkRateLimit(client.sessionId, 'build', 450)) return;
        const player = this.islandState.players.get(client.sessionId);
        if (!player || !player.alive || this.islandState.phase !== 'playing') return;

        const structType = payload?.type as StructureType;
        const def = STRUCTURES[structType];
        if (!def) return;

        if (
          typeof payload?.x !== 'number' ||
          typeof payload?.z !== 'number' ||
          !Number.isFinite(payload.x) ||
          !Number.isFinite(payload.z)
        ) {
          return;
        }

        const bx = payload.x;
        const bz = payload.z;
        const distFromPlayer = Math.hypot(bx - player.x, bz - player.z);
        if (distFromPlayer > 11) {
          client.send('toast', {
            type: 'error',
            text: 'Too far away to construct structure.',
          });
          return;
        }

        const groundY = getTerrainHeight(bx, bz);
        if (groundY < 0.2) {
          client.send('toast', {
            type: 'error',
            text: 'Cannot build in deep water.',
          });
          return;
        }

        // Prevent overlapping structures
        let overlaps = false;
        this.islandState.structures.forEach((existing) => {
          const existingDef = STRUCTURES[existing.type as StructureType];
          const minDist = ((existingDef?.radius ?? 1.2) + def.radius) * 0.55;
          if (Math.hypot(existing.x - bx, existing.z - bz) < minDist) {
            // Allow roof/wall near foundation edge, reject exact same-type overlap
            if (existing.type === structType || Math.hypot(existing.x - bx, existing.z - bz) < 0.9) {
              overlaps = true;
            }
          }
        });
        if (overlaps) {
          client.send('toast', {
            type: 'error',
            text: 'Another structure is already occupying that spot.',
          });
          return;
        }

        const inv = parseInventory(player.inventoryJson);
        const hasKit = this.countItem(inv, structType) >= 1;

        if (hasKit) {
          this.removeItemFromInventory(inv, structType, 1);
        } else {
          // If building signal_beacon directly without kit, require workbench nearby
          if (structType === 'signal_beacon' && !this.isNearStructure(player, 'workbench', 12)) {
            client.send('toast', {
              type: 'error',
              text: 'Build a Workbench nearby (or craft the Beacon kit first).',
            });
            return;
          }
          for (const ing of def.ingredients) {
            if (this.countItem(inv, ing.itemId) < ing.quantity) {
              client.send('toast', {
                type: 'error',
                text: `Missing materials for ${def.name}.`,
              });
              return;
            }
          }
          for (const ing of def.ingredients) {
            this.removeItemFromInventory(inv, ing.itemId, ing.quantity);
          }
        }

        player.inventoryJson = JSON.stringify(inv);

        this.structureCounter++;
        const s = new StructureSchema();
        s.id = `struct_${Date.now().toString(36)}_${this.structureCounter}`;
        s.type = structType;
        s.x = Number(bx.toFixed(2));
        s.y = Number(groundY.toFixed(2));
        s.z = Number(bz.toFixed(2));
        s.rotationY =
          typeof payload.rotationY === 'number' && Number.isFinite(payload.rotationY)
            ? payload.rotationY
            : 0;
        s.hp = def.maxHp;
        s.maxHp = def.maxHp;
        s.ownerName = player.name;

        this.islandState.structures.set(s.id, s);
        this.broadcast('worldEffect', {
          kind: 'build',
          x: s.x,
          y: s.y + 0.8,
          z: s.z,
          structureType: s.type,
        });

        this.completeObjective('build_camp');
        if (structType === 'workbench') {
          this.completeObjective('build_workbench');
        }
        if (structType === 'signal_beacon') {
          this.completeObjective('activate_beacon');
          this.islandState.escaped = true;
          this.pushSystemMessage(
            `${player.name} activated the Rescue Signal Beacon! A rescue vessel has locked onto your island coordinates!`,
          );
        } else {
          this.pushSystemMessage(`${player.name} constructed a ${def.name}.`);
        }

        void this.persistToDatabase();
      },
    );

    this.onMessage('attack', (client) => {
      if (!this.checkRateLimit(client.sessionId, 'attack', 450)) return;
      const player = this.islandState.players.get(client.sessionId);
      if (!player || !player.alive || this.islandState.phase !== 'playing') return;

      player.stamina = Math.max(0, player.stamina - 6);
      player.animState = 'attack';

      const equipped = ITEMS[player.equippedItemId];
      const dmg = equipped?.damage ?? 12;
      const reach = player.equippedItemId === 'wooden_spear' ? 5.2 : 3.9;

      let hitEnemy: InstanceType<typeof EnemySchema> | null = null;
      let bestDist = reach;

      this.islandState.enemies.forEach((enemy) => {
        if (enemy.state === 'dead') return;
        const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
        if (d < bestDist) {
          bestDist = d;
          hitEnemy = enemy;
        }
      });

      if (!hitEnemy) return;
      const target = hitEnemy as InstanceType<typeof EnemySchema>;
      target.hp = Math.max(0, target.hp - dmg);
      target.attackFlash = 1.0;

      // Knockback away from player
      const dx = target.x - player.x;
      const dz = target.z - player.z;
      const len = Math.max(0.01, Math.hypot(dx, dz));
      target.x += (dx / len) * 1.1;
      target.z += (dz / len) * 1.1;
      target.y = getTerrainHeight(target.x, target.z);

      this.broadcast('worldEffect', {
        kind: 'hit',
        x: target.x,
        y: target.y + 1.0,
        z: target.z,
        damage: dmg,
      });

      if (target.hp <= 0) {
        target.state = 'dead';
        const rt = this.enemyRuntimes.get(target.id);
        if (rt) {
          rt.respawnTimer = 60;
          rt.targetSessionId = null;
        }

        const inv = parseInventory(player.inventoryJson);
        const loot =
          target.kind === 'night_stalker'
            ? [
                { itemId: 'crystal_shard', quantity: 1 },
                { itemId: 'raw_meat', quantity: 2 },
              ]
            : [
                { itemId: 'raw_meat', quantity: 2 },
                { itemId: 'fiber', quantity: 2 },
              ];

        for (const item of loot) {
          this.addItemToInventory(inv, item.itemId, item.quantity);
        }
        player.inventoryJson = JSON.stringify(inv);

        client.send('gatherResult', { gained: loot, nodeId: target.id });
        this.pushSystemMessage(
          `${player.name} defeated a ${target.kind === 'night_stalker' ? 'Night Stalker' : 'Wild Boar'}!`,
        );
      }
    });

    this.onMessage('respawn', (client) => {
      const player = this.islandState.players.get(client.sessionId);
      if (!player || player.alive) return;
      player.x = 0;
      player.z = 56;
      player.y = getTerrainHeight(0, 56);
      player.health = 85;
      player.hunger = 75;
      player.thirst = 75;
      player.stamina = 100;
      player.alive = true;
      player.animState = 'idle';
      this.pushSystemMessage(`${player.name} recovered back at Shipwreck Cove.`);
    });

    this.onMessage('chat', (client, payload: { text?: string }) => {
      if (!this.checkRateLimit(client.sessionId, 'chat', 600)) return;
      const player = this.islandState.players.get(client.sessionId);
      if (!player) return;
      const raw = typeof payload?.text === 'string' ? payload.text.trim() : '';
      if (!raw) return;
      const clean = raw.replace(/[<>]/g, '').slice(0, 160);
      this.pushChatMessage(player.name, clean, false);
    });
  }

  private tickSimulation(dt: number) {
    const st = this.islandState;
    if (st.phase !== 'playing') return;

    // 1. Continuous Day / Night cycle (full cycle ~ 5 minutes = 300s)
    const prevTime = st.worldTime;
    st.worldTime = (st.worldTime + dt / 300) % 1;
    if (st.worldTime < prevTime) {
      st.dayCount += 1;
      this.pushSystemMessage(`Dawn of Day ${st.dayCount}.`);
      void this.syncRoomMetadata();
    }

    const isNight = st.worldTime < 0.22 || st.worldTime > 0.78;

    // 2. Dynamic tropical weather shifts
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weatherTimer = 80 + Math.random() * 75;
      const roll = Math.random();
      const nextWeather: WeatherType =
        roll < 0.55 ? 'clear' : roll < 0.82 ? 'breeze' : 'tropical_rain';
      if (nextWeather !== st.weather) {
        st.weather = nextWeather;
        if (nextWeather === 'tropical_rain') {
          this.pushSystemMessage(
            'A tropical squall rolls across the island. Seek shelter or a campfire!',
          );
        }
      }
    }

    // 3. Resource respawn timers
    for (const [nodeId, remaining] of this.resourceRespawnTimers.entries()) {
      const next = remaining - dt;
      if (next <= 0) {
        this.resourceRespawnTimers.delete(nodeId);
        const node = st.resources.get(nodeId);
        if (node) {
          node.depleted = false;
          node.hp = node.maxHp;
        }
      } else {
        this.resourceRespawnTimers.set(nodeId, next);
      }
    }

    // 4. Player survival attributes, campfire warmth, and POI discovery
    st.players.forEach((player) => {
      if (!player.alive) return;

      // Gentle, fair survival decay rates
      player.hunger = Math.max(0, player.hunger - dt * 0.24);
      player.thirst = Math.max(0, player.thirst - dt * 0.32);

      // Stamina recovery when not sprinting
      if (player.animState !== 'sprint') {
        player.stamina = Math.min(100, player.stamina + dt * 11);
      }

      // Temperature calculation
      const nearFire = this.isNearStructure(player, 'campfire', 8.5);
      const holdingTorch = player.equippedItemId === 'torch';
      let targetTemp = isNight ? 18 : 28;
      if (st.weather === 'tropical_rain') targetTemp -= 4;
      if (nearFire) targetTemp += 9;
      if (holdingTorch) targetTemp += 3;
      player.temperature += (targetTemp - player.temperature) * dt * 0.4;

      // Warmth & hydration healing or starvation drain
      if (player.hunger <= 0 || player.thirst <= 0) {
        player.health = Math.max(0, player.health - dt * 1.4);
      } else if (nearFire && player.hunger > 30 && player.thirst > 30) {
        player.health = Math.min(100, player.health + dt * 1.8);
      } else if (player.hunger > 65 && player.thirst > 65) {
        player.health = Math.min(100, player.health + dt * 0.35);
      }

      if (player.health <= 0) {
        player.alive = false;
        this.pushSystemMessage(`${player.name} collapsed from island hazards.`);
      }

      // POI discovery check
      const discovered = parseStringArray(player.discoveredPoisJson);
      let changedPoi = false;
      for (const poi of POINTS_OF_INTEREST) {
        if (discovered.includes(poi.id)) continue;
        if (Math.hypot(player.x - poi.x, player.z - poi.z) <= poi.radius) {
          discovered.push(poi.id);
          changedPoi = true;
          const client = this.clients.find((c) => c.sessionId === player.sessionId);
          client?.send('poiDiscovered', {
            id: poi.id,
            name: poi.name,
            clue: poi.clue,
          });
          if (poi.id === 'lagoon') {
            this.completeObjective('find_water');
          }
          if (poi.id === 'cavern' || poi.id === 'ruins' || poi.id === 'outpost') {
            this.completeObjective('explore_secrets');
          }
        }
      }
      if (changedPoi) {
        player.discoveredPoisJson = JSON.stringify(discovered);
      }
    });

    // 5. Wildlife & Night Stalker AI
    this.tickEnemies(dt, isNight);

    // 6. Periodic PostgreSQL auto-save every 30s
    this.persistTimer += dt;
    if (this.persistTimer >= 30) {
      this.persistTimer = 0;
      void this.persistToDatabase();
    }
  }

  private tickEnemies(dt: number, isNight: boolean) {
    const st = this.islandState;

    st.enemies.forEach((enemy) => {
      const rt = this.enemyRuntimes.get(enemy.id);
      if (!rt) return;

      if (enemy.attackFlash > 0) {
        enemy.attackFlash = Math.max(0, enemy.attackFlash - dt * 3.5);
      }

      if (enemy.state === 'dead') {
        rt.respawnTimer -= dt;
        if (rt.respawnTimer <= 0) {
          enemy.hp = enemy.maxHp;
          enemy.x = rt.homeX;
          enemy.z = rt.homeZ;
          enemy.y = getTerrainHeight(enemy.x, enemy.z);
          enemy.state = 'patrol';
        }
        return;
      }

      // Night Stalkers are dormant far inland during bright day, aggressive at night
      const detectRange =
        enemy.kind === 'night_stalker' ? (isNight ? 24 : 9) : 13;
      const moveSpeed =
        enemy.kind === 'night_stalker' ? (isNight ? 5.1 : 3.2) : 3.6;
      const attackDamage = enemy.kind === 'night_stalker' ? 18 : 11;

      if (rt.attackCooldown > 0) rt.attackCooldown -= dt;

      // Find nearest alive player
      let nearest: PlayerSchemaType | null = null;
      let bestDist = detectRange;
      st.players.forEach((p) => {
        if (!p.alive) return;
        const d = Math.hypot(p.x - enemy.x, p.z - enemy.z);
        if (d < bestDist) {
          bestDist = d;
          nearest = p;
        }
      });

      if (nearest) {
        const target = nearest as PlayerSchemaType;
        const dx = target.x - enemy.x;
        const dz = target.z - enemy.z;
        const dist = Math.hypot(dx, dz);
        enemy.rotationY = Math.atan2(dx, dz);

        if (rt.windupTimer > 0) {
          enemy.state = 'windup';
          rt.windupTimer -= dt;
          if (rt.windupTimer <= 0) {
            if (dist <= 3.1 && target.alive) {
              target.health = Math.max(0, target.health - attackDamage);
              const client = this.clients.find(
                (c) => c.sessionId === target.sessionId,
              );
              client?.send('playerHit', { damage: attackDamage, from: enemy.kind });
              if (target.health <= 0) {
                target.alive = false;
                this.pushSystemMessage(
                  `${target.name} was downed by a ${enemy.kind === 'night_stalker' ? 'Night Stalker' : 'Wild Boar'}.`,
                );
              }
            }
            enemy.state = 'attack';
            rt.attackCooldown = 1.65;
          }
          return;
        }

        if (dist <= 2.35 && rt.attackCooldown <= 0) {
          // Visible telegraph windup before strike
          rt.windupTimer = 0.55;
          enemy.state = 'windup';
          return;
        }

        if (dist > 1.8) {
          enemy.state = 'chase';
          const step = Math.min(dist - 1.6, moveSpeed * dt);
          const nx = enemy.x + (dx / dist) * step;
          const nz = enemy.z + (dz / dist) * step;
          const nh = getTerrainHeight(nx, nz);
          if (nh > 0.25 && Math.hypot(nx - LAGOON_CENTER.x, nz - LAGOON_CENTER.z) > 12) {
            enemy.x = nx;
            enemy.z = nz;
            enemy.y = nh;
          }
        }
      } else {
        // Gentle patrol around home anchor
        enemy.state = 'patrol';
        rt.patrolTimer -= dt;
        if (rt.patrolTimer <= 0) {
          rt.patrolTimer = 3.5 + Math.random() * 4;
          const a = Math.random() * Math.PI * 2;
          const rad = 3 + Math.random() * 8;
          rt.targetX = rt.homeX + Math.cos(a) * rad;
          rt.targetZ = rt.homeZ + Math.sin(a) * rad;
        }
        const dx = rt.targetX - enemy.x;
        const dz = rt.targetZ - enemy.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.6) {
          enemy.rotationY = Math.atan2(dx, dz);
          const step = Math.min(dist, 1.5 * dt);
          const nx = enemy.x + (dx / dist) * step;
          const nz = enemy.z + (dz / dist) * step;
          if (getTerrainHeight(nx, nz) > 0.4) {
            enemy.x = nx;
            enemy.z = nz;
            enemy.y = getTerrainHeight(nx, nz);
          }
        }
      }
    });
  }

  private computeGatherReward(
    kind: ResourceKind,
    depleted: boolean,
    toolBonus: number,
  ): Array<{ itemId: string; quantity: number }> {
    const mult = toolBonus >= 2 ? 2 : 1;
    switch (kind) {
      case 'palm_tree':
        return depleted
          ? [
              { itemId: 'wood', quantity: 2 * mult },
              { itemId: 'coconut', quantity: 1 },
            ]
          : [{ itemId: 'wood', quantity: 1 * mult }];
      case 'jungle_tree':
        return depleted
          ? [
              { itemId: 'wood', quantity: 3 * mult },
              { itemId: 'fiber', quantity: 1 },
            ]
          : [{ itemId: 'wood', quantity: 1 * mult }];
      case 'stone_rock':
        return [{ itemId: 'stone', quantity: (depleted ? 2 : 1) * mult }];
      case 'fiber_bush':
        return [{ itemId: 'fiber', quantity: 2 * mult }];
      case 'berry_bush':
        return [
          { itemId: 'berries', quantity: 2 * mult },
          { itemId: 'fiber', quantity: 1 },
        ];
      case 'crystal_vein':
        return depleted
          ? [
              { itemId: 'crystal_shard', quantity: 1 * mult },
              { itemId: 'stone', quantity: 1 },
            ]
          : [{ itemId: 'stone', quantity: 1 }];
      case 'supply_crate':
        return [
          { itemId: 'scrap_metal', quantity: 2 },
          { itemId: 'wood', quantity: 2 },
          { itemId: 'bandage', quantity: 1 },
        ];
      default:
        return [];
    }
  }

  private isNearStructure(
    player: PlayerSchemaType,
    type: string,
    radius: number,
  ): boolean {
    let found = false;
    this.islandState.structures.forEach((s) => {
      if (s.type === type && Math.hypot(s.x - player.x, s.z - player.z) <= radius) {
        found = true;
      }
    });
    return found;
  }

  private countItem(inv: InventorySlot[], itemId: string): number {
    return inv.reduce((sum, s) => (s.itemId === itemId ? sum + s.quantity : sum), 0);
  }

  private addItemToInventory(
    inv: InventorySlot[],
    itemId: string,
    quantity: number,
  ): boolean {
    const def = ITEMS[itemId];
    if (!def || quantity <= 0) return false;
    let remaining = quantity;

    for (const slot of inv) {
      if (slot.itemId === itemId && slot.quantity < def.maxStack) {
        const space = def.maxStack - slot.quantity;
        const add = Math.min(space, remaining);
        slot.quantity += add;
        remaining -= add;
        if (remaining <= 0) return true;
      }
    }

    while (remaining > 0 && inv.length < INVENTORY_SIZE) {
      const add = Math.min(def.maxStack, remaining);
      inv.push({ itemId, quantity: add });
      remaining -= add;
    }

    return remaining < quantity;
  }

  private removeItemFromInventory(
    inv: InventorySlot[],
    itemId: string,
    quantity: number,
  ) {
    let remaining = quantity;
    for (let i = inv.length - 1; i >= 0 && remaining > 0; i--) {
      if (inv[i].itemId !== itemId) continue;
      const take = Math.min(inv[i].quantity, remaining);
      inv[i].quantity -= take;
      remaining -= take;
      if (inv[i].quantity <= 0) {
        inv.splice(i, 1);
      }
    }
  }

  private evaluateObjectives() {
    if (!this.objectives.gather_basics) {
      let hasWood = false;
      let hasStone = false;
      this.islandState.players.forEach((p) => {
        const inv = parseInventory(p.inventoryJson);
        if (this.countItem(inv, 'wood') >= 2) hasWood = true;
        if (this.countItem(inv, 'stone') >= 1) hasStone = true;
      });
      if (hasWood && hasStone) {
        this.completeObjective('gather_basics');
      }
    }
  }

  private completeObjective(id: string) {
    if (this.objectives[id]) return;
    this.objectives[id] = true;
    this.islandState.objectivesJson = JSON.stringify(this.objectives);
    this.broadcast('objectiveCompleted', { id });
  }

  private pushSystemMessage(text: string) {
    this.pushChatMessage('Island Log', text, true);
  }

  private pushChatMessage(sender: string, text: string, system: boolean) {
    this.chatCounter++;
    const msg = new ChatMessageSchema();
    msg.id = `msg_${this.chatCounter}`;
    msg.sender = sender;
    msg.text = text;
    msg.system = system;
    msg.timestamp = Date.now();
    this.islandState.messages.push(msg);
    while (this.islandState.messages.length > 35) {
      this.islandState.messages.shift();
    }
  }

  private async persistToDatabase() {
    const st = this.islandState;
    if (st.structures.size === 0 && st.players.size === 0 && !this.hostUid) {
      return;
    }
    try {
      const structures: Array<{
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
      }> = [];
      st.structures.forEach((s) => {
        structures.push({
          structureId: s.id,
          type: s.type,
          x: s.x,
          y: s.y,
          z: s.z,
          rotationY: s.rotationY,
          hp: s.hp,
          maxHp: s.maxHp,
          ownerUid: this.hostUid,
          ownerName: s.ownerName,
        });
      });

      const players: Array<{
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
      }> = [];
      st.players.forEach((p) => {
        const key = this.playerKeys.get(p.sessionId);
        if (!key) return;
        players.push({
          playerKey: key,
          playerName: p.name,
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
        });
      });

      await saveWorldSnapshot({
        roomCode: st.roomCode,
        roomName: st.roomName,
        hostUid: this.hostUid,
        worldTime: st.worldTime,
        dayCount: st.dayCount,
        weather: st.weather,
        escaped: st.escaped,
        objectivesJson: st.objectivesJson,
        structures,
        players,
      });
    } catch (error) {
      console.error('Background world save skipped:', error);
    }
  }
}
