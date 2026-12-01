import {
  Compass,
  Info,
  LogIn,
  LogOut,
  Play,
  Settings,
  User,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  persistProfileToServer,
  signInWithGoogleSurvivor,
  signOutSurvivor,
} from '../../hooks/useAuthSync.ts';
import { isFirebaseConfigured } from '../../lib/firebase.ts';
import { OUTFIT_COLORS } from '../../shared/gameData.ts';
import type { HatStyle } from '../../shared/types.ts';
import { useGameStore } from '../../stores/gameStore.ts';
import { audioEngine } from '../../game/engine/AudioEngine.ts';
import { multiplayer } from '../../game/multiplayer/ColyseusClient.ts';
import { Button, Input, Panel, SliderField } from '../ui/primitives.tsx';
import { MultiplayerModal } from './MultiplayerModal.tsx';

const HAT_OPTIONS: Array<{ id: HatStyle; label: string }> = [
  { id: 'bandana', label: 'Bandana' },
  { id: 'straw_hat', label: 'Straw Hat' },
  { id: 'explorer', label: 'Explorer' },
  { id: 'none', label: 'None' },
];

export function MainMenu() {
  const modal = useGameStore((s) => s.modal);
  const setModal = useGameStore((s) => s.setModal);
  const connecting = useGameStore((s) => s.connecting);
  const character = useGameStore((s) => s.character);
  const setCharacter = useGameStore((s) => s.setCharacter);
  const settings = useGameStore((s) => s.settings);
  const setSettings = useGameStore((s) => s.setSettings);
  const auth = useGameStore((s) => s.auth);

  const handleQuickPlay = async () => {
    audioEngine.unlock();
    await multiplayer.createRoom({
      roomName: `${character.name}'s Island`,
      quickStart: true,
    });
  };

  const handleOpenMultiplayer = () => {
    audioEngine.unlock();
    void multiplayer.fetchActiveRooms();
    setModal('multiplayer');
  };

  const handleSaveCharacter = () => {
    void persistProfileToServer();
    setModal('none');
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-8 safe-inset">
      {/* Measured scrim for crisp contrast on left edge only, keeping right 65% live island unobstructed */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(105deg, rgba(7,15,17,0.82) 0%, rgba(7,15,17,0.44) 40%, rgba(7,15,17,0.08) 72%, rgba(7,15,17,0.22) 100%)',
        }}
      />

      {/* Top Row: Minimal Account & Audio Toggle */}
      <div className="flex items-center justify-between gap-4 pointer-events-auto">
        <div className="flex items-center gap-2.5 text-xs text-[#c7d3d4]">
          <Compass className="w-4 h-4 text-amber-400" />
          <span className="font-medium tracking-wide">
            Tropical Co-op Survival · 2–8 Players
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isFirebaseConfigured &&
            (auth.uid ? (
              <button
                type="button"
                onClick={() => void signOutSurvivor()}
                className="inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-[#0c171a]/88 border border-[#f3efe6]/14 text-xs text-[#e5e2d9] hover:border-amber-400/50 transition-colors cursor-pointer"
              >
                <span className="max-w-[130px] truncate">{auth.displayName || auth.email}</span>
                <LogOut className="w-3.5 h-3.5 text-[#9eb0b4]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogleSurvivor()}
                disabled={auth.loading}
                className="inline-flex items-center gap-2 h-9 px-3 rounded-lg bg-[#0c171a]/88 border border-[#f3efe6]/14 text-xs font-medium text-[#f3efe6] hover:border-amber-400/50 transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-amber-400" />
                <span>Sign in to Save Worlds</span>
              </button>
            ))}

          <button
            type="button"
            aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
            onClick={() => {
              audioEngine.unlock();
              setSettings({ muted: !settings.muted });
            }}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#0c171a]/88 border border-[#f3efe6]/14 text-[#f3efe6] hover:border-amber-400/50 transition-colors cursor-pointer"
          >
            {settings.muted ? (
              <VolumeX className="w-4 h-4 text-red-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-amber-400" />
            )}
          </button>
        </div>
      </div>

      {/* Center-Left Hero Title Lockup + Main Menu Actions */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="my-auto max-w-md pointer-events-auto"
      >
        {/* Bespoke Inline SVG Emblem & Title Lockup */}
        <div className="mb-7">
          <div className="flex items-center gap-3.5 mb-3">
            <svg
              viewBox="0 0 56 56"
              className="w-12 h-12 shrink-0"
              aria-hidden="true"
            >
              <circle
                cx="28"
                cy="28"
                r="25"
                fill="#0d1b1e"
                stroke="#f59e0b"
                strokeWidth="2.2"
              />
              <path
                d="M11 35 Q20 26 28 29 Q36 32 45 25 L45 40 Q36 44 28 42 Q20 40 11 42 Z"
                fill="#166534"
              />
              <path
                d="M14 39 Q28 35 42 39"
                stroke="#38bdf8"
                strokeWidth="2.4"
                fill="none"
                strokeLinecap="round"
              />
              <path
                d="M28 11 L32 24 L28 21 L24 24 Z"
                fill="#f59e0b"
              />
              <circle cx="28" cy="28" r="2.2" fill="#f3efe6" />
            </svg>
            <div>
              <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-[#f8f5ec] leading-none">
                LAST ISLAND
              </h1>
              <p className="text-xs sm:text-sm text-[#c8d5d6] mt-1.5">
                Shipwrecked together. Craft, build, and escape the uncharted archipelago.
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Stack */}
        <div className="flex flex-col gap-2.5 w-full max-w-[290px]">
          <Button
            variant="primary"
            size="lg"
            disabled={connecting}
            onClick={() => void handleQuickPlay()}
            className="justify-start px-5 shadow-lg"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{connecting ? 'Launching Island...' : 'Play'}</span>
          </Button>

          <Button
            variant="outline"
            size="md"
            onClick={handleOpenMultiplayer}
            className="justify-start px-5"
          >
            <Users className="w-4 h-4 text-amber-400" />
            <span>Multiplayer</span>
          </Button>

          <Button
            variant="outline"
            size="md"
            onClick={() => {
              audioEngine.unlock();
              setModal('character');
            }}
            className="justify-start px-5"
          >
            <User className="w-4 h-4 text-teal-400" />
            <span>Character</span>
          </Button>

          <Button
            variant="outline"
            size="md"
            onClick={() => {
              audioEngine.unlock();
              setModal('settings');
            }}
            className="justify-start px-5"
          >
            <Settings className="w-4 h-4 text-[#a7b9bc]" />
            <span>Settings</span>
          </Button>

          <Button
            variant="outline"
            size="md"
            onClick={() => {
              audioEngine.unlock();
              setModal('about');
            }}
            className="justify-start px-5"
          >
            <Info className="w-4 h-4 text-[#a7b9bc]" />
            <span>About</span>
          </Button>
        </div>
      </motion.div>

      {/* Bottom Bar: Flat Control Hint + Developer Credit */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#bfd0d2]">
        <span>
          WASD Move · Space Jump · E Gather · C Craft · B Build · M Map · V Camera
        </span>
        <span className="font-medium text-[#e9e3d5]">
          Developed by Cris Manzano
        </span>
      </div>

      {/* Sub-Modals */}
      {modal === 'multiplayer' && <MultiplayerModal />}

      {modal === 'character' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55 pointer-events-auto">
          <Panel className="w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="font-display text-xl font-bold">Survivor Profile</h2>
                <p className="text-xs text-[#9cb0b3] mt-0.5">
                  Customize your appearance across multiplayer islands.
                </p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setModal('none')}>
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-[#cbd6d8] mb-1.5">
                  Survivor Name
                </label>
                <Input
                  value={character.name}
                  maxLength={22}
                  onChange={(e) => setCharacter({ name: e.target.value })}
                  placeholder="Enter display name"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#cbd6d8] mb-2">
                  Expedition Tunic Color
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {OUTFIT_COLORS.map((c) => {
                    const selected = character.outfitColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCharacter({ outfitColor: c.id })}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                          selected
                            ? 'border-amber-400 bg-amber-500/15 text-[#f8f5ec]'
                            : 'border-[#f3efe6]/12 bg-[#122226] text-[#bfd0d2] hover:border-[#f3efe6]/30'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/25"
                          style={{ backgroundColor: c.id }}
                        />
                        <span className="truncate">{c.label.split(' ')[0]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#cbd6d8] mb-2">
                  Headwear
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {HAT_OPTIONS.map((hat) => (
                    <button
                      key={hat.id}
                      type="button"
                      onClick={() => setCharacter({ hatStyle: hat.id })}
                      className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        character.hatStyle === hat.id
                          ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                          : 'border-[#f3efe6]/12 bg-[#122226] text-[#bfd0d2] hover:border-[#f3efe6]/30'
                      }`}
                    >
                      {hat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setModal('none')}>
                  Cancel
                </Button>
                <Button variant="primary" onClick={handleSaveCharacter}>
                  Save Survivor
                </Button>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {modal === 'settings' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55 pointer-events-auto">
          <Panel className="w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-xl font-bold">Settings</h2>
              <Button variant="ghost" size="icon" onClick={() => setModal('none')}>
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
                label="Action Sound Effects"
                value={settings.sfxVolume}
                onChange={(v) => setSettings({ sfxVolume: v })}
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

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-medium text-[#c6d3d6]">
                  Default Camera Perspective
                </span>
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant={
                      settings.cameraMode === 'third_person' ? 'primary' : 'secondary'
                    }
                    onClick={() => setSettings({ cameraMode: 'third_person' })}
                  >
                    Third-Person
                  </Button>
                  <Button
                    size="sm"
                    variant={
                      settings.cameraMode === 'first_person' ? 'primary' : 'secondary'
                    }
                    onClick={() => setSettings({ cameraMode: 'first_person' })}
                  >
                    First-Person
                  </Button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-medium text-[#c6d3d6]">
                  Touch Joystick & Buttons
                </span>
                <div className="flex gap-1.5">
                  {(['auto', 'always', 'off'] as const).map((opt) => (
                    <Button
                      key={opt}
                      size="sm"
                      variant={settings.mobileControls === opt ? 'primary' : 'secondary'}
                      onClick={() => setSettings({ mobileControls: opt })}
                    >
                      {opt === 'auto' ? 'Auto' : opt === 'always' ? 'On' : 'Off'}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="pt-3 flex justify-end">
                <Button
                  variant="primary"
                  onClick={() => {
                    void persistProfileToServer();
                    setModal('none');
                  }}
                >
                  Apply Settings
                </Button>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {modal === 'about' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/55 pointer-events-auto">
          <Panel className="w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-xl font-bold">About LAST ISLAND</h2>
              <Button variant="ghost" size="icon" onClick={() => setModal('none')}>
                <X className="w-4 h-4" />
              </Button>
            </div>

            <div className="space-y-3.5 text-sm text-[#cbd7d9] leading-relaxed">
              <p>
                After the S.S. Meridian breaks apart on a hidden reef, up to 8 survivors
                wash ashore on an uncharted tropical island. Work together to gather wood,
                stone, fiber, food, and freshwater from Emerald Lagoon.
              </p>
              <p>
                Forge tools and weapons, construct shared campfires and timber shelters,
                defend against wild boars and nocturnal stalkers, and explore Whispering
                Cavern and Abandoned Station Echo-7 to build the{' '}
                <span className="text-amber-300 font-medium">Rescue Signal Beacon</span>.
              </p>
              <div className="pt-3 border-t border-[#f3efe6]/12 flex items-center justify-between text-xs text-[#9fb2b5]">
                <span>Developer</span>
                <span className="text-[#f8f5ec] font-semibold">Cris Manzano</span>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <Button variant="primary" onClick={() => setModal('none')}>
                Close
              </Button>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
