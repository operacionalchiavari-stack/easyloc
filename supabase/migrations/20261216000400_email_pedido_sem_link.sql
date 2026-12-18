-- E-mails do pedido (16/12/2026): o pedido completo vai dentro do e-mail (itens, valores e pagamentos), sem o botão
-- "Ver o pedido". Os textos padrão deixam de falar em link.
create or replace function public.email_pedido_modelos_padrao() returns jsonb language sql immutable as $$
 select jsonb_build_object(
  'criado', jsonb_build_object('ativo', true, 'assunto', 'Recebemos o seu pedido nº {numero}',
    'texto', E'Olá, {cliente}!\n\nRecebemos o seu pedido nº {numero} para o evento de {data_evento}, em {local}.\nAbaixo está o pedido completo, com todos os itens e valores.\n\nQualquer dúvida, é só responder este e-mail.'),
  'pre_reserva', jsonb_build_object('ativo', true, 'assunto', 'Pré-reserva do pedido nº {numero}',
    'texto', E'Olá, {cliente}!\n\nO seu pedido nº {numero} está em pré-reserva: os móveis ficam reservados para você até {pre_reserva_ate}.\nDepois dessa data, se o pedido não for confirmado, a reserva é liberada.\n\nQualquer dúvida, é só responder este e-mail.'),
  'reservado', jsonb_build_object('ativo', true, 'assunto', 'Pedido nº {numero} confirmado',
    'texto', E'Olá, {cliente}!\n\nO seu pedido nº {numero} está confirmado e os móveis estão reservados para o evento de {data_evento}, em {local}.\nEntrega: {data_entrega} {hora_entrega} · Coleta: {data_coleta} {hora_coleta}.\n\nQualquer dúvida, é só responder este e-mail.'),
  'alterado', jsonb_build_object('ativo', true, 'assunto', 'Pedido nº {numero} alterado',
    'texto', E'Olá, {cliente}!\n\nO seu pedido nº {numero} foi alterado. Veja o que mudou:\n\n{alteracoes}\n\nAbaixo está o pedido atualizado.'),
  'cancelado', jsonb_build_object('ativo', true, 'assunto', 'Pedido nº {numero} cancelado',
    'texto', E'Olá, {cliente}!\n\nO seu pedido nº {numero}, do evento de {data_evento}, foi cancelado.\n\nSe isso não estava combinado, é só responder este e-mail.')) $$;
-- modelos já salvos: troca as frases do link pela nova (só onde o texto ainda é o padrão antigo)
update public.email_pedido_config set modelos = (
  select coalesce(jsonb_object_agg(k, case when k in ('criado','alterado') then jsonb_set(v, '{texto}', to_jsonb(
    replace(replace(v->>'texto', 'No link abaixo você vê o pedido completo, com todos os itens e valores.', 'Abaixo está o pedido completo, com todos os itens e valores.'),
            'No link abaixo você vê o pedido atualizado.', 'Abaixo está o pedido atualizado.'))) else v end), '{}'::jsonb)
  from jsonb_each(modelos) as m(k, v));
