#!/bin/bash
# Auditoría 11-12, hallazgo 06: la persona (con cuenta) responde dos veces a la vez la misma carta: aceptar y rechazar.
# Dos sesiones reales en paralelo (base AISLADA); datos propios que se borran al final.
# Esperado: un único resultado, un único evento de respuesta y un único aviso; la otra respuesta recibe «ya no está vigente».
set -u
PSQL="psql ${VINKA_DB:--h localhost -p 54329 -U postgres -d vinka} -At -v ON_ERROR_STOP=1"
OWN=$(cat /proc/sys/kernel/random/uuid); CAND=$(cat /proc/sys/kernel/random/uuid); TAG="resp-$(date +%s)"
$PSQL -q <<SQL >/dev/null
insert into auth.users (id, email, raw_user_meta_data) values ('$OWN', '$TAG@empresa.test', '{"role":"company","first_name":"Olga","last_name":"Resp"}'),
  ('$CAND', '$TAG@persona.test', '{"first_name":"Ana","last_name":"Resp"}');
insert into companies (owner_id, display_name, legal_name, rut, verification_status) values ('$OWN', '$TAG', '$TAG SpA', '76.111.222-8', 'verified');
insert into jobs (company_id, title, area, level, description, modality, schedule, contract, region, comuna, status)
  select id, 'Vendedor/a', 'ventas', 'junior', 'Atención de clientes en sala de ventas, jornada completa y turnos.', 'presencial', 'completa', 'indefinido', 'Maule', 'Talca', 'published' from companies where display_name = '$TAG';
insert into matches (job_id, candidate_id, company_id, stage) select j.id, '$CAND', j.company_id, 'entrevista' from jobs j join companies c on c.id = j.company_id where c.display_name = '$TAG';
SQL
M=$($PSQL -c "select m.id from matches m where m.candidate_id = '$CAND'")
O=$($PSQL <<SQL | grep -E "^[0-9a-f-]{36}$" | tail -1
begin;
select set_config('request.jwt.claims', json_build_object('sub', '$OWN', 'role', 'authenticated')::text, true);
set local role authenticated;
select send_offer('$M', '{"position":"Vendedor/a","salary":700000,"contract":"indefinido","schedule":"completa","expires_on":"2030-01-01","letter":{"signer_name":"Olga Resp","signer_title":"Gerenta"}}'::jsonb);
commit;
SQL
)
resp() { $PSQL 2>&1 <<SQL
begin;
select set_config('request.jwt.claims', json_build_object('sub', '$CAND', 'role', 'authenticated')::text, true);
set local role authenticated;
select respond_offer('$O', $1, '');
select pg_sleep(1.5);
commit;
SQL
}
resp true > /tmp/resp_a.txt & resp false > /tmp/resp_b.txt & wait
ST=$($PSQL -c "select status from offers where id = '$O'")
EV=$($PSQL -c "select count(*) from pipeline_events where candidate_id = '$CAND' and kind in ('offer_accepted', 'offer_rejected')")
NT=$($PSQL -c "select count(*) from notifications where user_id = '$OWN' and kind = 'offer_response'")
STAGE=$($PSQL -c "select stage from matches where id = '$M'")
REJ=$(cat /tmp/resp_a.txt /tmp/resp_b.txt | grep -c 'ya no está vigente')
$PSQL -q -c "delete from notifications where user_id in ('$OWN', '$CAND'); delete from pipeline_events where candidate_id = '$CAND'; delete from offers where match_id = '$M'; delete from matches where id = '$M'; delete from jobs where company_id in (select id from companies where display_name = '$TAG'); delete from companies where display_name = '$TAG'; delete from auth.users where id in ('$OWN', '$CAND');" >/dev/null 2>&1
rm -f /tmp/resp_a.txt /tmp/resp_b.txt
OK=$([ "$EV" = 1 ] && [ "$NT" = 1 ] && [ "$REJ" = 1 ] && { [ "$ST" = aceptada ] || [ "$ST" = rechazada ]; } && [ "$STAGE" != contratado ] && echo true || echo false)
echo "1 aceptar y rechazar a la vez: resultado $ST, $EV evento, $NT aviso, $REJ respuesta rechazada, etapa $STAGE (no contratado): $OK"
[ "$OK" = true ]
