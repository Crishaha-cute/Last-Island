import {
  Backpack,
  CheckCircle2,
  CloudRain,
  Compass,
  Droplets,
  Eye,
  Flame,
  Hammer,
  Heart,
  Map as MapIcon,
  Moon,
  Pause,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Sun,
  Users,
  Utensils,
  Volume2,
  VolumeX,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';
import { HOTBAR_SIZE, ITEMS, OBJECTIVES, STRUCTURES } from '../../shared/gameData.ts';
import type { IslandEngine } from '../../game/engine/IslandEngine.ts';
import { audioEngine } from '../../game/engine/AudioEngine.ts';
import { multiplayer } from '../../game/multiplayer/ColyseusClient.ts';
import { useGameStore } from '../../stores/gameStore.ts';
import { ItemIcon } from '../game/ItemIcon.tsx';
import { Button, Panel } from '../ui/primitives.tsx';

function formatClock(worldTime: number): { label: string; isNight: boolean } {
  const totalMinutes = Math.floor(((worldTime + 0.25) % 1) * 24 * 60);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  const isNight = worldTime < 0.22 || worldTime > 0.78;
  return {
    label: `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`,
    isNight,
  };
}

export function GameHUD({
  engineRef,
}: {
  engineRef: React.MutableRefObject<IslandEngine | null>;
}) {
  const localSessionId = useGameStore((s) => s.localSessionId);
  const players = useGameStore((s) => s.players);
  const roomCode = useGameStore((s) => s.roomCode);
  const worldTime = useGameStore((s) => s.worldTime);
  const dayCount = useGameStore((s) => s.dayCount);
  const weather = useGameStore((s) => s.weather);
  const escaped = useGameStore((s) => s.escaped);
  const objectives = useGameStore((s) => s.objectives);
  const selectedHotbarIndex = useGameStore((s) => s.selectedHotbarIndex);
  const setSelectedHotbarIndex = useGameStore((s) => s.setSelectedHotbarIndex);
  const buildModeStructure = useGameStore((s) => s.buildModeStructure);
  const setBuildMode = useGameStore((s) => s.setBuildMode);
  const rotateBuildMode = useGameStore((s) => s.rotateBuildMode);
  const interactionPrompt = useGameStore((s) => s.interactionPrompt);
  const nearCampfire = useGameStore((s) => s.nearCampfire);
  const nearWorkbench = useGameStore((s) => s.nearWorkbench);
  const modal = useGameStore((s) => s.modal);
  const toggleModal = useGameStore((s) => s.toggleModal);
  const setModal = useGameStore((s) => s.setModal);
  const settings = useGameStore((s) => s.settings);
  const setSettings = useGameStore((s) => s.setSettings);
  const toasts = useGameStore((s) => s.toasts);
  const poiBanner = useGameStore((s) => s.poiBanner);
  const damageFlash = useGameStore((s) => s.damageFlash);

  const me = localSessionId ? players[localSessionId] : null;
  const playerCount = Object.keys(players).length;
  const clock = formatClock(worldTime);

  const currentObjective =
    OBJECTIVES.find((o) => !objectives[o.id]) ?? OBJECTIVES[OBJECTIVES.length - 1];
  const completedCount = OBJECTIVES.filter((o) => objectives[o.id]).length;

  const handleHotbarClick = (idx: number) => {
    setSelectedHotbarIndex(idx);
    const slot = me?.inventory[idx];
    if (!slot) {
      setBuildMode(null);
      multiplayer.sendEquip('');
      return;
    }
    const def = ITEMS[slot.itemId];
    if (!def) return;
    if (def.structureType) {
      setBuildMode(def.structureType);
    } else if (def.equippable) {
      setBuildMode(null);
      multiplayer.sendEquip(slot.itemId);
    } else if (def.heal || def.hungerRestore || def.thirstRestore) {
      multiplayer.sendUseItem(slot.itemId);
    }
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none safe-inset">
      {/* Subtle red vignette on player damage */}
      {damageFlash > 0 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-200"
          style={{
            boxShadow: 'inset 0 0 110px rgba(239, 68, 68, 0.72)',
          }}
        />
      )}

      {/* TOP-LEFT: Compact Survival Vitals & World Clock */}
      {me && (
        <div className="absolute top-3 left-3 sm:top-4 sm:left-4 pointer-events-auto flex flex-col gap-2 w-[212px] sm:w-[236px]">
          <div className="rounded-xl bg-[#0b1619]/88 border border-[#f3efe6]/14 p-3 space-y-2">
            {/* Health */}
            <VitalBar
              icon={<Heart className="w-3.5 h-3.5 text-rose-400" />}
              label="HP"
              value={me.health}
              barColor="bg-rose-500"
            />
            {/* Hunger */}
            <VitalBar
              icon={<Utensils className="w-3.5 h-3.5 text-amber-400" />}
              label="Food"
              value={me.hunger}
              barColor="bg-amber-500"
            />
            {/* Thirst */}
            <VitalBar
              icon={<Droplets className="w-3.5 h-3.5 text-sky-400" />}
              label="Water"
              value={me.thirst}
              barColor="bg-sky-500"
            />
            {/* Stamina */}
            <VitalBar
              icon={<Zap className="w-3.5 h-3.5 text-emerald-400" />}
              label="Stam"
              value={me.stamina}
              barColor="bg-emerald-500"
            />

            {/* Day/Time + Weather + Temperature */}
            <div className="pt-1.5 border-t border-[#f3efe6]/10 flex items-center justify-between text-[11px] text-[#bfd0d2]">
              <span className="inline-flex items-center gap-1.5 font-mono-num">
                {clock.isNight ? (
                  <Moon className="w-3.5 h-3.5 text-indigo-300" />
                ) : (
                  <Sun className="w-3.5 h-3.5 text-amber-300" />
                )}
                <span>
                  Day {dayCount} · {clock.label}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 font-mono-num">
                {weather === 'tropical_rain' ? (
                  <CloudRain className="w-3.5 h-3.5 text-sky-300" />
                ) : (
                  <Wind className="w-3.5 h-3.5 text-teal-300" />
                )}
                <span>{Math.round(me.temperature)}°C</span>
              </span>
            </div>

            {(nearCampfire || nearWorkbench) && (
              <div className="flex items-center gap-2 text-[11px] text-amber-300 pt-0.5">
                {nearCampfire && (
                  <span className="inline-flex items-center gap-1">
                    <Flame className="w-3 h-3" /> Warmth &amp; Cook
                  </span>
                )}
                {nearWorkbench && (
                  <span className="inline-flex items-center gap-1">
                    <Hammer className="w-3 h-3" /> Workbench
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TOP-RIGHT: Utility Cluster & Compact Current Objective */}
      <div className="absolute top-3 right-3 sm:top-4 sm:right-4 pointer-events-auto flex flex-col items-end gap-2 max-w-[270px]">
        <div className="flex items-center gap-1.5 rounded-xl bg-[#0b1619]/88 border border-[#f3efe6]/14 p-1.5">
          <button
            type="button"
            onClick={() => toggleModal('players')}
            title="Survivors & Room Code (P)"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-[#142529] text-xs font-mono-num text-[#f3efe6] hover:bg-[#1d3439] transition-colors cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-teal-400" />
            <span>{playerCount}</span>
            <span className="hidden sm:inline text-[#95a8ab]">· {roomCode}</span>
          </button>

          <button
            type="button"
            onClick={() => toggleModal('map')}
            title="Island Map (M)"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg hover:bg-[#192c30] text-[#d5dfde] cursor-pointer"
          >
            <MapIcon className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              setSettings({
                cameraMode:
                  settings.cameraMode === 'third_person'
                    ? 'first_person'
                    : 'third_person',
              })
            }
            title="Toggle 3rd / 1st Person (V)"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg hover:bg-[#192c30] text-[#d5dfde] cursor-pointer"
          >
            <Eye className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              audioEngine.unlock();
              setSettings({ muted: !settings.muted });
            }}
            title="Toggle Sound"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg hover:bg-[#192c30] text-[#d5dfde] cursor-pointer"
          >
            {settings.muted ? (
              <VolumeX className="w-4 h-4 text-red-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-amber-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              document.exitPointerLock?.();
              toggleModal('pause');
            }}
            title="Pause Menu (Esc)"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg hover:bg-[#192c30] text-[#d5dfde] cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {/* Compact Objective Tracker */}
        <div className="hidden sm:block rounded-xl bg-[#0b1619]/86 border border-[#f3efe6]/12 px-3.5 py-2.5 text-left w-full">
          <div className="flex items-center justify-between text-[11px] text-amber-300 font-medium">
            <span className="inline-flex items-center gap-1">
              <Compass className="w-3.5 h-3.5" />
              Objective
            </span>
            <span className="font-mono-num text-[#9ab0b3]">
              {completedCount}/{OBJECTIVES.length}
            </span>
          </div>
          <div className="text-xs font-semibold text-[#f5f2ea] mt-1">
            {currentObjective.title}
          </div>
          <div className="text-[11px] text-[#a7b9bc] mt-0.5 leading-snug">
            {currentObjective.hint}
          </div>
        </div>
      </div>

      {/* CENTER: Crosshair Reticle + Context Interaction Prompt */}
      {modal === 'none' && me?.alive && (
        <div className="fixed inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-1.5 h-1.5 rounded-full bg-white/75 shadow" />
        </div>
      )}

      {/* POI Discovery Banner */}
      {poiBanner && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-20 w-[90vw] max-w-md pointer-events-none">
          <div className="rounded-xl bg-[#0b1619]/94 border border-amber-400/50 px-5 py-3 text-center shadow-2xl">
            <div className="text-[11px] font-semibold tracking-wider text-amber-300 uppercase">
              Location Discovered
            </div>
            <div className="font-display text-lg font-bold text-[#f8f5ec] mt-0.5">
              {poiBanner.name}
            </div>
            <p className="text-xs text-[#c7d4d6] mt-1">{poiBanner.clue}</p>
          </div>
        </div>
      )}

      {/* Interaction Prompt or Build Ghost Banner */}
      {modal === 'none' && me?.alive && buildModeStructure && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-2.5 rounded-xl bg-[#0b1619]/92 border border-amber-400/50 px-4 py-2 text-xs text-[#f3efe6] shadow-xl">
          <Hammer className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="font-semibold">
            Placing {STRUCTURES[buildModeStructure].name}
          </span>
          <span className="hidden sm:inline text-[#9eb2b5]">
            · [R] Rotate · [Click] Place · [Esc] Cancel
          </span>
          <Button size="sm" variant="secondary" onClick={rotateBuildMode}>
            <RotateCw className="w-3.5 h-3.5" />
          </Button>
          <Button
            size="sm"
            variant="primary"
            onClick={() => engineRef.current?.confirmBuildPlacement()}
          >
            Place
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setBuildMode(null)}>
            Cancel
          </Button>
        </div>
      )}

      {modal === 'none' && me?.alive && !buildModeStructure && interactionPrompt && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            onClick={() => engineRef.current?.triggerInteract()}
            className="inline-flex items-center gap-2.5 rounded-xl bg-[#0b1619]/92 border border-amber-400/55 px-4 py-2 text-xs font-semibold text-[#f8f5ec] hover:bg-[#142529] transition-colors cursor-pointer shadow-xl"
          >
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-amber-500 text-[#120d04] font-mono-num font-bold text-xs">
              E
            </span>
            <span>{interactionPrompt.label}</span>
          </button>
        </div>
      )}

      {/* Floating Loot / Event Toasts */}
      <div className="fixed right-4 bottom-28 sm:bottom-24 flex flex-col items-end gap-1.5 pointer-events-none max-w-xs">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border shadow-lg ${
              t.tone === 'error'
                ? 'bg-[#2a1215]/95 border-red-400/40 text-red-200'
                : t.tone === 'loot'
                  ? 'bg-[#0e201a]/95 border-emerald-400/40 text-emerald-200'
                  : t.tone === 'success'
                    ? 'bg-[#1c1d0e]/95 border-amber-400/45 text-amber-200'
                    : 'bg-[#0b1619]/92 border-[#f3efe6]/15 text-[#e6e2d8]'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* BOTTOM-CENTER: Hotbar + Quick Survival Menu Bar */}
      {me && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 pointer-events-auto flex flex-col items-center gap-1.5 max-w-[96vw]">
          <div className="flex items-center gap-1.5 rounded-xl bg-[#0b1619]/90 border border-[#f3efe6]/14 p-1.5 shadow-2xl">
            {/* 8 Hotbar Slots */}
            <div className="flex items-center gap-1">
              {Array.from({ length: HOTBAR_SIZE }).map((_, idx) => {
                const slot = me.inventory[idx];
                const def = slot ? ITEMS[slot.itemId] : null;
                const isSelected = selectedHotbarIndex === idx;
                const isEquipped =
                  Boolean(slot && me.equippedItemId === slot.itemId);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleHotbarClick(idx)}
                    title={def ? `${def.name} — ${def.description}` : `Slot ${idx + 1}`}
                    className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                      isSelected || isEquipped
                        ? 'bg-amber-500/20 border-amber-400'
                        : 'bg-[#122226] border-[#f3efe6]/12 hover:border-[#f3efe6]/30'
                    }`}
                  >
                    <span className="absolute top-0.5 left-1 text-[9px] font-mono-num text-[#8ca0a4]">
                      {idx + 1}
                    </span>
                    {slot && (
                      <>
                        <ItemIcon itemId={slot.itemId} className="w-5 h-5" />
                        {slot.quantity > 1 && (
                          <span className="absolute bottom-0.5 right-1 text-[10px] font-mono-num font-bold text-[#f8f5ec]">
                            {slot.quantity}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="w-px h-7 bg-[#f3efe6]/12 mx-0.5 hidden sm:block" />

            {/* Quick Drawer Triggers */}
            <div className="hidden sm:flex items-center gap-1">
              <DockButton
                active={modal === 'inventory'}
                icon={<Backpack className="w-4 h-4" />}
                label="Bag"
                hotkey="I"
                onClick={() => {
                  document.exitPointerLock?.();
                  toggleModal('inventory');
                }}
              />
              <DockButton
                active={modal === 'crafting'}
                icon={<Wrench className="w-4 h-4" />}
                label="Craft"
                hotkey="C"
                onClick={() => {
                  document.exitPointerLock?.();
                  toggleModal('crafting');
                }}
              />
              <DockButton
                active={modal === 'building'}
                icon={<Hammer className="w-4 h-4" />}
                label="Build"
                hotkey="B"
                onClick={() => {
                  document.exitPointerLock?.();
                  toggleModal('building');
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* DOWNED / RESPAWN OVERLAY */}
      {me && !me.alive && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70 pointer-events-auto">
          <Panel className="w-full max-w-sm p-6 text-center">
            <ShieldAlert className="w-10 h-10 text-red-400 mx-auto mb-3" />
            <h2 className="font-display text-2xl font-bold text-[#f8f5ec]">
              You Collapsed
            </h2>
            <p className="text-xs text-[#b7c7ca] mt-2 leading-relaxed">
              The island claimed your strength. Recover back at Shipwreck Cove and
              rejoin your fellow survivors.
            </p>
            <Button
              variant="primary"
              size="lg"
              className="w-full mt-5"
              onClick={() => multiplayer.sendRespawn()}
            >
              Respawn at Shipwreck Cove
            </Button>
          </Panel>
        </div>
      )}

      {/* ESCAPE VICTORY BANNER */}
      {escaped && modal === 'none' && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
          <div className="rounded-xl bg-[#0d221c]/95 border border-emerald-400/55 px-5 py-3 flex items-center gap-3 shadow-2xl">
            <Sparkles className="w-5 h-5 text-emerald-300 shrink-0" />
            <div className="text-xs">
              <div className="font-display font-bold text-sm text-emerald-200 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Rescue Signal Active — Island Escaped!
              </div>
              <div className="text-[#c1ded6]">
                A rescue ship has locked onto your beacon. Keep exploring or return to menu anytime.
              </div>
            </div>
            <Button size="sm" variant="secondary" onClick={() => setModal('pause')}>
              Menu
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function VitalBar({
  icon,
  label,
  value,
  barColor,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  barColor: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="flex items-center gap-2">
      <span className="shrink-0">{icon}</span>
      <span className="w-9 text-[11px] font-medium text-[#c8d5d6]">{label}</span>
      <div className="flex-1 h-2 rounded-full bg-[#192b2f] overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-150 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
      <span className="w-7 text-right text-[11px] font-mono-num text-[#e6e2d8]">
        {clamped}
      </span>
    </div>
  );
}

function DockButton({
  active,
  icon,
  label,
  hotkey,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  hotkey: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
        active
          ? 'bg-amber-500 text-[#120d04] border-amber-400'
          : 'bg-[#122226] text-[#e5e2d9] border-[#f3efe6]/12 hover:border-amber-400/50'
      }`}
    >
      {icon}
      <span>{label}</span>
      <span
        className={`text-[10px] font-mono-num px-1 rounded ${
          active ? 'bg-black/20 text-[#120d04]' : 'bg-white/10 text-[#9eb2b5]'
        }`}
      >
        {hotkey}
      </span>
    </button>
  );
}
