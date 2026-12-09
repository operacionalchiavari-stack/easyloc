-- Brindes de fim de ano (dez/2026): ranking dos decoradores pelo faturamento, lista de quem recebe (com inclusão à mão e
-- retirada com motivo obrigatório), kits com fotos, link público para o decorador informar o endereço de entrega,
-- rotas de entrega com foto de quem recebeu (app do celular) e histórico de todas as campanhas.
-- 2026 é abastecido pela planilha de faturamento (brindes_faturamento, fonte='planilha'); a partir de 2027 o ranking
-- pode vir dos pedidos do sistema (brindes_pedidos_sistema, fonte='sistema').

insert into permissoes_catalogo(chave,modulo,submodulo,acao,descricao,ordem) values
 ('comercial.brindes.visualizar','Comercial','Brindes','visualizar','Ver o ranking, a lista de brindes, os kits e as entregas',80),
 ('comercial.brindes.editar','Comercial','Brindes','editar','Montar a lista, os kits, as rotas e importar o faturamento',81),
 ('comercial.brindes.entregar','Comercial','Brindes','entregar','Fazer as entregas de brindes pelo app do celular',82)
on conflict(chave) do nothing;

create table if not exists public.brindes_campanhas(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id) on delete cascade,
 ano int not null check (ano between 2020 and 2100),
 nome text not null,
 fonte text not null default 'planilha' check (fonte in ('planilha','sistema')),
 link_slug text not null unique default replace(gen_random_uuid()::text,'-',''),
 link_ativo boolean not null default true,
 link_prazo date,
 link_mensagem text,
 encerrada boolean not null default false,
 observacoes text,
 faturamento_arquivo text,
 faturamento_em timestamptz,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 unique(empresa_id, ano));

create table if not exists public.brindes_kits(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id) on delete cascade,
 campanha_id uuid not null references public.brindes_campanhas(id) on delete cascade,
 nome text not null check (length(btrim(nome)) between 1 and 80),
 descricao text,
 fotos jsonb not null default '[]'::jsonb,
 ordem int not null default 0,
 created_at timestamptz not null default now());

-- Linhas da planilha de faturamento (uma por evento/pedido).
create table if not exists public.brindes_faturamento(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id) on delete cascade,
 campanha_id uuid not null references public.brindes_campanhas(id) on delete cascade,
 linha int,
 data_evento date,
 cliente text not null,
 local text,
 cidade text,
 orcamento text,
 valor_locacao numeric(14,2) not null default 0,
 desconto numeric(14,2) not null default 0,
 valor_liquido numeric(14,2) not null default 0,
 valor_total numeric(14,2) not null default 0,
 quitado numeric(14,2) not null default 0);
create index if not exists brindes_faturamento_camp on public.brindes_faturamento(campanha_id);

-- Nomes juntados no ranking ("Kelly Khawan" → "Kelly Khawam") e nomes que não entram (não são decoradores).
-- Vale para todas as campanhas da empresa.
create table if not exists public.brindes_nomes(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id) on delete cascade,
 chave text not null,
 nome_final text,
 ignorar boolean not null default false,
 created_at timestamptz not null default now(),
 unique(empresa_id, chave));

create table if not exists public.brindes_rotas(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id) on delete cascade,
 campanha_id uuid not null references public.brindes_campanhas(id) on delete cascade,
 nome text not null,
 data date,
 entregador_id uuid,
 entregador_nome text,
 observacoes text,
 created_at timestamptz not null default now());

create table if not exists public.brindes_pessoas(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id) on delete cascade,
 campanha_id uuid not null references public.brindes_campanhas(id) on delete cascade,
 categoria text not null default 'decorador' check (categoria in ('decorador','assistente','parceiro','cerimonial','apoio','local','outro')),
 nome text not null check (length(btrim(nome)) between 2 and 160),
 empresa_nome text,
 origem text not null default 'manual' check (origem in ('ranking','manual','importado')),
 ranking_chave text,
 cliente_id uuid,
 quantidade int not null default 1 check (quantidade between 1 and 50),
 kit_id uuid references public.brindes_kits(id) on delete set null,
 telefone text,
 endereco text,
 numero text,
 complemento text,
 bairro text,
 cidade text,
 uf text,
 cep text,
 lat double precision,
 lng double precision,
 place_id text,
 referencia text,
 ausencia text,
 observacoes text,
 endereco_origem text check (endereco_origem in ('link','manual','ano_anterior','importado')),
 endereco_confirmado boolean not null default false,
 endereco_em timestamptz,
 status text not null default 'lista' check (status in ('lista','fora')),
 incluido_motivo text,
 fora_motivo text,
 fora_por text,
 fora_em timestamptz,
 rota_id uuid references public.brindes_rotas(id) on delete set null,
 rota_ordem int,
 entrega_status text not null default 'pendente' check (entrega_status in ('pendente','em_rota','entregue','nao_entregue')),
 entregue_em timestamptz,
 entregue_por uuid,
 entregue_por_nome text,
 recebido_por text,
 foto_path text,
 entrega_lat double precision,
 entrega_lng double precision,
 nao_entregue_motivo text,
 tentativas int not null default 0,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint brindes_fora_motivo check (status <> 'fora' or length(btrim(coalesce(fora_motivo,''))) >= 3));
create index if not exists brindes_pessoas_camp on public.brindes_pessoas(campanha_id);
create index if not exists brindes_pessoas_rota on public.brindes_pessoas(rota_id);

-- Respostas do link público (endereço de entrega informado pelo decorador).
create table if not exists public.brindes_respostas(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null references public.empresas(id) on delete cascade,
 campanha_id uuid not null references public.brindes_campanhas(id) on delete cascade,
 nome text not null,
 empresa_nome text,
 telefone text not null,
 endereco text not null,
 numero text, complemento text, bairro text, cidade text, uf text, cep text,
 lat double precision, lng double precision, place_id text,
 referencia text,
 ausencia text not null,
 observacoes text,
 pessoa_id uuid references public.brindes_pessoas(id) on delete set null,
 status text not null default 'nova' check (status in ('nova','vinculada','descartada')),
 tratada_por text,
 tratada_em timestamptz,
 created_at timestamptz not null default now());
create index if not exists brindes_respostas_camp on public.brindes_respostas(campanha_id);

-- Histórico de cada pessoa (inclusão, retirada, kit, endereço, entrega).
create table if not exists public.brindes_eventos(
 id uuid primary key default gen_random_uuid(),
 empresa_id uuid not null,
 campanha_id uuid not null,
 pessoa_id uuid not null,
 acao text not null,
 detalhe text,
 por uuid default auth.uid(),
 por_nome text,
 em timestamptz not null default now());
create index if not exists brindes_eventos_pessoa on public.brindes_eventos(pessoa_id);

create or replace function public.brindes_quem() returns text language sql stable security definer set search_path=public as $$
 select coalesce(
  (select nullif(f.nome,'') from funcionarios_acesso f where f.id = auth.uid() limit 1),
  (select nullif(u.nome,'') from usuarios u where u.id = auth.uid() limit 1),
  (select email from auth.users where id = auth.uid()),
  'Sistema') $$;

create or replace function public.brindes_pessoas_gatilho() returns trigger language plpgsql security definer set search_path=public as $$
declare quem text := brindes_quem(); kn text; ko text;
begin
 new.updated_at := now();
 if new.status is distinct from old.status then
  if new.status = 'fora' then
   new.fora_em := now(); new.fora_por := quem;
   insert into brindes_eventos(empresa_id,campanha_id,pessoa_id,acao,detalhe,por_nome) values(new.empresa_id,new.campanha_id,new.id,'retirado',new.fora_motivo,quem);
  else
   insert into brindes_eventos(empresa_id,campanha_id,pessoa_id,acao,detalhe,por_nome) values(new.empresa_id,new.campanha_id,new.id,'devolvido','Voltou para a lista',quem);
  end if;
 end if;
 if new.kit_id is distinct from old.kit_id then
  select nome into kn from brindes_kits where id = new.kit_id; select nome into ko from brindes_kits where id = old.kit_id;
  insert into brindes_eventos(empresa_id,campanha_id,pessoa_id,acao,detalhe,por_nome)
   values(new.empresa_id,new.campanha_id,new.id,'kit',coalesce(ko,'Sem kit') || ' → ' || coalesce(kn,'Sem kit'),quem);
 end if;
 if (new.endereco,new.numero,new.complemento) is distinct from (old.endereco,old.numero,old.complemento) then
  new.endereco_em := now();
  insert into brindes_eventos(empresa_id,campanha_id,pessoa_id,acao,detalhe,por_nome)
   values(new.empresa_id,new.campanha_id,new.id,'endereco',
    concat_ws(', ',new.endereco,new.numero,new.complemento) || case new.endereco_origem when 'link' then ' (pelo link)' when 'ano_anterior' then ' (do ano anterior)' else '' end,quem);
 end if;
 if new.entrega_status is distinct from old.entrega_status then
  insert into brindes_eventos(empresa_id,campanha_id,pessoa_id,acao,detalhe,por_nome)
   values(new.empresa_id,new.campanha_id,new.id,'entrega',
    case new.entrega_status when 'entregue' then 'Entregue' || coalesce(' · recebido por ' || new.recebido_por,'')
     when 'nao_entregue' then 'Não entregue · ' || coalesce(new.nao_entregue_motivo,'')
     when 'em_rota' then 'Saiu para entrega' else 'Entrega pendente' end,quem);
 end if;
 return new;
end $$;
-- A inclusão é registrada depois de gravar (precisa do id).
create or replace function public.brindes_pessoas_gatilho_ins() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into brindes_eventos(empresa_id,campanha_id,pessoa_id,acao,detalhe,por_nome)
  values(new.empresa_id,new.campanha_id,new.id,'incluido',
   case new.origem when 'ranking' then 'Incluído pelo ranking' when 'importado' then 'Importado da planilha' else 'Incluído à mão' end
   || coalesce(' · ' || nullif(btrim(new.incluido_motivo),''),''), brindes_quem());
 return null;
end $$;

drop trigger if exists brindes_pessoas_gatilho on public.brindes_pessoas;
create trigger brindes_pessoas_gatilho before update on public.brindes_pessoas for each row execute function public.brindes_pessoas_gatilho();
drop trigger if exists brindes_pessoas_gatilho_ins on public.brindes_pessoas;
create trigger brindes_pessoas_gatilho_ins after insert on public.brindes_pessoas for each row execute function public.brindes_pessoas_gatilho_ins();

-- RLS: ler = comercial.brindes.visualizar; gravar = comercial.brindes.editar. Eventos só leitura (gatilho grava).
do $$ declare t text; begin
 foreach t in array array['brindes_campanhas','brindes_kits','brindes_faturamento','brindes_nomes','brindes_rotas','brindes_pessoas','brindes_respostas','brindes_eventos'] loop
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists ler on public.%I', t);
  execute format('create policy ler on public.%I for select using (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id, %L))', t, 'comercial.brindes.visualizar');
  execute format('drop policy if exists seguranca_2fa on public.%I', t);
  execute format('create policy seguranca_2fa on public.%I as restrictive for all using ((select seguranca_2fa_ok())) with check ((select seguranca_2fa_ok()))', t);
  if t <> 'brindes_eventos' then
   execute format('drop policy if exists gravar on public.%I', t);
   execute format('create policy gravar on public.%I for all using (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id, %L)) with check (eh_membro_empresa(empresa_id) and operacao_pode(empresa_id, %L))', t, 'comercial.brindes.editar', 'comercial.brindes.editar');
  end if;
 end loop;
end $$;

-- Fotos (kits e entregas): bucket privado, pasta da empresa.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('brindes','brindes',false,20971520,array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
 on conflict(id) do nothing;
drop policy if exists brindes_ler on storage.objects;
create policy brindes_ler on storage.objects for select to authenticated using (bucket_id='brindes' and exists(select 1 from usuarios_empresas ue where ue.user_id=auth.uid() and ue.empresa_id::text=(storage.foldername(name))[1]));
drop policy if exists brindes_inserir on storage.objects;
create policy brindes_inserir on storage.objects for insert to authenticated with check (bucket_id='brindes' and exists(select 1 from usuarios_empresas ue where ue.user_id=auth.uid() and ue.empresa_id::text=(storage.foldername(name))[1]));
drop policy if exists brindes_apagar on storage.objects;
create policy brindes_apagar on storage.objects for delete to authenticated using (bucket_id='brindes' and exists(select 1 from usuarios_empresas ue where ue.user_id=auth.uid() and ue.empresa_id::text=(storage.foldername(name))[1]));

-- Ranking a partir dos pedidos do sistema (para 2027 em diante): uma linha por pedido reservado com o evento no ano.
-- Pedido extra soma no cliente do principal; pedido com equipe conta para a titular da equipe.
create or replace function public.brindes_pedidos_sistema(p_empresa uuid, p_ano int)
returns table(data_evento date, cliente text, chave text, valor_locacao numeric, desconto numeric, valor_liquido numeric, valor_total numeric, quitado numeric)
language plpgsql stable security definer set search_path=public as $$
begin
 if not (eh_membro_empresa(p_empresa) and operacao_pode(p_empresa,'comercial.brindes.visualizar')) then raise exception 'Sem acesso'; end if;
 return query
 with ped as (
  select p.id, p.data_evento::date de, coalesce(pr.cliente_id, p.cliente_id) cli, coalesce(pr.cliente_nome, p.cliente_nome) clinome,
         coalesce(nullif(p.observacoes->>'equipe_id',''), nullif(pr.observacoes->>'equipe_id','')) eq,
         coalesce((p.observacoes->'valores'->>'locacao')::numeric, 0) loc,
         coalesce(p.valor_total,0)::numeric tot
  from separacoes_pedidos p left join separacoes_pedidos pr on pr.id = p.pedido_origem_id
  where p.empresa_id = p_empresa and p.status_comercial in ('aprovado','finalizado','enviado')
    and extract(year from p.data_evento) = p_ano
    and coalesce(p.observacoes->>'teste_cronograma','') <> 'true' and coalesce(p.observacoes->>'teste_ia','') <> 'true'
    and not (p.observacoes ? 'demo_lote') and not (p.observacoes ? 'demo_diretoria'))
 select ped.de,
  coalesce(tc.nome, c.nome, ped.clinome, 'Sem cliente')::text,
  coalesce(eq.titular_id, ped.cli)::text,
  ped.loc, 0::numeric, ped.loc, ped.tot,
  coalesce((select sum(r.valor - r.aberto) from fin_receber r where r.pedido_id = ped.id and r.status <> 'cancelado'),0)::numeric
 from ped
 left join clientes_equipes eq on eq.id::text = ped.eq
 left join clientes_empresas tc on tc.id = eq.titular_id
 left join clientes_empresas c on c.id = ped.cli;
end $$;
grant execute on function public.brindes_pedidos_sistema(uuid,int) to authenticated;

-- Quem pode ser escolhido como entregador (funcionários ativos e usuários da empresa).
create or replace function public.brindes_entregadores(p_empresa uuid)
returns table(id uuid, nome text) language sql stable security definer set search_path=public as $$
 select x.id, x.nome from (
  select f.id, f.nome from funcionarios_acesso f where f.empresa_id = p_empresa and f.ativo
  union
  select ue.user_id, coalesce(nullif(u.nome,''), au.email) from usuarios_empresas ue
   left join usuarios u on u.id = ue.user_id left join auth.users au on au.id = ue.user_id
   where ue.empresa_id = p_empresa and not exists(select 1 from funcionarios_acesso f where f.id = ue.user_id)) x
 where eh_membro_empresa(p_empresa) and operacao_pode(p_empresa,'comercial.brindes.visualizar') and x.nome is not null
 order by 2 $$;
grant execute on function public.brindes_entregadores(uuid) to authenticated;

/* ---------- Link público ---------- */
create or replace function public.brindes_link_abrir(p_slug text)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare c brindes_campanhas; e empresas; logo text;
begin
 select * into c from brindes_campanhas where link_slug = p_slug;
 if c.id is null then return jsonb_build_object('erro','Link não encontrado.'); end if;
 select * into e from empresas where id = c.empresa_id;
 select ce.logo_url into logo from configuracoes_empresa ce where ce.empresa_id = c.empresa_id limit 1;
 return jsonb_build_object('campanha', c.nome, 'ano', c.ano, 'empresa', coalesce(nullif(e.nome,''), e.razao_social), 'logo', logo,
  'aberto', c.link_ativo and not c.encerrada and (c.link_prazo is null or c.link_prazo >= (now() at time zone 'America/Sao_Paulo')::date),
  'prazo', c.link_prazo, 'mensagem', c.link_mensagem);
exception when undefined_column or undefined_table then
 return jsonb_build_object('campanha', c.nome, 'ano', c.ano, 'aberto', c.link_ativo and not c.encerrada, 'prazo', c.link_prazo, 'mensagem', c.link_mensagem);
end $$;
grant execute on function public.brindes_link_abrir(text) to anon, authenticated;

create or replace function public.brindes_link_enviar(p_slug text, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare c brindes_campanhas; tel text := regexp_replace(coalesce(p_dados->>'telefone',''),'\D','','g'); n int;
 f text := nullif(btrim(coalesce(p_dados->>'nome','')),'');
begin
 select * into c from brindes_campanhas where link_slug = p_slug;
 if c.id is null then return jsonb_build_object('erro','Link não encontrado.'); end if;
 if not c.link_ativo or c.encerrada or (c.link_prazo is not null and c.link_prazo < (now() at time zone 'America/Sao_Paulo')::date) then
  return jsonb_build_object('erro','Este link não está mais recebendo respostas.'); end if;
 if f is null or length(f) < 5 or position(' ' in f) = 0 then return jsonb_build_object('erro','Escreva o seu nome completo.'); end if;
 if length(tel) < 10 or length(tel) > 13 then return jsonb_build_object('erro','Informe um telefone com DDD.'); end if;
 if length(btrim(coalesce(p_dados->>'endereco',''))) < 5 then return jsonb_build_object('erro','Escolha o endereço na lista de sugestões.'); end if;
 if length(btrim(coalesce(p_dados->>'ausencia',''))) < 2 then return jsonb_build_object('erro','Diga para quem podemos entregar na sua ausência.'); end if;
 select count(*) into n from brindes_respostas where campanha_id = c.id and regexp_replace(telefone,'\D','','g') = tel and created_at > now() - interval '1 hour';
 if n >= 5 then return jsonb_build_object('erro','Recebemos várias respostas deste telefone. Tente de novo mais tarde.'); end if;
 select count(*) into n from brindes_respostas where campanha_id = c.id and created_at > now() - interval '1 minute';
 if n >= 30 then return jsonb_build_object('erro','Muitas respostas ao mesmo tempo. Tente de novo em um minuto.'); end if;
 insert into brindes_respostas(empresa_id,campanha_id,nome,empresa_nome,telefone,endereco,numero,complemento,bairro,cidade,uf,cep,lat,lng,place_id,referencia,ausencia,observacoes)
 values(c.empresa_id,c.id,left(f,160),left(nullif(btrim(p_dados->>'empresa_nome'),''),160),tel,left(btrim(p_dados->>'endereco'),300),
  left(nullif(btrim(p_dados->>'numero'),''),30),left(nullif(btrim(p_dados->>'complemento'),''),120),left(nullif(btrim(p_dados->>'bairro'),''),120),
  left(nullif(btrim(p_dados->>'cidade'),''),120),left(nullif(btrim(p_dados->>'uf'),''),2),left(nullif(btrim(p_dados->>'cep'),''),12),
  nullif(p_dados->>'lat','')::double precision, nullif(p_dados->>'lng','')::double precision, left(nullif(p_dados->>'place_id',''),300),
  left(nullif(btrim(p_dados->>'referencia'),''),300), left(btrim(p_dados->>'ausencia'),300), left(nullif(btrim(p_dados->>'observacoes'),''),1000));
 return jsonb_build_object('ok', true);
end $$;
grant execute on function public.brindes_link_enviar(text,jsonb) to anon, authenticated;

/* ---------- App do celular (entregas) ---------- */
create or replace function public.brindes_app_rotas(p_empresa uuid)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare todas boolean; res jsonb;
begin
 if auth.uid() is null or not eh_membro_empresa(p_empresa) then raise exception 'Sem acesso'; end if;
 todas := coalesce(funcionario_pode(p_empresa, auth.uid(), 'comercial.brindes.editar'), false);
 select coalesce(jsonb_agg(jsonb_build_object(
   'id', r.id, 'nome', r.nome, 'data', r.data, 'entregador', r.entregador_nome, 'minha', r.entregador_id = auth.uid(),
   'campanha', c.nome, 'observacoes', r.observacoes,
   'paradas', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'empresa_nome', p.empresa_nome, 'quantidade', p.quantidade, 'telefone', p.telefone,
      'endereco', p.endereco, 'numero', p.numero, 'complemento', p.complemento, 'bairro', p.bairro, 'cidade', p.cidade,
      'referencia', p.referencia, 'ausencia', p.ausencia, 'observacoes', p.observacoes, 'lat', p.lat, 'lng', p.lng,
      'kit', k.nome, 'kit_foto', k.fotos->0->>'path', 'status', p.entrega_status, 'recebido_por', p.recebido_por,
      'entregue_em', p.entregue_em, 'foto_path', p.foto_path, 'motivo', p.nao_entregue_motivo, 'ordem', p.rota_ordem)
      order by p.rota_ordem nulls last, p.nome), '[]'::jsonb)
     from brindes_pessoas p left join brindes_kits k on k.id = p.kit_id where p.rota_id = r.id and p.status = 'lista'))
   order by r.data nulls last, r.nome), '[]'::jsonb) into res
 from brindes_rotas r join brindes_campanhas c on c.id = r.campanha_id
 where r.empresa_id = p_empresa and not c.encerrada and (r.entregador_id = auth.uid() or todas);
 return jsonb_build_object('rotas', res, 'todas', todas);
end $$;
grant execute on function public.brindes_app_rotas(uuid) to authenticated;

create or replace function public.brindes_app_pode(p_pessoa uuid) returns brindes_pessoas language plpgsql security definer set search_path=public as $$
declare p brindes_pessoas; r brindes_rotas;
begin
 select * into p from brindes_pessoas where id = p_pessoa;
 if p.id is null or not eh_membro_empresa(p.empresa_id) then raise exception 'Entrega não encontrada'; end if;
 select * into r from brindes_rotas where id = p.rota_id;
 if not (r.entregador_id = auth.uid() or coalesce(funcionario_pode(p.empresa_id, auth.uid(), 'comercial.brindes.editar'), false)) then
  raise exception 'Esta entrega não está na sua rota'; end if;
 return p;
end $$;
revoke execute on function public.brindes_app_pode(uuid) from public, anon, authenticated;

create or replace function public.brindes_app_entregar(p_pessoa uuid, p_recebido_por text, p_foto_path text, p_lat double precision, p_lng double precision)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p brindes_pessoas;
begin
 p := brindes_app_pode(p_pessoa);
 if length(btrim(coalesce(p_recebido_por,''))) < 2 then raise exception 'Escreva o nome de quem recebeu'; end if;
 if coalesce(p_foto_path,'') = '' or split_part(p_foto_path,'/',1) <> p.empresa_id::text then raise exception 'Tire a foto de quem recebeu'; end if;
 update brindes_pessoas set entrega_status='entregue', entregue_em=now(), entregue_por=auth.uid(), entregue_por_nome=brindes_quem(),
  recebido_por=left(btrim(p_recebido_por),160), foto_path=p_foto_path, entrega_lat=p_lat, entrega_lng=p_lng, nao_entregue_motivo=null
 where id = p.id;
 return jsonb_build_object('ok', true);
end $$;
grant execute on function public.brindes_app_entregar(uuid,text,text,double precision,double precision) to authenticated;

create or replace function public.brindes_app_nao_entregue(p_pessoa uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p brindes_pessoas;
begin
 p := brindes_app_pode(p_pessoa);
 if length(btrim(coalesce(p_motivo,''))) < 3 then raise exception 'Escreva o motivo'; end if;
 update brindes_pessoas set entrega_status='nao_entregue', nao_entregue_motivo=left(btrim(p_motivo),300), tentativas=tentativas+1 where id = p.id;
 return jsonb_build_object('ok', true);
end $$;
grant execute on function public.brindes_app_nao_entregue(uuid,text) to authenticated;

create or replace function public.brindes_app_saiu(p_rota uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare r brindes_rotas;
begin
 select * into r from brindes_rotas where id = p_rota;
 if r.id is null or not eh_membro_empresa(r.empresa_id) or not (r.entregador_id = auth.uid() or coalesce(funcionario_pode(r.empresa_id, auth.uid(), 'comercial.brindes.editar'), false)) then
  raise exception 'Rota não encontrada'; end if;
 update brindes_pessoas set entrega_status='em_rota' where rota_id = r.id and status='lista' and entrega_status in ('pendente','nao_entregue');
 return jsonb_build_object('ok', true);
end $$;
grant execute on function public.brindes_app_saiu(uuid) to authenticated;

-- Módulo "Entregas de brindes" no app: quem tem a permissão de entregar/editar ou tem rota numa campanha aberta.
create or replace function public.app_celular_modulos(p_empresa uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare f funcionarios_acesso; montador boolean; ger_com boolean; ger_fin boolean; ag jsonb; brindes boolean;
begin
 if auth.uid() is null or not eh_membro_empresa(p_empresa) then raise exception 'Sem acesso'; end if;
 select * into f from funcionarios_acesso where id = auth.uid() and empresa_id = p_empresa and ativo;
 montador := p_empresa = gs_empresa_dona() and f.id is not null and f.equipe_operacional = 'montagem';
 ger_com := coalesce(funcionario_pode(p_empresa, auth.uid(), 'comercial.pedidos.visualizar'), false);
 ger_fin := coalesce(funcionario_pode(p_empresa, auth.uid(), 'financeiro.fluxo.visualizar'), false);
 brindes := coalesce(funcionario_pode(p_empresa, auth.uid(), 'comercial.brindes.entregar'), false)
  or coalesce(funcionario_pode(p_empresa, auth.uid(), 'comercial.brindes.editar'), false)
  or exists(select 1 from brindes_rotas r join brindes_campanhas c on c.id = r.campanha_id where r.empresa_id = p_empresa and r.entregador_id = auth.uid() and not c.encerrada);
 ag := jsonb_build_object(
  'ag_helena', coalesce(funcionario_pode(p_empresa, auth.uid(), 'comercial.catalogo.visualizar'), false),
  'ag_clara', ger_fin,
  'ag_cora', coalesce(funcionario_pode(p_empresa, auth.uid(), 'estoque.itens.visualizar'), false),
  'ag_carla', coalesce(funcionario_pode(p_empresa, auth.uid(), 'geral.solicitacoes.visualizar'), false),
  'ag_marcos', coalesce(funcionario_pode(p_empresa, auth.uid(), 'geral.manutencao.visualizar'), false),
  'ag_ideia', true);
 return jsonb_build_object(
  'triagem', coalesce(funcionario_tabela_permitida(p_empresa, 'separacoes_itens', 'select'), false),
  'expedicao', coalesce(funcionario_pode(p_empresa, auth.uid(), 'logistica.expedicao.visualizar'), false),
  'montagem', montador or (p_empresa = gs_empresa_dona() and coalesce(funcionario_pode(p_empresa, auth.uid(), 'logistica.cronograma.montagem'), false)),
  'camera', camera_pode_transmitir(p_empresa),
  'catalogo', coalesce(funcionario_pode(p_empresa, auth.uid(), 'comercial.catalogo.visualizar'), false),
  'bonus', p_empresa = gs_empresa_dona() and (f.id is not null or coalesce(funcionario_pode(p_empresa, auth.uid(), 'rh.colaboradores.visualizar'), false)),
  'brindes', brindes,
  'gerencial', ger_com or ger_fin,
  'ger_comercial', ger_com,
  'ger_financeiro', ger_fin,
  'agentes', true,
  'nome', coalesce(nullif(f.nome, ''), (select u.nome from usuarios u where u.id = auth.uid()), '')) || ag;
end $function$;
