'use client';

import { useEffect, useState } from 'react';
import { guardarSuscripcion, quitarSuscripcion } from './acciones';

const NO_MOSTRAR = 'et_avisos_ahora_no';

/** Clave pública en base64url → bytes, como la pide el celular. */
function bytes(base64url: string) {
  const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type Estado = 'cargando' | 'no_soportado' | 'instalar' | 'preguntar' | 'activos' | 'bloqueados';

async function suscribir(clave: string) {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(clave) });
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  return guardarSuscripcion({ endpoint: j.endpoint, keys: j.keys });
}

function useAvisos(clave: string) {
  const [estado, setEstado] = useState<Estado>('cargando');
  useEffect(() => {
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        // En iPhone los avisos solo andan con la app instalada en la pantalla de inicio.
        const esIphone = /iphone|ipad|ipod/i.test(navigator.userAgent);
        setEstado(esIphone ? 'instalar' : 'no_soportado');
        return;
      }
      if (Notification.permission === 'denied') return setEstado('bloqueados');
      if (Notification.permission === 'granted') {
        // Ya dio permiso: se renueva la suscripción en silencio (por si cambió).
        try { await suscribir(clave); setEstado('activos'); } catch { setEstado('preguntar'); }
        return;
      }
      setEstado('preguntar');
    })();
  }, [clave]);
  return [estado, setEstado] as const;
}

/** Tarjeta para activar los avisos de pedidos (aparece hasta que los activa o toca "Ahora no"). */
export function ActivarAvisos({ clave }: { clave: string }) {
  const [estado, setEstado] = useAvisos(clave);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [oculto, setOculto] = useState(true);
  useEffect(() => { try { setOculto(localStorage.getItem(NO_MOSTRAR) === '1'); } catch { setOculto(false); } }, []);

  if (oculto || estado !== 'preguntar') return null;

  async function activar() {
    setOcupado(true); setError('');
    try {
      const p = await Notification.requestPermission();
      if (p !== 'granted') { setEstado(p === 'denied' ? 'bloqueados' : 'preguntar'); if (p !== 'denied') setError('No se activaron. Tocá de nuevo y elegí "Permitir".'); return; }
      const r = await suscribir(clave);
      if ('error' in r) { setError(r.error ?? ''); return; }
      setEstado('activos');
    } catch {
      setError('No se pudieron activar los avisos en este celular.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className="tq-card tq-avisos">
      <h2>🔔 Avisos de tus pedidos</h2>
      <p>Te llega una notificación cuando te autorizan, rechazan o tenés listo un pedido para retirar.</p>
      {error && <div className="tq-alerta tq-alerta--crit" style={{ marginTop: 10 }}>{error}</div>}
      <div className="tq-fila" style={{ marginTop: 12 }}>
        <button type="button" className="tq-link" onClick={() => { try { localStorage.setItem(NO_MOSTRAR, '1'); } catch {} setOculto(true); }}>Ahora no</button>
        <button type="button" className="tq-btn tq-btn--chico" onClick={activar} disabled={ocupado}>{ocupado ? 'Activando…' : 'Activar avisos'}</button>
      </div>
    </section>
  );
}

/** Línea al pie de la app: estado de los avisos y cómo activarlos o sacarlos. */
export function EstadoAvisos({ clave }: { clave: string }) {
  const [estado, setEstado] = useAvisos(clave);
  if (estado === 'cargando' || estado === 'no_soportado') return null;
  if (estado === 'instalar') return <p>Para recibir avisos en iPhone, instalá la app en la pantalla de inicio.</p>;
  if (estado === 'bloqueados') return <p>Los avisos están bloqueados. Para activarlos, permití las notificaciones de esta app en los ajustes del celular.</p>;
  if (estado === 'activos') return (
    <p>🔔 Avisos activados. <button type="button" className="tq-link" onClick={async () => {
      try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) { await quitarSuscripcion(sub.endpoint); await sub.unsubscribe(); } } catch {}
      setEstado('preguntar');
    }}>Desactivar</button></p>
  );
  return <p><button type="button" className="tq-link" onClick={() => { try { localStorage.removeItem(NO_MOSTRAR); } catch {} window.location.reload(); }}>Activar avisos de pedidos</button></p>;
}
