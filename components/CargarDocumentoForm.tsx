'use client';

import { useState, useTransition } from 'react';
import { supabaseBrowser } from '@/lib/supabase/browser';

const MAX_MB = 10;

/** Achica una foto (máx. 1800 px de lado, JPEG) para que suba rápido. Si no se puede leer, devuelve la original. */
async function achicarFoto(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bmp = await createImageBitmap(file);
    const escala = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * escala);
    canvas.height = Math.round(bmp.height * escala);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

type Tipo = { id: number; nombre: string };

/** Carga de documento: sube el archivo directo a Supabase desde el navegador y después guarda los datos. */
export function CargarDocumentoForm({ pid, tipos, action }: { pid: string; tipos: Tipo[]; action: (form: FormData) => Promise<void> }) {
  const [aviso, setAviso] = useState<string | null>(null);
  const [estado, setEstado] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ocupado = pending || estado !== null;

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    setAviso(null);
    const form = new FormData(e.currentTarget);
    const vence = String(form.get('vence') || '').trim();
    if (!vence) {
      setAviso('Falta la fecha de vencimiento. Sin esa fecha no se puede guardar el documento.');
      (e.currentTarget.elements.namedItem('vence') as HTMLInputElement | null)?.focus();
      return;
    }
    const emitido = String(form.get('emitido') || '').trim();
    if (emitido && emitido > vence) {
      setAviso('La fecha de vencimiento no puede ser anterior a la de emisión.');
      return;
    }
    const original = form.get('archivo') as File | null;
    form.delete('archivo');
    if (original && original.size > 0) {
      try {
        setEstado('Preparando archivo…');
        const archivo = await achicarFoto(original);
        if (archivo.size > MAX_MB * 1024 * 1024) {
          setEstado(null);
          setAviso(`El archivo pesa ${(archivo.size / 1048576).toFixed(1)} MB. El máximo es ${MAX_MB} MB.`);
          return;
        }
        setEstado('Subiendo archivo…');
        const ext = (archivo.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
        const path = `${pid}/${form.get('tipo')}-${Date.now()}.${ext}`;
        const { error } = await supabaseBrowser().storage.from('documentos').upload(path, archivo, { contentType: archivo.type || undefined });
        if (error) {
          setEstado(null);
          setAviso('No se pudo subir el archivo: ' + error.message);
          return;
        }
        form.set('archivo_path', path);
      } catch (err) {
        setEstado(null);
        setAviso('No se pudo subir el archivo: ' + (err instanceof Error ? err.message : 'error desconocido'));
        return;
      }
    }
    setEstado('Guardando…');
    startTransition(async () => {
      await action(form);
      setEstado(null);
    });
  }

  return (
    <form onSubmit={enviar} noValidate data-carga-propia className="et-card stack" style={{ gap: 12 }}>
      <input type="hidden" name="pid" value={pid} />
      <div className="et-eyebrow">Cargar documento</div>
      {aviso && <div className="flash flash--error">{aviso}</div>}
      <label className="et-field"><span className="et-field__label">Tipo</span><select className="et-select" name="tipo">{tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></label>
      <div className="inline">
        <label className="et-field" style={{ flex: 1 }}><span className="et-field__label">Emisión</span><input className="et-input" type="date" name="emitido" /></label>
        <label className="et-field" style={{ flex: 1 }}><span className="et-field__label">Vence *</span><input className="et-input" type="date" name="vence" required onChange={() => setAviso(null)} /></label>
      </div>
      <label className="et-field"><span className="et-field__label">Archivo (foto o PDF)</span><input type="file" name="archivo" accept="image/*,application/pdf" /><span className="et-field__help">Las fotos se achican solas. PDF hasta {MAX_MB} MB.</span></label>
      <label className="et-field"><span className="et-field__label">Observación</span><input className="et-input" name="obs" /></label>
      <button className={`et-btn et-btn--secondary${ocupado ? ' is-cargando' : ''}`} type="submit" disabled={ocupado} aria-disabled={ocupado}>{estado ?? 'Guardar documento'}</button>
    </form>
  );
}
