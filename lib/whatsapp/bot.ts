import type { Salida } from './client';

/**
 * Conversación del bot como máquina de estados PURA: recibe el estado guardado,
 * lo que mandó la persona y el contexto (quién es, catálogo, tipos de documento),
 * y devuelve el estado nuevo, los mensajes a enviar y las acciones a ejecutar.
 * No toca la base ni WhatsApp: eso lo hace runner.ts. Así se puede probar.
 */

export type Entrada =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'boton'; id: string; titulo?: string }
  | { tipo: 'imagen'; mediaId: string }
  | { tipo: 'otro' };

export type Persona = { id: string; nombre: string; cargo: string; cuadrillaId: number | null; cuadrilla: string | null };
export type ItemCatalogo = { id: number; nombre: string; tipo: 'EPP' | 'Herramienta'; talles: string[] };
export type TipoDoc = { id: number; nombre: string };
export type Contexto = { persona: Persona; catalogo: ItemCatalogo[]; tiposDoc: TipoDoc[] };

export type ItemPedido = { itemId: number | null; descripcion: string; talle: string | null; cantidad: number };
export type Datos = {
  tipo?: 'EPP' | 'Herramienta';
  pagina?: number;
  actual?: { itemId: number | null; descripcion: string; talle: string | null };
  carrito?: ItemPedido[];
  motivo?: string;
  destinatario?: string | null;
  fotos?: string[]; // mediaIds
  tipoDocId?: number;
};

export type Accion =
  | { tipo: 'crear_solicitud'; items: ItemPedido[]; motivo: string; destinatario: string | null; fotos: string[] }
  | { tipo: 'listar_pedidos' }
  | { tipo: 'guardar_documento'; tipoDocId: number; mediaId: string };

export type Resultado = { estado: string; datos: Datos; salidas: Salida[]; acciones: Accion[] };

export const MOTIVOS = ['Rotura', 'Desgaste', 'Pérdida', 'Ingreso nuevo', 'Otro'] as const;
const POR_PAGINA = 8; // + "Otro" + "Ver más" = 10 filas, el máximo de WhatsApp

const texto = (t: string): Salida => ({ tipo: 'texto', texto: t });

function menu(ctx: Contexto, saludo = true): Salida {
  const nombre = ctx.persona.nombre.split(' ')[0];
  const esTL = ctx.persona.cargo === 'T. Leader';
  const filas = [
    ...(esTL ? [{ id: 'm_epp', titulo: 'Pedir EPP', descripcion: 'Arnés, casco, guantes, botines…' }, { id: 'm_herr', titulo: 'Pedir herramienta', descripcion: 'Amoladora, taladro, torquímetro…' }, { id: 'm_pedidos', titulo: 'Mis pedidos', descripcion: 'Ver cómo están tus solicitudes' }] : []),
    { id: 'm_doc', titulo: 'Enviar documento', descripcion: 'Apto médico, curso, DNI renovado…' },
  ];
  const cabecera = saludo ? `Hola ${nombre}${ctx.persona.cuadrilla ? ` (${ctx.persona.cuadrilla})` : ''}. ` : '';
  return { tipo: 'lista', texto: `${cabecera}¿Qué necesitás?`, boton: 'Ver opciones', filas };
}

function listaItems(ctx: Contexto, d: Datos): Salida {
  const items = ctx.catalogo.filter((i) => i.tipo === d.tipo);
  const pag = d.pagina ?? 0;
  const visibles = items.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);
  const hayMas = items.length > (pag + 1) * POR_PAGINA;
  const n = (d.carrito?.length ?? 0) + 1;
  return {
    tipo: 'lista',
    texto: `Elegí el ${d.tipo === 'EPP' ? 'EPP' : 'la herramienta'}${n > 1 ? ` (ítem ${n})` : ''}:`,
    boton: 'Elegir',
    filas: [
      ...visibles.map((i) => ({ id: `it_${i.id}`, titulo: i.nombre })),
      { id: 'otro', titulo: 'Otro', descripcion: 'No está en la lista: lo escribo' },
      ...(hayMas ? [{ id: 'mas', titulo: 'Ver más…' }] : []),
    ],
  };
}

function preguntaCantidad(d: Datos): Salida {
  const a = d.actual!;
  return { tipo: 'botones', texto: `¿Cuántos ${a.descripcion}${a.talle ? ` talle ${a.talle}` : ''}? Tocá o escribí el número.`, botones: [{ id: 'c_1', titulo: '1' }, { id: 'c_2', titulo: '2' }, { id: 'c_3', titulo: '3' }] };
}

function resumen(d: Datos) {
  const items = (d.carrito ?? []).map((i) => `• ${i.descripcion}${i.talle ? ` (${i.talle})` : ''} ×${i.cantidad}`).join('\n');
  return `${items}\nMotivo: ${d.motivo}${d.destinatario ? `\nPara: ${d.destinatario}` : ''}${d.fotos?.length ? `\nFotos: ${d.fotos.length}` : ''}`;
}

function confirmar(d: Datos): Salida {
  return { tipo: 'botones', texto: `Revisá el pedido:\n${resumen(d)}`, botones: [{ id: 'ok_si', titulo: 'Confirmar' }, { id: 'ok_no', titulo: 'Cancelar' }] };
}

function despuesDeDestinatario(d: Datos): Resultado {
  if (d.motivo === 'Rotura' || d.motivo === 'Pérdida') {
    return { estado: 'foto', datos: d, acciones: [], salidas: [{ tipo: 'botones', texto: d.motivo === 'Rotura' ? 'Mandá una foto de lo que se rompió (ayuda a autorizarlo más rápido).' : 'Si tenés una foto o constancia, mandala. Si no, tocá Saltear.', botones: [{ id: 'fo_saltear', titulo: 'Saltear' }] }] };
  }
  return { estado: 'confirmar', datos: d, acciones: [], salidas: [confirmar(d)] };
}

const id = (e: Entrada) => (e.tipo === 'boton' ? e.id : '');
const txt = (e: Entrada) => (e.tipo === 'texto' ? e.texto.trim() : '');

export function paso(estado: string, datos: Datos, e: Entrada, ctx: Contexto): Resultado {
  const t = txt(e).toLowerCase();
  const esTL = ctx.persona.cargo === 'T. Leader';

  // Comandos que funcionan en cualquier momento
  if (['cancelar', 'salir'].includes(t)) return { estado: 'inicio', datos: {}, acciones: [], salidas: [texto('Listo, cancelé. Escribí cuando quieras.'), menu(ctx, false)] };
  if (['menu', 'menú', 'hola', 'inicio', 'buenas', 'buen dia', 'buen día'].includes(t)) return { estado: 'inicio', datos: {}, acciones: [], salidas: [menu(ctx)] };

  // Elecciones del menú (pueden llegar en cualquier estado si tocan un menú viejo)
  const opcion = id(e);
  if (opcion === 'm_epp' || opcion === 'm_herr') {
    if (!esTL) return { estado: 'inicio', datos: {}, acciones: [], salidas: [texto('Los pedidos de EPP y herramientas los hace el team leader de tu cuadrilla.'), menu(ctx, false)] };
    const d: Datos = { tipo: opcion === 'm_epp' ? 'EPP' : 'Herramienta', pagina: 0, carrito: [] };
    return { estado: 'elegir_item', datos: d, acciones: [], salidas: [listaItems(ctx, d)] };
  }
  if (opcion === 'm_pedidos') {
    if (!esTL) return { estado: 'inicio', datos: {}, acciones: [], salidas: [texto('Los pedidos los ve el team leader de tu cuadrilla.'), menu(ctx, false)] };
    return { estado: 'inicio', datos: {}, acciones: [{ tipo: 'listar_pedidos' }], salidas: [] };
  }
  if (opcion === 'm_doc') {
    if (ctx.tiposDoc.length === 0) return { estado: 'inicio', datos: {}, acciones: [], salidas: [texto('No hay documentos para cargar por acá.')] };
    return {
      estado: 'elegir_doc', datos: {}, acciones: [],
      salidas: [{ tipo: 'lista', texto: '¿Qué documento renovaste?', boton: 'Elegir', filas: ctx.tiposDoc.slice(0, 10).map((d) => ({ id: `td_${d.id}`, titulo: d.nombre })) }],
    };
  }

  switch (estado) {
    case 'elegir_item': {
      if (opcion === 'mas') {
        const d = { ...datos, pagina: (datos.pagina ?? 0) + 1 };
        return { estado, datos: d, acciones: [], salidas: [listaItems(ctx, d)] };
      }
      if (opcion === 'otro') return { estado: 'otro_texto', datos, acciones: [], salidas: [texto('Escribí qué necesitás (nombre y, si hace falta, medida o modelo).')] };
      const item = opcion.startsWith('it_') ? ctx.catalogo.find((i) => i.id === Number(opcion.slice(3))) : undefined;
      if (!item) return { estado, datos, acciones: [], salidas: [texto('Elegí una opción de la lista.'), listaItems(ctx, datos)] };
      const d = { ...datos, actual: { itemId: item.id, descripcion: item.nombre, talle: null } };
      if (item.talles.length) {
        return { estado: 'elegir_talle', datos: d, acciones: [], salidas: [{ tipo: 'lista', texto: `¿Qué talle de ${item.nombre}?`, boton: 'Elegir talle', filas: item.talles.slice(0, 10).map((x) => ({ id: `ta_${x}`, titulo: x })) }] };
      }
      return { estado: 'cantidad', datos: d, acciones: [], salidas: [preguntaCantidad(d)] };
    }

    case 'otro_texto': {
      const desc = txt(e);
      if (desc.length < 3) return { estado, datos, acciones: [], salidas: [texto('Contame un poco más qué necesitás.')] };
      const d = { ...datos, actual: { itemId: null, descripcion: desc.slice(0, 120), talle: null } };
      return { estado: 'cantidad', datos: d, acciones: [], salidas: [preguntaCantidad(d)] };
    }

    case 'elegir_talle': {
      const talle = opcion.startsWith('ta_') ? opcion.slice(3) : txt(e).toUpperCase().slice(0, 10);
      if (!talle) return { estado, datos, acciones: [], salidas: [texto('Elegí o escribí el talle.')] };
      const d = { ...datos, actual: { ...datos.actual!, talle } };
      return { estado: 'cantidad', datos: d, acciones: [], salidas: [preguntaCantidad(d)] };
    }

    case 'cantidad': {
      const n = opcion.startsWith('c_') ? Number(opcion.slice(2)) : Number(txt(e).replace(/\D/g, ''));
      if (!Number.isInteger(n) || n < 1 || n > 50) return { estado, datos, acciones: [], salidas: [texto('Mandame un número entre 1 y 50.')] };
      const carrito = [...(datos.carrito ?? []), { ...datos.actual!, cantidad: n }];
      const d: Datos = { ...datos, carrito, actual: undefined, pagina: 0 };
      return { estado: 'mas_items', datos: d, acciones: [], salidas: [{ tipo: 'botones', texto: `Anotado. Llevás:\n${carrito.map((i) => `• ${i.descripcion}${i.talle ? ` (${i.talle})` : ''} ×${i.cantidad}`).join('\n')}`, botones: [{ id: 'mi_mas', titulo: 'Agregar otro ítem' }, { id: 'mi_seguir', titulo: 'Seguir' }] }] };
    }

    case 'mas_items': {
      if (opcion === 'mi_mas') {
        if ((datos.carrito?.length ?? 0) >= 10) return { estado, datos, acciones: [], salidas: [texto('Máximo 10 ítems por pedido. Tocá Seguir.')] };
        return { estado: 'elegir_item', datos, acciones: [], salidas: [listaItems(ctx, datos)] };
      }
      if (opcion === 'mi_seguir') {
        return { estado: 'motivo', datos, acciones: [], salidas: [{ tipo: 'lista', texto: '¿Por qué lo necesitás?', boton: 'Elegir motivo', filas: MOTIVOS.map((m) => ({ id: `mo_${m}`, titulo: m })) }] };
      }
      return { estado, datos, acciones: [], salidas: [texto('Tocá "Agregar otro ítem" o "Seguir".')] };
    }

    case 'motivo': {
      const m = opcion.startsWith('mo_') ? opcion.slice(3) : '';
      if (!(MOTIVOS as readonly string[]).includes(m)) return { estado, datos, acciones: [], salidas: [texto('Elegí el motivo de la lista.')] };
      return { estado: 'destinatario', datos: { ...datos, motivo: m }, acciones: [], salidas: [{ tipo: 'botones', texto: '¿Para quién es?', botones: [{ id: 'de_yo', titulo: 'Para mí' }, { id: 'de_otro', titulo: 'Para otro' }] }] };
    }

    case 'destinatario': {
      if (opcion === 'de_yo') return despuesDeDestinatario({ ...datos, destinatario: null });
      if (opcion === 'de_otro') return { estado: 'destinatario_texto', datos, acciones: [], salidas: [texto('Escribí el nombre de la persona.')] };
      return { estado, datos, acciones: [], salidas: [texto('Tocá "Para mí" o "Para otro".')] };
    }

    case 'destinatario_texto': {
      const n = txt(e);
      if (n.length < 2) return { estado, datos, acciones: [], salidas: [texto('Escribí el nombre.')] };
      return despuesDeDestinatario({ ...datos, destinatario: n.slice(0, 80) });
    }

    case 'foto': {
      if (e.tipo === 'imagen') {
        const d = { ...datos, fotos: [...(datos.fotos ?? []), e.mediaId].slice(0, 3) };
        return { estado: 'confirmar', datos: d, acciones: [], salidas: [confirmar(d)] };
      }
      if (opcion === 'fo_saltear') return { estado: 'confirmar', datos, acciones: [], salidas: [confirmar(datos)] };
      return { estado, datos, acciones: [], salidas: [texto('Mandá la foto o tocá Saltear.')] };
    }

    case 'confirmar': {
      if (opcion === 'ok_si') {
        return { estado: 'inicio', datos: {}, salidas: [], acciones: [{ tipo: 'crear_solicitud', items: datos.carrito ?? [], motivo: datos.motivo!, destinatario: datos.destinatario ?? null, fotos: datos.fotos ?? [] }] };
      }
      if (opcion === 'ok_no') return { estado: 'inicio', datos: {}, acciones: [], salidas: [texto('Pedido cancelado, no se cargó nada.'), menu(ctx, false)] };
      if (e.tipo === 'imagen') {
        const d = { ...datos, fotos: [...(datos.fotos ?? []), e.mediaId].slice(0, 3) };
        return { estado, datos: d, acciones: [], salidas: [confirmar(d)] };
      }
      return { estado, datos, acciones: [], salidas: [texto('Tocá Confirmar o Cancelar.')] };
    }

    case 'elegir_doc': {
      const tipo = opcion.startsWith('td_') ? ctx.tiposDoc.find((d) => d.id === Number(opcion.slice(3))) : undefined;
      if (!tipo) return { estado, datos, acciones: [], salidas: [texto('Elegí el documento de la lista.')] };
      return { estado: 'doc_foto', datos: { tipoDocId: tipo.id }, acciones: [], salidas: [texto(`Mandá una foto clara de ${tipo.nombre} (que se lean las fechas).`)] };
    }

    case 'doc_foto': {
      if (e.tipo !== 'imagen') return { estado, datos, acciones: [], salidas: [texto('Necesito una foto. Si querés cancelar escribí "cancelar".')] };
      return { estado: 'inicio', datos: {}, salidas: [], acciones: [{ tipo: 'guardar_documento', tipoDocId: datos.tipoDocId!, mediaId: e.mediaId }] };
    }

    default:
      return { estado: 'inicio', datos: {}, acciones: [], salidas: [menu(ctx)] };
  }
}
