/**
 * Service worker mínimo de la app de técnicos: hace que el celular la trate como app instalable
 * y muestra un aviso si no hay conexión. No guarda datos en el celular.
 */
export const dynamic = 'force-static';

const codigo = `
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:system-ui;background:#11102a;color:#f3f2fc;display:grid;place-items:center;height:100vh;margin:0;text-align:center;padding:24px"><div><h2>Sin conexión</h2><p>La app necesita internet. Probá de nuevo cuando tengas señal.</p></div>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
`;

export function GET() {
  return new Response(codigo, {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Service-Worker-Allowed': '/t', 'Cache-Control': 'no-cache' },
  });
}
