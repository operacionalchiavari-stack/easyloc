// Teste opt-in (RUN_MESHY_LIVE=1): Edge Function meshy-3d no banco real, com usuário admin temporário na empresa dona.
// Sem a chave MESHY_API_KEY no servidor: confere o acesso e que o pedido volta "chave ainda não cadastrada".
// Com a chave (GERAR=1): pede um modelo de verdade com a foto de um item, acompanha até ficar pronto
// e confere que o GLB foi copiado para o Storage. Gasta créditos do Meshy (~30). Tudo o que foi criado é apagado no fim.
require('dotenv').config({ quiet: true });
const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto'), assert = require('assert');

(async () => {
  if (process.env.RUN_MESHY_LIVE !== '1') throw new Error('Defina RUN_MESHY_LIVE=1');
  const url = process.env.SUPABASE_URL;
  const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const empresa = ok(await admin.rpc('gs_empresa_dona'));
  const sufixo = crypto.randomUUID().slice(0, 8), senha = `Test-${crypto.randomUUID()}!`;
  let usuario, tarefaId, glbPath;
  try {
    const u = ok(await admin.auth.admin.createUser({ email: `teste-meshy-${sufixo}@example.invalid`, password: senha, email_confirm: true })).user; usuario = u.id;
    ok(await admin.from('usuarios').insert({ id: u.id, empresa_id: empresa, nome: 'Teste Meshy' }));
    ok(await admin.from('usuarios_empresas').insert({ user_id: u.id, empresa_id: empresa, role: 'admin' }));
    const cli = createClient(url, 'sb_publishable_tlm-v5vvX9jgChODJmDCtw_JqMxLtpZ', { auth: { persistSession: false, autoRefreshToken: false } });
    ok(await cli.auth.signInWithPassword({ email: u.email, password: senha }));
    const chamar = async (body) => {
      const { data, error } = await cli.functions.invoke('meshy-3d', { body: { empresa_id: empresa, ...body } });
      let erro = data?.erro || (error && error.message);
      if (error?.context?.json) { try { erro = (await error.context.json()).erro || erro; } catch {} }
      return { data, erro };
    };

    const item = ok(await admin.from('itens').select('id,descricao_total,foto_url').eq('empresa_id', empresa)
      .ilike('descricao_total', '%poltrona%').eq('tipo', 'Item').not('foto_url', 'is', null).limit(1))[0];
    assert(item, 'achei uma poltrona com foto');
    console.log('item:', item.descricao_total);

    const u1 = await chamar({ acao: 'ultima', item_id: item.id });
    assert(!u1.erro, 'ultima: ' + u1.erro);
    console.log('ok 1 - acesso conferido; chave do Meshy cadastrada:', u1.data.configurado);

    const img = Buffer.from(await (await fetch(item.foto_url)).arrayBuffer());
    const comp = ok(await admin.from('itens').select('id').eq('empresa_id', empresa).eq('tipo', 'Componente').limit(1))[0];
    if (comp) {
      const r = await chamar({ acao: 'criar', item_id: comp.id, image_base64: img.toString('base64'), mime_type: 'image/jpeg' });
      assert(/Componente/i.test(r.erro || ''), 'componente recusado: ' + r.erro);
      console.log('ok 1b - componente recusado sem chamar o Meshy:', r.erro);
    }
    const criar = await chamar({ acao: 'criar', item_id: item.id, image_base64: img.toString('base64'), mime_type: 'image/jpeg' });
    if (!u1.data.configurado) {
      assert(/chave do Meshy/i.test(criar.erro || ''), 'sem chave avisa: ' + criar.erro);
      console.log('ok 2 - sem a chave, o pedido avisa:', criar.erro);
      return;
    }
    if (process.env.GERAR !== '1') { console.log('(chave cadastrada; use GERAR=1 para gerar um modelo de verdade)'); return; }
    assert(!criar.erro, 'criar: ' + criar.erro);
    let t = criar.data.tarefa; tarefaId = t.id;
    console.log('ok 2 - pedido aceito pelo Meshy:', t.status);
    const fim = Date.now() + 12 * 60e3;
    while (!['SUCCEEDED', 'FAILED', 'CANCELED'].includes(t.status) || (t.status === 'SUCCEEDED' && !t.glb_url)) {
      assert(Date.now() < fim, 'demorou mais de 12 minutos');
      await new Promise((r) => setTimeout(r, 8000));
      const c = await chamar({ acao: 'consultar', tarefa_id: t.id });
      assert(!c.erro, 'consultar: ' + c.erro);
      t = c.data.tarefa; console.log('   ', t.status, t.progresso + '%');
    }
    assert(t.status === 'SUCCEEDED', 'gerou: ' + t.erro);
    const glb = await fetch(t.glb_url);
    assert(glb.ok, 'GLB abre no Storage');
    const bytes = Buffer.from(await glb.arrayBuffer());
    assert(bytes.slice(0, 4).toString() === 'glTF', 'é um arquivo GLB');
    const linha = ok(await admin.from('itens_modelos_3d_ia').select('glb_path,creditos_meshy,uso_registrado').eq('id', t.id).single());
    glbPath = linha.glb_path;
    assert(linha.uso_registrado, 'uso de IA registrado');
    console.log(`ok 3 - GLB pronto (${(bytes.length / 1048576).toFixed(1)} MB, ${linha.creditos_meshy} créditos do Meshy)`);
  } finally {
    if (glbPath) await admin.storage.from('itens').remove([glbPath]);
    if (tarefaId) await admin.from('itens_modelos_3d_ia').delete().eq('id', tarefaId);
    if (usuario) {
      await admin.from('ia_uso').delete().eq('usuario_id', usuario);
      await admin.from('usuarios_empresas').delete().eq('user_id', usuario);
      await admin.from('usuarios').delete().eq('id', usuario);
      await admin.auth.admin.deleteUser(usuario);
    }
  }
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
