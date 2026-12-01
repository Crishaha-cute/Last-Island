import { Plus, RefreshCw, Save, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { refreshSavedWorlds } from '../../hooks/useAuthSync.ts';
import { useGameStore } from '../../stores/gameStore.ts';
import { multiplayer } from '../../game/multiplayer/ColyseusClient.ts';
import { Button, Input, Panel } from '../ui/primitives.tsx';

export function MultiplayerModal() {
  const setModal = useGameStore((s) => s.setModal);
  const connecting = useGameStore((s) => s.connecting);
  const connectionError = useGameStore((s) => s.connectionError);
  const activeRooms = useGameStore((s) => s.activeRooms);
  const savedWorlds = useGameStore((s) => s.savedWorlds);
  const character = useGameStore((s) => s.character);
  const auth = useGameStore((s) => s.auth);

  const [tab, setTab] = useState<'create' | 'join' | 'saved'>('create');
  const [roomName, setRoomName] = useState(`${character.name}'s Expedition`);
  const [joinCode, setJoinCode] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void multiplayer.fetchActiveRooms();
    if (auth.uid) {
      void refreshSavedWorlds();
    }
  }, [auth.uid]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await multiplayer.fetchActiveRooms();
    setRefreshing(false);
  };

  const handleCreate = async () => {
    await multiplayer.createRoom({
      roomName: roomName.trim() || `${character.name}'s Island`,
      quickStart: false,
    });
  };

  const handleJoinCode = async () => {
    await multiplayer.joinRoomByCode(joinCode);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/60 pointer-events-auto">
      <Panel className="w-full max-w-2xl p-6 max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-xl font-bold">Multiplayer Islands</h2>
            <p className="text-xs text-[#9cb0b3] mt-0.5">
              Create a co-op island lobby (2–8 survivors) or join friends via room code.
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setModal('none')}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Segmented Tabs */}
        <div className="flex gap-1.5 p-1 rounded-lg bg-[#122226] mb-5 w-fit">
          <button
            type="button"
            onClick={() => setTab('create')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'create'
                ? 'bg-amber-500 text-[#120d04]'
                : 'text-[#bfd0d2] hover:text-white'
            }`}
          >
            Create Room
          </button>
          <button
            type="button"
            onClick={() => setTab('join')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'join'
                ? 'bg-amber-500 text-[#120d04]'
                : 'text-[#bfd0d2] hover:text-white'
            }`}
          >
            Join Room ({activeRooms.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'saved'
                ? 'bg-amber-500 text-[#120d04]'
                : 'text-[#bfd0d2] hover:text-white'
            }`}
          >
            Saved Worlds ({savedWorlds.length})
          </button>
        </div>

        {connectionError && (
          <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-red-500/15 border border-red-400/35 text-xs text-red-200">
            {connectionError}
          </div>
        )}

        <div className="overflow-y-auto island-scroll pr-1 flex-1">
          {tab === 'create' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#cbd6d8] mb-1.5">
                  Island Session Name
                </label>
                <Input
                  value={roomName}
                  maxLength={36}
                  onChange={(e) => setRoomName(e.target.value)}
                  placeholder="e.g. Meridian Survivors"
                />
              </div>

              <div className="rounded-lg bg-[#122226] border border-[#f3efe6]/10 p-4 text-xs text-[#b5c7ca] space-y-1.5">
                <div className="flex justify-between">
                  <span>Room Capacity</span>
                  <span className="font-mono-num text-[#f3efe6]">Up to 8 Players</span>
                </div>
                <div className="flex justify-between">
                  <span>World Simulation</span>
                  <span className="text-[#f3efe6]">Server-Authoritative Colyseus</span>
                </div>
                <div className="flex justify-between">
                  <span>Persistence</span>
                  <span className="text-[#f3efe6]">PostgreSQL World Auto-Save</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={() => setModal('none')}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={connecting}
                  onClick={() => void handleCreate()}
                >
                  <Plus className="w-4 h-4" />
                  <span>{connecting ? 'Creating Room...' : 'Create Lobby'}</span>
                </Button>
              </div>
            </div>
          )}

          {tab === 'join' && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-[#cbd6d8] mb-1.5">
                  Join by 6-Character Room Code
                </label>
                <div className="flex gap-2">
                  <Input
                    value={joinCode}
                    maxLength={8}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="e.g. K7M9QP"
                    className="font-mono-num uppercase tracking-widest"
                  />
                  <Button
                    variant="primary"
                    disabled={connecting || !joinCode.trim()}
                    onClick={() => void handleJoinCode()}
                  >
                    Join
                  </Button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-[#cbd6d8]">
                    Active Online Islands
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleRefresh()}
                    disabled={refreshing}
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                    />
                    <span>Refresh</span>
                  </Button>
                </div>

                {activeRooms.length === 0 ? (
                  <div className="rounded-lg bg-[#122226] border border-[#f3efe6]/10 p-6 text-center text-xs text-[#9cb0b3]">
                    No open island sessions right now. Create a new room to host your squad!
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeRooms.map((r) => {
                      const full = r.clients >= r.maxClients;
                      return (
                        <div
                          key={r.roomId}
                          className="flex items-center justify-between gap-3 rounded-lg bg-[#122226] border border-[#f3efe6]/12 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-[#f3efe6] truncate">
                              {r.roomName}
                            </div>
                            <div className="text-xs text-[#9cb0b3] flex items-center gap-2 mt-0.5">
                              <span className="font-mono-num text-amber-300">
                                {r.roomCode}
                              </span>
                              <span>·</span>
                              <span>
                                {r.phase === 'playing' ? `In Progress (Day ${r.dayCount})` : 'In Lobby'}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="inline-flex items-center gap-1 text-xs font-mono-num text-[#cbd6d8]">
                              <Users className="w-3.5 h-3.5 text-teal-400" />
                              {r.clients}/{r.maxClients}
                            </span>
                            <Button
                              size="sm"
                              variant={full ? 'secondary' : 'primary'}
                              disabled={full || connecting}
                              onClick={() => void multiplayer.joinRoomById(r.roomId)}
                            >
                              {full ? 'Full' : 'Join'}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-3">
              {!auth.uid ? (
                <div className="rounded-lg bg-[#122226] border border-[#f3efe6]/10 p-6 text-center text-xs text-[#a5b9bc]">
                  Sign in with Google from the top-right bar to resume your saved PostgreSQL island worlds across sessions.
                </div>
              ) : savedWorlds.length === 0 ? (
                <div className="rounded-lg bg-[#122226] border border-[#f3efe6]/10 p-6 text-center text-xs text-[#a5b9bc]">
                  No saved worlds yet. Structures and inventories auto-save whenever you host an island.
                </div>
              ) : (
                savedWorlds.map((w) => (
                  <div
                    key={w.roomCode}
                    className="flex items-center justify-between gap-3 rounded-lg bg-[#122226] border border-[#f3efe6]/12 px-4 py-3"
                  >
                    <div>
                      <div className="font-semibold text-sm text-[#f3efe6] flex items-center gap-2">
                        <Save className="w-3.5 h-3.5 text-amber-400" />
                        <span>{w.roomName}</span>
                      </div>
                      <div className="text-xs text-[#9cb0b3] mt-0.5 flex items-center gap-2">
                        <span className="font-mono-num text-amber-300">
                          {w.roomCode}
                        </span>
                        <span>·</span>
                        <span>Day {w.dayCount}</span>
                        {w.escaped && (
                          <>
                            <span>·</span>
                            <span className="text-emerald-400">Escaped</span>
                          </>
                        )}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={connecting}
                      onClick={() =>
                        void multiplayer.createRoom({
                          roomName: w.roomName,
                          roomCode: w.roomCode,
                          quickStart: false,
                        })
                      }
                    >
                      Host Saved World
                    </Button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </Panel>
    </div>
  );
}
