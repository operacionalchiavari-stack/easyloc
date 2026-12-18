// Teste ao vivo do "atualiza só quando muda" (17/12/2026): RUN_AOVIVO_LIVE=1 node tests/ao-vivo-live.cjs
// Confere, com o Supabase de verdade, que o aviso em tempo real chega para quem é da empresa (respeitando as
// regras de leitura) e não chega para quem é de outra empresa. Usa dois usuários temporários; a única alteração
// é o nome de uma conta do Financeiro, que muda e volta ao original na hora. Apaga os usuários no fim.
require('dotenv').config({ quiet: true });
const { createClient } = require('@supabase/supabase-js');
(async () => {
  if (process.env.RUN_AOVIVO_LIVE !== '1') throw new Error('Defina RUN_AOVIVO_LIVE=1');
  const url = process.env.SUPABASE_URL;
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const ok = (r) => { if (r.error) throw r.error; return r.data; };
  const conta = ok(await admin.from('fin_contas').select('id,empresa_id,nome').limit(1).maybeSingle());
  if (!conta) throw new Error('Nenhuma conta no Financeiro para tocar');
  const outra = ok(await admin.from('empresas').select('id').neq('id', conta.empresa_id).limit(1).maybeSingle());
  const sufixo = Date.now(), senha = 'Teste#' + sufixo, criados = [];
  const novoUsuario = async (empresa, nome) => {
    const u = ok(await admin.auth.admin.createUser({ email: `teste-aovivo-${nome}-${sufixo}@example.invalid`, password: senha, email_confirm: true })).user;
    criados.push(u.id);
    ok(await admin.from('usuarios_empresas').insert({ user_id: u.id, empresa_id: empresa, role: 'admin' }));
    const cli = createClient(url, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
    ok(await cli.auth.signInWithPassword({ email: u.email, password: senha }));
    return cli;
  };
  const ouvir = (cli, empresa) => new Promise((pronto) => {
    const recebidos = [];
    const canal = cli.channel('teste-aovivo-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'fin_contas', filter: 'empresa_id=eq.' + empresa }, (p) => recebidos.push(p))
      .subscribe((st) => { if (st === 'SUBSCRIBED') pronto({ recebidos, canal }); });
  });
  try {
    const daEmpresa = await novoUsuario(conta.empresa_id, 'a');
    const deFora = outra ? await novoUsuario(outra.id, 'b') : null;
    const a = await ouvir(daEmpresa, conta.empresa_id);
    const b = deFora ? await ouvir(deFora, conta.empresa_id) : null;
    await new Promise((r) => setTimeout(r, 1500));
    // muda o nome e volta ao original (atualizar com os mesmos valores não gera aviso)
    ok(await admin.from('fin_contas').update({ nome: conta.nome + ' ' }).eq('id', conta.id));
    ok(await admin.from('fin_contas').update({ nome: conta.nome }).eq('id', conta.id));
    const ate = Date.now() + 15000;
    while (!a.recebidos.length && Date.now() < ate) await new Promise((r) => setTimeout(r, 300));
    await new Promise((r) => setTimeout(r, 2000));
    console.log('da empresa recebeu:', a.recebidos.length, '· de outra empresa recebeu:', b ? b.recebidos.length : '(sem outra empresa)');
    if (!a.recebidos.length) throw new Error('o aviso não chegou para quem é da empresa');
    if (b && b.recebidos.length) throw new Error('o aviso chegou para quem é de outra empresa');
    console.log('OK');
    await daEmpresa.removeAllChannels(); if (deFora) await deFora.removeAllChannels();
  } finally {
    for (const id of criados) { await admin.from('usuarios_empresas').delete().eq('user_id', id); await admin.auth.admin.deleteUser(id); }
  }
  process.exit(0);
})().catch((e) => { console.error('FALHOU', e); process.exit(1); });
