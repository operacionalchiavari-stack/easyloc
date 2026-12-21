// Etapa 6: estoque de implantação para a operação caber (mesma função da Importação de itens: itens_estoque_implantacao).
const C = require("./comum.cjs");
const SENHA = process.env.DEMO_SENHA;
const ALVO = { "Mesas de Convidados e Destaque": 12, "Estofados": 6, "Bares": 4, "Aparadores": 4, "Mesas Auxiliares": 8, "Armários e Estantes": 4, "Objetos": 4, "Banquetas e Bistrôs Altos": 16, "Bancos": 6, "Cadeiras": 60 };
(async () => {
  const E = C.lerEstado();
  if (E.estoqueOk) return console.log("já feito");
  const { client: sb } = await C.sessaoDe(E.gestora.email, SENHA);
  const itens = C.check(await sb.from("itens").select("id,tipo,categoria,estoque_total").in("id", E.escolhidos));
  const comps = C.check(await sb.from("kit_itens").select("kit_id,item_id,quantidade").in("kit_id", itens.filter((i) => i.tipo === "Kit").map((i) => i.id)));
  const est = Object.fromEntries(C.check(await sb.from("itens").select("id,estoque_total").eq("empresa_id", C.EMPRESA)).map((x) => [x.id, Number(x.estoque_total || 0)]));
  const novo = {};
  for (const i of itens) {
    const alvo = ALVO[i.categoria] || 4;
    if (i.tipo !== "Kit") { if (est[i.id] < alvo) novo[i.id] = Math.max(novo[i.id] || 0, alvo); continue; }
    for (const k of comps.filter((c) => c.kit_id === i.id)) { const q = Math.ceil(alvo * Number(k.quantidade)); if (est[k.item_id] < q) novo[k.item_id] = Math.max(novo[k.item_id] || 0, q); }
  }
  const lista = Object.entries(novo).map(([id, quantidade]) => ({ id, quantidade }));
  C.check(await sb.rpc("itens_estoque_implantacao", { p_empresa: C.EMPRESA, p_itens: lista }), "implantação");
  C.gravarEstado({ estoqueOk: true }); console.log("ok - estoque ajustado em " + lista.length + " itens");
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
