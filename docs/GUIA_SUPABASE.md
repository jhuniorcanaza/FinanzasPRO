# Guía Paso a Paso: Configurar Supabase (PostgreSQL + Auth + Fotos)

Esta guía te toma unos **5 minutos** y deja lista tu base de datos, el sistema de usuarios (login/registro) y el almacenamiento de fotos de tus equipos de reventa, todo en el plan gratuito de Supabase.

---

## Paso 1: Crear tu proyecto en Supabase
1. Entra a [https://supabase.com](https://supabase.com) e inicia sesión (puedes entrar con tu cuenta de GitHub).
2. Haz clic en **New project**.
3. Elige tu organización y completa:
   - **Name:** `finanzas-pro` (o el nombre que prefieras).
   - **Database Password:** Crea una contraseña fuerte y **guárdala** (la necesitarás en el Paso 2).
   - **Region:** Elige **South America (São Paulo) — sa-east-1** (es la más cercana a Bolivia/Sudamérica y da menor latencia).
4. Haz clic en **Create new project** y espera ~1 minuto a que termine de crearse.

---

## Paso 2: Obtener las URLs de PostgreSQL (para Prisma en el Backend)
1. En el menú superior o en **Project Settings → Database**, haz clic en el botón **Connect** (o busca **Connection string**).
2. Selecciona la pestaña **URI** / **ORMs → Prisma**:
   - **Transaction pooler (puerto `6543`):** cópiala en `DATABASE_URL` (asegúrate de terminar con `?pgbouncer=true`).
   - **Session pooler / Direct connection (puerto `5432`):** cópiala en `DIRECT_URL`.
3. Reemplaza `[YOUR-PASSWORD]` con la contraseña que creaste en el Paso 1.

---

## Paso 3: Obtener las llaves de API (Auth y Storage)
1. Ve a **Project Settings → Data API** (o **API Keys**).
2. Copia estos 3 valores:
   - **Project URL** (`https://xxxxx.supabase.co`)
   - **anon / publishable key** (clave pública para el frontend)
   - **service_role / secret key** (clave privada **SOLO** para el backend; nunca se sube a GitHub ni al frontend)

---

## Paso 4: Configurar tus archivos `.env`
1. Crea `backend/.env` copiando `backend/.env.example` y pega tus valores:
   - `DATABASE_URL`
   - `DIRECT_URL`
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
2. Crea `frontend/.env.local` copiando `frontend/.env.example` y pega:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_API_URL="http://localhost:4000/api"`

---

## Paso 5: Configurar Autenticación (Login y Registro)
1. En el menú izquierdo de Supabase ve a **Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:3000`
   - **Redirect URLs:** agrega `http://localhost:3000/**`
2. Ve a **Authentication → Providers → Email**:
   - Verifica que **Enable Email provider** esté activado.
   - *Tip para desarrollo rápido:* puedes desactivar temporalmente **Confirm email** mientras pruebas en local (así entras directo tras registrarte), y volverlo a activar cuando salgas a producción.

---

## Paso 6: Crear el Bucket para fotos de equipos de reventa
1. En el menú izquierdo ve a **Storage → New bucket**.
2. Nombre del bucket: `resale-photos`.
3. Marca **Public bucket** (para cargar rápido las miniaturas de tus equipos en el inventario; más adelante se puede restringir si deseas).
4. En **Policies** del bucket `resale-photos`, crea una política para que solo usuarios autenticados puedan subir/eliminar archivos dentro de su propia carpeta (`user_id/*`):
   - **INSERT / UPDATE / DELETE:** permitir solo a `authenticated` cuando `(storage.foldername(name))[1] = auth.uid()::text`.

---

## Paso 7: Crear las tablas en PostgreSQL con Prisma
Una vez llenado `backend/.env`, abre la terminal en `backend/` y ejecuta:

```powershell
npm.cmd run prisma:generate
npm.cmd run prisma:push
```

Con eso tendrás todas tus tablas (`user_profiles`, `accounts`, `categories`, `transactions`, `resale_items`, `goals`, `recurring_expenses`, `debts`) creadas automáticamente en Supabase.
