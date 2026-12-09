-- Enlaces de correos y calendario según el público: empresas y asesores a VINKA ATS, postulantes a VINKA Empleo.
-- «app_url» se mantiene como respaldo (y para los avisos al teléfono).
insert into private.config (key, value) values
  ('app_url_company', 'https://vinka-ats.vercel.app'),
  ('app_url_candidate', 'https://vinka-empleo.vercel.app')
on conflict (key) do update set value = excluded.value;
