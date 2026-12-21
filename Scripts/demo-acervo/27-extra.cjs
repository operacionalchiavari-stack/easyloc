// Etapa 27: um pedido extra (a cliente pediu mais 2 poltronas do mesmo pedido 61), pela mesma função que a tela usa.
const C = require("./comum.cjs");
(async () => {
  const E = C.lerEstado(); if (E.extra) return console.log("já existe", E.extra);
  const vend = Object.values(E.equipe || {}).find((x) => /larissa/i.test(x.email || "")) || E.gestora;
  const { client: sb } = await C.sessaoDe(vend.email || "larissa@acervodemo.com.br", process.env.DEMO_SENHA);
  const p = C.check(await sb.from("separacoes_pedidos").select("*").eq("empresa_id", C.EMPRESA).eq("numero_pedido", "61").single(), "pedido");
  const o = structuredClone(p.observacoes), it = { ...o.itens_comerciais[2], quantidade_solicitada: 2, status: "pendente", quantidade_separada: 0 };
  const total = Math.round(it.valor_locacao * 2 * 100) / 100;
  o.itens_comerciais = [it];
  o.valores = { frete: 0, total, locacao: total, montagem: 0, servicos: 0, subtotal: total, locacao_bv: total, frete_bruto: 0, customizacoes: 0, terceirizados: 0, frete_desconto: 0, montagem_bruto: 0, montagem_desconto: 0 };
  const pc = o.projeto_comercial, amb = pc.dados.ambientes.find((a) => (a.itens || []).some((i) => i.item_id === it.item_id)) || pc.dados.ambientes[0];
  pc.id = require("crypto").randomUUID();
  pc.dados = { ...pc.dados, plantas: [], servicos: [], terceirizados: [], ambientes: [{ ...amb, renders: [], itens: [{ item_id: it.item_id, quantidade: 2 }] }] };
  const par = (o.parcelas_financeiras || [])[0] || {};
  o.parcelas_financeiras = [{ ...par, id: undefined, valor: typeof par.valor === "string" ? total.toFixed(2) : total, vencimento: C.dia(-5, p.data_entrega) }];
  o.pagamento_config = { ...o.pagamento_config, parcelas: "1" };
  o.bv = null;
  for (const k of ["logistica_manual", "logistica_snapshot"]) if (o[k]) o[k] = {};
  const { id, revisao, criado_em, criado_por, numero_pedido, operacao, ...resto } = p;
  const novo = { ...resto, pedido_origem_id: p.id, valor_total: total, observacoes: o };
  const r = await sb.rpc("pedido_salvar_integrado", { p_id: null, p_pedido: novo, p_itens: [{ ...it }], p_revisao: null });
  if (r.error) throw Error(r.error.message);
  console.log(JSON.stringify(r.data).slice(0, 300)); C.gravarEstado({ extra: r.data?.id || true });
})().catch((e) => { console.error(e.message); process.exit(1); });
