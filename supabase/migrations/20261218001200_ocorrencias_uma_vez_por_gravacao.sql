-- As ocorrências automáticas eram recalculadas (empresa inteira) a cada LINHA gravada: confirmar a coleta de 17 itens
-- recalculava 17 vezes e passava do limite de 8 s. Agora cada gravação recalcula uma vez só, no fim da transação.
create unlogged table if not exists public.ocorrencias_recalcular (
  empresa_id uuid not null, transacao bigint not null default txid_current(), primary key (empresa_id, transacao));
alter table public.ocorrencias_recalcular enable row level security;
revoke all on public.ocorrencias_recalcular from anon, authenticated;

create or replace function public.ocorrencias_recalcular_fim() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
 delete from public.ocorrencias_recalcular where empresa_id = new.empresa_id and transacao = new.transacao;
 perform public.ocorrencias_sincronizar(new.empresa_id);
 return null;
end $$;
revoke all on function public.ocorrencias_recalcular_fim() from public, anon, authenticated;
drop trigger if exists ocorrencias_recalcular_fim on public.ocorrencias_recalcular;
create constraint trigger ocorrencias_recalcular_fim after insert on public.ocorrencias_recalcular
 deferrable initially deferred for each row execute function public.ocorrencias_recalcular_fim();

create or replace function public.ocorrencias_fonte_mudou() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
 insert into public.ocorrencias_recalcular (empresa_id) values (case when tg_op = 'DELETE' then old.empresa_id else new.empresa_id end) on conflict do nothing;
 if tg_op = 'DELETE' then return old; end if; return new;
end $$;
