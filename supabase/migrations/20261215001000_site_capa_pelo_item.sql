-- Capa da categoria escolhida dentro da categoria, num móvel ("Definir como capa da categoria", 15/12/2026): guarda qual móvel é.
alter table public.site_categoria_capas add column if not exists item_id uuid references public.itens(id) on delete cascade;
