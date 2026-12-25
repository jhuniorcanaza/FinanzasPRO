# Guía de Despliegue en Producción (VPS) — Finly

Esta guía sigue al pie de la letra las reglas de convivencia de la VPS compartida (`proxy_network`, sin exponer puertos en el host y contenedores con `container_name` únicos).

---

## Arquitectura en la VPS

- **`finly_frontend`** (Next.js 15 Standalone · puerto interno **`3000`** · único contenedor en `proxy_network`): sirve la app web, PWA, cabeceras HTTP de seguridad y reenvía `/api/*` por red interna hacia `finly_backend:4000`.
- **`finly_backend`** (NestJS 11 + Prisma 6 · puerto interno **`4000`** · aislado en `finly_internal`): API con rate limiting (`@nestjs/throttler`), verificación local JWT JWKS (`ES256`), conexión a `finly_postgres` (< 2 ms) y Google Gemini.
- **`finly_postgres`** (PostgreSQL 17 Alpine · aislado en `finly_internal` · 0 puertos expuestos): base de datos local tuneada ultraligera (~40–65 MB RAM, tope duro 256 MB, `0.50 CPU`, volumen persistente `finly_postgres_data`). Supabase permanece activo únicamente para Login con Google y Storage (fotos/PDFs, 0 MB de archivos en la VPS).
- **Sin `ports:` en el host y techos estrictos de recursos:** ningún contenedor ocupa puertos del servidor anfitrión ni puede saturar RAM, CPU o logs (`10 MB × 3` rotados).

---

## Migración desde Supabase a PostgreSQL local + backups automáticos

```bash
cd ~/finly
git pull origin main
chmod +x scripts/migrate-supabase-to-local.sh scripts/backup-postgres.sh
./scripts/migrate-supabase-to-local.sh
docker compose build finly_backend && docker compose build finly_frontend && docker compose up -d
```

Para activar backups diarios automáticos a las 03:00 (comprimidos `.sql.gz`, retención 14 días):

```bash
(crontab -l 2>/dev/null; echo "0 3 * * * $HOME/finly/scripts/backup-postgres.sh >> $HOME/finly/backups/cron.log 2>&1") | crontab -
```

---

## Paso 1: Clonar el proyecto en la VPS

Conéctate por SSH a tu VPS, entra a tu carpeta asignada y ejecuta:

```bash
git clone https://github.com/jhuniorcanaza/FinanzasPRO.git finly
cd finly
```

---

## Paso 2: Crear el archivo `.env` de producción

Crea el `.env` en la raíz del proyecto a partir de la plantilla:

```bash
cp .env.example .env
nano .env
```

Completa tus claves reales:
- `DATABASE_URL` y `DIRECT_URL` (de Supabase → Settings → Database)
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `GEMINI_API_KEY` (de Google AI Studio)

Guarda con `Ctrl + O`, `Enter`, y sal con `Ctrl + X`.

> **Recomendación de seguridad:** antes de abrir Finly al público, rota tu contraseña de base de datos en Supabase y genera una nueva `GEMINI_API_KEY` en Google AI Studio para producción.

---

## Paso 3: Levantar los contenedores

Asegúrate de que exista `proxy_network` (ya existe en la VPS) y ejecuta:

```bash
docker compose up -d --build
```

Verifica que ambos contenedores queden en estado **`Up (healthy)`**:

```bash
docker compose ps
```

Si quieres revisar los logs en tiempo real:

```bash
docker compose logs -f
```

---

## Paso 4: Datos para enviar al administrador de la VPS

Una vez que `docker compose ps` muestre `finly_frontend` y `finly_backend` en estado **healthy**, envíale exactamente esto al administrador:

- **Subdominio:** `finly.lynnks.com.bo`
- **`container_name`:** `finly_frontend`
- **Puerto interno:** `3000`

*(No hace falta exponer `finly_backend` en Nginx porque `finly_frontend` ya gestiona `/api/*` internamente).*

---

## Paso 5: Checklist final de dominio y Google Login (2 minutos)

1. **Cloudflare DNS (`lynnks.com.bo`):**
   - Registro tipo `A`, Nombre: `finly`, IPv4: `169.58.133.43`, Proxy: encendido (*Proxied*).
2. **Supabase → Authentication → URL Configuration:**
   - Cambia **Site URL** de `http://localhost:3000` a `https://finly.lynnks.com.bo`.
   - Verifica que en **Redirect URLs** esté `https://finly.lynnks.com.bo/**`.
3. **Google Cloud → Google Auth Platform:**
   - En **Información de la marca**, completa:
     - Página principal: `https://finly.lynnks.com.bo`
     - Política de privacidad: `https://finly.lynnks.com.bo/privacidad`
     - Condiciones del servicio: `https://finly.lynnks.com.bo/terminos`
     - Guarda (deja el logotipo vacío para activación instantánea).
   - En **Público**, presiona **Publicar app** para que cualquier persona con Gmail pueda entrar sin límite de usuarios de prueba.

---

## Cómo actualizar Finly en el futuro

Cada vez que hagamos mejoras y las subamos a GitHub, en la VPS solo ejecutas:

```bash
cd finly
git pull origin main
docker compose up -d --build
```
