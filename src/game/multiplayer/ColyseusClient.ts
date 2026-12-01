import { Client, type Room } from '@colyseus/sdk';
import { ITEMS, OBJECTIVES } from '../../shared/gameData.ts';
import type {
  ChatEntry,
  EnemyData,
  EnemyKind,
  HatStyle,
  InventorySlot,
  PlayerAnimState,
  PlayerSnapshot,
  ResourceKind,
  ResourceNodeData,
  RoomListing,
  StructureData,
  StructureType,
  WeatherType,
} from '../../shared/types.ts';
import { useGameStore } from '../../stores/gameStore.ts';
import { audioEngine } from '../engine/AudioEngine.ts';

export type WorldEffectEvent = {
  kind: 'gather' | 'build' | 'hit';
  x: number;
  y: number;
  z: number;
  resourceKind?: string;
  structureType?: string;
  depleted?: boolean;
  damage?: number;
};

type EffectListener = (effect: WorldEffectEvent) => void;

let guestSessionKey = `g_${Math.random().toString(36).slice(2, 10)}`;

function getColyseusEndpoint(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}`;
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

class MultiplayerController {
  private client: Client | null = null;
  private room: Room | null = null;
  private effectListeners = new Set<EffectListener>();
  private lastMoveSentAt = 0;

  private ensureClient(): Client {
    if (!this.client) {
      this.client = new Client(getColyseusEndpoint());
    }
    return this.client;
  }

  onWorldEffect(listener: EffectListener): () => void {
    this.effectListeners.add(listener);
    return () => this.effectListeners.delete(listener);
  }

  get activeRoom(): Room | null {
    return this.room;
  }

  private buildJoinOptions(extra: Record<string, unknown> = {}) {
    const store = useGameStore.getState();
    return {
      playerName: store.character.name,
      outfitColor: store.character.outfitColor,
      hatStyle: store.character.hatStyle,
      idToken: store.auth.idToken || undefined,
      guestId: guestSessionKey,
      ...extra,
    };
  }

  async fetchActiveRooms(): Promise<RoomListing[]> {
    try {
      const res = await fetch('/api/rooms');
      if (!res.ok) return [];
      const data = await res.json();
      const rooms = Array.isArray(data.rooms) ? (data.rooms as RoomListing[]) : [];
      useGameStore.getState().setActiveRooms(rooms);
      return rooms;
    } catch {
      return [];
    }
  }

  async createRoom(opts: {
    roomName?: string;
    quickStart?: boolean;
    roomCode?: string;
  }): Promise<boolean> {
    const store = useGameStore.getState();
    store.setConnecting(true, null);
    try {
      await this.leaveRoom(true);
      const client = this.ensureClient();
      const room = await client.create(
        'island',
        this.buildJoinOptions({
          roomName: opts.roomName?.trim() || undefined,
          quickStart: Boolean(opts.quickStart),
          roomCode: opts.roomCode?.trim().toUpperCase() || undefined,
        }),
      );
      this.attachRoom(room);
      store.setConnecting(false, null);
      return true;
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not create island room.';
      store.setConnecting(false, message);
      store.pushToast(message, 'error');
      return false;
    }
  }

  async joinRoomByCode(rawCode: string): Promise<boolean> {
    const code = rawCode.trim().toUpperCase();
    const store = useGameStore.getState();
    if (!/^[A-Z0-9]{4,8}$/.test(code)) {
      store.setConnecting(false, 'Enter a valid 6-character room code.');
      return false;
    }
    store.setConnecting(true, null);
    try {
      const lookup = await fetch(`/api/rooms/lookup/${encodeURIComponent(code)}`);
      const payload = await lookup.json();
      if (!lookup.ok) {
        const msg = payload?.error || 'Island room not found.';
        store.setConnecting(false, msg);
        store.pushToast(msg, 'error');
        return false;
      }
      return await this.joinRoomById(payload.roomId);
    } catch {
      store.setConnecting(false, 'Network error looking up room code.');
      return false;
    }
  }

  async joinRoomById(roomId: string): Promise<boolean> {
    const store = useGameStore.getState();
    store.setConnecting(true, null);
    try {
      await this.leaveRoom(true);
      const client = this.ensureClient();
      const room = await client.joinById(roomId, this.buildJoinOptions());
      this.attachRoom(room);
      store.setConnecting(false, null);
      return true;
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Failed to join island session (room may be full or closed).';
      store.setConnecting(false, message);
      store.pushToast(message, 'error');
      return false;
    }
  }

  private attachRoom(room: Room) {
    this.room = room;

    const syncSnapshot = (rawState: any) => {
      if (!rawState) return;
      const players: Record<string, PlayerSnapshot> = {};
      rawState.players?.forEach((p: any, key: string) => {
        players[key] = {
          sessionId: p.sessionId,
          uid: p.uid || '',
          name: p.name || 'Survivor',
          outfitColor: p.outfitColor || '#d97706',
          hatStyle: (p.hatStyle || 'bandana') as HatStyle,
          isHost: Boolean(p.isHost),
          ready: Boolean(p.ready),
          x: Number(p.x) || 0,
          y: Number(p.y) || 0,
          z: Number(p.z) || 0,
          rotationY: Number(p.rotationY) || 0,
          animState: (p.animState || 'idle') as PlayerAnimState,
          equippedItemId: p.equippedItemId || '',
          health: Number(p.health) || 0,
          hunger: Number(p.hunger) || 0,
          thirst: Number(p.thirst) || 0,
          stamina: Number(p.stamina) || 0,
          temperature: Number(p.temperature) || 26,
          alive: Boolean(p.alive),
          inventory: safeParseJson<InventorySlot[]>(p.inventoryJson, []),
          discoveredPois: safeParseJson<string[]>(p.discoveredPoisJson, []),
        };
      });

      const resources: Record<string, ResourceNodeData> = {};
      rawState.resources?.forEach((r: any, key: string) => {
        resources[key] = {
          id: r.id,
          kind: r.kind as ResourceKind,
          x: Number(r.x),
          y: Number(r.y),
          z: Number(r.z),
          scale: Number(r.scale) || 1,
          rotationY: Number(r.rotationY) || 0,
          hp: Number(r.hp) || 0,
          maxHp: Number(r.maxHp) || 1,
          depleted: Boolean(r.depleted),
        };
      });

      const structures: Record<string, StructureData> = {};
      rawState.structures?.forEach((s: any, key: string) => {
        structures[key] = {
          id: s.id,
          type: s.type as StructureType,
          x: Number(s.x),
          y: Number(s.y),
          z: Number(s.z),
          rotationY: Number(s.rotationY) || 0,
          hp: Number(s.hp) || 100,
          maxHp: Number(s.maxHp) || 100,
          ownerName: s.ownerName || 'Survivor',
        };
      });

      const enemies: Record<string, EnemyData> = {};
      rawState.enemies?.forEach((e: any, key: string) => {
        enemies[key] = {
          id: e.id,
          kind: e.kind as EnemyKind,
          x: Number(e.x),
          y: Number(e.y),
          z: Number(e.z),
          rotationY: Number(e.rotationY) || 0,
          hp: Number(e.hp) || 0,
          maxHp: Number(e.maxHp) || 50,
          state: e.state || 'patrol',
          attackFlash: Number(e.attackFlash) || 0,
        };
      });

      const messages: ChatEntry[] = [];
      if (rawState.messages) {
        for (let i = 0; i < rawState.messages.length; i++) {
          const m = rawState.messages[i];
          if (!m) continue;
          messages.push({
            id: m.id,
            sender: m.sender,
            text: m.text,
            system: Boolean(m.system),
            timestamp: Number(m.timestamp) || Date.now(),
          });
        }
      }

      useGameStore.getState().applyRoomState({
        roomId: room.roomId,
        roomCode: rawState.roomCode || '',
        roomName: rawState.roomName || 'Tropical Island',
        localSessionId: room.sessionId,
        hostSessionId: rawState.hostSessionId || '',
        phase: rawState.phase === 'playing' ? 'playing' : 'lobby',
        worldTime: Number(rawState.worldTime ?? 0.32),
        dayCount: Number(rawState.dayCount ?? 1),
        weather: (rawState.weather || 'clear') as WeatherType,
        escaped: Boolean(rawState.escaped),
        objectives: safeParseJson<Record<string, boolean>>(
          rawState.objectivesJson,
          {},
        ),
        players,
        resources,
        structures,
        enemies,
        messages,
      });
    };

    room.onStateChange((state) => {
      syncSnapshot(state);
    });

    room.onMessage('toast', (msg: { type?: string; text?: string }) => {
      if (!msg?.text) return;
      const tone =
        msg.type === 'error'
          ? 'error'
          : msg.type === 'success'
            ? 'success'
            : 'info';
      useGameStore.getState().pushToast(msg.text, tone);
    });

    room.onMessage(
      'gatherResult',
      (msg: { gained?: Array<{ itemId: string; quantity: number }> }) => {
        if (!Array.isArray(msg?.gained)) return;
        const summary = msg.gained
          .map((g) => `+${g.quantity} ${ITEMS[g.itemId]?.name ?? g.itemId}`)
          .join('  ');
        if (summary) {
          useGameStore.getState().pushToast(summary, 'loot');
        }
      },
    );

    room.onMessage(
      'craftResult',
      (msg: { itemId?: string; quantity?: number }) => {
        const name = ITEMS[msg?.itemId ?? '']?.name ?? 'Item';
        audioEngine.playCraft();
        useGameStore
          .getState()
          .pushToast(`Crafted ${msg?.quantity ?? 1}× ${name}`, 'success');
      },
    );

    room.onMessage(
      'poiDiscovered',
      (msg: { id: string; name: string; clue: string }) => {
        audioEngine.playObjective();
        useGameStore.getState().setPoiBanner(msg);
      },
    );

    room.onMessage('objectiveCompleted', (msg: { id: string }) => {
      const obj = OBJECTIVES.find((o) => o.id === msg?.id);
      if (obj) {
        audioEngine.playObjective();
        useGameStore
          .getState()
          .pushToast(`Objective Complete: ${obj.title}`, 'success');
      }
    });

    room.onMessage('playerHit', (msg: { damage?: number }) => {
      audioEngine.playPlayerHurt();
      useGameStore.getState().triggerDamageFlash();
      if (msg?.damage) {
        useGameStore
          .getState()
          .pushToast(`Took ${msg.damage} damage!`, 'error');
      }
    });

    room.onMessage('worldEffect', (effect: WorldEffectEvent) => {
      if (effect.kind === 'build') audioEngine.playBuild();
      if (effect.kind === 'hit') audioEngine.playHit();
      for (const listener of this.effectListeners) {
        listener(effect);
      }
    });

    room.onLeave((code) => {
      const wasActive = this.room === room;
      if (wasActive) {
        this.room = null;
        useGameStore.getState().resetRoomState();
        if (code !== 1000 && code !== 4000) {
          useGameStore
            .getState()
            .pushToast('Disconnected from island server.', 'error');
        }
      }
    });
  }

  async leaveRoom(silent = false) {
    if (this.room) {
      const old = this.room;
      this.room = null;
      try {
        await old.leave();
      } catch {
        // Ignore already-closed socket
      }
    }
    if (!silent) {
      useGameStore.getState().resetRoomState();
    }
  }

  sendReady(ready: boolean) {
    this.room?.send('ready', { ready });
  }

  sendStartGame() {
    this.room?.send('startGame');
  }

  sendMove(payload: {
    x: number;
    y: number;
    z: number;
    rotationY: number;
    animState: PlayerAnimState;
    sprinting: boolean;
  }) {
    if (!this.room) return;
    const now = performance.now();
    if (now - this.lastMoveSentAt < 50) return; // 20 Hz network tick
    this.lastMoveSentAt = now;
    this.room.send('move', payload);
  }

  sendGather(nodeId: string) {
    this.room?.send('gather', { nodeId });
  }

  sendDrinkFreshwater() {
    audioEngine.playDrink();
    this.room?.send('drinkFreshwater');
  }

  sendCraft(recipeId: string) {
    this.room?.send('craft', { recipeId });
  }

  sendUseItem(itemId: string) {
    this.room?.send('useItem', { itemId });
  }

  sendDropItem(itemId: string, quantity = 1) {
    this.room?.send('dropItem', { itemId, quantity });
  }

  sendEquip(itemId: string) {
    this.room?.send('equip', { itemId });
  }

  sendBuild(type: StructureType, x: number, z: number, rotationY: number) {
    this.room?.send('build', { type, x, z, rotationY });
  }

  sendAttack() {
    audioEngine.playSwing();
    this.room?.send('attack');
  }

  sendRespawn() {
    this.room?.send('respawn');
  }

  sendChat(text: string) {
    if (!text.trim()) return;
    this.room?.send('chat', { text: text.trim() });
  }
}

export const multiplayer = new MultiplayerController();
