-- Pós-venda: "observação para os setores" dava erro sempre (variável com o mesmo nome da coluna posvenda_contatos.novo).
CREATE OR REPLACE FUNCTION public.posvenda_observacoes_setor(p_empresa uuid, p_contato uuid, p_obs jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_obs jsonb := '{}'::jsonb; k text; v text;
begin
  if not operacao_pode(p_empresa, 'comercial.pedidos.visualizar') then raise exception 'Sem permissão.'; end if;
  if not exists (select 1 from posvenda_contatos where id = p_contato and empresa_id = p_empresa and status = 'concluido') then
    raise exception 'Ligação não encontrada ou ainda não registrada.';
  end if;
  foreach k in array array['triagem', 'carregamento', 'montagem'] loop
    v := btrim(coalesce(p_obs->>k, ''));
    if length(v) > 2000 then raise exception 'Observação muito longa (máximo de 2.000 letras).'; end if;
    if v <> '' then v_obs := v_obs || jsonb_build_object(k, v); end if;
  end loop;
  update posvenda_contatos set observacoes_setor = v_obs where id = p_contato;
  return v_obs;
end $function$

;
