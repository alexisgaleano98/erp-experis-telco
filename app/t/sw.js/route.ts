/**
 * Service worker mínimo de la app de técnicos: hace que el celular la trate como app instalable
 * , muestra un aviso si no hay conexión y recibe los avisos de pedidos. No guarda datos en el celular.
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
// Avisos al celular (pedidos autorizados, rechazados, listos para retirar).
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { titulo: 'Manpower IT', cuerpo: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Manpower IT', {
    body: d.cuerpo || '',
    icon: '/mpit-icon-192.png',
    badge: '/mpit-icon-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || '/t' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/t';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    for (const w of ws) { if (w.url.includes('/t') && 'focus' in w) { w.navigate(url); return w.focus(); } }
    return self.clients.openWindow(url);
  }));
});
`;

export function GET() {
  return new Response(codigo, {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Service-Worker-Allowed': '/t', 'Cache-Control': 'no-cache' },
  });
}
