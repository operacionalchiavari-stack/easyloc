/* =====================================================================
   IMPORTAR ITENS — gravação no cadastro (itens, preços e kits)
   A mesma rotina do Importar Itens de antes, separada da tela para o
   rascunho de importação usar. Passe 1: itens e componentes; depois os
   preços em lote; passe 2: kits (as peças já existem nessa hora).
   As peças dos kits são achadas pela referência sem diferenciar
   maiúscula/acento (igual à validação do rascunho).
===================================================================== */
import { buscarTodos } from "../../../js/core/buscarTodos.mjs?v=20261008";
import { construirPayloadItem, chaveCodigo } from "./importar-itens-core.mjs?v=20261209-rascunho";

const supabase = window.supabaseClient;

export async function carregarReferenciasExistentes(empresaId) {
  const { data } = await buscarTodos(() => supabase.from("itens").select("id,referencia").eq("empresa_id", empresaId).not("referencia", "is", null).order("id"));
  return new Map((data || []).map((i) => [i.referencia, i.id]));
}

export async function carregarFornecedores(empresaId) {
  const { data } = await supabase.from("fornecedores").select("id,nome_razao_social,nome_fantasia").eq("empresa_id", empresaId);
  return data || [];
}

export async function garantirTabelasPreco(empresaId, colunasPreco) {
  const { data: existentes } = await supabase.from("tabelas_preco").select("id,nome,ano_referencia").eq("empresa_id", empresaId);
  const mapa = new Map();
  for (const col of colunasPreco) {
    const nome = col.nomeTabela || `Tabela importada (coluna ${col.colIndex + 1})`;
    const ano = col.ano || new Date().getFullYear();
    const achada = (existentes || []).find((t) => t.nome === nome && t.ano_referencia === ano);
    if (achada) { mapa.set(col.colIndex, achada.id); continue; }
    const { data: nova, error } = await supabase.from("tabelas_preco")
      .insert({ empresa_id: empresaId, nome, ano_referencia: ano, ativa: false }).select("id").single();
    if (error) throw new Error(`Não foi possível criar a tabela de preço "${nome}": ${error.message}`);
    mapa.set(col.colIndex, nova.id);
  }
  return mapa;
}

/**
 * linhas: [{chave, valores, precos, fornecedorMatch}] — só as prontas.
 * opcoes: {empresaId, colunasPreco, existentes: Map(ref->id), atualizarQt, onLinha(chave, ok, erro, itemId), onProgresso(pct)}
 */
export async function gravarLinhas(linhas, opcoes) {
  const { empresaId, colunasPreco, existentes, atualizarQt, onLinha = () => {}, onProgresso = () => {} } = opcoes;
  const erros = [];
  let itensGravados = 0, kitsGravados = 0;

  const naoKit = linhas.filter((l) => l.valores.tipo !== "Kit");
  const kits = linhas.filter((l) => l.valores.tipo === "Kit");
  const totalPrecos = naoKit.reduce((s, l) => s + l.precos.length, 0);
  const total = naoKit.length + totalPrecos + kits.length;
  let feitos = 0;
  const avancar = (n = 1) => { feitos += n; onProgresso(total ? Math.round((feitos / total) * 100) : 100); };

  const idPorRef = new Map();
  for (const [ref, id] of existentes) idPorRef.set(chaveCodigo(ref), id);
  const qtExistentes = [];

  const tabelas = await garantirTabelasPreco(empresaId, colunasPreco);

  // ---- Passe 1: itens e componentes ----
  for (const linha of naoKit) {
    const ref = chaveCodigo(linha.valores.referencia);
    const idExistente = idPorRef.get(ref);
    const payload = construirPayloadItem(linha.valores, empresaId, linha.valores.referencia, linha.fornecedorMatch?.fornecedorId);
    let erro, id = idExistente;
    if (idExistente) {
      ({ error: erro } = await supabase.from("itens").update(payload).eq("id", idExistente));
      if (!erro && atualizarQt && linha.valores.estoque_total != null) qtExistentes.push({ id: idExistente, quantidade: linha.valores.estoque_total });
    } else {
      const inserir = linha.valores.estoque_total != null ? { ...payload, estoque_total: linha.valores.estoque_total } : payload;
      const { data, error: e2 } = await supabase.from("itens").insert(inserir).select("id").single();
      erro = e2; if (!erro) { id = data.id; idPorRef.set(ref, id); }
    }
    if (erro) { erros.push(`Item "${linha.valores.referencia}": ${erro.message}`); onLinha(linha.chave, false, erro.message); }
    else { itensGravados++; linha._id = id; }
    avancar();
  }

  for (let i = 0; i < qtExistentes.length; i += 200) {
    const { error } = await supabase.rpc("itens_estoque_implantacao", { p_empresa: empresaId, p_itens: qtExistentes.slice(i, i + 200) });
    if (error) erros.push(`Quantidade em estoque (itens já cadastrados): ${error.message}`);
  }

  // ---- Preços em lote ----
  const precos = [];
  for (const linha of naoKit) {
    if (!linha._id) continue;
    for (const p of linha.precos) {
      const tabela = tabelas.get(p.colIndex);
      if (tabela) precos.push({ linha, registro: { empresa_id: empresaId, tabela_preco_id: tabela, item_id: linha._id, valor_locacao: p.valor } });
    }
  }
  for (let i = 0; i < precos.length; i += 300) {
    const lote = precos.slice(i, i + 300);
    const { error } = await supabase.from("itens_precos").upsert(lote.map((p) => p.registro), { onConflict: "tabela_preco_id,item_id" });
    if (error) {
      for (const p of lote) {
        const { error: e2 } = await supabase.from("itens_precos").upsert(p.registro, { onConflict: "tabela_preco_id,item_id" });
        if (e2) erros.push(`Preço de "${p.linha.valores.referencia}": ${e2.message}`);
      }
    }
    avancar(lote.length);
  }
  naoKit.forEach((l) => { if (l._id) onLinha(l.chave, true, null, l._id); });

  // ---- Passe 2: kits ----
  for (const linha of kits) {
    const ref = chaveCodigo(linha.valores.referencia);
    const idExistente = idPorRef.get(ref);
    const payload = construirPayloadItem(linha.valores, empresaId, linha.valores.referencia, linha.fornecedorMatch?.fornecedorId);
    let kitId = idExistente, erroKit;
    if (idExistente) ({ error: erroKit } = await supabase.from("itens").update(payload).eq("id", idExistente));
    else {
      const { data, error } = await supabase.from("itens").insert(payload).select("id").single();
      erroKit = error; if (!error) { kitId = data.id; idPorRef.set(ref, kitId); }
    }
    if (erroKit) { erros.push(`Kit "${linha.valores.referencia}": ${erroKit.message}`); onLinha(linha.chave, false, erroKit.message); avancar(); continue; }

    const comps = [], faltando = [];
    for (const c of linha.valores.componentesKit) {
      const id = idPorRef.get(chaveCodigo(c.referencia));
      const ja = id && comps.find((x) => x.item_id === id);
      if (ja) ja.quantidade += c.quantidade;
      else if (id) comps.push({ item_id: id, quantidade: c.quantidade });
      else faltando.push(c.referencia);
    }
    let erroLinha = null;
    if (faltando.length) { erroLinha = `peça(s) não encontrada(s): ${faltando.join(", ")}`; erros.push(`Kit "${linha.valores.referencia}": ${erroLinha}.`); }
    await supabase.from("kit_itens").delete().eq("kit_id", kitId).eq("empresa_id", empresaId);
    if (comps.length) {
      const { error } = await supabase.from("kit_itens").insert(comps.map((c) => ({ empresa_id: empresaId, kit_id: kitId, item_id: c.item_id, quantidade: c.quantidade })));
      if (error) { erroLinha = error.message; erros.push(`Peças do kit "${linha.valores.referencia}": ${error.message}`); }
    }
    for (const p of linha.precos) {
      const tabela = tabelas.get(p.colIndex);
      if (!tabela) continue;
      const { error } = await supabase.from("itens_precos").upsert({ empresa_id: empresaId, tabela_preco_id: tabela, item_id: kitId, valor_locacao: p.valor }, { onConflict: "tabela_preco_id,item_id" });
      if (error) erros.push(`Preço do kit "${linha.valores.referencia}": ${error.message}`);
    }
    kitsGravados++;
    onLinha(linha.chave, !erroLinha, erroLinha, kitId);
    avancar();
  }

  return { itensGravados, kitsGravados, erros };
}

// Componentes que não estão em nenhum kit — sinal de kit que falhou (ver CLAUDE.md).
export async function encontrarComponentesOrfaos(empresaId) {
  const { data: componentes, error } = await buscarTodos(() => supabase.from("itens")
    .select("id, produto, referencia").eq("empresa_id", empresaId).eq("tipo", "Componente").order("id"));
  if (error || !componentes?.length) return [];
  const { data: vinculos, error: e2 } = await buscarTodos(() => supabase.from("kit_itens").select("item_id").eq("empresa_id", empresaId).order("id"));
  if (e2) return [];
  const vinculados = new Set((vinculos || []).map((v) => v.item_id));
  return componentes.filter((c) => !vinculados.has(c.id));
}
