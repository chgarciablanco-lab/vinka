#!/bin/bash
# Ejecuta las pruebas de base de datos 13 a 21 y 23 en adelante (la 22 es solo para producción) en la copia AISLADA. Termina con código 1 si alguna falla.
cd "$(dirname "$0")"; fail=0
shopt -s nullglob
for f in 1[3-8]_*.sql 21_*.sql 2[3-9]_*.sql 3[0-9]_*.sql; do
  if out=$(psql ${VINKA_DB:--h localhost -p 54329 -U postgres -d vinka} -At -v ON_ERROR_STOP=1 -f "$f" 2>&1); then echo "✓ $f ($(echo "$out" | grep -c ': true') comprobaciones)"; else echo "✗ $f"; echo "$out" | grep -E 'ERROR|FALLIDA|: false' | head -5; fail=1; fi
done
for f in 19_*.sh 20_*.sh 30_*.sh; do
  if ./$f >/dev/null; then echo "✓ $f"; else echo "✗ $f"; fail=1; fi
done
[ $fail = 0 ] && echo "Todo correcto"; exit $fail
