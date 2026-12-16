'use client';

import { useId } from 'react';

interface JuiceLogoProps {
  className?: string;
}

/**
 * Custom geometric Juice brand emblem (juicebnb.xyz):
 * Faceted BNB-inspired hexagonal prism framing a glowing liquid gold droplet
 * with an embedded dark ZK diamond refraction core.
 */
export function JuiceLogo({ className = 'h-7 w-7' }: JuiceLogoProps) {
  const uid = useId().replace(/:/g, '');
  const hexGrad = `juice-hex-${uid}`;
  const dropGrad = `juice-drop-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={hexGrad} x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE68A" />
          <stop offset="48%" stopColor="#F5B942" />
          <stop offset="100%" stopColor="#8B5CF6" />
        </linearGradient>
        <linearGradient id={dropGrad} x1="32" y1="12" x2="32" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFF3B0" />
          <stop offset="48%" stopColor="#F5B942" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>
      <path
        d="M32 4L56 17.8V46.2L32 60L8 46.2V17.8L32 4Z"
        fill="rgba(124,58,237,0.15)"
        stroke={`url(#${hexGrad})`}
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M32 13C32 13 45 27.2 45 36.2C45 43.4 39.2 49.2 32 49.2C24.8 49.2 19 43.4 19 36.2C19 27.2 32 13 32 13Z"
        fill={`url(#${dropGrad})`}
      />
      <path
        d="M27 25.2C24.8 29 23.3 32.7 23.3 36C23.3 39.4 25.2 42.3 28.2 43.7"
        stroke="#FFFBEB"
        strokeWidth="2.3"
        strokeLinecap="round"
        opacity="0.88"
      />
      <path
        d="M32 29.2L37.2 36.2L32 43.2L26.8 36.2Z"
        fill="#090714"
        fillOpacity="0.52"
        stroke="#FEF08A"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}
