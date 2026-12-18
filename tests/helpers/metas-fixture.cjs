const { PGlite } = require('@electric-sql/pglite'),
  fs = require('node:fs');
const EMP = '10000000-0000-0000-0000-000000000001',
  OUTRA = '10000000-0000-0000-0000-000000000002';
const USER = '20000000-0000-0000-0000-000000000001',
  PESSOA = '20000000-0000-0000-0000-000000000002';
async function fixture() {
  const db = new PGlite();
  try {
    await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.user',true),'')::uuid$$;
 create table usuarios_empresas(user_id uuid,empresa_id uuid);
 create function seguranca_2fa_ok() returns boolean language sql as $$select coalesce(current_setting('test.segundo_fator',true),'')<>'nao'$$;
 create function eh_membro_empresa(uuid) returns boolean language sql as $$select exists(select 1 from usuarios_empresas where empresa_id=$1 and user_id=auth.uid())$$;
 create function funcionario_pode(uuid,uuid,text) returns boolean language sql as $$select $2=auth.uid() and eh_membro_empresa($1)
 and not coalesce(current_setting('test.negar',true),'') like '%'||$3||'%'$$;
 select set_config('test.user','${USER}',false);`);
    await db.exec(fs.readFileSync('tests/fixtures/metas-schema.sql', 'utf8'));
    await db.query('insert into empresas(id) values($1),($2)', [EMP, OUTRA]);
    await db.query('insert into usuarios_empresas values($1,$2)', [USER, EMP]);
    await db.query(
      "insert into funcionarios_acesso(id,empresa_id,nome,setor,ativo) values($1,$2,'Ana Comercial','Comercial',true),($3,$2,'Bia Comercial','Comercial',true)",
      [USER, EMP, PESSOA],
    );
    await db.exec(
      fs.readFileSync(
        'supabase/migrations/20261216000600_central_metas_indicadores.sql',
        'utf8',
      ),
    );
    return db;
  } catch (e) {
    await db.close();
    throw e;
  }
}
const def = (extra = {}) => ({
  indicador: 'pedidos_criados',
  nome: 'Pedidos do mês',
  escopo: 'empresa',
  inicio: '2026-11-01',
  fim: '2026-11-30',
  regra: 'minimo',
  alvo: 2,
  peso: 1,
  amostra_minima: 1,
  status: 'ativa',
  ...extra,
});
const save = async (db, d = def(), id = null, rev = null) =>
  (
    await db.query('select metas_salvar($1,$2,$3,$4) r', [
      EMP,
      JSON.stringify(d),
      id,
      rev,
    ])
  ).rows[0].r;
const preview = async (db, d = def()) =>
  (await db.query('select metas_simular($1,$2) r', [EMP, JSON.stringify(d)]))
    .rows[0].r;
module.exports = { fixture, EMP, OUTRA, USER, PESSOA, def, save, preview };
