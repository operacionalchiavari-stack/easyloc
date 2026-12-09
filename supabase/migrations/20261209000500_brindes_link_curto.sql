-- Brindes (09/12/2026): link curto para o decorador (sistema-chiavari.vercel.app/b/<código de 6 letras>).
-- O link antigo (endereco.html?c=<código longo>) continua valendo.
create or replace function public.brindes_codigo_curto() returns text language plpgsql volatile as $$
declare letras text := 'abcdefghjkmnpqrstuvwxyz23456789'; r text := ''; i int;
begin
 for i in 1..6 loop r := r || substr(letras, 1 + floor(random() * length(letras))::int, 1); end loop;
 return r;
end $$;

alter table public.brindes_campanhas add column if not exists link_curto text;
update public.brindes_campanhas set link_curto = public.brindes_codigo_curto() where link_curto is null;
alter table public.brindes_campanhas alter column link_curto set default public.brindes_codigo_curto();
alter table public.brindes_campanhas alter column link_curto set not null;
create unique index if not exists brindes_campanhas_link_curto on public.brindes_campanhas(link_curto);

do $$
declare f text;
begin
 foreach f in array array['brindes_link_abrir(text)','brindes_link_enviar(text,jsonb)'] loop
  execute replace(pg_get_functiondef(('public.' || f)::regprocedure),
   'where link_slug = p_slug', 'where (link_slug = p_slug or link_curto = lower(btrim(p_slug)))');
 end loop;
end $$;
