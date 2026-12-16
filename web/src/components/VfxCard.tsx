'use client';

import { useRef, useState, type ReactNode } from 'react';
import { clsx } from 'clsx';

interface VfxCardProps {
  children: ReactNode;
  className?: string;
  accent?: 'ice' | 'neutral';
}

export function VfxCard({ children, className, accent = 'neutral' }: VfxCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ x: 50, y: 0, active: false });

  const glow =
    accent === 'ice'
      ? 'rgba(125, 211, 252, 0.11)'
      : 'rgba(255, 255, 255, 0.065)';

  return (
    <div
      ref={ref}
      onMouseMove={(e) => {
        if (!ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        setPos({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
          active: true,
        });
      }}
      onMouseLeave={() => setPos((p) => ({ ...p, active: false }))}
      className={clsx(
        'relative overflow-hidden surface-panel transition-colors duration-300 hover:border-white/20',
        className
      )}
    >
      <div
        className="pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          opacity: pos.active ? 1 : 0,
          background: `radial-gradient(420px circle at ${pos.x}px ${pos.y}px, ${glow}, transparent 65%)`,
        }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}
