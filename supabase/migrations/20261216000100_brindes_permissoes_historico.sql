-- Brindes (16/12/2026): permissões por ação e histórico de tudo o que muda.
-- Permissões: visualizar (só ver) · selecionar (quem recebe e quantos) · distribuir (qual brinde cada um recebe)
-- · rotas (montar as rotas de entrega) · editar (o resto: brindes/kits, endereços, telefones, link, faturamento, nomes)
-- · entregar (app do celular). Quem já tinha "editar" ganha as três novas (ninguém perde acesso).
-- A trava é no banco: gatilho brindes_a_permissao (security INVOKER: só vale para gravação direta da tela;
-- as funções do app e da rota pública rodam como dono e passam).
-- Histórico: brindes_eventos passa a registrar também quantidade, nome, categoria, telefone, e-mail, referência,
-- ausência, rota, endereço confirmado, exclusão, e as mudanças em brindes (kits), rotas, link/faturamento e nomes juntados.
-- Gestão › Histórico (comercial_historico) passa a mostrar os eventos dos Brindes.

update public.permissoes_catalogo set descricao='Ver os candidatos, os escolhidos, os brindes e as entregas (só ver)', ordem=2100 where chave='comercial.brindes.visualizar';
update public.permissoes_catalogo set descricao='Alterar os dados: cadastrar brindes, endereços, telefones, link de endereços, faturamento e nomes', ordem=2104 where chave='comercial.brindes.editar';
update public.permissoes_catalogo set ordem=2105 where chave='comercial.brindes.entregar';
insert into public.permissoes_catalogo(chave,modulo,submodulo,acao,descricao,sensivel,ordem) values
 ('comercial.brindes.selecionar','Comercial','Brindes de fim de ano','selecionar','Escolher quem recebe: aprovar e desmarcar candidatos, incluir pessoas e mudar a quantidade',false,2101),
 ('comercial.brindes.distribuir','Comercial','Brindes de fim de ano','distribuir','Distribuir os brindes: escolher qual brinde cada pessoa recebe',false,2102),
 ('comercial.brindes.rotas','Comercial','Brindes de fim de ano','rotas','Montar as rotas de entrega (criar, ordenar, pôr e tirar pessoas, QR da rota)',false,2103)
on conflict (chave) do update set modulo=excluded.modulo, submodulo=excluded.submodulo, descricao=excluded.descricao, ordem=excluded.ordem;

do $$ declare k text; begin
 foreach k in array array['comercial.brindes.selecionar','comercial.brindes.distribuir','comercial.brindes.rotas'] loop
  insert into public.permissoes_usuario(empresa_id,usuario_id,permissao_chave,permitido,origem)
   select empresa_id,usuario_id,k,permitido,'brindes_permissoes' from public.permissoes_usuario pu
    where permissao_chave='comercial.brindes.editar'
      and not exists(select 1 from public.permissoes_usuario x where x.empresa_id=pu.empresa_id and x.usuario_id=pu.usuario_id and x.permissao_chave=k);
  insert into public.permissoes_perfil(empresa_id,perfil_id,permissao_chave,permitido)
   select empresa_id,perfil_id,k,permitido from public.permissoes_perfil pp
    where permissao_chave='comercial.brindes.editar'
      and not exists(select 1 from public.permissoes_perfil x where x.empresa_id=pp.empresa_id and x.perfil_id=pp.perfil_id and x.permissao_chave=k);
 end loop;
end $$;

create or replace function public.brindes_pode(p_empresa uuid, p_acao text) returns boolean
language sql stable security definer set search_path=public as $$
 select coalesce(public.operacao_pode(p_empresa, 'comercial.brindes.' || p_acao), false) $$;
grant execute on function public.brindes_pode(uuid,text) to authenticated;

-- RLS de gravação: pessoas = qualquer uma das ações (a coluna é conferida no gatilho); rotas = rotas ou editar.
drop policy if exists gravar on public.brindes_pessoas;
create policy gravar on public.brindes_pessoas for all
 using (eh_membro_empresa(empresa_id) and (brindes_pode(empresa_id,'editar') or brindes_pode(empresa_id,'selecionar') or brindes_pode(empresa_id,'distribuir') or brindes_pode(empresa_id,'rotas')))
 with check (eh_membro_empresa(empresa_id) and (brindes_pode(empresa_id,'editar') or brindes_pode(empresa_id,'selecionar') or brindes_pode(empresa_id,'distribuir') or brindes_pode(empresa_id,'rotas')));
drop policy if exists gravar on public.brindes_rotas;
create policy gravar on public.brindes_rotas for all
 using (eh_membro_empresa(empresa_id) and (brindes_pode(empresa_id,'editar') or brindes_pode(empresa_id,'rotas')))
 with check (eh_membro_empresa(empresa_id) and (brindes_pode(empresa_id,'editar') or brindes_pode(empresa_id,'rotas')));

-- Trava por coluna (invoker: current_user = quem está logado só quando a tela grava direto).
create or replace function public.brindes_a_permissao() returns trigger language plpgsql as $$
declare
 r record; ch text[]; k text; precisa text[] := '{}'; falta text;
 ign text[] := array['updated_at','endereco_em','fora_em','fora_por','tentativas'];
 sel text[] := array['status','fora_motivo','incluido_motivo','origem','ranking_chave'];
 rot text[] := array['rota_id','rota_ordem'];
 ent text[] := array['entrega_status','entregue_em','entregue_por','entregue_por_nome','recebido_por','foto_path','entrega_lat','entrega_lng','nao_entregue_motivo'];
begin
 if current_user not in ('authenticated','anon') then return coalesce(new, old); end if;
 r := coalesce(new, old);
 if tg_op = 'INSERT' or tg_op = 'DELETE' then
  precisa := array[case when r.principal_id is null then 'selecionar' else 'editar' end];
 else
  select coalesce(array_agg(e.key),'{}') into ch from jsonb_each(to_jsonb(new)) e where e.value is distinct from (to_jsonb(old)->e.key) and e.key <> all(ign);
  foreach k in array ch loop
   if k = 'kit_id' then precisa := precisa || 'distribuir'::text;
   elsif k = 'quantidade' then precisa := precisa || case when new.principal_id is null then 'selecionar' else 'editar' end;
   elsif k = any(sel) then precisa := precisa || 'selecionar'::text;
   elsif k = any(rot) then
    -- retirar da lista também tira da rota (vai junto com a seleção)
    if new.status is distinct from old.status then precisa := precisa || 'selecionar'::text; else precisa := precisa || 'rotas'::text; end if;
   elsif k = any(ent) then
    if not (brindes_pode(r.empresa_id,'rotas') or brindes_pode(r.empresa_id,'entregar') or brindes_pode(r.empresa_id,'editar')) then precisa := precisa || 'rotas'::text; end if;
   else precisa := precisa || 'editar'::text;
   end if;
  end loop;
 end if;
 foreach k in array precisa loop
  if not brindes_pode(r.empresa_id, k) then
   falta := case k when 'selecionar' then 'escolher quem recebe' when 'distribuir' then 'distribuir os brindes' when 'rotas' then 'montar as rotas'
                   else 'alterar os dados dos brindes' end;
   raise exception 'Sem permissão para %. Peça a liberação no Cadastro de Funcionários.', falta using errcode='42501';
  end if;
 end loop;
 return coalesce(new, old);
end $$;
drop trigger if exists brindes_a_permissao on public.brindes_pessoas;
create trigger brindes_a_permissao before insert or update or delete on public.brindes_pessoas for each row execute function public.brindes_a_permissao();

-- Rotas: só "rotas" ou "editar" (a RLS já cobre). Kits, campanha, nomes e faturamento continuam com "editar".

-- ===== Histórico =====
alter table public.brindes_eventos alter column pessoa_id drop not null;
alter table public.brindes_eventos add column if not exists alvo text;        -- pessoa | kit | rota | campanha | nomes
alter table public.brindes_eventos add column if not exists alvo_nome text;   -- nome da pessoa / do brinde / da rota
create index if not exists brindes_eventos_camp_em on public.brindes_eventos(campanha_id, em desc);
update public.brindes_eventos e set alvo='pessoa', alvo_nome=p.nome from public.brindes_pessoas p where p.id=e.pessoa_id and e.alvo is null;
update public.brindes_eventos set alvo='pessoa' where alvo is null;

create or replace function public.brindes_ev(p_emp uuid, p_camp uuid, p_pessoa uuid, p_alvo text, p_nome text, p_acao text, p_detalhe text)
returns void language sql security definer set search_path=public as $$
 insert into brindes_eventos(empresa_id,campanha_id,pessoa_id,alvo,alvo_nome,acao,detalhe,por_nome)
 values(p_emp,p_camp,p_pessoa,p_alvo,p_nome,p_acao,p_detalhe,brindes_quem()) $$;

create or replace function public.brindes_pessoas_gatilho() returns trigger language plpgsql security definer set search_path=public as $$
declare quem text := brindes_quem(); kn text; ko text; rn text; ro text; nm text := new.nome;
 extra boolean := new.principal_id is not null;
begin
 new.updated_at := now();
 if extra then nm := new.nome || ' (outro endereço)'; end if;
 if new.status is distinct from old.status then
  if new.status = 'fora' then
   new.fora_em := now(); new.fora_por := quem;
   perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'retirado',new.fora_motivo);
  else
   perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'devolvido','Voltou para a lista');
  end if;
 end if;
 if new.kit_id is distinct from old.kit_id and not extra then
  select nome into kn from brindes_kits where id = new.kit_id; select nome into ko from brindes_kits where id = old.kit_id;
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'kit',coalesce(ko,'Sem brinde') || ' → ' || coalesce(kn,'Sem brinde'));
 end if;
 if new.quantidade is distinct from old.quantidade then
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'quantidade',old.quantidade || ' → ' || new.quantidade || case when extra then ' caixa(s) neste endereço' else ' brinde(s)' end);
 end if;
 if new.nome is distinct from old.nome and not extra then
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'nome',old.nome || ' → ' || new.nome);
 end if;
 if new.categoria is distinct from old.categoria and not extra then
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'categoria',old.categoria || ' → ' || new.categoria);
 end if;
 if new.telefone is distinct from old.telefone then
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'telefone',coalesce(old.telefone,'—') || ' → ' || coalesce(new.telefone,'—'));
 end if;
 if new.email is distinct from old.email then
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'email',coalesce(old.email,'—') || ' → ' || coalesce(new.email,'—'));
 end if;
 if new.referencia is distinct from old.referencia then
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'referencia',coalesce(nullif(btrim(new.referencia),''),'(apagado)'));
 end if;
 if new.ausencia is distinct from old.ausencia then
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'ausencia',coalesce(nullif(btrim(new.ausencia),''),'(apagado)'));
 end if;
 if (new.endereco,new.numero,new.complemento) is distinct from (old.endereco,old.numero,old.complemento) then
  new.endereco_em := now();
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'endereco',
    coalesce(nullif(concat_ws(', ',new.endereco,new.numero,new.complemento),''),'(endereço apagado)')
    || case new.endereco_origem when 'link' then ' (pelo link)' when 'ano_anterior' then ' (do ano anterior)' else '' end);
 end if;
 if new.endereco_confirmado is distinct from old.endereco_confirmado and new.endereco_confirmado then
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'endereco','Endereço confirmado');
 end if;
 if new.rota_id is distinct from old.rota_id then
  select nome into rn from brindes_rotas where id = new.rota_id; select nome into ro from brindes_rotas where id = old.rota_id;
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'rota',
    case when new.rota_id is null then 'Saiu da rota ' || coalesce(ro,'') when old.rota_id is null then 'Entrou na rota ' || coalesce(rn,'')
         else 'Mudou da rota ' || coalesce(ro,'') || ' para ' || coalesce(rn,'') end);
 end if;
 if new.entrega_status is distinct from old.entrega_status then
  perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',nm,'entrega',
    case new.entrega_status when 'entregue' then 'Entregue' || coalesce(' · recebido por ' || new.recebido_por,'')
     when 'nao_entregue' then 'Não entregue · ' || coalesce(new.nao_entregue_motivo,'')
     when 'em_rota' then 'Saiu para entrega' else 'Entrega pendente' end);
 end if;
 return new;
end $$;

create or replace function public.brindes_pessoas_gatilho_ins() returns trigger language plpgsql security definer set search_path=public as $$
begin
 perform brindes_ev(new.empresa_id,new.campanha_id,new.id,'pessoa',new.nome || case when new.principal_id is not null then ' (outro endereço)' else '' end,'incluido',
   case when new.principal_id is not null then 'Outro endereço incluído'
        when new.origem = 'ranking' then 'Incluído pelo ranking' when new.origem = 'importado' then 'Importado da planilha' else 'Incluído à mão' end
   || ' · ' || new.quantidade || ' brinde(s)' || coalesce(' · ' || nullif(btrim(new.incluido_motivo),''),''));
 return null;
end $$;

create or replace function public.brindes_pessoas_gatilho_del() returns trigger language plpgsql security definer set search_path=public as $$
begin
 perform brindes_ev(old.empresa_id,old.campanha_id,old.id,'pessoa',old.nome || case when old.principal_id is not null then ' (outro endereço)' else '' end,'excluido',
   case when old.principal_id is not null then 'Endereço extra tirado' else 'Pessoa excluída' end || coalesce(' · ' || nullif(concat_ws(', ',old.endereco,old.numero),''),''));
 return old;
end $$;
drop trigger if exists brindes_pessoas_gatilho_del on public.brindes_pessoas;
create trigger brindes_pessoas_gatilho_del after delete on public.brindes_pessoas for each row execute function public.brindes_pessoas_gatilho_del();

create or replace function public.brindes_kits_gatilho() returns trigger language plpgsql security definer set search_path=public as $$
declare d text[] := '{}';
begin
 if tg_op = 'INSERT' then
  perform brindes_ev(new.empresa_id,new.campanha_id,null,'kit',new.nome,'brinde_criado','Brinde cadastrado' || coalesce(' · quantidade ' || new.quantidade,'')); return new;
 elsif tg_op = 'DELETE' then
  perform brindes_ev(old.empresa_id,old.campanha_id,null,'kit',old.nome,'brinde_excluido','Brinde excluído'); return old;
 end if;
 if new.nome is distinct from old.nome then d := d || ('Nome: ' || old.nome || ' → ' || new.nome); end if;
 if new.quantidade is distinct from old.quantidade then d := d || ('Quantidade: ' || coalesce(old.quantidade::text,'—') || ' → ' || coalesce(new.quantidade::text,'—')); end if;
 if new.descricao is distinct from old.descricao then d := d || 'Descrição alterada'::text; end if;
 if jsonb_array_length(coalesce(new.fotos,'[]')) is distinct from jsonb_array_length(coalesce(old.fotos,'[]')) then
  d := d || ('Fotos: ' || jsonb_array_length(coalesce(old.fotos,'[]')) || ' → ' || jsonb_array_length(coalesce(new.fotos,'[]')));
 end if;
 if array_length(d,1) > 0 then perform brindes_ev(new.empresa_id,new.campanha_id,null,'kit',new.nome,'brinde_alterado',array_to_string(d,' · ')); end if;
 return new;
end $$;
drop trigger if exists brindes_kits_gatilho on public.brindes_kits;
create trigger brindes_kits_gatilho after insert or update or delete on public.brindes_kits for each row execute function public.brindes_kits_gatilho();

create or replace function public.brindes_rotas_gatilho() returns trigger language plpgsql security definer set search_path=public as $$
declare d text[] := '{}';
begin
 if tg_op = 'INSERT' then
  perform brindes_ev(new.empresa_id,new.campanha_id,null,'rota',new.nome,'rota_criada','Rota criada'); return new;
 elsif tg_op = 'DELETE' then
  perform brindes_ev(old.empresa_id,old.campanha_id,null,'rota',old.nome,'rota_excluida','Rota excluída'); return old;
 end if;
 if new.nome is distinct from old.nome then d := d || ('Nome: ' || old.nome || ' → ' || new.nome); end if;
 if new.observacoes is distinct from old.observacoes then d := d || 'Observações alteradas'::text; end if;
 if new.data is distinct from old.data then d := d || ('Data: ' || coalesce(to_char(new.data,'DD/MM/YYYY'),'—')); end if;
 if new.link_token is distinct from old.link_token and old.link_token is not null then d := d || 'Gerou um novo link/QR (o antigo parou de valer)'::text; end if;
 if new.link_ativo is distinct from old.link_ativo then d := d || (case when new.link_ativo then 'Link ligado' else 'Link desligado' end); end if;
 if (new.entregador_nome is distinct from old.entregador_nome or new.entregador_id is distinct from old.entregador_id) then
  d := d || (case when coalesce(new.entregador_nome,'') = '' and new.entregador_id is null then 'Ficou sem entregador'
                  else 'Entregador: ' || coalesce(new.entregador_nome,'(equipe)') || coalesce(' · ' || new.entregador_telefone,'') end);
 end if;
 if array_length(d,1) > 0 then perform brindes_ev(new.empresa_id,new.campanha_id,null,'rota',new.nome,'rota_alterada',array_to_string(d,' · ')); end if;
 return new;
end $$;
drop trigger if exists brindes_rotas_gatilho on public.brindes_rotas;
create trigger brindes_rotas_gatilho after insert or update of nome,observacoes,data,link_token,link_ativo,entregador_nome,entregador_id or delete on public.brindes_rotas for each row execute function public.brindes_rotas_gatilho();

create or replace function public.brindes_campanhas_gatilho() returns trigger language plpgsql security definer set search_path=public as $$
declare d text[] := '{}';
begin
 if tg_op = 'INSERT' then perform brindes_ev(new.empresa_id,new.id,null,'campanha',new.nome,'campanha','Campanha criada'); return new; end if;
 if new.link_ativo is distinct from old.link_ativo then d := d || (case when new.link_ativo then 'Link de endereços ligado' else 'Link de endereços desligado' end); end if;
 if new.link_prazo is distinct from old.link_prazo then d := d || ('Prazo do link: ' || coalesce(to_char(new.link_prazo,'DD/MM/YYYY'),'sem prazo')); end if;
 if new.link_mensagem is distinct from old.link_mensagem then d := d || 'Recado do link alterado'::text; end if;
 if new.faturamento_em is distinct from old.faturamento_em then d := d || ('Faturamento importado: ' || coalesce(new.faturamento_arquivo,'')); end if;
 if new.encerrada is distinct from old.encerrada then d := d || (case when new.encerrada then 'Campanha encerrada' else 'Campanha reaberta' end); end if;
 if array_length(d,1) > 0 then perform brindes_ev(new.empresa_id,new.id,null,'campanha',new.nome,'campanha',array_to_string(d,' · ')); end if;
 return new;
end $$;
drop trigger if exists brindes_campanhas_gatilho on public.brindes_campanhas;
create trigger brindes_campanhas_gatilho after insert or update on public.brindes_campanhas for each row execute function public.brindes_campanhas_gatilho();

-- Nomes juntados no ranking (valem para todas as campanhas: registrados na campanha mais recente da empresa).
create or replace function public.brindes_nomes_gatilho() returns trigger language plpgsql security definer set search_path=public as $$
declare r record := coalesce(new, old); c uuid;
begin
 select id into c from brindes_campanhas where empresa_id = r.empresa_id order by ano desc limit 1;
 if c is null then return null; end if;
 if tg_op = 'DELETE' then perform brindes_ev(r.empresa_id,c,null,'nomes',r.chave,'nomes','Nome separado / voltou ao ranking');
 elsif r.ignorar then perform brindes_ev(r.empresa_id,c,null,'nomes',r.chave,'nomes','Marcado como "não é decorador"');
 else perform brindes_ev(r.empresa_id,c,null,'nomes',r.chave,'nomes','Juntado com ' || coalesce(r.nome_final,'')); end if;
 return null;
end $$;
drop trigger if exists brindes_nomes_gatilho on public.brindes_nomes;
create trigger brindes_nomes_gatilho after insert or update or delete on public.brindes_nomes for each row execute function public.brindes_nomes_gatilho();

-- ===== Gestão › Histórico: inclui os Brindes =====
create or replace function public.comercial_historico(p_empresa_id uuid, p_pedido uuid default null, p_projeto uuid default null,
  p_tipo text default null, p_autor text default null, p_de date default null, p_ate date default null, p_busca text default null,
  p_limite int default 500)
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare busca text := nullif(lower(btrim(coalesce(p_busca, ''))), '');
 ped boolean; bri boolean;
begin
  if auth.uid() is null or not public.eh_membro_empresa(p_empresa_id) then raise exception 'Sem permissão para ver o histórico'; end if;
  ped := coalesce(public.funcionario_pode(p_empresa_id, auth.uid(), 'comercial.pedidos.visualizar'), false);
  bri := coalesce(public.funcionario_pode(p_empresa_id, auth.uid(), 'comercial.brindes.visualizar'), false);
  if not (ped or bri) then raise exception 'Sem permissão para ver o histórico'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.quando desc) from (
    select * from (
      select h.id, 'pedido' origem, h.pedido_id, null::uuid projeto_id, h.pedido_numero, h.cliente_nome, null::text projeto_nome,
             h.atualizado_em quando, h.criado_em inicio, h.autor, h.autor_tipo, h.tipo, h.descricao, h.detalhe
        from public.comercial_historico h where ped and h.empresa_id = p_empresa_id
      union all
      select h.id, 'catalogo', (select sp.id from public.separacoes_pedidos sp where sp.empresa_id = p.empresa_id and sp.observacoes->>'projeto_catalogo_id' = p.id::text limit 1),
             p.id, null, coalesce(c.nome_razao, 'Equipe'), p.noivos, h.atualizado_em, h.criado_em, h.autor, h.autor_tipo, 'catalogo', h.descricao, '{}'::jsonb
        from public.projetos_historico h join public.projetos p on p.id = h.projeto_id left join public.clientes_empresas c on c.id = p.cliente_id
       where ped and h.empresa_id = p_empresa_id
      union all
      select e.id, 'brindes', null::uuid, null::uuid, null::text, e.alvo_nome, cp.nome, e.em, e.em,
             coalesce(nullif(e.por_nome,''),'Sistema'),
             case when e.por is null and coalesce(e.por_nome,'Sistema') = 'Sistema' then 'sistema' else 'equipe' end,
             'brindes',
             case e.acao when 'incluido' then 'Incluído na lista' when 'retirado' then 'Retirado da lista' when 'devolvido' then 'Voltou para a lista'
               when 'kit' then 'Brinde trocado' when 'quantidade' then 'Quantidade' when 'nome' then 'Nome' when 'categoria' then 'Categoria'
               when 'telefone' then 'Telefone' when 'email' then 'E-mail' when 'referencia' then 'Ponto de referência' when 'ausencia' then 'Na ausência'
               when 'endereco' then 'Endereço' when 'rota' then 'Rota' when 'entrega' then 'Entrega' when 'excluido' then 'Excluído'
               when 'brinde_criado' then 'Brinde cadastrado' when 'brinde_alterado' then 'Brinde alterado' when 'brinde_excluido' then 'Brinde excluído'
               when 'rota_criada' then 'Rota criada' when 'rota_alterada' then 'Rota alterada' when 'rota_excluida' then 'Rota excluída'
               when 'campanha' then 'Campanha' when 'nomes' then 'Nomes do ranking' else e.acao end
             || ' · ' || coalesce(e.alvo_nome,'') || coalesce(': ' || nullif(e.detalhe,''),''),
             jsonb_build_object('campanha_id', e.campanha_id, 'alvo', e.alvo, 'acao', e.acao)
        from public.brindes_eventos e left join public.brindes_campanhas cp on cp.id = e.campanha_id
       where bri and e.empresa_id = p_empresa_id and p_pedido is null and p_projeto is null
    ) t
    where (p_pedido is null or t.pedido_id = p_pedido)
      and (p_projeto is null or t.projeto_id = p_projeto)
      and (p_tipo is null or t.tipo = p_tipo)
      and (p_autor is null or t.autor = p_autor)
      and (p_de is null or t.quando >= p_de::timestamp at time zone 'America/Sao_Paulo')
      and (p_ate is null or t.quando < (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo')
      and (busca is null or lower(concat_ws(' ', t.pedido_numero, t.cliente_nome, t.projeto_nome, t.descricao, t.autor)) like '%' || busca || '%')
    order by t.quando desc
    limit greatest(1, least(coalesce(p_limite, 500), 5000))
  ) x), '[]'::jsonb);
end $$;
