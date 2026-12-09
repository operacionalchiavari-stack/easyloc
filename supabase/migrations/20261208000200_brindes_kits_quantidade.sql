-- Brindes (08/12/2026): quantidade que a empresa tem de cada kit. Com ela o ranking mostra quantas pessoas cabem.
alter table public.brindes_kits add column if not exists quantidade int check (quantidade is null or quantidade between 0 and 100000);
