// Apaga os dados da empresa de demonstração (mantém a empresa, o login demo@, os Parâmetros e as tabelas de preço).
// Antes de apagar, salva uma cópia de tudo em C:\Users\<você>\acervo-backup-demo-<data>\.
// Uso: node Scripts/demo-acervo/0-limpar.cjs            (ensaio: só mostra o que seria apagado)
//      node Scripts/demo-acervo/0-limpar.cjs --aplicar
const C = require("./comum.cjs");
const fs = require("fs"), path = require("path"), os = require("os");
const APLICAR = process.argv.includes("--aplicar");
// tabelas de configuração que ficam (o resto com empresa_id da demo é apagado)
const FICA = new Set(["acervo_sinalizacoes_config", "assinaturas", "cadastro_etiquetas", "categorias_caminhao", "categorias_montagem", "central_config",
  "clientes_equipe_papeis", "comercial_avisos_pedido", "comercial_condicoes_pagamento", "comercial_motivos_bv", "comercial_motivos_cancelamento",
  "comercial_prod_config", "configuracoes_empresa", "contratos_modelos", "email_config", "empresa_financeiro", "empresa_fluxo_pedidos",
  "empresa_logistica_regras", "empresas_configuracoes", "estoque_setores", "fin_categorias", "fin_centros_custo", "free_rh_config",
  "frete_automacao_config", "logistica_camera_config", "logistica_desempenho_parametros", "logistica_motivos", "pedido_logistica_parametros",
  "rh_cadastro_opcoes", "rh_desempenho_config", "rh_desempenho_regras", "tabelas_preco", "usuarios", "usuarios_empresas",
  "warehouse_material_categories", "warehouse_material_types", "sistema_backups", "sistema_demo_lotes", "empresas", "catalogo_parametros",
  "posvenda_config", "separacao_setores", "separacao_grupos", "almoxarifado_configuracoes", "fin_relatorios_config", "central_email_config",
  "comercial_condicoes_pagamento", "wpp_config", "fin_cnpj_regras", "complexidade_config", "metas_config", "operacao_ocorrencias_regras",
  "logistica_anuncios_config", "free_automacao_config", "uber_faixas", "site_entrada_fotos", "site_estilo_fotos"]);

(async () => {
  const tabelas = C.sql(`select c.table_name t, bool_or(c2.column_name='id') tem_id from information_schema.columns c
    join information_schema.tables tb on tb.table_schema='public' and tb.table_name=c.table_name and tb.table_type='BASE TABLE'
    left join information_schema.columns c2 on c2.table_schema='public' and c2.table_name=c.table_name and c2.column_name='id'
    where c.table_schema='public' and c.column_name='empresa_id' group by 1 order by 1`);
  const apagar = tabelas.filter((x) => !FICA.has(x.t));
  // cópia de segurança (todas as tabelas da demo, inclusive as que ficam)
  const pasta = path.join(os.homedir(), "acervo-backup-demo-" + C.dia(0).replace(/-/g, ""));
  fs.mkdirSync(path.join(pasta, "tabelas"), { recursive: true });
  let total = 0;
  for (const { t } of tabelas) {
    const linhas = [];
    for (let de = 0; ; de += 1000) {
      const r = await C.admin.from(t).select("*").eq("empresa_id", C.EMPRESA).range(de, de + 999);
      if (r.error) { console.log("  (sem cópia de " + t + ": " + r.error.message + ")"); break; }
      linhas.push(...r.data); if (r.data.length < 1000) break;
    }
    if (linhas.length) { fs.writeFileSync(path.join(pasta, "tabelas", t + ".json"), JSON.stringify(linhas)); total += linhas.length; if (!FICA.has(t)) console.log("  " + t + ": " + linhas.length); }
  }
  console.log("cópia: " + total + " linhas em " + pasta);
  // arquivos da demo no Storage
  const arquivos = [];
  const buckets = (await C.admin.storage.listBuckets()).data || [];
  const listar = async (b, prefixo) => {
    for (let de = 0; ; de += 1000) {
      const { data, error } = await C.admin.storage.from(b).list(prefixo, { limit: 1000, offset: de });
      if (error || !data) return;
      for (const f of data) { const p = prefixo + "/" + f.name; if (f.id) arquivos.push([b, p]); else await listar(b, p); }
      if (data.length < 1000) return;
    }
  };
  for (const b of buckets) await listar(b.id, C.EMPRESA);
  const manter = (b, p) => b === "empresas-logos" && /identidade-logo/.test(p);
  const remover = arquivos.filter(([b, p]) => !manter(b, p));
  fs.writeFileSync(path.join(pasta, "arquivos.json"), JSON.stringify(arquivos));
  console.log("arquivos no Storage: " + remover.length + " para apagar");
  if (!APLICAR) return console.log("ENSAIO: nada foi apagado. Rode com --aplicar.");

  // apaga as tabelas de dados e, em cadeia, o que depende delas (sem gatilhos: nada de histórico, avisos ou recálculos)
  const lista = apagar.map((x) => `('${x.t}',${x.tem_id})`).join(",");
  const r = C.sql(`
    create temp table _del(t text, id text);
    create temp table _res(total bigint, sobrou bigint); create temp table _tt(t text);
    do $$ declare erro text := ''; lista_sobra text := ''; r record; f record; n bigint; m bigint; rodada int := 0; total bigint := 0; sobra bigint; begin
      -- 1. o que apagar: linhas da demo + tudo que depende delas (em cadeia)
      for r in select * from (values ${lista}) v(t, tem_id) loop
        if r.tem_id then execute format('insert into _del select %L, id::text from public.%I where empresa_id=%L', r.t, r.t, '${C.EMPRESA}'); end if;
      end loop;
      loop
        rodada := rodada + 1; n := 0;
        for f in select distinct cl.relname filho, a.attname col, pr.relname pai
                 from pg_constraint k join pg_class cl on cl.oid=k.conrelid join pg_namespace ns on ns.oid=cl.relnamespace
                 join pg_class pr on pr.oid=k.confrelid join pg_namespace np on np.oid=pr.relnamespace
                 join pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1]
                 where k.contype='f' and ns.nspname='public' and np.nspname='public' and array_length(k.conkey,1)=1
                   and exists(select 1 from information_schema.columns x where x.table_schema='public' and x.table_name=cl.relname and x.column_name='id')
                   and pr.relname in (select distinct t from _del) loop
          execute format('insert into _del select %L, id::text from public.%I where %I::text in (select id from _del where t=%L) and id::text not in (select id from _del where t=%L)', f.filho, f.filho, f.col, f.pai, f.filho);
          get diagnostics m=row_count; n := n + m;
        end loop;
        exit when n = 0 or rodada > 15;
      end loop;
      -- 2. gatilhos das tabelas envolvidas desligados só nesta transação
      for r in select distinct t from _del loop execute format('alter table public.%I disable trigger user', r.t); end loop;
      -- 2b. tabelas filhas sem coluna id: apaga direto pelo vínculo
      for f in select distinct cl.relname filho, a.attname col, pr.relname pai
               from pg_constraint k join pg_class cl on cl.oid=k.conrelid join pg_namespace ns on ns.oid=cl.relnamespace
               join pg_class pr on pr.oid=k.confrelid join pg_namespace np on np.oid=pr.relnamespace
               join pg_attribute a on a.attrelid=k.conrelid and a.attnum=k.conkey[1]
               where k.contype='f' and ns.nspname='public' and np.nspname='public' and array_length(k.conkey,1)=1
                 and not exists(select 1 from information_schema.columns x where x.table_schema='public' and x.table_name=cl.relname and x.column_name='id')
                 and pr.relname in (select distinct t from _del) loop
        execute format('alter table public.%I disable trigger user', f.filho);
        execute format('delete from public.%I where %I::text in (select id from _del where t=%L)', f.filho, f.col, f.pai); get diagnostics m=row_count; total := total + m;
        insert into _tt values (f.filho);
      end loop;
      -- 3. apaga em rodadas: filhos antes dos pais (o que ainda tem dependente fica para a rodada seguinte)
      for rodada in 1..30 loop
        n := 0;
        for r in select distinct t from _del loop
          begin
            execute format('delete from public.%I where id::text in (select id from _del where t=%L)', r.t, r.t); get diagnostics m=row_count; n := n + m;
          exception when foreign_key_violation then erro := r.t || ': ' || sqlerrm; end;
        end loop;
        total := total + n; exit when n = 0;
      end loop;
      -- tabelas da demo sem coluna id
      for r in select * from (values ${lista}) v(t, tem_id) where not tem_id loop
        execute format('delete from public.%I where empresa_id=%L', r.t, '${C.EMPRESA}'); get diagnostics m=row_count; total := total + m;
      end loop;
      set constraints all immediate;
      for r in select distinct t from (select t from _del union select t from _tt) z loop execute format('alter table public.%I enable trigger user', r.t); end loop;
      sobra := 0;
      for r in select distinct t from _del loop execute format('select count(*) from public.%I where id::text in (select id from _del where t=%L)', r.t, r.t) into m; sobra := sobra + m; if m > 0 then lista_sobra := lista_sobra || r.t || '=' || m || ' '; end if; end loop;
      if sobra > 0 then raise exception 'sobraram % linhas presas: % | último erro: %', sobra, lista_sobra, erro; end if;
      insert into _res values (total, sobra);
    end $$;
    select total apagadas, sobrou from _res;`);
  console.log("banco:", JSON.stringify(r));
  for (let i = 0; i < remover.length; i += 100) {
    const por = {}; for (const [b, p] of remover.slice(i, i + 100)) (por[b] ||= []).push(p);
    for (const [b, ps] of Object.entries(por)) { const x = await C.admin.storage.from(b).remove(ps); if (x.error) console.log("storage " + b + ": " + x.error.message); }
  }
  console.log("arquivos apagados: " + remover.length);
  fs.rmSync(path.join(C.raiz, ".tmp", "demo-acervo.json"), { force: true });
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
