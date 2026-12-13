# Guía de Despliegue a Producción (0 USD para empezar)

Tu proyecto está separado en `backend/` (NestJS + Prisma) y `frontend/` (Next.js 15 PWA), conectados a **Supabase**.

---

## Paso 1: Desplegar Backend en Render (gratis)
1. Entra a [https://render.com](https://render.com) e inicia sesión con tu cuenta de GitHub.
2. Haz clic en **New + → Web Service** y selecciona tu repositorio `FinanzasPRO`.
3. Configura:
   - **Root Directory:** `backend`
   - **Runtime:** `Docker` (detectará automáticamente `backend/Dockerfile`)
   - **Instance Type:** `Free`
4. Agrega estas **Environment Variables**:
   - `PORT` = `4000`
   - `FRONTEND_URL` = *(pondrás tu URL de Vercel del Paso 2, ej. `https://finanzas-pro.vercel.app`)*
   - `DATABASE_URL` = tu URL de Transaction Pooler de Supabase (puerto `6543` con `?pgbouncer=true`)
   - `DIRECT_URL` = tu URL de Session Pooler de Supabase (puerto `5432`)
   - `SUPABASE_URL` = `https://jvhpgzcihpmgymumjcax.supabase.co`
   - `SUPABASE_ANON_KEY` = tu llave publishable de Supabase
5. Haz clic en **Create Web Service** y copia tu URL pública del backend (ej. `https://finanzaspro-backend.onrender.com`).

---

## Paso 2: Desplegar Frontend en Vercel (gratis)
1. Entra a [https://vercel.com](https://vercel.com) e inicia sesión con GitHub.
2. Haz clic en **Add New → Project** y elige `FinanzasPRO`.
3. En **Root Directory**, haz clic en **Edit** y elige **`frontend`**.
4. Agrega estas **Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://jvhpgzcihpmgymumjcax.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = tu llave publishable de Supabase
   - `NEXT_PUBLIC_API_URL` = `https://TU-BACKEND.onrender.com/api`
   - `NEXT_PUBLIC_SUPPORT_WHATSAPP` = tu número con código de país (ej. `59170000000`)
5. Haz clic en **Deploy**.

---

## Paso 3: Últimos 3 ajustes de seguridad en Supabase
1. En **Render**, actualiza `FRONTEND_URL` con tu URL final de Vercel (`https://TU-APP.vercel.app`) para que CORS acepte tu dominio real.
2. En **Supabase → Authentication → URL Configuration**, pon:
   - **Site URL:** `https://TU-APP.vercel.app`
   - **Redirect URLs:** agrega `https://TU-APP.vercel.app/**`
3. En **Supabase → Database Settings**, rota tu contraseña de base de datos por una nueva privada y actualiza `DATABASE_URL` / `DIRECT_URL` en Render. En **Auth → Providers → Email**, activa **Confirm email** y **Leaked Password Protection**.
