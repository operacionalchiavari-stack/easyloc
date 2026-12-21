const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const id = n => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

test('importação: cadastra e vincula personalizações atomicamente, reutiliza sem alterar preços e verifica acesso', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated;
      create table pedido_importacoes(id uuid primary key,empresa_id uuid,status text);
      create table itens(id uuid primary key,empresa_id uuid,descricao_total text,produto text);
      create table personalizacoes(id uuid primary key default gen_random_uuid(),empresa_id uuid not null,tipo text not null,
        alvo text not null check(alvo in ('ITEM','COMPONENTE')),vinculo_id uuid not null,vinculo_nome text,descricao_cliente text,
        observacoes text,preco_manual_ativo boolean,preco_manual numeric,status text,producao_etapas jsonb not null default '[]');
      create table pedidos(id uuid default gen_random_uuid(),dados jsonb);
      create function operacao_pode(uuid,text) returns boolean language sql as $$select coalesce(current_setting('test.permissao',true),'sim')='sim' and $1='${id(1)}'$$;
      create function pedido_importacao_confirmar(p_id uuid,p_pedido jsonb,p_itens jsonb,p_codigos jsonb,p_conferencia jsonb) returns jsonb language plpgsql as $$
        begin
          if current_setting('test.falhar',true)='sim' then raise exception 'Falha ao gravar pedido'; end if;
          insert into pedidos(dados) values(p_pedido);
          update pedido_importacoes set status='abastecido' where id=p_id;
          return p_pedido;
        end $$;
      insert into itens values('${id(2)}','${id(1)}','Bar customizável','Bar'),('${id(3)}','${id(9)}','Outra empresa','Bar');
      insert into pedido_importacoes values('${id(4)}','${id(1)}','conferir'),('${id(5)}','${id(1)}','conferir'),('${id(6)}','${id(1)}','conferir');`);
    await db.exec(fs.readFileSync('supabase/migrations/20261218001600_importacao_personalizacoes.sql', 'utf8'));
    const payload = (nome = 'VERDE PADRÃO', valor = 0, item = id(2), empresa = id(1)) => ({ empresa_id: empresa, observacoes: { projeto_comercial: { dados: { ambientes: [{ id: 'amb', itens: [
      { item_id: item, quantidade: 2, personalizacao_nome: nome, personalizacao_valor: valor, personalizacao_importada: true },
    ] }] } } } });
    const salvar = (pedido = payload(), imp = id(4)) => db.query('select pedido_importacao_confirmar_personalizacoes($1,$2,$3,$4,$5) p', [imp, pedido, [], [], {}]);
    await db.exec('set role authenticated');
    await assert.rejects(db.query('select pedido_importacao_confirmar_sem_personalizacoes($1,$2,$3,$4,$5)', [id(4), payload(), [], [], {}]), /permission denied/);
    await db.exec("select set_config('test.permissao','nao',false)");
    await assert.rejects(salvar(), /permissão/);
    await db.exec("select set_config('test.permissao','sim',false)");
    await assert.rejects(salvar(payload('VERDE', 0, id(3))), /não pertence/);
    await assert.rejects(salvar(payload('VERDE', -1)), /Revise/);
    await assert.rejects(salvar(payload('VERDE', 0, id(2), id(9))), /Empresa inválida/);
    await db.exec("select set_config('test.falhar','sim',false)");
    await assert.rejects(salvar(), /Falha ao gravar/);
    await db.exec('reset role');
    assert.equal((await db.query('select count(*)::int n from personalizacoes')).rows[0].n, 0, 'falha não deixa cadastro órfão');
    await db.exec("set role authenticated;select set_config('test.falhar','nao',false)");
    const r = (await salvar()).rows[0].p, linha = r.observacoes.projeto_comercial.dados.ambientes[0].itens[0];
    assert.ok(linha.personalizacao_id);
    assert.equal(linha.personalizacao_valor, 0);
    await assert.rejects(salvar(), /não está mais disponível/);
    const repetido = (await salvar(payload(' verde padrão '), id(5))).rows[0].p;
    assert.equal(repetido.observacoes.projeto_comercial.dados.ambientes[0].itens[0].personalizacao_id, linha.personalizacao_id);
    await salvar(payload('VERDE PADRÃO', 75), id(6));
    await db.exec('reset role');
    const ps = (await db.query('select * from personalizacoes order by preco_manual')).rows;
    assert.deepEqual(ps.map(p => Number(p.preco_manual)), [0, 75]);
    assert.equal(ps[0].vinculo_id, id(2));
    assert.equal(ps[0].descricao_cliente, 'VERDE PADRÃO');
    assert.deepEqual(ps[0].producao_etapas, []);
    assert.equal((await db.query('select count(*)::int n from pedidos')).rows[0].n, 3);
  } finally { await db.close(); }
});
