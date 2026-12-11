-- Auditoría 11-12 (hallazgo 06): responder una carta oferta (postulante con cuenta) es atómico, igual que la ruta sin cuenta.
-- Se bloquea la fila al leerla y la actualización exige que siga «enviada»: dos respuestas simultáneas (aceptar y rechazar)
-- dejan un único resultado, un evento y un aviso. Aceptar sigue sin contratar. Respaldo antes de cambiar.
create schema if not exists backup;
create table if not exists backup.fn_respond_offer_20261212 as select now() saved_at, pg_get_functiondef('public.respond_offer(uuid,boolean,text)'::regprocedure) def;
revoke all on backup.fn_respond_offer_20261212 from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.respond_offer(p_id uuid, p_accept boolean, p_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o offers; who text; members uuid[];
begin
  -- Fila bloqueada: dos respuestas simultáneas se atienden de a una; la segunda ve la oferta ya respondida
  select * into o from offers where id = p_id for update;
  if o.id is null or o.candidate_id <> auth.uid() then raise exception 'Oferta no encontrada'; end if;
  if o.status <> 'enviada' then raise exception 'Esta oferta ya no está vigente'; end if;
  if o.expires_on is not null and o.expires_on < (now() at time zone 'America/Santiago')::date then raise exception 'La oferta venció. Escríbele a la empresa por el chat.'; end if;
  update offers set status = case when p_accept then 'aceptada' else 'rechazada' end, responded_at = now(), response_note = left(coalesce(p_note,''), 1000) where id = p_id and status = 'enviada';
  if not found then raise exception 'Esta oferta ya no está vigente'; end if;
  perform log_event(o.company_id, o.job_id, o.candidate_id, null, case when p_accept then 'offer_accepted' else 'offer_rejected' end, '{}'::jsonb);
  -- Aceptar la carta NO es contratar: el proceso queda en «Oferta» (oferta aceptada) hasta que la empresa confirme el ingreso
  if p_accept then
    update matches set stage = 'oferta' where id = o.match_id and stage in ('match', 'contacto', 'entrevista');
  end if;
  select trim(first_name || ' ' || last_name) into who from profiles where id = o.candidate_id;
  select array_agg(user_id) into members from company_members where company_id = o.company_id and role <> 'viewer';
  perform notify_users(members, 'offer_response',
    case when p_accept then who || ' aceptó la oferta' else who || ' rechazó la oferta' end,
    case when p_accept then 'Para «' || o.position || '». Cuando se concrete el ingreso, confirma la contratación en su ficha.'
         else 'Para «' || o.position || '».' || case when coalesce(p_note,'') <> '' then ' Comentario: ' || left(p_note, 120) else '' end end,
    '/vacantes/' || o.job_id || '/candidato/' || o.candidate_id, true);
end $function$;
