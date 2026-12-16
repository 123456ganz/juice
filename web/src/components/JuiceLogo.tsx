'use client';

interface JuiceLogoProps {
  className?: string;
}

/**
 * Official Juice (juicebnb.xyz) high-resolution PNG brand mark.
 */
export function JuiceLogo({ className = 'h-8 w-8' }: JuiceLogoProps) {
  return (
    <img
      src="/juice-logo-192.png"
      alt="Juice Logo"
      width={64}
      height={64}
      className={`${className} rounded-lg object-cover ring-1 ring-[#F5C400]/35 shadow-[0_0_16px_rgba(240,185,11,0.28)]`}
    />
  );
}
