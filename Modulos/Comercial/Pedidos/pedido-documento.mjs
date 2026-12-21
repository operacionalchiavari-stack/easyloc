// O documento do pedido que vai para o cliente (o mesmo do PDF e do link), montado a partir de um pedido salvo.
// Usado pela Central de Pedidos ("Visualizar") e pela Central de Metas (Bônus › Apuração), para os dois mostrarem
// exatamente o mesmo documento. Mudou o que entra no documento? É aqui.
const MODULO = "../Catalogo/projeto-apresentacao.mjs?v=20261219-um-clique";
let modulo = null;
const avisosLidos = new Set();

// Diárias (21/12/2026): o documento multiplica a locação por diária (pedido salvo; senão pelas datas do evento).
const diariasPedido = (obs, ini, fim) => { const v = Number(obs?.valores?.diarias) || Number(obs?.diarias?.qtd); if (v >= 1) return Math.round(v); if (!ini || !fim || String(fim).slice(0, 10) <= String(ini).slice(0, 10)) return 1; return Math.max(1, Math.round((Date.parse(String(fim).slice(0, 10) + "T12:00:00") - Date.parse(String(ini).slice(0, 10) + "T12:00:00")) / 864e5)); };
export async function moduloApresentacao(){
  modulo ||= await import(MODULO);
  return modulo;
}

// Preço combinado no pedido (itens_comerciais) vence o do cadastro: o pedido fica congelado depois de reservado.
function precosGravados(lista){
  const mapa = new Map();
  (Array.isArray(lista) ? lista : []).forEach((i) => {
    const id = String(i?.item_id || ""); if(!id || mapa.has(id)) return;
    const loc = Number(i.valor_locacao), rep = Number(i.valor_reposicao);
    mapa.set(id, { loc: i.valor_locacao != null && Number.isFinite(loc) ? loc : null, rep: i.valor_reposicao != null && Number.isFinite(rep) ? rep : null });
  });
  return mapa;
}
function comPrecosGravados(findItem, mapa){
  return (id) => {
    const item = findItem(id); const g = mapa.get(String(id));
    if(!item || !g) return item;
    return { ...item, rentalPrice: g.loc ?? item.rentalPrice, replacementPrice: g.rep ?? item.replacementPrice };
  };
}

// Devolve { mod, model, empresa, decorador, titulo } para pedidoPreviewHtml / abrirVisualizacaoPedido.
export async function montarDocumentoPedido(sb, empresaId, pedidoId){
  const mod = await moduloApresentacao();
  if(!avisosLidos.has(empresaId) && mod.definirAvisosStatus){
    avisosLidos.add(empresaId);
    try{ const { data } = await sb.rpc("comercial_avisos_pedido_ler", { p_empresa: empresaId }); if(data) mod.definirAvisosStatus(data); }catch(_){ }
  }
  const { data: pedido, error } = await sb.from("separacoes_pedidos").select("*").eq("empresa_id", empresaId).eq("id", pedidoId).single();
  if(error || !pedido) throw error || new Error("Pedido não encontrado.");

  const { data: linhas } = await sb.from("separacoes_itens")
    .select("item_id,item_nome,codigo_item,foto_url,quantidade_solicitada")
    .eq("empresa_id", empresaId).eq("separacao_pedido_id", pedidoId).order("created_at", { ascending: true });

  const projeto = pedido.observacoes?.projeto_comercial;
  const ambientes = (projeto?.dados?.ambientes || []).map((amb) => ({ ...amb, itens: [...(amb.itens || [])] }));
  const noProjeto = new Set(ambientes.flatMap((amb) => amb.itens.map((i) => String(i.item_id))));
  const soltos = (linhas || []).filter((l) => l.item_id && !noProjeto.has(String(l.item_id)))
    .map((l) => ({ item_id: l.item_id, quantidade: Number(l.quantidade_solicitada) || 1, nome: l.item_nome }));
  if(soltos.length) ambientes.push({ id: "outros", nome: ambientes.length ? "Outros itens" : "Itens do pedido", itens: soltos, renders: [] });

  const ids = [...new Set(ambientes.flatMap((amb) => amb.itens.map((i) => String(i.item_id))))];
  const cadastro = new Map();
  for(let i = 0; i < ids.length; i += 150){
    const { data } = await sb.from("itens")
      .select("id,produto,produto_base,descricao_total,foto_url,referencia,codigo,categoria,largura,altura,profundidade,valor_locacao,valor_reposicao")
      .eq("empresa_id", empresaId).in("id", ids.slice(i, i + 150));
    (data || []).forEach((row) => cadastro.set(String(row.id), row));
  }
  // Nomes das personalizações escolhidas (aparecem embaixo do item no documento)
  const pids = [...new Set(ambientes.flatMap((a) => a.itens.map((i) => i.personalizacao_id)).filter(Boolean))];
  if(pids.length && mod.definirPersonalizacoes){
    const { data } = await sb.from("personalizacoes").select("id,tipo,vinculo_id,descricao_cliente").in("id", pids);
    try{ mod.definirPersonalizacoes((data || []).map((p) => ({ id: p.id, nome: p.tipo, tipo: p.tipo, vinculo_id: p.vinculo_id, descricao: p.descricao_cliente || "" }))); }catch(_){ }
  }
  const fotoDaLinha = new Map((linhas || []).map((l) => [String(l.item_id), l.foto_url]));
  const numero = (v) => v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
  const findItem = (id) => {
    const row = cadastro.get(String(id));
    if(!row) return null;
    const nome = row.produto_base ? `${row.produto_base} ${row.produto || ""}`.trim() : (row.produto || "Item");
    const dims = [row.largura, row.altura, row.profundidade].map((v) => numero(v) === null ? null : Math.round(numero(v) * 100));
    return {
      name: nome, fullName: String(row.descricao_total || "").trim() || nome,
      photo: row.foto_url || fotoDaLinha.get(String(id)) || "", referencia: row.referencia || row.codigo || "",
      catLabel: row.categoria || "",
      dims: dims.every((v) => v === null) ? "" : dims.map((v) => v ?? "–").join(" × ") + " cm",
      rentalPrice: numero(row.valor_locacao), replacementPrice: numero(row.valor_reposicao)
    };
  };

  const [{ data: empresa }, { data: cliente }] = await Promise.all([
    sb.from("empresas").select("nome,logo_url").eq("id", empresaId).maybeSingle(),
    pedido.cliente_id
      ? sb.from("clientes_empresas").select("nome_razao,catalogo_logo_url").eq("empresa_id", empresaId).eq("id", pedido.cliente_id).maybeSingle()
      : pedido.cliente_nome
        ? sb.from("clientes_empresas").select("nome_razao,catalogo_logo_url").eq("empresa_id", empresaId).eq("nome_razao", pedido.cliente_nome).limit(1).maybeSingle()
        : Promise.resolve({ data: null })
  ]);
  const logoCliente = String(cliente?.catalogo_logo_url || "");
  const foto = /^https?:/i.test(logoCliente) ? logoCliente : "";

  const model = mod.dadosApresentacao({
    noivos: pedido.cliente_nome || projeto?.noivos || "Pedido",
    data_evento: pedido.data_evento || projeto?.data_evento || "",
    data_evento_fim: pedido.data_evento_fim || "",
    local_evento: pedido.local_nome || projeto?.local_evento || "",
    dados: { ambientes, servicos: projeto?.dados?.servicos || [], diarias: diariasPedido(pedido.observacoes, pedido.data_evento, pedido.data_evento_fim) }
  }, comPrecosGravados(findItem, precosGravados(pedido.observacoes?.itens_comerciais)));
  model.financeiro = mod.financeiroPedidoSalvo(pedido);
  model.semAviso = true; // no Comercial não aparece o card "Esta é uma prévia do pedido"
  model.numero = pedido.numero_pedido || "";
  model.statusPedido = { chave: pedido.status_comercial || "orcamento", ate: pedido.pre_reserva_ate || "" };
  if(pedido.local_id){
    const { data: local } = await sb.from("locais_empresas").select("endereco,numero_endereco").eq("empresa_id", empresaId).eq("id", pedido.local_id).maybeSingle();
    const rua = String(local?.endereco || "").trim(), num = String(local?.numero_endereco || "").trim();
    model.localEndereco = num && !rua.includes(num) ? rua + ", " + num : rua;
  }
  const obs = pedido.observacoes || {};
  model.evento = { ...(model.evento || {}), data_entrega: pedido.data_entrega || "", hora_entrega: obs.horario_entrega || "", data_coleta: pedido.data_coleta || "", hora_coleta: obs.horario_coleta || "" };
  model.pagamentoLink = await window.EasyLocLinkPagamento?.paraDocumento({ empresaId, pedidoId: pedido.id }) || null;
  return {
    mod, model, pedido,
    titulo: `Pedido #${pedido.numero_pedido || "-"}`,
    empresa: obs.empresa_snapshot || empresa,
    decorador: pedido.cliente_nome ? { nome: pedido.cliente_nome, logo_url: foto } : null
  };
}
