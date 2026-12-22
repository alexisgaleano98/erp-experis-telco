import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'Manpower IT · ERP', description: 'Gestión operativa Huawei Telco' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR">
      <body className="et-root">{children}</body>
    </html>
  );
}
