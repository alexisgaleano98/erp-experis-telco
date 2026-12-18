'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { crearPedido } from './acciones';
import { MOTIVOS_APP, fotoObligatoria } from '@/lib/pedido-app';

type Item = { id: number; nombre: string; tipo: 'EPP' | 'Herramienta'; talles: string[] };
type Linea = { itemId: number | null; descripcion: string; talle: string | null; cantidad: number };

/** Achica la foto antes de subirla (máx. 1600 px, JPEG), para que suba rápido con poca señal. */
async function achicar(f: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(f);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok) => c.toBlob((b) => ok(b ?? f), 'image/jpeg', 0.8));
  } catch {
    return f;
  }
}

export function PedidoForm({ catalogo, yo, equipo }: { catalogo: Item[]; yo: { id: string; nombre: string }; equipo: { id: string; nombre: string; cargo: string }[] }) {
  const router = useRouter();
  const [texto, setTexto] = useState('');
  const [item, setItem] = useState<Item | null>(null); // sugerencia del catálogo elegida (vincula stock)
  const [talle, setTalle] = useState('');
  const [cantidad, setCantidad] = useState(1);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [motivo, setMotivo] = useState('');
  const [para, setPara] = useState(yo.id);
  const [fotos, setFotos] = useState<{ blob: Blob; url: string }[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Sugerencias del catálogo mientras escribe (todas las palabras tienen que aparecer).
  const sugerencias = useMemo(() => {
    const palabras = norm(texto).split(/\s+/).filter((w) => w.length >= 2);
    if (item || !palabras.length) return [];
    return catalogo.filter((i) => palabras.every((w) => norm(i.nombre).includes(w))).slice(0, 5);
  }, [catalogo, texto, item]);
  const puedeAgregar = item ? !item.talles.length || !!talle : texto.trim().length >= 3;

  const elegir = (i: Item) => { setItem(i); setTexto(i.nombre); setTalle(''); };
  const escribir = (v: string) => { setTexto(v); if (item) { setItem(null); setTalle(''); } };

  const agregar = () => {
    if (!puedeAgregar || lineas.length >= 10) return;
    setLineas([...lineas, item
      ? { itemId: item.id, descripcion: item.nombre, talle: item.talles.length ? talle : null, cantidad }
      : { itemId: null, descripcion: texto.trim(), talle: talle.trim() || null, cantidad }]);
    setItem(null); setTalle(''); setCantidad(1); setTexto('');
  };

  const agregarFotos = async (files: FileList | null) => {
    if (!files) return;
    const nuevas = await Promise.all(Array.from(files).slice(0, 3 - fotos.length).map(async (f) => { const blob = await achicar(f); return { blob, url: URL.createObjectURL(blob) }; }));
    setFotos([...fotos, ...nuevas]);
  };

  const faltaFoto = fotoObligatoria(motivo) && !fotos.length;
  const listo = lineas.length > 0 && !!motivo && !faltaFoto && !enviando;

  const enviar = async () => {
    if (!listo) return;
    setEnviando(true); setError('');
    const fd = new FormData();
    fd.set('items', JSON.stringify(lineas));
    fd.set('motivo', motivo);
    fd.set('para', para);
    fotos.forEach((f, i) => fd.append('fotos', new File([f.blob], `foto-${i + 1}.jpg`, { type: 'image/jpeg' })));
    try {
      const r = await crearPedido(fd);
      if ('error' in r) { setError(r.error); setEnviando(false); return; }
      router.push(`/t?pedido=${encodeURIComponent(r.numero)}`);
    } catch {
      setError('No se pudo enviar. Revisá la señal y probá de nuevo.');
      setEnviando(false);
    }
  };

  return (
    <div className="tq-pasos">
      <section className="tq-card">
        <h2>1 · Qué necesitás</h2>
        <input className="tq-input" placeholder="Ej.: guantes, casco, pinza" value={texto} onChange={(e) => escribir(e.target.value)} aria-label="Qué necesitás" autoComplete="off" />
        {sugerencias.length > 0 && (
          <ul className="tq-opciones tq-sugerencias" aria-label="Sugerencias del catálogo">
            {sugerencias.map((i) => <li key={i.id}><button type="button" onClick={() => elegir(i)}>{i.nombre}<span>{i.tipo === 'EPP' ? 'EPP' : 'Herramienta'}</span></button></li>)}
          </ul>
        )}
        {texto.trim().length >= 3 && (
          <div className="tq-elegido" style={{ marginTop: 12 }}>
            {item && item.talles.length > 0 ? (
              <>
                <div className="tq-sub">Talle</div>
                <div className="tq-chips">{item.talles.map((t) => <button key={t} type="button" className={talle === t ? 'is-on' : ''} onClick={() => setTalle(t)}>{t}</button>)}</div>
              </>
            ) : !item ? (
              <input className="tq-input" placeholder="Talle (si corresponde)" value={talle} onChange={(e) => setTalle(e.target.value)} aria-label="Talle" maxLength={20} />
            ) : null}
            <div className="tq-sub">Cantidad</div>
            <div className="tq-cant">
              <button type="button" onClick={() => setCantidad(Math.max(1, cantidad - 1))} aria-label="Menos">−</button>
              <span>{cantidad}</span>
              <button type="button" onClick={() => setCantidad(Math.min(50, cantidad + 1))} aria-label="Más">+</button>
            </div>
            <button type="button" className="tq-btn" disabled={!puedeAgregar} onClick={agregar}>Agregar al pedido</button>
          </div>
        )}
        {lineas.length > 0 && (
          <ul className="tq-lista tq-carrito">
            {lineas.map((l, i) => (
              <li key={i}>
                <span className="tq-lista__txt"><b>{l.cantidad} × {l.descripcion}</b>{l.talle && <small>Talle {l.talle}</small>}</span>
                <button type="button" className="tq-link" onClick={() => setLineas(lineas.filter((_, j) => j !== i))}>Quitar</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="tq-card">
        <h2>2 · Por qué</h2>
        <div className="tq-chips">{MOTIVOS_APP.map((m) => <button key={m.valor} type="button" className={motivo === m.valor ? 'is-on' : ''} onClick={() => setMotivo(m.valor)}>{m.label}</button>)}</div>
      </section>

      {equipo.length > 0 && (
        <section className="tq-card">
          <h2>3 · Para quién</h2>
          <select className="tq-input" value={para} onChange={(e) => setPara(e.target.value)} aria-label="Para quién es">
            <option value={yo.id}>Para mí</option>
            {equipo.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({p.cargo})</option>)}
          </select>
        </section>
      )}

      <section className="tq-card">
        <h2>{equipo.length > 0 ? '4' : '3'} · Foto {motivo && !fotoObligatoria(motivo) ? <span className="tq-chico">(opcional)</span> : null}</h2>
        <p className="tq-chico" style={{ marginTop: 0 }}>{motivo && !fotoObligatoria(motivo) ? 'Si tenés una foto o constancia, sumala.' : 'Sacale una foto a lo que hay que reponer. Es obligatoria, salvo pérdida o robo.'}</p>
        <div className="tq-fotos">
          {fotos.map((f, i) => (
            <div key={f.url} className="tq-foto"><img src={f.url} alt={`Foto ${i + 1}`} /><button type="button" onClick={() => setFotos(fotos.filter((_, j) => j !== i))} aria-label="Quitar foto">×</button></div>
          ))}
          {fotos.length < 3 && (
            <label className="tq-foto tq-foto--add">
              <input type="file" accept="image/*" capture="environment" onChange={(e) => { agregarFotos(e.target.files); e.target.value = ''; }} />
              <span>＋<br />Foto</span>
            </label>
          )}
        </div>
      </section>

      {error && <div className="tq-alerta tq-alerta--crit" style={{ margin: '14px 14px 0' }}>{error}</div>}
      <div className="tq-enviar">
        <button type="button" className="tq-btn" disabled={!listo} onClick={enviar}>{enviando ? 'Enviando…' : 'Enviar pedido'}</button>
        {!listo && !enviando && <p className="tq-chico">{!lineas.length ? 'Agregá al menos un ítem.' : !motivo ? 'Elegí el motivo.' : faltaFoto ? 'Falta la foto.' : ''}</p>}
      </div>
    </div>
  );
}
