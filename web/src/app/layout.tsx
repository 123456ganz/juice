import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://juicebnb.xyz'),
  title: 'Juice — Zero-Knowledge Privacy for OpenFour on BNB Chain',
  description:
    'Private moves, public memes. Native Groth16 ZK fair launch engine for OpenFourCore + Selective-Disclosure Club + Zero-VPS Nym Mixnet RPC on BNB Chain.',
  openGraph: {
    title: 'Juice — Private Moves, Public Memes',
    description:
      'Zero-Knowledge fair launches for OpenFour & 4STOCK on BNB Chain with in-browser Groth16 proofs and Nym Mixnet RPC shielding.',
    url: 'https://juicebnb.xyz',
    siteName: 'Juice',
    type: 'website',
    images: [{ url: '/juice-logo.png', width: 1024, height: 1024, alt: 'Juice on BNB Chain' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Juice — Zero-Knowledge Privacy Launchpad on BNB Chain',
    description:
      'Private moves, public memes. Native Groth16 ZK fair launches + Zero-VPS Nym Mixnet on juicebnb.xyz.',
    images: ['/juice-logo.png'],
  },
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
      <body className="min-h-screen bg-[#050506] text-zinc-100 font-sans antialiased selection:bg-[#F0B90B]/35 selection:text-white overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
