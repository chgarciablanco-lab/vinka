-- Auditoría 11-12 (hallazgo 04): las pantallas no deben prometer correos que no llegan. Expone SOLO el modo efectivo de
-- correo (prueba, demo, real o sin_configurar; sin direcciones ni claves) para ajustar los textos: si no es «real» se pide a
-- la empresa compartir el enlace por WhatsApp y al candidato volver a su página «Tu proceso».
-- Igual que la función de correos (hallazgo 05): sin modo explícito o con uno mal escrito no se envía nada.
create or replace function public.email_channel() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select value from private.config where key = 'email_mode' and value in ('prueba', 'demo', 'real')), 'sin_configurar')
$$;
revoke all on function public.email_channel() from public;
grant execute on function public.email_channel() to anon, authenticated;
