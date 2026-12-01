import { useEffect, useRef } from 'react';
import { MobileControls } from './components/controls/MobileControls.tsx';
import { GameHUD } from './components/hud/GameHUD.tsx';
import { GameModals } from './components/hud/GameModals.tsx';
import { LobbyOverlay } from './components/menu/LobbyOverlay.tsx';
import { MainMenu } from './components/menu/MainMenu.tsx';
import { audioEngine } from './game/engine/AudioEngine.ts';
import { IslandEngine } from './game/engine/IslandEngine.ts';
import { useAuthSync } from './hooks/useAuthSync.ts';
import { useGameStore } from './stores/gameStore.ts';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<IslandEngine | null>(null);

  const screen = useGameStore((s) => s.screen);
  const settings = useGameStore((s) => s.settings);

  useAuthSync();

  // Sync audio volume settings continuously
  useEffect(() => {
    audioEngine.syncSettings(settings);
  }, [settings]);

  // Mount isolated Three.js WebGL Engine once (never re-created on React UI updates)
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new IslandEngine(mount);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#091214]">
      {/* Isolated 3D WebGL Viewport Container */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {/* Game Shell State Overlays */}
      {screen === 'menu' && <MainMenu />}
      {screen === 'lobby' && <LobbyOverlay />}
      {screen === 'playing' && (
        <>
          <GameHUD engineRef={engineRef} />
          <MobileControls engineRef={engineRef} />
          <GameModals />
        </>
      )}
    </div>
  );
}
