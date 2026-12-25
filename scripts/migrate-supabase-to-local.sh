#!/usr/bin/env bash
# =============================================================================
# Finly — Migración segura de datos: Supabase PostgreSQL -> finly_postgres local
# =============================================================================
# Qué hace este script (100% solo lectura sobre Supabase; nunca borra nada allá):
#   1. Respalda tu .env actual en backups/ y protege permisos (chmod 600 .env).
#   2. Toma tu DIRECT_URL de Supabase (o el argumento $1) como origen.
#   3. Genera una contraseña aleatoria fuerte para finly_postgres (si no existe).
#   4. Levanta finly_postgres y crea el esquema exacto desde local_init.sql.
#   5. Exporta los datos del esquema public de Supabase e importa en una sola
#      transacción atómica dentro de finly_postgres.
#   6. Compara el conteo EXACTO de filas en las 10 tablas (origen vs destino).
#   7. Solo si 10/10 tablas coinciden, actualiza DATABASE_URL y DIRECT_URL en .env.
#
# Uso en la VPS:
#   chmod +x scripts/migrate-supabase-to-local.sh scripts/backup-postgres.sh
#   ./scripts/migrate-supabase-to-local.sh
# =============================================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

FORCE=0
OVERRIDE_SOURCE_URL=""
for arg in "$@"; do
  if [[ "$arg" == "--force" ]]; then
    FORCE=1
  elif [[ -z "$OVERRIDE_SOURCE_URL" ]]; then
    OVERRIDE_SOURCE_URL="$arg"
  fi
done

if [[ ! -f ".env" ]]; then
  echo "ERROR: No se encontró el archivo .env en $ROOT_DIR"
  exit 1
fi

mkdir -p backups
chmod 700 backups
chmod 600 .env

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
ENV_BACKUP="backups/env_before_migration_${TIMESTAMP}.bak"
cp .env "$ENV_BACKUP"
chmod 600 "$ENV_BACKUP"

get_env_val() {
  local key="$1"
  local line
  line="$(grep -E "^${key}=" .env | tail -n 1 || true)"
  line="${line#${key}=}"
  line="${line%\"}"
  line="${line#\"}"
  line="${line%\'}"
  line="${line#\'}"
  printf '%s' "${line//$'\r'/}"
}

set_env_val() {
  local key="$1"
  local val="$2"
  if grep -qE "^${key}=" .env; then
    NEW_KEY="$key" NEW_VAL="$val" awk '
      BEGIN { k = ENVIRON["NEW_KEY"]; v = ENVIRON["NEW_VAL"] }
      index($0, k "=") == 1 { print k "=" v; next }
      { print }
    ' .env > .env.tmp && mv .env.tmp .env
  else
    printf '\n%s=%s\n' "$key" "$val" >> .env
  fi
  chmod 600 .env
}

SUPABASE_SOURCE_URL="${OVERRIDE_SOURCE_URL:-$(get_env_val DIRECT_URL)}"
if [[ -z "$SUPABASE_SOURCE_URL" ]]; then
  SUPABASE_SOURCE_URL="$(get_env_val DATABASE_URL)"
fi

if [[ -z "$SUPABASE_SOURCE_URL" ]] || [[ "$SUPABASE_SOURCE_URL" == *"finly_postgres"* ]]; then
  echo "ERROR: DIRECT_URL en .env ya apunta a finly_postgres o está vacío."
  echo "Si deseas especificar la URL de Supabase manualmente, ejecuta:"
  echo "  ./scripts/migrate-supabase-to-local.sh 'postgresql://postgres.xxx:PASS@aws-0-sa-east-1.pooler.supabase.com:5432/postgres'"
  exit 1
fi

PG_USER="$(get_env_val POSTGRES_USER)"
PG_DB="$(get_env_val POSTGRES_DB)"
PG_PASS="$(get_env_val POSTGRES_PASSWORD)"

PG_USER="${PG_USER:-finly_app}"
PG_DB="${PG_DB:-finly}"

if [[ -z "$PG_PASS" ]] || [[ "$PG_PASS" == *"CAMBIAR"* ]]; then
  if command -v openssl >/dev/null 2>&1; then
    PG_PASS="$(openssl rand -hex 24)"
  else
    PG_PASS="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  fi
  echo "-> Generada contraseña aleatoria segura de 48 caracteres para finly_postgres."
fi

set_env_val "POSTGRES_USER" "$PG_USER"
set_env_val "POSTGRES_DB" "$PG_DB"
set_env_val "POSTGRES_PASSWORD" "$PG_PASS"

echo "1/5. Levantando contenedor finly_postgres (postgres:17-alpine)..."
docker compose up -d finly_postgres

echo "2/5. Esperando a que finly_postgres esté saludable y con esquema listo..."
READY=0
for i in $(seq 1 40); do
  if docker exec finly_postgres pg_isready -U "$PG_USER" -d "$PG_DB" >/dev/null 2>&1; then
    SCHEMA_OK="$(docker exec finly_postgres psql -U "$PG_USER" -d "$PG_DB" -tAc "SELECT to_regclass('public.user_profiles');" 2>/dev/null | tr -d '[:space:]' || true)"
    if [[ "$SCHEMA_OK" == "user_profiles" ]] || [[ "$SCHEMA_OK" == "public.user_profiles" ]]; then
      READY=1
      break
    fi
  fi
  sleep 2
done

if [[ "$READY" -ne 1 ]]; then
  echo "ERROR: finly_postgres no respondió a tiempo. Revisa: docker logs finly_postgres"
  exit 1
fi

EXISTING_PROFILES="$(docker exec finly_postgres psql -U "$PG_USER" -d "$PG_DB" -tAc "SELECT COUNT(*) FROM public.user_profiles;" 2>/dev/null || echo "0")"
EXISTING_PROFILES="${EXISTING_PROFILES// /}"

if [[ "$EXISTING_PROFILES" != "0" ]] && [[ "$FORCE" -ne 1 ]]; then
  echo "AVISO: finly_postgres ya contiene ${EXISTING_PROFILES} perfiles en user_profiles."
  echo "Se detiene por seguridad para no duplicar ni sobrescribir datos existentes."
  echo "Si de verdad quieres vaciar y re-importar desde Supabase, pasa --force."
  exit 1
fi

if [[ "$EXISTING_PROFILES" != "0" ]] && [[ "$FORCE" -eq 1 ]]; then
  echo "-> --force activo: vaciando tablas en finly_postgres antes de re-importar..."
  docker exec finly_postgres psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -c \
    "TRUNCATE TABLE public.resale_sales, public.transactions, public.debts, public.reminders, public.recurring_expenses, public.goals, public.resale_items, public.categories, public.accounts, public.user_profiles CASCADE;"
fi

DUMP_FILE="backups/supabase_migration_${TIMESTAMP}.sql"
echo "3/5. Exportando datos desde Supabase (solo lectura, esquema public)..."
docker exec -e PGSSLMODE=require finly_postgres pg_dump "$SUPABASE_SOURCE_URL" \
  --schema=public \
  --data-only \
  --no-owner \
  --no-privileges \
  --disable-triggers \
  > "$DUMP_FILE"
chmod 600 "$DUMP_FILE"

if [[ ! -s "$DUMP_FILE" ]]; then
  echo "ERROR: El dump exportado desde Supabase está vacío. Revisa tu DIRECT_URL."
  exit 1
fi

echo "4/5. Importando datos en finly_postgres dentro de una transacción atómica..."
docker exec -i finly_postgres psql -v ON_ERROR_STOP=1 --single-transaction -U "$PG_USER" -d "$PG_DB" < "$DUMP_FILE"
docker exec finly_postgres psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -c "ANALYZE;" >/dev/null

echo "5/5. Verificando conteo exacto de filas en las 10 tablas..."
TABLES=(
  user_profiles
  accounts
  categories
  transactions
  resale_items
  resale_sales
  goals
  recurring_expenses
  debts
  reminders
)

MISMATCH=0
for tbl in "${TABLES[@]}"; do
  SRC_COUNT="$(docker exec -e PGSSLMODE=require finly_postgres psql "$SUPABASE_SOURCE_URL" -tAc "SELECT COUNT(*) FROM public.\"${tbl}\";" | tr -d '[:space:]')"
  DST_COUNT="$(docker exec finly_postgres psql -U "$PG_USER" -d "$PG_DB" -tAc "SELECT COUNT(*) FROM public.\"${tbl}\";" | tr -d '[:space:]')"
  if [[ "$SRC_COUNT" != "$DST_COUNT" ]]; then
    echo "   [ERROR] ${tbl}: Supabase=${SRC_COUNT} != Local=${DST_COUNT}"
    MISMATCH=1
  else
    echo "   [OK]    ${tbl}: ${DST_COUNT} filas"
  fi
done

if [[ "$MISMATCH" -ne 0 ]]; then
  echo "ERROR: Hubo diferencias en el conteo de tablas. Tu .env NO fue cambiado a local."
  exit 1
fi

gzip -9 "$DUMP_FILE"
chmod 600 "${DUMP_FILE}.gz"

LOCAL_DB_URL="postgresql://${PG_USER}:${PG_PASS}@finly_postgres:5432/${PG_DB}?connection_limit=10&pool_timeout=10"
LOCAL_DIRECT_URL="postgresql://${PG_USER}:${PG_PASS}@finly_postgres:5432/${PG_DB}"

set_env_val "DATABASE_URL" "$LOCAL_DB_URL"
set_env_val "DIRECT_URL" "$LOCAL_DIRECT_URL"

echo ""
echo "============================================================================="
echo " MIGRACIÓN 100% VERIFICADA Y COMPLETADA"
echo "============================================================================="
echo " - Backup comprimido guardado en: ${DUMP_FILE}.gz"
echo " - Backup de tu .env anterior:    ${ENV_BACKUP}"
echo " - .env actualizado hacia finly_postgres (con permisos chmod 600)."
echo ""
echo "Siguiente paso para activar Finly con la nueva BD local ultrarrápida:"
echo "  docker compose build finly_backend && docker compose build finly_frontend && docker compose up -d"
echo "============================================================================="
