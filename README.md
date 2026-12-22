# ERP Manpower IT (unidad Telco) · Fase 1

Gestión del proyecto Huawei AMBA: **solicitudes de EPP y herramientas por WhatsApp**, **documentación y vencimientos del personal**, y **usuarios y permisos**.

- App web: Next.js 15 (carpeta `app/`), con el sistema de diseño del ERP (`app/globals.css`).
- Base de datos, login y archivos: Supabase (`supabase/migrations/`).
- Bot de WhatsApp: `app/api/whatsapp` (webhook) + `lib/whatsapp/` (conversación).
- Avisos de vencimiento: `app/api/cron/vencimientos`, todos los días 8:00 (Argentina) vía Vercel Cron.

## Reglas que el sistema hace cumplir (en la base de datos, no solo en pantalla)
- Solo un **aprobador** autoriza o rechaza una solicitud. Depósito **no puede entregar** nada pendiente.
- Al autorizar, cada ítem sale de **stock** (y se reserva) o va a **compra**.
- Cada documento lo valida el rol configurado (EHS, Administración o Depósito). Vencido o sin dato **bloquea** para campo.
- Todo queda en el **registro de actividad**, que no se puede editar.

## Desarrollo
```bash
npm install
cp .env.example .env.local   # completar
npm run dev                  # http://localhost:3000
npm test                     # pruebas del bot y utilidades
```
Las pruebas de reglas de negocio de la base están en `supabase/test/flujos.sql` (se corren contra un Postgres local con `supabase/test/stubs.sql`).

La guía de instalación paso a paso está en el documento compartido aparte.
