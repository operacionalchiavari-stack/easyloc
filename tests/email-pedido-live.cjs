// Teste ao vivo da função email-envio (16/12/2026): RUN_EMAIL_LIVE=1 node tests/email-pedido-live.cjs
// Usa um usuário temporário e uma conexão falsa (nenhum e-mail é enviado); apaga tudo no fim.
require('dotenv').config({ quiet: true });
const { createClient } = require('@supabase/supabase-js');
(async () => {
  if (process.env.RUN_EMAIL_LIVE !== '1') throw new Error('Defina RUN_EMAIL_LIVE=1');
  const url = process.env.SUPABASE_URL;
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const ok = (r) => { if (r.error) throw r.error; return r.data; };
  const { data: ped } = await admin.from('separacoes_pedidos').select('id,empresa_id,numero_pedido,cliente_id,cliente_nome,status_comercial').not('cliente_id', 'is', null).limit(1).maybeSingle();
  if (!ped) throw new Error('Nenhum pedido com cliente');
  const empresa = ped.empresa_id, sufixo = Date.now(), senha = 'Teste#' + sufixo;
  const jaTinha = ok(await admin.from('email_config').select('empresa_id').eq('empresa_id', empresa)).length + ok(await admin.from('email_pedido_config').select('empresa_id').eq('empresa_id', empresa)).length;
  if (jaTinha) throw new Error('A empresa já tem configuração de e-mail: teste não roda para não apagar.');
  const cli0 = ok(await admin.from('clientes_empresas').select('email').eq('id', ped.cliente_id).single());
  let usuario;
  try {
    const u = ok(await admin.auth.admin.createUser({ email: `teste-email-${sufixo}@example.invalid`, password: senha, email_confirm: true })).user; usuario = u.id;
    ok(await admin.from('usuarios_empresas').insert({ user_id: u.id, empresa_id: empresa, role: 'admin' }));
    const cli = createClient(url, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    ok(await cli.auth.signInWithPassword({ email: u.email, password: senha }));
    const chamar = async (body) => { const { data, error } = await cli.functions.invoke('email-envio', { body: { empresa_id: empresa, ...body } }); if (error) { const j = await error.context?.json?.().catch(() => null); return { error: j?.error || error.message }; } return data; };
    let r = await chamar({ action: 'previa', pedido_id: ped.id });
    console.log('desligado:', r); if (r.enviar !== false) throw new Error('deveria estar desligado');
    ok(await admin.from('email_pedido_config').insert({ empresa_id: empresa, ativo: true, modelos: {} }));
    r = await chamar({ action: 'previa', pedido_id: ped.id });
    console.log('sem conexão:', r); if (!/Conex/.test(r.motivo || '')) throw new Error('deveria pedir conexão');
    ok(await admin.from('email_config').insert({ empresa_id: empresa, api_key: 'cofre:v1:falso', remetente_nome: 'Teste', remetente_email: 'pedidos@example.invalid', responder_para: 'x@example.invalid', dominio_status: 'pending' }));
    ok(await admin.from('clientes_empresas').update({ email: 'cliente-teste@example.invalid' }).eq('id', ped.cliente_id));
    r = await chamar({ action: 'previa', pedido_id: ped.id });
    console.log('prévia:', r); if (!r.enviar || r.para !== 'cliente-teste@example.invalid' || !r.assunto.includes(String(ped.numero_pedido))) throw new Error('prévia errada');
    ok(await admin.from('pedido_email_estado').insert({ pedido_id: ped.id, empresa_id: empresa, estado: { status: ped.status_comercial, numero: String(ped.numero_pedido), itens: {}, valor_total: 1, local: 'Outro lugar' } }));
    r = await chamar({ action: 'previa', pedido_id: ped.id });
    console.log('alterado:', r); if (r.tipo !== 'alterado' || !r.alteracoes.length) throw new Error('deveria listar alterações');
    r = await chamar({ action: 'config_salvar', api_key: 're_chave_invalida_1234567890', remetente_nome: 'X', remetente_email: 'a@example.invalid', responder_para: 'b@example.invalid' });
    console.log('chave inválida:', r); if (!r.error) throw new Error('deveria recusar a chave');
    console.log('OK');
  } finally {
    await admin.from('pedido_email_estado').delete().eq('pedido_id', ped.id);
    await admin.from('email_config').delete().eq('empresa_id', empresa);
    await admin.from('email_pedido_config').delete().eq('empresa_id', empresa);
    await admin.from('clientes_empresas').update({ email: cli0.email }).eq('id', ped.cliente_id);
    if (usuario) { await admin.from('usuarios_empresas').delete().eq('user_id', usuario); await admin.auth.admin.deleteUser(usuario); }
  }
})().catch((e) => { console.error('FALHOU', e); process.exit(1); });
