import type { Metadata, Viewport } from 'next';
import { RegistrarApp } from '@/components/RegistrarApp';

export const metadata: Metadata = {
  title: 'Manpower IT',
  description: 'App de técnicos',
  manifest: '/t/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Manpower IT', statusBarStyle: 'black-translucent' },
  icons: { apple: '/apple-icon.png?v=mpit' },
};

export const viewport: Viewport = { themeColor: '#11102a', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function TecnicoLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="tq">
      {children}
      <RegistrarApp />
    </div>
  );
}
