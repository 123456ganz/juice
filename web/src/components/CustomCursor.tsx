'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Butter-smooth 60fps RAF-interpolated thin-ring cursor (zero CSS transition stutter).
 * Automatically disabled on touch devices.
 */
export function CustomCursor() {
  const ringRef = useRef<HTMLDivElement | null>(null);
  const [hovering, setHovering] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || window.matchMedia('(pointer: coarse)').matches) {
      return;
    }

    const target = { x: -100, y: -100 };
    const current = { x: -100, y: -100 };
    let rafId = 0;
    let isHover = false;

    const onMove = (e: MouseEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
      setVisible(true);
      const el = e.target as HTMLElement | null;
      const nextHover = Boolean(el?.closest('button, a, input, select'));
      if (nextHover !== isHover) {
        isHover = nextHover;
        setHovering(nextHover);
      }
    };
    const onLeave = () => setVisible(false);

    const tick = () => {
      current.x += (target.x - current.x) * 0.22;
      current.y += (target.y - current.y) * 0.22;
      if (ringRef.current) {
        const offset = isHover ? 18 : 11;
        ringRef.current.style.transform = `translate3d(${current.x - offset}px, ${current.y - offset}px, 0)`;
      }
      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      ref={ringRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[100] hidden will-change-transform lg:block"
    >
      <div
        className={`rounded-full border transition-[width,height,border-color,background-color] duration-150 ${
          hovering
            ? 'h-9 w-9 border-violet-400/80 bg-violet-500/10'
            : 'h-[22px] w-[22px] border-white/45 bg-transparent'
        }`}
      />
    </div>
  );
}
