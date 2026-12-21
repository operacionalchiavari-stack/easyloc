-- Verificação com os dados existentes, sempre desfeita ao final.
begin;
create temp table parceiro_qa_resultado(teste text,resultado text);
do $$
declare f fornecedores; t text:=app_novo_token(); d jsonb; r parceiro_reservas; id uuid; login_qa text:='qa-'||gen_random_uuid()::text; senha_qa text:=app_novo_token(); secundario jsonb;
begin
  select * into f from fornecedores x where x.portal_ativo and x.terceirizacao
    and lower(coalesce(x.nome_fantasia,x.nome_razao_social)) like '%vimoso%'
    order by (select count(*) from fin_pagar g where g.fornecedor_id=x.id and g.aguardando_fechamento) desc limit 1;
  if f.id is null then raise exception 'Parceiro de demonstração não encontrado.'; end if;
  insert into app_sessoes(token_hash,tipo,empresa_id,fornecedor_id,nome,perfil,expira_em)
    values(app_hash(t),'parceiro',f.empresa_id,f.id,'Verificação temporária','PARCEIRO',now()+interval '5 minutes');
  d:=parceiro_painel(t);
  if d->>'perfil'<>'administrador' or jsonb_typeof(d->'reservas_portal')<>'array' then raise exception 'Painel incompleto.'; end if;
  if exists(select 1 from jsonb_array_elements(d->'pedidos') x where x ? 'numero') then raise exception 'Pedido interno exposto.'; end if;
  insert into parceiro_qa_resultado values('Painel e referências próprias','OK');
  select * into r from parceiro_reservas where fornecedor_id=f.id and not cancelada and quantidade>0 limit 1;
  if r.id is not null then
    perform parceiro_reserva_quantidade(t,r.id,1,'Conferência temporária, desfeita por rollback');
    id:=parceiro_portal_registrar(t,'retirada',jsonb_build_object('reserva_id',r.id,'quantidade',1));
    perform parceiro_portal_registrar(t,'devolucao',jsonb_build_object('reserva_id',r.id,'quantidade',1));
    insert into parceiro_qa_resultado values('Confirmação, retirada e devolução','OK');
    perform parceiro_historico_item(t,r.item_id,false,0);
  end if;
  perform parceiro_disponibilidade(t,current_date,current_date+30);
  insert into parceiro_qa_resultado values('Disponibilidade por período','OK');
  perform parceiro_portal_usuario(t,jsonb_build_object('nome','Verificação temporária','login',login_qa,'senha',senha_qa,'perfil','estoque'));
  secundario:=parceiro_login(login_qa,senha_qa);
  d:=parceiro_painel(secundario->>'token');
  if d->>'perfil'<>'estoque' or d ? 'pagamentos' then raise exception 'Escopo do acesso secundário incorreto.'; end if;
  insert into parceiro_qa_resultado values('Cadastro, login e escopo secundário','OK');
  id:=parceiro_portal_registrar(t,'mensagem',jsonb_build_object('descricao','Verificação temporária, desfeita por rollback'));
  insert into parceiro_qa_resultado values('Solicitação e comunicação','OK');
end $$;
select * from parceiro_qa_resultado;
rollback;
