import { Check, Copy, Crown, LogOut, Play, Users } from 'lucide-react';
import { useState } from 'react';
import { MAX_PLAYERS_PER_ROOM } from '../../shared/gameData.ts';
import { useGameStore } from '../../stores/gameStore.ts';
import { audioEngine } from '../../game/engine/AudioEngine.ts';
import { multiplayer } from '../../game/multiplayer/ColyseusClient.ts';
import { Button, Panel } from '../ui/primitives.tsx';

export function LobbyOverlay() {
  const roomName = useGameStore((s) => s.roomName);
  const roomCode = useGameStore((s) => s.roomCode);
  const playersMap = useGameStore((s) => s.players);
  const localSessionId = useGameStore((s) => s.localSessionId);
  const hostSessionId = useGameStore((s) => s.hostSessionId);
  const pushToast = useGameStore((s) => s.pushToast);

  const [copied, setCopied] = useState(false);

  const players = Object.values(playersMap);
  const localPlayer = localSessionId ? playersMap[localSessionId] : null;
  const isHost = Boolean(localSessionId && localSessionId === hostSessionId);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      pushToast(`Copied room code ${roomCode}`, 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast(`Room code: ${roomCode}`, 'info');
    }
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center p-4 bg-black/45">
      <Panel className="w-full max-w-2xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#f3efe6]/12">
          <div>
            <div className="text-xs font-medium text-amber-300">
              Expedition Lobby
            </div>
            <h2 className="font-display text-2xl font-bold text-[#f8f5ec] mt-0.5">
              {roomName || 'Tropical Island'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="px-3.5 py-2 rounded-lg bg-[#122226] border border-amber-400/35 flex items-center gap-2.5">
              <span className="text-xs text-[#9cb0b3]">Room Code</span>
              <span className="font-mono-num text-base font-bold tracking-widest text-amber-300">
                {roomCode}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                aria-label="Copy room code"
                className="text-[#c8d5d6] hover:text-amber-300 cursor-pointer"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Connected Players List */}
        <div className="my-5">
          <div className="flex items-center justify-between text-xs text-[#9cb0b3] mb-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#d5dfde]">
              <Users className="w-4 h-4 text-teal-400" />
              Connected Survivors
            </span>
            <span className="font-mono-num">
              {players.length} / {MAX_PLAYERS_PER_ROOM} Slots
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {players.map((p) => {
              const isMe = p.sessionId === localSessionId;
              return (
                <div
                  key={p.sessionId}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-[#122226] border border-[#f3efe6]/12"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/30"
                      style={{ backgroundColor: p.outfitColor }}
                    />
                    <span className="text-sm font-medium text-[#f3efe6] truncate">
                      {p.name}
                      {isMe && (
                        <span className="text-xs text-[#9cb0b3] ml-1">(You)</span>
                      )}
                    </span>
                    {p.isHost && (
                      <Crown
                        className="w-3.5 h-3.5 text-amber-400 shrink-0"
                        aria-label="Host"
                      />
                    )}
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      p.ready ? 'text-emerald-400' : 'text-[#8ea1a5]'
                    }`}
                  >
                    {p.ready ? 'Ready' : 'Preparing'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#f3efe6]/12">
          <Button
            variant="ghost"
            onClick={() => void multiplayer.leaveRoom()}
          >
            <LogOut className="w-4 h-4" />
            <span>Leave Room</span>
          </Button>

          <div className="flex items-center gap-2.5">
            {!isHost && localPlayer && (
              <Button
                variant={localPlayer.ready ? 'secondary' : 'primary'}
                onClick={() => multiplayer.sendReady(!localPlayer.ready)}
              >
                <Check className="w-4 h-4" />
                <span>{localPlayer.ready ? 'Ready' : 'Mark Ready'}</span>
              </Button>
            )}

            {isHost ? (
              <Button
                variant="primary"
                size="lg"
                onClick={() => {
                  audioEngine.unlock();
                  multiplayer.sendStartGame();
                }}
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Start Game</span>
              </Button>
            ) : (
              <span className="text-xs text-[#9cb0b3]">
                Waiting for host to launch the island...
              </span>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
