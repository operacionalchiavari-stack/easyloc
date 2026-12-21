-- Convite de reunião/compromisso: só Sim ou Não (19/12/2026, pedido do usuário). "Talvez" deixa de ser aceito.
create or replace function public.reuniao_responder(p_id uuid, p_resposta text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
 if p_resposta not in ('confirmado','recusado') then raise exception 'Responda Sim ou Não.'; end if;
 update reuniao_participantes set resposta = p_resposta, respondido_em = now() where reuniao_id = p_id and funcionario_id = auth.uid();
 if not found then raise exception 'Você não foi convidado para esta reunião.'; end if;
end $$;
