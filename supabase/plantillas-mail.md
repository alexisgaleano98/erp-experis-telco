# Plantillas de mail de Supabase

En Supabase › Authentication › Emails, reemplazá el link de estas dos plantillas.

## Magic Link (ingreso)
Asunto: `Tu link para entrar al ERP Experis Telco`

```html
<h2>Entrar al ERP Experis Telco</h2>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=magiclink">Tocá acá para entrar</a></p>
<p>Si no lo pediste, ignorá este mail.</p>
```

## Invite user (invitación)
Asunto: `Te invitaron al ERP Experis Telco`

```html
<h2>Te invitaron al ERP Experis Telco</h2>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite">Aceptar la invitación y entrar</a></p>
```
