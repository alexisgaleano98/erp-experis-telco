'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Campana, type Notificacion } from './Campana';

type Item = { href: string; label: string; icon: React.ReactNode; count?: number };
type Seccion = { titulo: string; items: Item[] };

const I = {
  shield: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4v6c0 4.5-3.5 7.5-8 8-4.5-.5-8-3.5-8-8V7z" /><path d="M9 12l2 2 4-4" /></svg>,
  truck: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h11v10H3z" /><path d="M14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></svg>,
  box: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 8l-9-5-9 5v8l9 5 9-5z" /><path d="M3 8l9 5 9-5" /><path d="M12 13v8" /></svg>,
  file: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H6v18h12V7z" /><path d="M14 3v4h4" /><path d="M9 13h6M9 17h6" /></svg>,
  users: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7" /></svg>,
  key: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>,
  gear: <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" /></svg>,
  car: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16V11l2-5h10l2 5v5" /><path d="M3 16h18v3H3z" /><circle cx="7.5" cy="13.5" r="1" /><circle cx="16.5" cy="13.5" r="1" /></svg>,
  phone: <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.5h2" /></svg>,
  list: <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></svg>,
};

export default function Nav({ nombre, rol, pendientes, renovaciones, esAdmin, puedeConfigurar, notificaciones }: { nombre: string; rol: string; pendientes: number; renovaciones: number; esAdmin: boolean; puedeConfigurar: boolean; notificaciones: Notificacion[] }) {
  const path = usePathname();
  const secciones: Seccion[] = [
    { titulo: 'Depósito', items: [
      { href: '/solicitudes', label: 'Solicitudes EPP', icon: I.shield, count: pendientes },
      { href: '/deposito', label: 'Entregas', icon: I.truck },
      { href: '/catalogo', label: 'Catálogo y stock', icon: I.box },
    ] },
    { titulo: 'Personal', items: [
      { href: '/documentacion', label: 'Documentación', icon: I.file, count: renovaciones },
      { href: '/personal', label: 'Personal y cuadrillas', icon: I.users },
      { href: '/vehiculos', label: 'Vehículos', icon: I.car },
      ...(puedeConfigurar ? [{ href: '/app-tecnicos', label: 'App de técnicos', icon: I.phone }] : []),
      ...(puedeConfigurar ? [{ href: '/configuracion', label: 'Configuración', icon: I.gear }] : []),
    ] },
    { titulo: 'Gestión', items: [
      { href: '/actividad', label: 'Registro de actividad', icon: I.list },
      ...(esAdmin ? [{ href: '/usuarios', label: 'Usuarios y permisos', icon: I.key }] : []),
    ] },
  ];
  return (
    <nav className="et-nav">
      <div className="et-nav__brand"><img src="/experis-x-white.png" alt="" width={24} height={24} />Experis Telco<Campana items={notificaciones} /></div>
      {secciones.map((s) => (
        <div key={s.titulo} style={{ display: 'contents' }}>
          <div className="et-nav__section">{s.titulo}</div>
          {s.items.map((i) => (
            <Link key={i.href} href={i.href} className={'et-nav__item' + (path.startsWith(i.href) ? ' is-active' : '')}>
              {i.icon}{i.label}{i.count ? <span className="et-nav__count">{i.count}</span> : null}
            </Link>
          ))}
        </div>
      ))}
      <div className="et-nav__foot">
        <span>{nombre} · {rol}<br /><Link href="/cuenta">Mi contraseña</Link></span>
        <form action="/auth/salir" method="post"><button type="submit" style={{ all: 'unset', cursor: 'pointer', textDecoration: 'underline' }}>Salir</button></form>
      </div>
    </nav>
  );
}
