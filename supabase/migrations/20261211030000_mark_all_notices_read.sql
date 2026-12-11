-- Auditoría 10-12 (hallazgo 4): «Marcar todos como leídos» en Avisos marca TODOS los avisos pendientes (no solo los de la
-- primera página) y no toca los avisos de mensajes de chat, que se leen en Chats. Devuelve cuántos marcó.
-- Función nueva; no modifica mark_notifications_read.
create or replace function public.mark_all_notices_read() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update notifications set read_at = now() where user_id = auth.uid() and read_at is null and kind <> 'message';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.mark_all_notices_read() from public, anon;
grant execute on function public.mark_all_notices_read() to authenticated;
