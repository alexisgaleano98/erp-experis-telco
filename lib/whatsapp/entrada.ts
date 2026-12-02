import type { Entrada } from './bot';

/** Mensaje tal como lo manda Meta en el webhook. */
export type MensajeWA = {
  id: string; from: string; type: string;
  text?: { body: string };
  image?: { id: string };
  document?: { id: string; mime_type?: string };
  interactive?: { type: string; button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
  button?: { text: string; payload?: string };
};

export function aEntrada(m: MensajeWA): Entrada {
  if (m.type === 'text' && m.text) return { tipo: 'texto', texto: m.text.body };
  if (m.type === 'image' && m.image) return { tipo: 'imagen', mediaId: m.image.id };
  if (m.type === 'document' && m.document) return { tipo: 'imagen', mediaId: m.document.id }; // PDF de un apto, por ejemplo
  if (m.type === 'interactive') {
    const r = m.interactive?.button_reply ?? m.interactive?.list_reply;
    if (r) return { tipo: 'boton', id: r.id, titulo: r.title };
  }
  if (m.type === 'button' && m.button) return { tipo: 'texto', texto: m.button.text };
  return { tipo: 'otro' };
}

