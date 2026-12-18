-- Telas que se atualizam sozinhas quando algo muda (js/core/aoVivo.js).
-- Liga o aviso em tempo real (Supabase Realtime) nas tabelas que as telas acompanham.
-- O aviso respeita as regras de leitura (RLS): cada pessoa só recebe o que pode ver.
do $$
declare t text;
begin
  foreach t in array array[
    'fin_receber','fin_pagar','fin_baixas','fin_movimentos','fin_extrato','fin_contas','fin_fechamentos','fin_cartao_faturas','fin_posicoes_finais',
    'comercial_reagendamentos','comercial_followups','comercial_followup_encerrados','comercial_confirmacoes_datas',
    'projetos','projetos_presenca','separacao_ocorrencias',
    'operacao_etapas','operacao_etapa_pessoas','operacao_etapa_caminhoes','operacao_ocorrencias','logistica_confirmacoes',
    'free_vagas','free_inscricoes','uber_vagas','uber_corridas','frete_anuncios','frete_lancamentos',
    'compras_registros','compras_creditos','manutencao_predial_solicitacoes',
    'warehouse_materials','warehouse_movements','almox_solicitacoes_compra','almox_recebimentos',
    'acervo_contagens_gerais','acervo_retornos','acervo_os','acervo_inventarios','acervo_inventario_itens',
    'producao_itens','producao_etapas','posvenda_contatos','reunioes','reuniao_participantes'
  ] loop
    if to_regclass('public.'||t) is not null
       and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
