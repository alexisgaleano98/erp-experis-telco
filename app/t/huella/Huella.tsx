'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { browserSupportsWebAuthn, platformAuthenticatorIsAvailable, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { confirmarActivar, confirmarEntrar, desactivarHuella, opcionesActivar, opcionesEntrar } from './acciones';

const NO_MOSTRAR = 'et_huella_ahora_no';

/** Mensaje claro según lo que pasó en el celular. */
function motivo(e: unknown) {
  const n = (e as { name?: string })?.name;
  if (n === 'NotAllowedError' || n === 'AbortError') return 'Se canceló. Tocá el botón para probar de nuevo.';
  if (n === 'InvalidStateError') return 'Este celular ya tiene una huella guardada para la app. Probá de nuevo.';
  if (n === 'NotSupportedError' || n === 'SecurityError') return 'Este celular no permite usar la huella en la app.';
  return 'No se pudo usar la huella. Probá de nuevo.';
}

const IconoHuella = () => (
  <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
    <path d="M12 11v3a8 8 0 0 1-1.4 4.5" /><path d="M8.5 9.5A3.5 3.5 0 0 1 15.5 11v1.5c0 2-.4 3.9-1.2 5.5" />
    <path d="M5.6 8A7 7 0 0 1 19 11v1.5c0 1.4-.1 2.7-.4 4" /><path d="M5 12v.5c0 1.6-.4 3-1 4.3" /><path d="M8.5 13v.5a12 12 0 0 1-1.7 6" />
    <path d="M17.8 5.2A9 9 0 0 0 4.3 6.5" />
  </svg>
);

/**
 * Pantalla completa para activar la huella, como en las apps del banco: aparece apenas entra,
 * antes de ver la app. Solo si el celular la soporta y el técnico no tocó "Ahora no".
 */
export function ActivarHuella({ nombre }: { nombre: string }) {
  const router = useRouter();
  const [ver, setVer] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let oculto = false;
    try { oculto = localStorage.getItem(NO_MOSTRAR) === '1'; } catch {}
    if (oculto || !browserSupportsWebAuthn()) return;
    platformAuthenticatorIsAvailable().then(setVer).catch(() => {});
  }, []);

  // Mientras se ve esta pantalla, la app de abajo no se mueve.
  useEffect(() => {
    if (!ver) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = antes; };
  }, [ver]);

  if (!ver) return null;

  async function activar() {
    setOcupado(true); setError('');
    try {
      const o = await opcionesActivar();
      if ('error' in o) { setError(o.error ?? ''); return; }
      const resp = await startRegistration({ optionsJSON: o.opciones });
      const r = await confirmarActivar(resp);
      if ('error' in r) { setError(r.error ?? ''); return; }
      setVer(false);
      router.replace('/t?huella=1');
      router.refresh();
    } catch (e) {
      setError(motivo(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="tq-ingreso tq-huella-full" role="dialog" aria-modal="true" aria-labelledby="tq-huella-titulo">
      <div className="tq-bloqueo">
        <div className="tq-bloqueo__icono"><IconoHuella /></div>
        <h1 id="tq-huella-titulo">¿Querés entrar con tu huella?</h1>
        <p>{nombre}, así nadie más puede abrir la app en tu celular. Te la va a pedir una vez por turno. Si tu celular usa la cara o un PIN, sirve igual.</p>
        {error && <div className="tq-alerta tq-alerta--crit">{error}</div>}
        <button type="button" className="tq-btn" onClick={activar} disabled={ocupado}>{ocupado ? 'Esperando…' : 'Activar huella'}</button>
        <button type="button" className="tq-btn tq-btn--sec" onClick={() => { try { localStorage.setItem(NO_MOSTRAR, '1'); } catch {} setVer(false); }}>Ahora no</button>
        <p className="tq-chico">Si elegís "Ahora no", la podés activar después desde el final de la app.</p>
      </div>
    </div>
  );
}

/** Pantalla de bloqueo: pide la huella para entrar. */
export function EntrarConHuella({ nombre }: { nombre: string }) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const intento = useRef(false);

  async function entrar(sola = false) {
    setOcupado(true); setError('');
    try {
      const o = await opcionesEntrar();
      if ('error' in o) { setError(o.error ?? ''); return; }
      const resp = await startAuthentication({ optionsJSON: o.opciones });
      const r = await confirmarEntrar(resp);
      if ('error' in r) { setError(r.error ?? ''); return; }
      router.refresh();
    } catch (e) {
      // Si se pidió sola al abrir y el celular no la dejó (iPhone a veces exige tocar un botón), no se muestra error.
      if (!sola) setError(motivo(e));
    } finally {
      setOcupado(false);
    }
  }

  // Apenas abre la app, la pide sola. Si el celular no lo deja sin tocar un botón, queda el botón.
  useEffect(() => {
    if (intento.current) return;
    intento.current = true;
    entrar(true).then(() => {}, () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="tq-bloqueo">
      <div className="tq-bloqueo__icono"><IconoHuella /></div>
      <h1>Hola, {nombre}</h1>
      <p>Poné tu huella para entrar.</p>
      {error && <div className="tq-alerta tq-alerta--crit">{error}</div>}
      <button type="button" className="tq-btn" onClick={() => entrar()} disabled={ocupado}>{ocupado ? 'Esperando…' : 'Entrar con huella'}</button>
    </div>
  );
}

/** Link para sacar la huella (al pie de la app). */
export function DesactivarHuella() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="tq-link"
      onClick={async () => {
        if (!confirm('¿Sacar la huella? La app va a abrir directo, sin pedirla.')) return;
        await desactivarHuella();
        router.refresh();
      }}
    >
      Desactivar ingreso con huella
    </button>
  );
}

/** Link al pie para volver a mostrar la tarjeta de activar, si antes tocó "Ahora no". */
export function OfrecerHuella() {
  const [ver, setVer] = useState(false);
  useEffect(() => {
    let oculto = false;
    try { oculto = localStorage.getItem(NO_MOSTRAR) === '1'; } catch {}
    if (!oculto || !browserSupportsWebAuthn()) return;
    platformAuthenticatorIsAvailable().then(setVer).catch(() => {});
  }, []);
  if (!ver) return null;
  return (
    <p><button type="button" className="tq-link" onClick={() => { try { localStorage.removeItem(NO_MOSTRAR); } catch {} window.location.reload(); }}>Activar ingreso con huella</button></p>
  );
}
