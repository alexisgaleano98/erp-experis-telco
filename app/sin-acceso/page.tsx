export default function SinAcceso() {
  return (
    <main className="et-main" style={{ maxWidth: 560, margin: '80px auto' }}>
      <div className="et-eyebrow">Acceso</div>
      <h1 style={{ fontSize: 28, fontWeight: 600 }}>Todavía no tenés permisos</h1>
      <p className="muted">Tu usuario existe pero no tiene un rol asignado, o no tiene acceso a esta sección. Pedile al administrador que te lo asigne en Usuarios y permisos.</p>
      <form action="/auth/salir" method="post"><button className="et-btn et-btn--secondary" type="submit">Salir</button></form>
    </main>
  );
}
