import { beforeEach, describe, expect, test, vi } from 'vitest';

let yo: any;
const insertados: Record<string, any[]> = {};
const catalogo = [{ id: 1, nombre: 'Guantes de trabajo', talles: ['M', 'L'], activo: true }, { id: 2, nombre: 'Casco', talles: [], activo: true }];
const crew = [{ id: 'p2', nombre: 'PAZ NICOLAS', cuadrilla_id: 3, activo: true }];

vi.mock('@/lib/app-tecnico', () => ({ tecnicoActual: async () => yo }));
vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: () => ({
    from: (t: string) => {
      let rows: any[] = t === 'catalogo_items' ? catalogo : t === 'personal' ? crew : [];
      const q: any = {
        select: () => q, in: () => q,
        eq: (k: string, v: any) => { rows = rows.filter((r) => !(k in r) || r[k] === v); return q; },
        maybeSingle: async () => ({ data: rows[0] ?? null }),
        insert: (v: any) => { (insertados[t] ??= []).push(v); return { select: () => ({ single: async () => ({ data: { id: 7, numero: 'SOL-0007' } }) }), then: (r: any) => r({ error: null }) }; },
        delete: () => ({ eq: async () => ({}) }),
        then: (r: any) => r({ data: rows }),
      };
      return q;
    },
    storage: { from: () => ({ upload: async () => ({ error: null }) }) },
  }),
}));

const { crearPedido } = await import('../app/t/pedir/acciones');
const form = (o: Record<string, any>, fotos = 0) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  for (let i = 0; i < fotos; i++) fd.append('fotos', new File([new Uint8Array(10)], 'f.jpg', { type: 'image/jpeg' }));
  return fd;
};

describe('pedido desde la app', () => {
  beforeEach(() => { yo = { id: 'p1', nombre: 'RUIZ DIAZ JONATAN', cargo: 'T. Leader', cuadrilla_id: 3 }; for (const k in insertados) delete insertados[k]; });

  test('sin foto en rotura no se puede', async () => {
    const r = await crearPedido(form({ items: [{ itemId: 2, descripcion: 'Casco', talle: null, cantidad: 1 }], motivo: 'Rotura' }));
    expect(r).toEqual({ error: expect.stringContaining('foto') });
  });
  test('pérdida o robo no pide foto', async () => {
    const r = await crearPedido(form({ items: [{ itemId: 2, descripcion: 'Casco', talle: null, cantidad: 1 }], motivo: 'Pérdida' }));
    expect(r).toEqual({ numero: 'SOL-0007' });
    expect(insertados.solicitudes[0]).toMatchObject({ origen: 'web', solicitante_id: 'p1', motivo: 'Pérdida', destinatario: null });
  });
  test('exige el talle si el ítem lo lleva', async () => {
    const r = await crearPedido(form({ items: [{ itemId: 1, descripcion: 'x', talle: null, cantidad: 2 }], motivo: 'Desgaste' }, 1));
    expect(r).toEqual({ error: 'Elegí el talle de Guantes de trabajo.' });
  });
  test('el TL puede pedir para alguien de su cuadrilla, con foto', async () => {
    const r = await crearPedido(form({ items: [{ itemId: 1, descripcion: 'x', talle: 'L', cantidad: 2 }], motivo: 'Rotura', para: 'p2' }, 1));
    expect(r).toEqual({ numero: 'SOL-0007' });
    expect(insertados.solicitudes[0].destinatario).toBe('PAZ NICOLAS');
    expect(insertados.solicitud_items[0][0]).toMatchObject({ item_id: 1, descripcion: 'Guantes de trabajo', talle: 'L', cantidad_pedida: 2 });
  });
  test('el torrista solo pide para él', async () => {
    yo = { id: 'p2', nombre: 'PAZ NICOLAS', cargo: 'Torrista', cuadrilla_id: 3 };
    const r = await crearPedido(form({ items: [{ itemId: 2, descripcion: 'Casco', talle: null, cantidad: 1 }], motivo: 'Pérdida', para: 'p1' }));
    expect(r).toEqual({ error: 'Solo podés pedir para vos.' });
  });
  test('sin sesión no hace nada', async () => {
    yo = null;
    expect(await crearPedido(form({ items: [], motivo: 'Otro' }))).toEqual({ error: expect.stringContaining('sesión') });
  });
});
