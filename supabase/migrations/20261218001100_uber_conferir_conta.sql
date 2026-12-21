-- Conferir uma corrida do Uber cria a conta a pagar com origem_id = corrida (uber_corrida_financeiro, 28/11/2026), mas o gatilho
-- de vínculo só aceitava contas vindas do fechamento antigo (logistica_fechamentos) e recusava toda conferência com
-- "A conta do Uber precisa de corridas com pedido ou solicitação interna autorizada." Agora aceita as duas origens.
create or replace function public.fin_uber_vinculo_trg()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare corrida record;
begin
  if new.origem is distinct from 'uber' then return new; end if;
  select * into corrida from uber_corridas c where c.id=new.origem_id and c.empresa_id=new.empresa_id;
  if found then
    perform uber_vinculo_validar(corrida.empresa_id,corrida.vaga_id,corrida.motorista_id);
    return new;
  end if;
  if not exists(select 1 from logistica_fechamentos f where f.id=new.origem_id and f.empresa_id=new.empresa_id and f.tipo='uber')
    or not exists(select 1 from uber_corridas c where c.fechamento_id=new.origem_id and c.empresa_id=new.empresa_id) then
    raise exception 'A conta do Uber precisa de corridas com pedido ou solicitação interna autorizada.';
  end if;
  for corrida in select * from uber_corridas where fechamento_id=new.origem_id and empresa_id=new.empresa_id loop
    perform uber_vinculo_validar(corrida.empresa_id,corrida.vaga_id,corrida.motorista_id);
  end loop;
  return new;
end $function$;
