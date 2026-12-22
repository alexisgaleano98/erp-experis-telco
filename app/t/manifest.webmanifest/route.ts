/** Manifiesto de la app de técnicos: lo que hace que se pueda instalar en el celular con su ícono. */
export const dynamic = 'force-static';

export function GET() {
  return Response.json(
    {
      name: 'Manpower IT',
      short_name: 'Manpower IT',
      description: 'App de técnicos: vehículo, documentos y pedidos de EPP.',
      id: '/t',
      start_url: '/t',
      scope: '/t',
      display: 'standalone',
      orientation: 'portrait',
      background_color: '#11102a',
      theme_color: '#11102a',
      lang: 'es-AR',
      icons: [
        { src: '/mpit-icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/mpit-icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/mpit-icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
}
