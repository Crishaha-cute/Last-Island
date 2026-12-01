import {
  Check,
  Compass,
  Copy,
  Crown,
  Flame,
  Hammer,
  LogOut,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  CRAFTING_RECIPES,
  INVENTORY_SIZE,
  ITEMS,
  POINTS_OF_INTEREST,
  STRUCTURES,
} from '../../shared/gameData.ts';
import type { InventorySlot, StructureType } from '../../shared/types.ts';
import { ISLAND_RADIUS, LAGOON_CENTER, LAGOON_RADIUS } from '../../shared/worldMath.ts';
import { persistProfileToServer } from '../../hooks/useAuthSync.ts';
import { multiplayer } from '../../game/multiplayer/ColyseusClient.ts';
import { useGameStore } from '../../stores/gameStore.ts';
import { ItemIcon } from '../game/ItemIcon.tsx';
import { Button, Input, Panel, SliderField } from '../ui/primitives.tsx';

function countInInventory(inv: InventorySlot[], itemId: string): number {
  return inv.reduce((sum, s) => (s.itemId === itemId ? sum + s.quantity : sum), 0);
}

export function GameModals() {
  const modal = useGameStore((s) => s.modal);
  const setModal = useGameStore((s) => s.setModal);

  if (modal === 'none') return null;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55 pointer-events-auto">
      {modal === 'inventory' && <InventoryDrawer onClose={() => setModal('none')} />}
      {modal === 'crafting' && <CraftingDrawer onClose={() => setModal('none')} />}
      {modal === 'building' && <BuildingDrawer onClose={() => setModal('none')} />}
      {modal === 'map' && <IslandMapDrawer onClose={() => setModal('none')} />}
      {modal === 'players' && <PlayersDrawer onClose={() => setModal('none')} />}
      {modal === 'pause' && <PauseDrawer onClose={() => setModal('none')} />}
    </div>
  );
}

function InventoryDrawer({ onClose }: { onClose: () => void }) {
  const localSessionId = useGameStore((s) => s.localSessionId);
  const players = useGameStore((s) => s.players);
  const setBuildMode = useGameStore((s) => s.setBuildMode);
  const me = localSessionId ? players[localSessionId] : null;
  const [selectedIdx, setSelectedIdx] = useState(0);

  if (!me) return null;
  const selectedSlot = me.inventory[selectedIdx] ?? null;
  const selectedDef = selectedSlot ? ITEMS[selectedSlot.itemId] : null;

  return (
    <Panel className="w-full max-w-3xl p-5 max-h-[86vh] flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-[#f3efe6]/12">
        <div>
          <h2 className="font-display text-xl font-bold">Survivor Backpack</h2>
          <p className="text-xs text-[#9cb0b3]">
            {me.inventory.length} / {INVENTORY_SIZE} slots used · First 8 slots appear on your hotbar.
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4 flex-1 overflow-hidden">
        <div className="md:col-span-2 grid grid-cols-4 sm:grid-cols-6 gap-2 overflow-y-auto island-scroll pr-1 content-start">
          {Array.from({ length: INVENTORY_SIZE }).map((_, idx) => {
            const slot = me.inventory[idx];
            const isSelected = selectedIdx === idx;
            const isEquipped = Boolean(slot && me.equippedItemId === slot.itemId);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`relative aspect-square rounded-lg border flex flex-col items-center justify-center p-1 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500/20 border-amber-400'
                    : isEquipped
                      ? 'bg-teal-500/15 border-teal-400/50'
                      : 'bg-[#122226] border-[#f3efe6]/12 hover:border-[#f3efe6]/30'
                }`}
              >
                {idx < 8 && (
                  <span className="absolute top-1 left-1.5 text-[9px] font-mono-num text-[#7f9498]">
                    {idx + 1}
                  </span>
                )}
                {slot && (
                  <>
                    <ItemIcon itemId={slot.itemId} className="w-6 h-6" />
                    <span className="text-[10px] font-mono-num font-bold text-[#f8f5ec] mt-1">
                      {slot.quantity}
                    </span>
                  </>
                )}
              </button>
            );
          })}
        </div>

        {/* Item Inspector */}
        <div className="rounded-xl bg-[#122226] border border-[#f3efe6]/12 p-4 flex flex-col justify-between">
          {selectedSlot && selectedDef ? (
            <>
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-11 h-11 rounded-lg bg-[#0b1619] border border-[#f3efe6]/14 flex items-center justify-center">
                    <ItemIcon itemId={selectedDef.id} className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-[#f8f5ec]">
                      {selectedDef.name}
                    </div>
                    <div className="text-[11px] text-[#9cb0b3] font-mono-num">
                      Qty {selectedSlot.quantity} / {selectedDef.maxStack} ·{' '}
                      {selectedDef.category}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[#c6d3d6] leading-relaxed">
                  {selectedDef.description}
                </p>

                <div className="mt-3 space-y-1 text-xs text-amber-300 font-mono-num">
                  {selectedDef.damage && <div>Damage: {selectedDef.damage}</div>}
                  {selectedDef.heal && (
                    <div>
                      Health: {selectedDef.heal > 0 ? `+${selectedDef.heal}` : selectedDef.heal}
                    </div>
                  )}
                  {selectedDef.hungerRestore && (
                    <div>Hunger: +{selectedDef.hungerRestore}</div>
                  )}
                  {selectedDef.thirstRestore && (
                    <div>Thirst: +{selectedDef.thirstRestore}</div>
                  )}
                </div>
              </div>

              <div className="space-y-2 mt-4 pt-3 border-t border-[#f3efe6]/10">
                {selectedDef.structureType && (
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() => {
                      setBuildMode(selectedDef.structureType!);
                    }}
                  >
                    <Hammer className="w-4 h-4" />
                    Place Structure
                  </Button>
                )}
                {selectedDef.equippable && (
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() => multiplayer.sendEquip(selectedDef.id)}
                  >
                    {me.equippedItemId === selectedDef.id ? 'Equipped' : 'Equip Item'}
                  </Button>
                )}
                {(selectedDef.heal ||
                  selectedDef.hungerRestore ||
                  selectedDef.thirstRestore) && (
                  <Button
                    variant="primary"
                    className="w-full"
                    onClick={() => multiplayer.sendUseItem(selectedDef.id)}
                  >
                    Consume / Use
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-red-300 hover:text-red-200"
                  onClick={() => multiplayer.sendDropItem(selectedDef.id, 1)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Drop 1
                </Button>
              </div>
            </>
          ) : (
            <div className="text-xs text-[#8ea2a6] my-auto text-center">
              Select an item slot to inspect, equip, consume, or drop it.
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

function CraftingDrawer({ onClose }: { onClose: () => void }) {
  const localSessionId = useGameStore((s) => s.localSessionId);
  const players = useGameStore((s) => s.players);
  const nearCampfire = useGameStore((s) => s.nearCampfire);
  const nearWorkbench = useGameStore((s) => s.nearWorkbench);
  const me = localSessionId ? players[localSessionId] : null;
  const [cat, setCat] = useState<string>('all');

  if (!me) return null;

  const categories = [
    { id: 'all', label: 'All' },
    { id: 'tools', label: 'Tools' },
    { id: 'weapons', label: 'Weapons' },
    { id: 'survival', label: 'Survival' },
    { id: 'utilities', label: 'Utilities' },
    { id: 'building', label: 'Building' },
    { id: 'escape', label: 'Escape' },
  ];

  const recipes =
    cat === 'all'
      ? CRAFTING_RECIPES
      : CRAFTING_RECIPES.filter((r) => r.category === cat);

  return (
    <Panel className="w-full max-w-3xl p-5 max-h-[86vh] flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-[#f3efe6]/12">
        <div>
          <h2 className="font-display text-xl font-bold">Crafting Bench</h2>
          <div className="flex items-center gap-3 text-xs text-[#9cb0b3] mt-0.5">
            <span>Server-validated survival recipes</span>
            {nearCampfire && (
              <span className="inline-flex items-center gap-1 text-amber-300">
                <Flame className="w-3.5 h-3.5" /> Campfire Nearby
              </span>
            )}
            {nearWorkbench && (
              <span className="inline-flex items-center gap-1 text-teal-300">
                <Hammer className="w-3.5 h-3.5" /> Workbench Nearby
              </span>
            )}
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 mt-3 mb-4">
        {categories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCat(c.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              cat === c.id
                ? 'bg-amber-500 text-[#120d04]'
                : 'bg-[#122226] text-[#bfd0d2] hover:text-white'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 overflow-y-auto island-scroll pr-1 flex-1">
        {recipes.map((recipe) => {
          const itemDef = ITEMS[recipe.resultItemId];
          const stationOk =
            recipe.station === 'none' ||
            (recipe.station === 'campfire' && nearCampfire) ||
            (recipe.station === 'workbench' && nearWorkbench);
          const hasAllIngredients = recipe.ingredients.every(
            (ing) => countInInventory(me.inventory, ing.itemId) >= ing.quantity,
          );
          const canCraft = stationOk && hasAllIngredients;

          return (
            <div
              key={recipe.id}
              className="rounded-xl bg-[#122226] border border-[#f3efe6]/12 p-3.5 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-[#0b1619] border border-[#f3efe6]/12 flex items-center justify-center shrink-0">
                      <ItemIcon itemId={recipe.resultItemId} className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-[#f8f5ec]">
                        {itemDef?.name ?? recipe.resultItemId}
                        {recipe.resultQty > 1 && (
                          <span className="text-amber-300 font-mono-num ml-1">
                            ×{recipe.resultQty}
                          </span>
                        )}
                      </div>
                      {recipe.station !== 'none' && (
                        <div
                          className={`text-[11px] ${
                            stationOk ? 'text-emerald-400' : 'text-amber-400'
                          }`}
                        >
                          Requires nearby{' '}
                          {recipe.station === 'campfire' ? 'Campfire' : 'Workbench'}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[#a5b9bc] mt-2 leading-snug">
                  {recipe.description}
                </p>

                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2.5 text-[11px] font-mono-num">
                  {recipe.ingredients.map((ing) => {
                    const owned = countInInventory(me.inventory, ing.itemId);
                    const ok = owned >= ing.quantity;
                    return (
                      <span
                        key={ing.itemId}
                        className={ok ? 'text-emerald-300' : 'text-red-300'}
                      >
                        {ITEMS[ing.itemId]?.name ?? ing.itemId}: {owned}/{ing.quantity}
                      </span>
                    );
                  })}
                </div>
              </div>

              <Button
                size="sm"
                variant={canCraft ? 'primary' : 'secondary'}
                disabled={!canCraft}
                onClick={() => multiplayer.sendCraft(recipe.id)}
                className="w-full"
              >
                {canCraft
                  ? 'Craft'
                  : !stationOk
                    ? `Need ${recipe.station}`
                    : 'Missing Materials'}
              </Button>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function BuildingDrawer({ onClose }: { onClose: () => void }) {
  const localSessionId = useGameStore((s) => s.localSessionId);
  const players = useGameStore((s) => s.players);
  const setBuildMode = useGameStore((s) => s.setBuildMode);
  const me = localSessionId ? players[localSessionId] : null;
  if (!me) return null;

  const list = Object.values(STRUCTURES);

  return (
    <Panel className="w-full max-w-3xl p-5 max-h-[86vh] flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-[#f3efe6]/12">
        <div>
          <h2 className="font-display text-xl font-bold">Settlement Building</h2>
          <p className="text-xs text-[#9cb0b3]">
            Select any structure to enter 3D preview mode. Uses crafted kits first or raw materials directly.
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 overflow-y-auto island-scroll pr-1 flex-1">
        {list.map((st) => {
          const kitCount = countInInventory(me.inventory, st.type);
          const hasMaterials = st.ingredients.every(
            (ing) => countInInventory(me.inventory, ing.itemId) >= ing.quantity,
          );
          const ready = kitCount > 0 || hasMaterials;

          return (
            <div
              key={st.type}
              className="rounded-xl bg-[#122226] border border-[#f3efe6]/12 p-3.5 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-[#0b1619] border border-[#f3efe6]/12 flex items-center justify-center">
                      <ItemIcon itemId={st.type} className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-semibold text-sm text-[#f8f5ec]">
                        {st.name}
                      </div>
                      {kitCount > 0 && (
                        <div className="text-[11px] text-emerald-400 font-mono-num">
                          {kitCount} ready kit in bag
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[#a5b9bc] mt-2">{st.description}</p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[11px] font-mono-num">
                  {st.ingredients.map((ing) => {
                    const owned = countInInventory(me.inventory, ing.itemId);
                    return (
                      <span
                        key={ing.itemId}
                        className={
                          owned >= ing.quantity || kitCount > 0
                            ? 'text-emerald-300'
                            : 'text-red-300'
                        }
                      >
                        {ITEMS[ing.itemId]?.name}: {owned}/{ing.quantity}
                      </span>
                    );
                  })}
                </div>
              </div>

              <Button
                size="sm"
                variant={ready ? 'primary' : 'secondary'}
                disabled={!ready}
                onClick={() => setBuildMode(st.type as StructureType)}
                className="w-full"
              >
                <Hammer className="w-3.5 h-3.5" />
                {ready ? 'Preview & Place' : 'Insufficient Resources'}
              </Button>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function IslandMapDrawer({ onClose }: { onClose: () => void }) {
  const players = useGameStore((s) => s.players);
  const localSessionId = useGameStore((s) => s.localSessionId);
  const structures = useGameStore((s) => s.structures);

  const me = localSessionId ? players[localSessionId] : null;
  const discovered = new Set(me?.discoveredPois ?? ['shipwreck']);

  const toMapCoord = (val: number) => ((val + ISLAND_RADIUS + 14) / ((ISLAND_RADIUS + 14) * 2)) * 100;

  return (
    <Panel className="w-full max-w-2xl p-5 max-h-[88vh] flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-[#f3efe6]/12">
        <div className="flex items-center gap-2">
          <Compass className="w-5 h-5 text-amber-400" />
          <div>
            <h2 className="font-display text-xl font-bold">Island Chart</h2>
            <p className="text-xs text-[#9cb0b3]">
              Live positions of teammates, built camp structures, and landmarks.
            </p>
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mt-4">
        {/* Stylized SVG Island Topographic Map */}
        <div className="md:col-span-3 relative aspect-square rounded-xl overflow-hidden bg-[#0c3547] border border-[#f3efe6]/16">
          <svg viewBox="0 0 100 100" className="w-full h-full">
            {/* Island Sand Shelf */}
            <circle cx="50" cy="50" r="41" fill="#c7b285" opacity="0.92" />
            {/* Lush Jungle Interior */}
            <circle cx="50" cy="49" r="34" fill="#3a6b35" />
            {/* Highland Ridge */}
            <ellipse cx="52" cy="27" rx="16" ry="11" fill="#4f5f4b" opacity="0.85" />
            {/* Emerald Lagoon */}
            <circle
              cx={toMapCoord(LAGOON_CENTER.x)}
              cy={toMapCoord(LAGOON_CENTER.z)}
              r={(LAGOON_RADIUS / (ISLAND_RADIUS * 2)) * 100}
              fill="#14b8a6"
              stroke="#99f6e4"
              strokeWidth="0.6"
            />

            {/* Built Structures */}
            {Object.values(structures).map((s) => (
              <rect
                key={s.id}
                x={toMapCoord(s.x) - 1.1}
                y={toMapCoord(s.z) - 1.1}
                width="2.2"
                height="2.2"
                fill={s.type === 'campfire' ? '#f97316' : s.type === 'signal_beacon' ? '#38bdf8' : '#e2b675'}
              />
            ))}

            {/* POIs */}
            {POINTS_OF_INTEREST.map((poi) => {
              const cx = toMapCoord(poi.x);
              const cy = toMapCoord(poi.z);
              const found = discovered.has(poi.id);
              return (
                <g key={poi.id}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r="2.4"
                    fill={found ? poi.color : '#1e293b'}
                    stroke="#f8f5ec"
                    strokeWidth="0.7"
                  />
                  <text
                    x={cx}
                    y={cy - 3.6}
                    textAnchor="middle"
                    fontSize="3.1"
                    fill="#f8f5ec"
                    fontWeight="600"
                  >
                    {found ? poi.name.split(' ')[0] : '?'}
                  </text>
                </g>
              );
            })}

            {/* Live Survivors */}
            {Object.values(players).map((p) => {
              const cx = toMapCoord(p.x);
              const cy = toMapCoord(p.z);
              const isMe = p.sessionId === localSessionId;
              return (
                <g key={p.sessionId}>
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isMe ? 2.6 : 2.1}
                    fill={isMe ? '#f59e0b' : p.outfitColor}
                    stroke="#ffffff"
                    strokeWidth="0.9"
                  />
                </g>
              );
            })}
          </svg>
          <span className="absolute top-2 left-1/2 -translate-x-1/2 text-[10px] font-mono-num font-bold text-[#f3efe6]/80">
            N
          </span>
        </div>

        {/* Landmarks Legend */}
        <div className="md:col-span-2 space-y-2 overflow-y-auto island-scroll max-h-[340px]">
          {POINTS_OF_INTEREST.map((poi) => {
            const found = discovered.has(poi.id);
            return (
              <div
                key={poi.id}
                className="rounded-lg bg-[#122226] border border-[#f3efe6]/10 p-2.5 text-xs"
              >
                <div className="flex items-center gap-2 font-semibold text-[#f8f5ec]">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: found ? poi.color : '#475569' }}
                  />
                  <span>{found ? poi.name : 'Uncharted Landmark'}</span>
                </div>
                <p className="text-[11px] text-[#9eb2b5] mt-1 leading-snug">
                  {found
                    ? poi.clue
                    : `Explore toward ${poi.z < 0 ? 'North' : 'South'}-${poi.x < 0 ? 'West' : 'East'} to chart this location.`}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}

function PlayersDrawer({ onClose }: { onClose: () => void }) {
  const players = useGameStore((s) => s.players);
  const localSessionId = useGameStore((s) => s.localSessionId);
  const roomName = useGameStore((s) => s.roomName);
  const roomCode = useGameStore((s) => s.roomCode);
  const messages = useGameStore((s) => s.messages);
  const pushToast = useGameStore((s) => s.pushToast);

  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      pushToast(`Room code ${roomCode} copied`, 'success');
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      pushToast(`Code: ${roomCode}`, 'info');
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    multiplayer.sendChat(chatText);
    setChatText('');
  };

  return (
    <Panel className="w-full max-w-2xl p-5 max-h-[86vh] flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-[#f3efe6]/12">
        <div>
          <h2 className="font-display text-xl font-bold">{roomName}</h2>
          <div className="flex items-center gap-2 text-xs text-[#9cb0b3] mt-0.5">
            <span>Invite code:</span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 font-mono-num font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
            >
              <span>{roomCode}</span>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 flex-1 overflow-hidden">
        {/* Survivors List */}
        <div className="space-y-2 overflow-y-auto island-scroll pr-1">
          <div className="text-xs font-semibold text-[#bfd0d2]">
            Active Survivors ({Object.keys(players).length})
          </div>
          {Object.values(players).map((p) => (
            <div
              key={p.sessionId}
              className="flex items-center justify-between rounded-lg bg-[#122226] border border-[#f3efe6]/10 px-3 py-2.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: p.outfitColor }}
                />
                <span className="text-xs font-semibold text-[#f3efe6] truncate">
                  {p.name}
                  {p.sessionId === localSessionId && ' (You)'}
                </span>
                {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
              </div>
              <span className="text-[11px] font-mono-num text-emerald-300">
                {p.alive ? `${Math.round(p.health)} HP` : 'Downed'}
              </span>
            </div>
          ))}
        </div>

        {/* Live Team Chat & Island Log */}
        <div className="flex flex-col rounded-xl bg-[#122226] border border-[#f3efe6]/10 p-3 min-h-[240px]">
          <div className="text-xs font-semibold text-[#bfd0d2] mb-2">
            Expedition Comms
          </div>
          <div className="flex-1 overflow-y-auto island-scroll space-y-1.5 pr-1 max-h-[210px]">
            {messages.map((m) => (
              <div key={m.id} className="text-xs leading-snug">
                <span
                  className={
                    m.system
                      ? 'font-semibold text-amber-300'
                      : 'font-semibold text-teal-300'
                  }
                >
                  {m.sender}:{' '}
                </span>
                <span className="text-[#dce5e6]">{m.text}</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleSend} className="flex gap-1.5 mt-3">
            <Input
              value={chatText}
              maxLength={140}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Message teammates..."
              className="h-9 text-xs"
            />
            <Button type="submit" size="sm" variant="primary">
              <Send className="w-3.5 h-3.5" />
            </Button>
          </form>
        </div>
      </div>
    </Panel>
  );
}

function PauseDrawer({ onClose }: { onClose: () => void }) {
  const settings = useGameStore((s) => s.settings);
  const setSettings = useGameStore((s) => s.setSettings);
  const roomCode = useGameStore((s) => s.roomCode);

  const handleLeave = async () => {
    await persistProfileToServer();
    await multiplayer.leaveRoom();
  };

  return (
    <Panel className="w-full max-w-md p-6">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="font-display text-xl font-bold">Expedition Paused</h2>
          <p className="text-xs text-[#9cb0b3]">
            World runs live in multiplayer · Room{' '}
            <span className="font-mono-num text-amber-300">{roomCode}</span>
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="space-y-4">
        <SliderField
          label="Master Volume"
          value={settings.masterVolume}
          onChange={(v) => setSettings({ masterVolume: v })}
        />
        <SliderField
          label="Ocean & Ambience"
          value={settings.ambientVolume}
          onChange={(v) => setSettings({ ambientVolume: v })}
        />
        <SliderField
          label="Camera Sensitivity"
          value={settings.mouseSensitivity}
          min={0.4}
          max={2.2}
          step={0.1}
          displayValue={`${settings.mouseSensitivity.toFixed(1)}x`}
          onChange={(v) => setSettings({ mouseSensitivity: v })}
        />

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs font-medium text-[#c6d3d6]">Perspective</span>
          <div className="flex gap-1.5">
            <Button
              size="sm"
              variant={
                settings.cameraMode === 'third_person' ? 'primary' : 'secondary'
              }
              onClick={() => setSettings({ cameraMode: 'third_person' })}
            >
              3rd Person
            </Button>
            <Button
              size="sm"
              variant={
                settings.cameraMode === 'first_person' ? 'primary' : 'secondary'
              }
              onClick={() => setSettings({ cameraMode: 'first_person' })}
            >
              1st Person
            </Button>
          </div>
        </div>

        <div className="rounded-lg bg-[#122226] border border-[#f3efe6]/10 p-3 text-[11px] text-[#a5b9bc] space-y-1">
          <div>
            <strong className="text-[#f3efe6]">Controls:</strong> WASD Move · Shift Sprint ·
            Space Jump · E Gather/Drink · Left-Click Attack/Chop · I Bag · C Craft · B Build ·
            M Map · V Camera
          </div>
          <div className="pt-1 border-t border-[#f3efe6]/10 flex justify-between">
            <span>Developer</span>
            <span className="text-[#f3efe6] font-semibold">Cris Manzano</span>
          </div>
        </div>

        <div className="flex flex-col gap-2 pt-2">
          <Button
            variant="primary"
            onClick={() => {
              void persistProfileToServer();
              onClose();
            }}
          >
            Resume Island
          </Button>
          <Button variant="destructive" onClick={() => void handleLeave()}>
            <LogOut className="w-4 h-4" />
            Return to Main Menu
          </Button>
        </div>
      </div>
    </Panel>
  );
}
