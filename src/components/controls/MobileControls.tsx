import {
  ArrowUp,
  Backpack,
  Footprints,
  Hammer,
  Hand,
  Smartphone,
  Sword,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { IslandEngine } from '../../game/engine/IslandEngine.ts';
import { useGameStore } from '../../stores/gameStore.ts';

export function MobileControls({
  engineRef,
}: {
  engineRef: React.MutableRefObject<IslandEngine | null>;
}) {
  const modal = useGameStore((s) => s.modal);
  const toggleModal = useGameStore((s) => s.toggleModal);
  const mobilePref = useGameStore((s) => s.settings.mobileControls);
  const interactionPrompt = useGameStore((s) => s.interactionPrompt);

  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissPortraitHint, setDismissPortraitHint] = useState(false);
  const [sprinting, setSprinting] = useState(false);
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });

  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const camPointerId = useRef<number | null>(null);
  const camLast = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const check = () => {
      const coarse =
        window.matchMedia?.('(pointer: coarse)').matches ||
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0;
      setIsTouchDevice(coarse);
      setIsPortraitMobile(coarse && window.innerHeight > window.innerWidth && window.innerWidth < 680);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const enabled =
    mobilePref === 'always' || (mobilePref === 'auto' && isTouchDevice);

  if (!enabled || modal !== 'none') return null;

  const maxRadius = 42;

  const onJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoystick(e.clientX, e.clientY);
  };

  const onJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const onJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    if (engineRef.current) {
      engineRef.current.mobileInput.moveX = 0;
      engineRef.current.mobileInput.moveY = 0;
    }
  };

  const updateJoystick = (cx: number, cy: number) => {
    const dx = cx - joyOrigin.current.x;
    const dy = cy - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;
    setKnobOffset({ x: ox, y: oy });

    if (engineRef.current) {
      engineRef.current.mobileInput.moveX = ox / maxRadius;
      engineRef.current.mobileInput.moveY = -oy / maxRadius;
    }
  };

  const onCamDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    camPointerId.current = e.pointerId;
    camLast.current = { x: e.clientX, y: e.clientY };
  };

  const onCamMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    const dx = e.clientX - camLast.current.x;
    const dy = e.clientY - camLast.current.y;
    camLast.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.rotateCameraByDelta(dx * 1.4, dy * 1.3);
  };

  const onCamUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    camPointerId.current = null;
  };

  const toggleSprint = () => {
    const next = !sprinting;
    setSprinting(next);
    if (engineRef.current) {
      engineRef.current.mobileInput.sprint = next;
    }
  };

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none safe-inset">
      {/* Gentle Landscape Orientation Suggestion on Portrait Phones */}
      {isPortraitMobile && !dismissPortraitHint && (
        <div className="fixed top-2 left-1/2 -translate-x-1/2 z-30 pointer-events-auto flex items-center gap-2 rounded-lg bg-[#0b1619]/94 border border-amber-400/50 px-3 py-1.5 text-[11px] text-amber-200 shadow-lg">
          <Smartphone className="w-3.5 h-3.5 rotate-90 shrink-0" />
          <span>Rotate to landscape for best survival controls</span>
          <button
            type="button"
            onClick={() => setDismissPortraitHint(true)}
            className="p-0.5 text-[#bfd0d2]"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Right-half invisible touch camera look pad */}
      <div
        onPointerDown={onCamDown}
        onPointerMove={onCamMove}
        onPointerUp={onCamUp}
        onPointerCancel={onCamUp}
        className="fixed top-16 right-0 bottom-20 w-1/2 pointer-events-auto touch-none"
      />

      {/* Left Virtual Movement Joystick */}
      <div
        onPointerDown={onJoyDown}
        onPointerMove={onJoyMove}
        onPointerUp={onJoyUp}
        onPointerCancel={onJoyUp}
        className="fixed bottom-16 left-5 w-28 h-28 rounded-full bg-[#0b1619]/58 border border-[#f3efe6]/24 flex items-center justify-center pointer-events-auto touch-none"
      >
        <div
          className="w-12 h-12 rounded-full bg-amber-400/80 border-2 border-white/60 shadow-lg"
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
        />
      </div>

      {/* Sprint Toggle near Joystick */}
      <button
        type="button"
        onClick={toggleSprint}
        className={`fixed bottom-48 left-6 w-11 h-11 rounded-full border flex items-center justify-center pointer-events-auto touch-none ${
          sprinting
            ? 'bg-amber-500 text-[#120d04] border-amber-300'
            : 'bg-[#0b1619]/68 text-[#f3efe6] border-[#f3efe6]/24'
        }`}
        aria-label="Toggle Sprint"
      >
        <Footprints className="w-5 h-5" />
      </button>

      {/* Right Action Cluster: Gather/Interact, Attack, Jump + Menu Buttons */}
      <div className="fixed bottom-16 right-4 flex flex-col items-end gap-2.5 pointer-events-auto">
        <div className="flex items-center gap-2">
          <TouchActionBtn
            label="Bag"
            icon={<Backpack className="w-4 h-4" />}
            onClick={() => toggleModal('inventory')}
          />
          <TouchActionBtn
            label="Craft"
            icon={<Wrench className="w-4 h-4" />}
            onClick={() => toggleModal('crafting')}
          />
          <TouchActionBtn
            label="Build"
            icon={<Hammer className="w-4 h-4" />}
            onClick={() => toggleModal('building')}
          />
        </div>

        <div className="flex items-end gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              engineRef.current?.triggerPrimaryAction();
            }}
            className="w-14 h-14 rounded-full bg-[#241316]/78 border border-rose-400/50 text-rose-200 flex flex-col items-center justify-center active:scale-95 touch-none"
            aria-label="Attack"
          >
            <Sword className="w-5 h-5" />
            <span className="text-[9px] font-semibold mt-0.5">Hit</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              engineRef.current?.triggerInteract();
            }}
            className={`w-16 h-16 rounded-full border flex flex-col items-center justify-center active:scale-95 touch-none ${
              interactionPrompt
                ? 'bg-amber-500/90 border-amber-200 text-[#120d04]'
                : 'bg-[#0b1619]/72 border-[#f3efe6]/28 text-[#f3efe6]'
            }`}
            aria-label="Gather or Interact"
          >
            <Hand className="w-6 h-6" />
            <span className="text-[10px] font-bold mt-0.5">Gather</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              engineRef.current?.triggerJump();
            }}
            className="w-13 h-13 rounded-full bg-[#0b1619]/72 border border-[#f3efe6]/28 text-[#f3efe6] flex flex-col items-center justify-center active:scale-95 touch-none"
            aria-label="Jump"
          >
            <ArrowUp className="w-5 h-5" />
            <span className="text-[9px] font-semibold">Jump</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function TouchActionBtn({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-10 px-3 rounded-lg bg-[#0b1619]/76 border border-[#f3efe6]/22 text-[#f3efe6] text-[11px] font-semibold inline-flex items-center gap-1.5 active:scale-95 touch-none"
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
