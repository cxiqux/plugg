import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Roboto, Sora } from 'next/font/google';
import { Providers } from './providers';
import './globals.css';

// Fontes do protótipo do estúdio: Roboto no texto, Sora nos títulos.
const roboto = Roboto({ variable: '--font-roboto', subsets: ['latin'], weight: ['400', '500', '700'] });
const sora = Sora({ variable: '--font-sora', subsets: ['latin'], weight: ['600', '700', '800'] });

export const metadata: Metadata = {
  title: 'RecarPlug · portal interno',
  description: 'Portal interno da RecarPlug: clientes, motoristas, chamados, financeiro e marca da rede.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#121212',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${roboto.variable} ${sora.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
