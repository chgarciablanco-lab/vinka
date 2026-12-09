-- Correos en modo demostración: mientras VINKA no tenga un dominio de correo verificado, el servicio de envío solo
-- entrega a la dirección del administrador. Con la clave «email_redirect_to», cada correo que VINKA enviaría
-- (avisos de la app, invitaciones, respuestas a cotizaciones y correos simulados del ATS) llega a esa dirección,
-- con el destinatario original indicado en el asunto y en un aviso al inicio del correo.
-- Para volver al envío normal basta con borrar la clave: delete from private.config where key = 'email_redirect_to';

-- 1) Dirección que recibe todos los correos de demostración (la del administrador de VINKA)
insert into private.config (key, value) values ('email_redirect_to', 'chgarciablanco@gmail.com')
on conflict (key) do update set value = excluded.value;

-- 2) Los correos simulados del ATS también se despachan (a la dirección de demostración) y se registra el resultado
alter table public.email_outbox
  add column if not exists delivered_to text,
  add column if not exists delivery_status text,
  add column if not exists delivered_at timestamptz;

create or replace function public.email_outbox_dispatch() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform notify_event('outbox', new.id); return new; end $$;
revoke all on function public.email_outbox_dispatch() from public, anon, authenticated;
create trigger email_outbox_dispatch after insert on public.email_outbox for each row execute function public.email_outbox_dispatch();
