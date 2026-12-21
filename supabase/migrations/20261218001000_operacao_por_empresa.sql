-- A operação (cronograma, Painel Logístico, App do Montador pela conta, resumo do dia, bônus) usava sempre a Chiavari
-- (gs_empresa_dona() fixo). Agora: quem está logado e é só de UMA empresa usa a dele; quem é da Chiavari, sem login
-- (apps de campo por CPF, Edge Functions com a chave de serviço) ou de várias empresas continua na Chiavari, como antes.
-- As planilhas antigas (gs_*) continuam só para a equipe da Chiavari.
create or replace function public.gs_empresa_dona() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b'::uuid where exists (
       select 1 from usuarios_empresas where user_id = auth.uid() and empresa_id = 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b')),
    (select min(empresa_id::text)::uuid from usuarios_empresas where user_id = auth.uid() having count(*) = 1),
    'bb1260f0-99cd-4d17-ab9b-23c299b4c50b'::uuid)
$$;

create or replace function public.gs_eh_da_equipe() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and exists (select 1 from public.usuarios_empresas ue
                 where ue.user_id = auth.uid() and ue.empresa_id = 'bb1260f0-99cd-4d17-ab9b-23c299b4c50b')
     and not exists (select 1 from public.funcionarios_acesso f where f.id = auth.uid() and f.ativo = false)
$$;
