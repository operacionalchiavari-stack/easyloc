const { test } = require('node:test'),
  assert = require('node:assert/strict');
const {
  fixture,
  EMP,
  OUTRA,
  USER,
  PESSOA,
  def,
  save,
  preview,
} = require('./helpers/metas-fixture.cjs');
const { indicadores } = require('../Scripts/metas-indicadores.cjs');
test('todos os indicadores executam contra a estrutura real, sem transformar ausência em sucesso', async () => {
  const db = await fixture();
  try {
    assert.equal(new Set(indicadores.map((i) => i.chave)).size, 92);
    assert.equal(new Set(indicadores.map((i) => i.area)).size, 13);
    for (const i of indicadores) {
      const r = await preview(
        db,
        def({ indicador: i.chave, regra: 'maximo', alvo: 0 }),
      );
      assert.equal(r.valor, null, i.chave);
      assert.equal(r.atingida, null, i.chave);
      assert.equal(r.situacao, 'sem_dados', i.chave);
    }
    const ctx = (await db.query('select metas_contexto($1) r', [EMP])).rows[0]
      .r;
    assert.equal(ctx.indicadores.length, 92);
    assert.equal(ctx.metas.length, 0);
  } finally {
    await db.close();
  }
});
test('somas, médias, percentuais, fronteiras de data e vínculo individual usam os registros certos', async () => {
  const db = await fixture();
  try {
    await db.query(
      `insert into separacoes_pedidos(id,empresa_id,numero_pedido,criado_por,criado_em,status_comercial,valor_total) values
 (gen_random_uuid(),$1,'1',$2,'2026-11-01 03:00Z','aprovado',100),
 (gen_random_uuid(),$1,'2',$3,'2026-12-01 02:59Z','aprovado',300),
 (gen_random_uuid(),$1,'3',$2,'2026-11-15 10:00Z','orcamento',800),
 (gen_random_uuid(),$1,'fora',$2,'2026-11-01 02:59Z','aprovado',900),
 (gen_random_uuid(),$4,'outra',$2,'2026-11-10 10:00Z','aprovado',9000)`,
      [EMP, USER, PESSOA, OUTRA],
    );
    assert.equal((await preview(db)).valor, 3);
    assert.equal(
      (await preview(db, def({ escopo: 'pessoa', pessoa_id: USER }))).valor,
      2,
    );
    assert.equal(
      (await preview(db, def({ indicador: 'valor_carteira' }))).valor,
      400,
    );
    assert.equal(
      (await preview(db, def({ indicador: 'ticket_carteira' }))).valor,
      200,
    );
    assert.equal(
      (await preview(db, def({ indicador: 'conversao_carteira' }))).valor,
      66.67,
    );
    assert.equal(
      (await preview(db, def({ escopo: 'setor', setor: 'Comercial' }))).valor,
      3,
    );
    const r = await preview(
      db,
      def({ indicador: 'conversao_carteira', amostra_minima: 4 }),
    );
    assert.equal(r.valor, null);
    assert.equal(r.amostra, 3);
  } finally {
    await db.close();
  }
});
test('dados incompletos não entram no denominador, prazo usa o dia inteiro de São Paulo', async () => {
  const db = await fixture();
  try {
    await db.query(
      `insert into acervo_os(id,empresa_id,numero,setor,status,quantidade,prazo,criado_em,concluido_em,concluido_por) values
 (gen_random_uuid(),$1,1,'Comercial','concluida',2,'2026-11-10','2026-11-09 03:00Z','2026-11-11 02:59Z',$2),
 (gen_random_uuid(),$1,2,'Comercial','concluida',3,'2026-11-10','2026-11-09 03:00Z','2026-11-11 03:01Z',$2),
 (gen_random_uuid(),$1,3,'Comercial','concluida',1,null,'2026-11-09 03:00Z','2026-11-11 03:00Z',$2)`,
      [EMP, USER],
    );
    const r = await preview(db, def({ indicador: 'os_no_prazo', alvo: 50 }));
    assert.equal(r.valor, 50);
    assert.equal(r.amostra, 2);
    assert.equal(r.incompletos, 1);
    assert.equal(r.atingida, true);
    assert.equal((await preview(db, def({ indicador: 'pecas_os' }))).valor, 6);
  } finally {
    await db.close();
  }
});
test('fechamento preserva números, regras e auditoria; revisão e permissões são verificadas', async () => {
  const db = await fixture();
  try {
    await db.query(
      "insert into comercial_contatos(id,empresa_id,autor_id,criado_em) values(gen_random_uuid(),$1,$2,'2026-11-12 12:00Z')",
      [EMP, USER],
    );
    const p = await save(
      db,
      def({ indicador: 'contatos_comerciais', alvo: 1 }),
    );
    await assert.rejects(
      save(db, def({ alvo: 9 }), p.id, p.revisao),
      /já foi ativada/,
    );
    await assert.rejects(
      db.query("select metas_alterar_status($1,$2,'pausada',99)", [EMP, p.id]),
      /alterada/,
    );
    const closed = (
      await db.query("select metas_alterar_status($1,$2,'encerrada',$3) r", [
        EMP,
        p.id,
        p.revisao,
      ])
    ).rows[0].r;
    await db.query(
      "insert into comercial_contatos(id,empresa_id,autor_id,criado_em) values(gen_random_uuid(),$1,$2,'2026-11-13 12:00Z')",
      [EMP, USER],
    );
    const detail = (
      await db.query('select metas_detalhe($1,$2) r', [EMP, p.id])
    ).rows[0].r;
    assert.equal(detail.resultado.valor, 1);
    assert.equal(detail.historico.length, 2);
    await assert.rejects(
      db.query("select metas_alterar_status($1,$2,'ativa',$3)", [
        EMP,
        p.id,
        closed.revisao,
      ]),
      /já está fechado/,
    );
    await assert.rejects(
      db.query('select metas_detalhe($1,$2)', [OUTRA, p.id]),
      /sem acesso/i,
    );
    await db.exec("set test.negar='comercial.pedidos.visualizar'");
    await assert.rejects(preview(db), /Sem acesso/);
    const ctx = (await db.query('select metas_contexto($1) r', [EMP])).rows[0]
      .r;
    assert.equal(ctx.metas.length, 0);
    assert.equal(
      ctx.indicadores.find((i) => i.chave === 'pedidos_criados').pode_consultar,
      false,
    );
    await db.exec("set test.negar='configuracoes.empresa.editar'");
    await assert.rejects(save(db), /Sem permissão/);
    await db.exec("set test.negar='';set test.segundo_fator='nao'");
    await assert.rejects(
      db.query('select metas_contexto($1)', [EMP]),
      /Sem acesso/,
    );
  } finally {
    await db.close();
  }
});
test('limites, pessoa de outra empresa, escopo inválido, rascunho e comparação por faixa', async () => {
  const db = await fixture();
  try {
    await assert.rejects(
      save(
        db,
        def({
          escopo: 'pessoa',
          pessoa_id: '90000000-0000-0000-0000-000000000001',
        }),
      ),
      /pessoa ativa/,
    );
    await assert.rejects(
      save(
        db,
        def({ indicador: 'valor_recebido', escopo: 'pessoa', pessoa_id: USER }),
      ),
      /acompanhamento escolhido/,
    );
    await assert.rejects(
      save(db, def({ indicador: 'conversao_carteira', alvo: 101 })),
      /objetivo válido/,
    );
    await assert.rejects(
      save(db, def({ regra: 'faixa', alvo: 5, limite: 3 })),
      /limite da faixa/,
    );
    const p = await save(db, def({ status: 'rascunho' }));
    const edit = await save(
      db,
      def({ status: 'rascunho', alvo: 5 }),
      p.id,
      p.revisao,
    );
    assert.equal(edit.revisao, 2);
    await assert.rejects(
      save(db, def({ status: 'rascunho' }), p.id, 1),
      /outra pessoa/,
    );
    await db.query(
      "insert into comercial_contatos(id,empresa_id,autor_id,criado_em) values(gen_random_uuid(),$1,$2,'2026-11-12 12:00Z')",
      [EMP, USER],
    );
    assert.equal(
      (
        await preview(
          db,
          def({
            indicador: 'contatos_comerciais',
            regra: 'faixa',
            alvo: 1,
            limite: 3,
          }),
        )
      ).atingida,
      true,
    );
    const future = await save(
      db,
      def({ inicio: '2099-01-01', fim: '2099-01-31' }),
    );
    await assert.rejects(
      db.query("select metas_alterar_status($1,$2,'encerrada',$3)", [
        EMP,
        future.id,
        future.revisao,
      ]),
      /término/,
    );
  } finally {
    await db.close();
  }
});
test('repetir a mesma criação após falha de rede não duplica a meta; tabelas e fontes internas não são expostas', async () => {
  const db = await fixture();
  try {
    const d = def({ requisicao: '30000000-0000-0000-0000-000000000001' });
    const a = await save(db, d),
      b = await save(db, d);
    assert.equal(a.id, b.id);
    assert.equal(
      (await db.query('select count(*)::int n from metas_planos')).rows[0].n,
      1,
    );
    await assert.rejects(save(db, { ...d, alvo: 30 }), /já foi salva/);
    await db.exec('set role authenticated');
    await assert.rejects(
      db.query('select * from metas_planos'),
      /permission denied/,
    );
    await assert.rejects(
      db.query('select * from metas_resultados'),
      /permission denied/,
    );
    await assert.rejects(
      db.query('select * from metas_fatos($1,$2,$3,$4)', [
        EMP,
        'valor_recebido',
        '2026-11-01',
        '2026-11-30',
      ]),
      /permission denied/,
    );
    await db.exec('reset role');
  } finally {
    await db.close();
  }
});
