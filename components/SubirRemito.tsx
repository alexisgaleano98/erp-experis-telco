'use client';

import { useRef, useState, useTransition } from 'react';
import { supabaseBrowser } from '@/lib/supabase/browser';

const MAX_MB = 10;

/** Achica una foto (máx. 2000 px de lado, JPEG) para que suba rápido y se siga leyendo la firma. */
async function achicarFoto(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  try {
    const bmp = await createImageBitmap(file);
    const escala = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * escala);
    canvas.height = Math.round(bmp.height * escala);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/** Sube la foto o el PDF del remito firmado directo a Supabase y después cierra la entrega. */
export function SubirRemito({ remitoId, solicitudId, numero, action }: { remitoId: number; solicitudId: number; numero: string; action: (form: FormData) => Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [estado, setEstado] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ocupado = pending || estado !== null;

  async function subir(original: File) {
    setAviso(null);
    try {
      setEstado('Preparando…');
      const archivo = await achicarFoto(original);
      if (archivo.size > MAX_MB * 1024 * 1024) {
        setEstado(null);
        setAviso(`El archivo pesa ${(archivo.size / 1048576).toFixed(1)} MB. El máximo es ${MAX_MB} MB.`);
        return;
      }
      setEstado('Subiendo remito…');
      const ext = (archivo.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = `remitos/${solicitudId}/${numero}-${Date.now()}.${ext}`;
      const { error } = await supabaseBrowser().storage.from('solicitudes').upload(path, archivo, { contentType: archivo.type || undefined });
      if (error) {
        setEstado(null);
        setAviso('No se pudo subir el remito: ' + error.message);
        return;
      }
      const form = new FormData();
      form.set('remito', String(remitoId));
      form.set('archivo_path', path);
      setEstado('Cerrando entrega…');
      startTransition(async () => {
        await action(form);
        setEstado(null);
      });
    } catch (err) {
      setEstado(null);
      setAviso('No se pudo subir el remito: ' + (err instanceof Error ? err.message : 'error desconocido'));
    }
  }

  return (
    <div className="stack" style={{ gap: 6 }}>
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) subir(f); }}
      />
      <button type="button" className={`et-btn et-btn--primary${ocupado ? ' is-cargando' : ''}`} style={{ height: 44 }} disabled={ocupado} onClick={() => input.current?.click()}>
        {estado ?? 'Subir remito firmado'}
      </button>
      {aviso && <div className="flash flash--error">{aviso}</div>}
    </div>
  );
}
