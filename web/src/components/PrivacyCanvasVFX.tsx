'use client';

import { useEffect, useRef } from 'react';

/**
 * Full-bleed atmospheric volumetric aurora & subtle cryptographic light-field VFX.
 * Restrained monochrome-platinum + cool ice-blue palette inspired by Linear & Vercel.
 */
export function PrivacyCanvasVFX() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);
    const targetMouse = { x: width * 0.5, y: height * 0.28 };
    const mouse = { x: width * 0.5, y: height * 0.28 };

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    const handleMove = (e: MouseEvent) => {
      targetMouse.x = e.clientX;
      targetMouse.y = e.clientY;
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('mousemove', handleMove, { passive: true });

    const draw = (time: number) => {
      mouse.x += (targetMouse.x - mouse.x) * 0.04;
      mouse.y += (targetMouse.y - mouse.y) * 0.04;

      ctx.clearRect(0, 0, width, height);

      // Slow drifting volumetric aurora lobes (pure monochrome silver + cool ice)
      const t = time * 0.00022;

      const cx1 = width * (0.5 + Math.sin(t) * 0.14);
      const cy1 = height * (0.14 + Math.cos(t * 0.8) * 0.05);
      const g1 = ctx.createRadialGradient(cx1, cy1, 0, cx1, cy1, Math.max(width, height) * 0.55);
      g1.addColorStop(0, 'rgba(125, 211, 252, 0.11)');
      g1.addColorStop(0.4, 'rgba(186, 230, 253, 0.045)');
      g1.addColorStop(1, 'rgba(5, 5, 7, 0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const cx2 = width * (0.78 + Math.cos(t * 0.7) * 0.1);
      const cy2 = height * (0.48 + Math.sin(t * 0.9) * 0.08);
      const g2 = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, Math.max(width, height) * 0.45);
      g2.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
      g2.addColorStop(0.5, 'rgba(148, 163, 184, 0.02)');
      g2.addColorStop(1, 'rgba(5, 5, 7, 0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      // Subtle silk light beam following cursor
      const gMouse = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 380);
      gMouse.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
      gMouse.addColorStop(0.45, 'rgba(125, 211, 252, 0.022)');
      gMouse.addColorStop(1, 'rgba(5, 5, 7, 0)');
      ctx.fillStyle = gMouse;
      ctx.fillRect(0, 0, width, height);

      // Crisp horizontal horizon light-wave curves (subtle futuristic precision)
      ctx.save();
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        const baseY = height * (0.24 + i * 0.16);
        for (let x = 0; x <= width; x += 24) {
          const wave =
            Math.sin(x * 0.0022 + time * 0.0005 + i * 1.4) * 22 +
            Math.cos(x * 0.0011 - time * 0.00035 + i) * 14;
          const y = baseY + wave;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle =
          i === 1 ? 'rgba(125, 211, 252, 0.08)' : 'rgba(255, 255, 255, 0.04)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();

      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('mousemove', handleMove);
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
      />
      <div
        aria-hidden="true"
        className="architectural-grid pointer-events-none fixed inset-0 z-0"
      />
    </>
  );
}
