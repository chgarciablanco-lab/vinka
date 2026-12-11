#!/bin/bash
# Arma una base AISLADA de pruebas desde cero: imitación mínima de Supabase + todas las migraciones del repositorio en orden.
# Conexión por variables de entorno de psql (PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE). Nunca apuntar a producción.
set -euo pipefail
cd "$(dirname "$0")/../.."
case "${PGHOST:-localhost}" in *supabase.co*|*supabase.com*) echo "Esta preparación es solo para bases aisladas"; exit 1;; esac
psql -v ON_ERROR_STOP=1 -q -f tests/db/00_stubs_supabase.sql
tmp=$(mktemp)
for f in supabase/migrations/2*.sql; do
  # pg_cron y pg_net no existen en un Postgres común: la imitación ya trae sus tablas y funciones
  sed -E 's/^\s*create extension if not exists (pg_cron|pg_net)[^;]*;/-- (imitación) &/I' "$f" > "$tmp"
  if ! out=$(psql -v ON_ERROR_STOP=1 -q -1 -f "$tmp" 2>&1); then echo "FALLA en $f"; echo "$out" | grep -v WARNING | tail -6; exit 1; fi
  psql -q -c "insert into supabase_migrations.schema_migrations values ('$(basename "$f" | cut -d_ -f1)', '$(basename "$f" .sql)')"
done
# En la base aislada los correos nunca salen: modo prueba
psql -q -c "insert into private.config (key, value) values ('email_mode', 'prueba') on conflict (key) do update set value = excluded.value"
echo "Base aislada lista: $(psql -Atc 'select count(*) from supabase_migrations.schema_migrations') migraciones"
