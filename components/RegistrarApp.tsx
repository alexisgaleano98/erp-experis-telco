'use client';

import { useEffect, useState } from 'react';

type PromptInstalar = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Registra el service worker y, si todavía no está instalada, muestra cómo instalar la app. */
export function RegistrarApp() {
  const [prompt, setPrompt] = useState<PromptInstalar | null>(null);
  const [instalada, setInstalada] = useState(true);
  const [esIphone, setEsIphone] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/t/sw.js', { scope: '/t' }).catch(() => {});
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalada(standalone);
    setEsIphone(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const alPedir = (e: Event) => { e.preventDefault(); setPrompt(e as PromptInstalar); };
    window.addEventListener('beforeinstallprompt', alPedir);
    window.addEventListener('appinstalled', () => setInstalada(true));
    return () => window.removeEventListener('beforeinstallprompt', alPedir);
  }, []);

  if (instalada) return null;
  return (
    <div className="tq-instalar" role="note">
      {prompt ? (
        <>
          <span>Instalá la app para tenerla en tu pantalla de inicio.</span>
          <button type="button" className="tq-btn tq-btn--chico" onClick={async () => { await prompt.prompt(); setPrompt(null); }}>Instalar</button>
        </>
      ) : esIphone ? (
        <span>Para instalarla: tocá <b>Compartir</b> <span aria-hidden>⬆︎</span> y después <b>“Agregar a inicio”</b>.</span>
      ) : (
        <span>Para instalarla: abrí el menú <b>⋮</b> de Chrome y tocá <b>“Instalar app”</b> o <b>“Agregar a la pantalla principal”</b>.</span>
      )}
    </div>
  );
}
