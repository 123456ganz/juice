import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'VeilFour — Zero-Knowledge Privacy for OpenFour on BNB Chain',
  description:
    'Private moves, public memes. Native Groth16 ZK fair launch module for OpenFourCore + Selective-Disclosure Club + Zero-VPS Nym Mixnet RPC.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-screen bg-[#040407] text-zinc-100 font-sans antialiased selection:bg-violet-500/35 selection:text-white overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
