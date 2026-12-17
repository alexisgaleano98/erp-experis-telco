import type { Metadata, Viewport } from 'next';
import { RegistrarApp } from '@/components/RegistrarApp';

export const metadata: Metadata = {
  title: 'Experis Telco',
  description: 'App de técnicos',
  manifest: '/t/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Experis Telco', statusBarStyle: 'black-translucent' },
  icons: { apple: '/apple-icon.png' },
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
