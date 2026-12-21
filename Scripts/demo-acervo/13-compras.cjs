// Etapa 13: Compras como no dia a dia (mesmas funções das telas): solicitações de compra da equipe (cada uma pelo login de
// quem pediu), solicitações de manutenção do galpão, cotações com propostas, pedidos de compra e pagamento no Contas a Pagar.
const C = require("./comum.cjs");
const crypto = require("crypto");
const SENHA = process.env.DEMO_SENHA;
const SOL = [
  { k: "s1", por: "Wesley Prado", item: "Feltro adesivo para pés de móveis (pacote)", q: 20, u: "PCT", dias: 6, motivo: "Proteger o deck de madeira do Solar das Palmeiras", just: "O local exige feltro em todos os pés e o estoque não cobre as 80 cadeiras do casamento do dia 27.", alt: "Conferi o almoxarifado: só 6 pacotes.", ped: "" },
  { k: "s2", por: "Gustavo Costa", item: "Verniz marítimo 3,6 L", q: 4, u: "GL", dias: 8, motivo: "Retocar as mesas que voltaram riscadas", just: "Duas mesas inglesas voltaram do último casamento com o tampo marcado.", alt: "Polimento não resolve os riscos fundos.", ped: "" },
  { k: "s3", por: "Thiago Moura", item: "Plástico bolha 1,30 m x 100 m", q: 6, u: "RL", dias: 5, motivo: "Embalar estofados no transporte", just: "Temporada de fim de ano: 5 eventos com sofás nas próximas duas semanas.", alt: "Reaproveitamos o que dá, os rolos estão no fim.", ped: "" },
  { k: "s4", por: "Luciana Prates", item: "Tecido linho off white", q: 40, u: "M", dias: 15, motivo: "Forrar de novo 4 poltronas Becca", just: "As capas estão desbotadas e a Juliana Prado pediu o tom claro para o casamento de janeiro.", alt: "Lavagem feita duas vezes, não volta a cor.", ped: "" },
  { k: "s5", por: "Diego Ramos", item: "Luva de proteção nitrílica (par)", q: 30, u: "PAR", dias: 4, motivo: "Equipe de montagem", just: "As luvas rasgaram; carregamos móveis com farpas e vidro.", alt: "Não há luvas no almoxarifado.", ped: "" },
  { k: "s6", por: "Rodrigo Teixeira", item: "Carrinho de carga plataforma 300 kg", q: 1, u: "UN", dias: 20, motivo: "Subir móveis em salão de 2º andar sem elevador", just: "Hoje carregamos no braço; o carrinho reduz o tempo de montagem e o risco de dano.", alt: "Pegamos emprestado uma vez, não dá para contar com isso.", ped: "" },
  { k: "s7", por: "Ana Martins", item: "Linha de costura poliéster bege (cone)", q: 6, u: "UN", dias: 10, motivo: "Fazer as capas novas das almofadas", just: "Acabou a linha bege; as capas do sofá Olivia precisam ficar prontas antes do Réveillon.", alt: "A linha branca aparece na costura.", ped: "" },
];
const MANUT = [
  { por: "Camila Rocha", titulo: "Lâmpadas queimadas no corredor das cadeiras", local: "Galpão · Corredor B", categoria: "eletrica", prioridade: "alta", dias: 3, descricao: "Três lâmpadas queimadas no corredor B; a triagem está separando cadeiras com a lanterna do celular à noite." },
  { por: "Ana Martins", titulo: "Infiltração na parede da costura", local: "Galpão · Sala de costura", categoria: "alvenaria", prioridade: "normal", dias: 15, descricao: "Mancha de umidade de 1 metro atrás das máquinas. Os tecidos não podem ficar encostados." },
  { por: "Thiago Moura", titulo: "Portão de carga travando", local: "Galpão · Doca de carregamento", categoria: "portas_janelas", prioridade: "urgente", dias: 2, descricao: "O portão da doca trava no meio; atrasou o carregamento de ontem em 20 minutos." },
  { por: "André Pacheco", titulo: "Prateleira do almoxarifado empenada", local: "Galpão · Almoxarifado", categoria: "outros", prioridade: "normal", dias: 10, descricao: "A prateleira de tintas está cedendo no meio; precisa de reforço antes de cair." },
];
(async () => {
  const E = C.lerEstado(); E.compras ||= {};
  const g = (await C.sessaoDe(E.gestora.email, SENHA)).client;
  const vanessa = (await C.sessaoDe(E.equipe["Vanessa Lima"].email, SENHA)).client;
  const cli = async (nome) => { try { return (await C.sessaoDe(E.equipe[nome].email, SENHA)).client; } catch { return g; } };
  const call = async (c, n, a) => { const { data, error } = await c.rpc(n, a); if (error) throw Error(n + ": " + error.message); return data; };
  const grava = () => C.gravarEstado({ compras: E.compras });
  for (const s of SOL) {
    if (E.compras[s.k]) continue;
    const c = await cli(s.por);
    const dados = { descricao_item: s.item, quantidade: s.q, unidade: s.u, data_necessidade: C.dia(s.dias), produto_url: "",
      observacao: ["Para que: " + s.motivo, "Por que precisa: " + s.just, "Alternativas: " + s.alt].join("\n"), motivo: s.motivo, justificativa: s.just, alternativas: s.alt, pedido: s.ped, observacao_extra: "" };
    let r; try { r = await call(c, "compras_galpao", { p_empresa: C.EMPRESA, p_acao: "criar", p_dados: dados }); } catch (e) { r = await call(g, "compras_galpao", { p_empresa: C.EMPRESA, p_acao: "criar", p_dados: dados }); console.log("  (" + s.por + " sem permissão: " + e.message + ")"); }
    const id = r?.id || r?.registro?.id || r;
    if (E.materiais[s.item]) await call(vanessa, "compras_operar", { p_empresa: C.EMPRESA, p_acao: "vincular_material", p_dados: { id, material_id: E.materiais[s.item] } }).catch((e) => console.log("  vincular: " + e.message));
    E.compras[s.k] = id; grava(); console.log("ok - solicitação de compra: " + s.item + " (" + s.por + ")");
  }
  for (const m of MANUT) {
    if (E.compras["m:" + m.titulo]) continue;
    const c = await cli(m.por);
    const dados = { token: crypto.randomUUID(), titulo: m.titulo, local: m.local, descricao: m.descricao, categoria: m.categoria, prioridade: m.prioridade, necessario_ate: C.dia(m.dias) };
    let r; try { r = await call(c, "manutencao_predial_operar", { p_empresa: C.EMPRESA, p_acao: "criar", p_dados: dados }); } catch (e) { r = await call(g, "manutencao_predial_operar", { p_empresa: C.EMPRESA, p_acao: "criar", p_dados: dados }); console.log("  (" + m.por + " sem permissão: " + e.message + ")"); }
    E.compras["m:" + m.titulo] = r?.id || r?.solicitacao?.id || r; grava(); console.log("ok - manutenção: " + m.titulo);
  }
  /* cotações (Vanessa, Compras) */
  const op = (acao, dados) => call(vanessa, "compras_operar", { p_empresa: C.EMPRESA, p_acao: acao, p_dados: dados });
  const F = E.forn;
  const necs = C.check(await vanessa.from("compras_registros").select("id,dados").eq("empresa_id", C.EMPRESA).eq("tipo", "necessidade"));
  const nec = (t) => necs.find((n) => (n.dados.descricao_item || n.dados.material_nome || n.dados.titulo || "").startsWith(t));
  const item = (n) => ({ material_id: n.dados.material_id || null, codigo: n.dados.codigo || "", nome: n.dados.descricao_item || n.dados.material_nome || n.dados.titulo, especificacao: "", unidade: n.dados.unidade,
    quantidade_cotada: Number(n.dados.quantidade_faltante || n.dados.quantidade || 1), need_allocations: [{ purchase_request_id: n.id, quantidade_alocada: Number(n.dados.quantidade_faltante || n.dados.quantidade || 1) }] });
  const idDe = (r) => r?.id || r?.registro?.id || r?.cotacao?.id;
  const cot = async (id) => C.check(await vanessa.from("compras_registros").select("*").eq("id", id).single());
  const catsC = C.check(await C.admin.from("fin_categorias").select("id,chave").eq("empresa_id", C.EMPRESA));
  const classificar = async (id, chave = "almoxarifado") => { const c = await cot(id); return call(vanessa, "compras_classificar_itens", { p_empresa: C.EMPRESA, p_id: id, p_versao: c.updated_at,
    p_itens: c.dados.items.map((i) => ({ id: i.id, categoria_id: catsC.find((x) => x.chave === chave).id, finalidade: i.finalidade || "Reposição do almoxarifado" })) }); };
  if (!E.compras.c1) {
    const r = await op("criar_cotacao", { items: [item(nec("Feltro")), item(nec("Verniz")), item(nec("Plástico bolha"))], supplier_ids: [F["Ferragens Base Sul"], F["Tintas Horizonte"], F["Limpeza Brilho Total"]], prazo_desejado: C.dia(4), observacoes: "Urgente: feltro para o casamento do Solar das Palmeiras." });
    E.compras.c1 = idDe(r); grava();
  }
  if (!E.compras.c1ped) {
    let c1 = await cot(E.compras.c1), its = c1.dados.items, pn = (t) => its.find((i) => i.nome.startsWith(t));
    await op("salvar_proposta", { id: c1.id, supplier_id: F["Ferragens Base Sul"], header: { condicao_pagamento: "28 dias no boleto", frete: 35, validade_proposta: C.dia(10), data_prevista_entrega: C.dia(3), observacao: "Entrega no galpão pela manhã." },
      items: [{ quotation_item_id: pn("Feltro").id, nao_cotado: false, valor_unitario: 17.5 }, { quotation_item_id: pn("Verniz").id, nao_cotado: false, valor_unitario: 189 }, { quotation_item_id: pn("Plástico").id, nao_cotado: false, valor_unitario: 139.9 }] });
    await op("salvar_proposta", { id: c1.id, supplier_id: F["Tintas Horizonte"], header: { condicao_pagamento: "À vista no PIX", frete: 0, validade_proposta: C.dia(7), data_prevista_entrega: C.dia(2), observacao: "Frete grátis acima de R$ 500." },
      items: [{ quotation_item_id: pn("Feltro").id, nao_cotado: false, valor_unitario: 19.9 }, { quotation_item_id: pn("Verniz").id, nao_cotado: false, valor_unitario: 168 }, { quotation_item_id: pn("Plástico").id, nao_cotado: true }] });
    await classificar(c1.id);
    await op("gerar_pedidos", { id: c1.id, selections: [{ quotation_item_id: pn("Feltro").id, supplier_id: F["Ferragens Base Sul"], quantidade: pn("Feltro").quantidade_cotada },
      { quotation_item_id: pn("Plástico").id, supplier_id: F["Ferragens Base Sul"], quantidade: pn("Plástico").quantidade_cotada }, { quotation_item_id: pn("Verniz").id, supplier_id: F["Tintas Horizonte"], quantidade: pn("Verniz").quantidade_cotada }] });
    E.compras.c1ped = true; grava();
    console.log("ok - cotação 1: 2 propostas, 2 pedidos de compra");
  }
  if (!E.compras.c2) {
    const r = await op("criar_cotacao", { items: [item(nec("Tecido linho")), item(nec("Linha de costura"))], supplier_ids: [F["Tecidos Aurora Ltda"], F["Marcenaria Forma & Arte"]], prazo_desejado: C.dia(10), observacoes: "Tom off white igual à amostra enviada por WhatsApp." });
    E.compras.c2 = idDe(r); grava();
    const c2 = await cot(E.compras.c2);
    await op("salvar_proposta", { id: c2.id, supplier_id: F["Tecidos Aurora Ltda"], header: { condicao_pagamento: "30/60 dias", frete: 60, validade_proposta: C.dia(15), data_prevista_entrega: C.dia(7), observacao: "Rolo de 50 m; vendemos o rolo inteiro." },
      items: c2.dados.items.map((i) => ({ quotation_item_id: i.id, nao_cotado: false, valor_unitario: /Tecido/.test(i.nome) ? 41.9 : 14.5 })) });
    console.log("ok - cotação 2 aberta (1 de 2 propostas)");
  }
  if (!E.compras.c3 && nec("Portão de carga")) {
    const r = await op("criar_cotacao", { items: [item(nec("Portão de carga"))], supplier_ids: [F["Elétrica Serrana Serviços"], F["Marcenaria Forma & Arte"]], prazo_desejado: C.dia(2), observacoes: "Serviço urgente: atrasa o carregamento." });
    E.compras.c3 = idDe(r); grava();
    const c3 = await cot(E.compras.c3);
    await op("salvar_proposta", { id: c3.id, supplier_id: F["Elétrica Serrana Serviços"], header: { condicao_pagamento: "À vista", frete: 0, validade_proposta: C.dia(5), data_prevista_entrega: C.dia(1), observacao: "Troca das roldanas e regulagem do trilho." },
      items: [{ quotation_item_id: c3.dados.items[0].id, nao_cotado: false, valor_unitario: 480 }] });
    console.log("ok - cotação de serviço do portão (1 proposta)");
  }
  /* pagamento dos pedidos no Contas a Pagar: PIX pago, boleto em 28 dias; um no cartão */
  const pedidos = C.check(await vanessa.from("compras_registros").select("id,numero,dados").eq("empresa_id", C.EMPRESA).eq("tipo", "pedido"));
  for (const p of pedidos) {
    if (E.compras["pag:" + p.id]) continue;
    const total = Math.round((p.dados.items || []).reduce((t, i) => t + Number(i.valor_unitario || 0) * Number(i.quantidade || i.quantidade_comprada || i.quantidade_cotada || 0), 0) * 100 + Number(p.dados.frete || 0) * 100) / 100;
    const pix = /PIX/i.test(p.dados.condicao_pagamento || "");
    const { error } = await vanessa.rpc("compras_pedido_pagamento", { p_empresa: C.EMPRESA, p_pedido: p.id, p_forma: pix ? "pix" : "boleto", p_parcelas: [{ vencimento: pix ? C.dia(0) : C.dia(28), valor: total }], p_total: total });
    if (error) console.log("pagamento PC-" + p.numero + ": " + error.message);
    else { E.compras["pag:" + p.id] = true; grava(); console.log("ok - PC-" + p.numero + " · R$ " + total + " no Contas a Pagar"); }
  }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
