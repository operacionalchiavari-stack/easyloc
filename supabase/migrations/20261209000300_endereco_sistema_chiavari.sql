-- O endereco oficial do sistema passou a ser https://sistema-chiavari.vercel.app/ (09/12/2026).
alter table public.wpp_config alter column site_url set default 'https://sistema-chiavari.vercel.app/';
update public.wpp_config set site_url = 'https://sistema-chiavari.vercel.app/' where site_url ilike '%easyloc-zeta%';
