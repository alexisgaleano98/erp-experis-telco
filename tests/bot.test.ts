import { describe, expect, it } from 'vitest';
import { paso, type Contexto, type Datos, type Entrada } from '../lib/whatsapp/bot';
import { aPayload } from '../lib/whatsapp/client';
import { aEntrada } from '../lib/whatsapp/entrada';
import { normalizarTelefono, diasTexto } from '../lib/format';
import { umbralDeAviso } from '../lib/vencimientos';
import { textoSolicitud } from '../lib/notify';

const catalogo = [
  { id: 1, nombre: 'Arnés de cuerpo completo', tipo: 'EPP' as const, talles: ['S', 'M', 'L', 'XL'] },
  { id: 2, nombre: 'Cabo de vida doble', tipo: 'EPP' as const, talles: [] },
  ...Array.from({ length: 9 }, (_, i) => ({ id: 10 + i, nombre: `EPP extra ${i}`, tipo: 'EPP' as const, talles: [] })),
  { id: 30, nombre: 'Amoladora', tipo: 'Herramienta' as const, talles: [] },
];
const tl: Contexto = { persona: { id: 'p1', nombre: 'Ramiro Godoy', cargo: 'T. Leader', cuadrillaId: 3, cuadrilla: 'Cuadrilla 03' }, catalogo, tiposDoc: [{ id: 2, nombre: 'Apto médico' }] };
const torrista: Contexto = { ...tl, persona: { ...tl.persona, nombre: 'Diego Salas', cargo: 'Torrista' } };

function conversar(ctx: Contexto, entradas: Entrada[]) {
  let estado = 'inicio'; let datos: Datos = {};
  const pasos = entradas.map((e) => { const r = paso(estado, datos, e, ctx); estado = r.estado; datos = r.datos; return r; });
  return { estado, datos, pasos, ultimo: pasos[pasos.length - 1] };
}
const b = (id: string): Entrada => ({ tipo: 'boton', id });
const t = (texto: string): Entrada => ({ tipo: 'texto', texto });

describe('bot de pedidos', () => {
  it('cualquier mensaje inicial muestra el menú con el nombre y la cuadrilla', () => {
    const r = paso('inicio', {}, t('buenas, necesito algo'), tl);
    expect(r.salidas[0]).toMatchObject({ tipo: 'lista' });
    expect((r.salidas[0] as { texto: string }).texto).toContain('Ramiro (Cuadrilla 03)');
  });

  it('pedido completo: arnés L ×1 + cabo ×1, rotura con foto → crea la solicitud', () => {
    const c = conversar(tl, [b('m_epp'), b('it_1'), b('ta_L'), b('c_1'), b('mi_mas'), b('it_2'), t('1'), b('mi_seguir'), b('mo_Rotura'), b('de_yo'), { tipo: 'imagen', mediaId: 'MEDIA1' }, b('ok_si')]);
    expect(c.ultimo.acciones).toEqual([{ tipo: 'crear_solicitud', motivo: 'Rotura', destinatario: null, fotos: ['MEDIA1'], items: [
      { itemId: 1, descripcion: 'Arnés de cuerpo completo', talle: 'L', cantidad: 1 },
      { itemId: 2, descripcion: 'Cabo de vida doble', talle: null, cantidad: 1 },
    ] }]);
    expect(c.estado).toBe('inicio');
  });

  it('ítem que no está en la lista ("Otro") y para otra persona, sin foto por desgaste', () => {
    const c = conversar(tl, [b('m_herr'), b('otro'), t('Llave dinamométrica 3/8'), b('c_2'), b('mi_seguir'), b('mo_Desgaste'), b('de_otro'), t('Lucas Ortiz'), b('ok_si')]);
    expect(c.ultimo.acciones[0]).toMatchObject({ tipo: 'crear_solicitud', destinatario: 'Lucas Ortiz', items: [{ itemId: null, descripcion: 'Llave dinamométrica 3/8', cantidad: 2 }] });
  });

  it('la lista de ítems pagina con "Ver más" y nunca pasa de 10 filas', () => {
    const r1 = paso('inicio', {}, b('m_epp'), tl);
    const filas = (r1.salidas[0] as { filas: { id: string }[] }).filas;
    expect(filas.length).toBeLessThanOrEqual(10);
    expect(filas.map((f) => f.id)).toContain('mas');
    const r2 = paso(r1.estado, r1.datos, b('mas'), tl);
    expect((r2.salidas[0] as { filas: { id: string }[] }).filas.map((f) => f.id)).not.toContain('mas');
  });

  it('cantidad inválida vuelve a preguntar', () => {
    const c = conversar(tl, [b('m_epp'), b('it_2'), t('cien')]);
    expect(c.estado).toBe('cantidad');
    expect((c.ultimo.salidas[0] as { texto: string }).texto).toMatch(/entre 1 y 50/);
  });

  it('"cancelar" en el medio borra todo', () => {
    const c = conversar(tl, [b('m_epp'), b('it_2'), t('cancelar')]);
    expect(c.estado).toBe('inicio');
    expect(c.datos).toEqual({});
  });

  it('confirmar → Cancelar no crea nada', () => {
    const c = conversar(tl, [b('m_epp'), b('it_2'), b('c_1'), b('mi_seguir'), b('mo_Desgaste'), b('de_yo'), b('ok_no')]);
    expect(c.pasos.flatMap((p) => p.acciones)).toEqual([]);
  });

  it('un torrista no puede pedir EPP, pero sí enviar documentos', () => {
    const r = paso('inicio', {}, b('m_epp'), torrista);
    expect(r.acciones).toEqual([]);
    expect((r.salidas[0] as { texto: string }).texto).toMatch(/team leader/);
    const menu = paso('inicio', {}, t('hola'), torrista).salidas[0] as { filas: { id: string }[] };
    expect(menu.filas.map((f) => f.id)).toEqual(['m_doc']);
    const c = conversar(torrista, [b('m_doc'), b('td_2'), { tipo: 'imagen', mediaId: 'APTO' }]);
    expect(c.ultimo.acciones).toEqual([{ tipo: 'guardar_documento', tipoDocId: 2, mediaId: 'APTO' }]);
  });

  it('en "enviar documento" pide foto si mandan texto', () => {
    const c = conversar(torrista, [b('m_doc'), b('td_2'), t('ahí va')]);
    expect(c.estado).toBe('doc_foto');
  });
});

describe('WhatsApp: formato y límites', () => {
  it('recorta títulos de botones (20) y filas (24) y máximo 3 botones', () => {
    const p = aPayload('549', { tipo: 'botones', texto: 'x', botones: [1, 2, 3, 4].map((n) => ({ id: `b${n}`, titulo: 'Un título larguísimo de botón' })) }) as { interactive: { action: { buttons: { reply: { title: string } }[] } } };
    expect(p.interactive.action.buttons).toHaveLength(3);
    expect(p.interactive.action.buttons[0].reply.title.length).toBeLessThanOrEqual(20);
    const l = aPayload('549', { tipo: 'lista', texto: 'x', boton: 'Elegir', filas: Array.from({ length: 12 }, (_, i) => ({ id: `${i}`, titulo: 'Fila con un nombre bastante largo' })) }) as { interactive: { action: { sections: { rows: { title: string }[] }[] } } };
    expect(l.interactive.action.sections[0].rows).toHaveLength(10);
    expect(l.interactive.action.sections[0].rows[0].title.length).toBeLessThanOrEqual(24);
  });

  it('traduce lo que manda Meta', () => {
    expect(aEntrada({ id: '1', from: '549', type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'it_1', title: 'Arnés' } } })).toEqual({ tipo: 'boton', id: 'it_1', titulo: 'Arnés' });
    expect(aEntrada({ id: '1', from: '549', type: 'image', image: { id: 'M' } })).toEqual({ tipo: 'imagen', mediaId: 'M' });
    expect(aEntrada({ id: '1', from: '549', type: 'sticker' })).toEqual({ tipo: 'otro' });
  });
});

describe('utilidades', () => {
  it('normaliza celulares argentinos al formato de WhatsApp', () => {
    expect(normalizarTelefono('11 2345-6789')).toBe('5491123456789');
    expect(normalizarTelefono('011 15 2345 6789')).toBe('5491123456789');
    expect(normalizarTelefono('+54 9 11 2345 6789')).toBe('5491123456789');
    expect(normalizarTelefono('+54 11 2345 6789')).toBe('5491123456789');
    expect(normalizarTelefono('0221 15 456 7890')).toBe('5492214567890');
    expect(normalizarTelefono('123')).toBeNull();
  });

  it('avisos de vencimiento: solo en los días configurados y una vez vencido', () => {
    expect(umbralDeAviso(30, [30, 15, 7])).toBe(30);
    expect(umbralDeAviso(29, [30, 15, 7])).toBeNull();
    expect(umbralDeAviso(0, [30])).toBe(0);
    expect(umbralDeAviso(-70, [30])).toBe(0);
    expect(umbralDeAviso(null, [30])).toBeNull();
    expect(diasTexto(-70, 'vencido')).toBe('Vencido hace 70 d');
    expect(diasTexto(12, 'por_vencer')).toBe('Vence en 12 d');
  });

  it('texto del aviso cuando una parte sale de stock y otra va a compra', () => {
    const r = textoSolicitud('SOL-0142', 'en_compra', [
      { descripcion: 'Arnés', talle: 'L', cantidad_autorizada: 1, origen: 'stock', listo: true, entregado: false },
      { descripcion: 'Cabo de vida doble', talle: null, cantidad_autorizada: 1, origen: 'compra', listo: false, entregado: false },
    ], null, 'Alexis');
    expect(r.texto).toBe('SOL-0142 autorizada por Alexis.\nPara retirar: Arnés (L) ×1. En compra: Cabo de vida doble ×1 (te aviso cuando llegue).');
  });
});

import { leerCsv, parseFecha, normalizarCargo } from '../lib/importar';
describe('importar planilla', () => {
  it('lee CSV con ; y comillas, y normaliza encabezados con acentos', () => {
    const f = leerCsv('Nombre;Cargo;Cuadrilla;Apto Medico\n"Salas, Diego";TORRISTA;2;22/9/2026\n');
    expect(f).toEqual([{ nombre: 'Salas, Diego', cargo: 'TORRISTA', cuadrilla: '2', 'apto medico': '22/9/2026' }]);
  });
  it('fechas en varios formatos', () => {
    expect(parseFecha('18/9/2026')).toBe('2026-09-18');
    expect(parseFecha('2037-02-17 00:00:00')).toBe('2037-02-17');
    expect(parseFecha('46097')).toBe('2026-03-16'); // 46023 = 01/01/2026 + 74 días
    expect(parseFecha('#VALUE!')).toBeNull();
    expect(parseFecha(' ')).toBeNull();
  });
  it('cargos de la planilla', () => {
    expect(normalizarCargo('T LEADER')).toBe('T. Leader');
    expect(normalizarCargo('INSTALLER ')).toBe('Installer');
  });
});
