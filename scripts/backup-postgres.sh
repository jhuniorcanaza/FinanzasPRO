#!/usr/bin/env bash
# =============================================================================
# Finly — Backup diario comprimido de finly_postgres (retención 14 días)
# =============================================================================
# Recomendado en cron (todos los días a las 03:00):
#   (crontab -l 2>/dev/null; echo "0 3 * * * /home/jhunior/finly/scripts/backup-postgres.sh >> /home/jhunior/finly/backups/cron.log 2>&1") | crontab -
# =============================================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f ".env" ]]; then
  echo "[$(date -Iseconds)] ERROR: No se encontró .env en $ROOT_DIR"
  exit 1
fi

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

PG_USER="$(get_env_val POSTGRES_USER)"
PG_DB="$(get_env_val POSTGRES_DB)"
PG_USER="${PG_USER:-finly_app}"
PG_DB="${PG_DB:-finly}"

BACKUP_DIR="${ROOT_DIR}/backups"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

TIMESTAMP="$(date +%Y-%m-%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/finly_${TIMESTAMP}.sql.gz"

docker exec finly_postgres pg_dump -U "$PG_USER" -d "$PG_DB" \
  --format=plain \
  --no-owner \
  --no-privileges \
  | gzip -9 > "$OUT_FILE"

chmod 600 "$OUT_FILE"

# Retener solo los últimos 14 días para mantener el uso de disco mínimo (< 10 MB)
find "$BACKUP_DIR" -maxdepth 1 -type f -name "finly_*.sql.gz" -mtime +14 -delete

SIZE="$(du -h "$OUT_FILE" | cut -f1)"
echo "[$(date -Iseconds)] Backup OK: ${OUT_FILE} (${SIZE})"
