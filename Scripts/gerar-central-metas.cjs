const fs = require('node:fs'),
  { indicadores } = require('./metas-indicadores.cjs');
const quote = (s) => "'" + String(s).replaceAll("'", "''") + "'";
const metadata = (i) => ({
  chave: i.chave,
  nome: i.nome,
  area: i.area,
  descricao: i.descricao,
  unidade: i.unidade,
  agregacao: i.agregacao,
  direcao: i.direcao,
  fonte: i.fonte,
  escopos: i.escopos,
  atribuicao: i.atribuicao,
  ressalva: i.ressalva,
  permissao: i.permissao,
  permissao_extra: i.permissao_extra || null,
  formula:
    i.agregacao === 'percentual'
      ? 'Soma dos resultados positivos ÷ registros com resposta válida × 100'
      : i.agregacao === 'media'
        ? 'Soma dos valores válidos ÷ quantidade de registros válidos'
        : 'Soma dos valores válidos nos registros do período',
  versao_calculo: 1,
});
function gerar() {
  const core = fs.readFileSync('Scripts/central-metas-core.sql', 'utf8');
  const rows = indicadores
    .map(
      (i) => `(${quote(i.chave)},${quote(JSON.stringify(metadata(i)))}::jsonb)`,
    )
    .join(',\n');
  const cases = indicadores
    .map(
      (
        i,
      ) => `when ${quote(i.chave)} then return query select ${i.ref},(${i.dia})::date,${i.pessoa || 'null::uuid'},${i.setor || 'null::text'},(${i.valor})::numeric,(${i.base})::numeric,(${i.registro})::text
 from ${i.from} where t.empresa_id=p_empresa and (${i.dia})::date between p_inicio and p_fim${i.where ? ' and (' + i.where + ')' : ''};`,
    )
    .join('\n');
  return core
    .replace(
      '-- @CATALOGO',
      `insert into public.metas_indicadores(chave,definicao) values\n${rows}\non conflict(chave) do update set definicao=excluded.definicao;`,
    )
    .replace('-- @FONTES', cases);
}
if (require.main === module) {
  const dest =
    'supabase/migrations/20261216000600_central_metas_indicadores.sql';
  fs.writeFileSync(dest, gerar());
  console.log(`${indicadores.length} indicadores gerados em ${dest}`);
}
module.exports = { gerar, metadata };
