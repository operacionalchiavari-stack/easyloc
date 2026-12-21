// Etapa 4: contas bancárias (pela Edge Function financeiro-protegido, como a tela), CNPJs com metas, cartões de crédito,
// contas do pedido e previsão das contas fixas no plano de contas.
const C = require("./comum.cjs");
const SENHA = process.env.DEMO_SENHA; if (!SENHA) throw Error("Defina DEMO_SENHA");
(async () => {
  const E = C.lerEstado();
  if (E.contas) return console.log("já feito:", JSON.stringify(E.contas));
  const { client: sb } = await C.sessaoDe(E.gestora.email, SENHA);
  const rpc = async (n, a) => C.check(await sb.rpc(n, a), n);
  const cnpjA = C.cnpj("acervo-demo"), cnpjB = C.cnpj("acervo-demo-servicos");
  const conta = async (c) => { const r = await sb.functions.invoke("financeiro-protegido", { body: { action: "salvar_conta", empresa_id: C.EMPRESA, conta_id: null, conta: c } });
    if (r.error) { let d; try { d = await r.error.context.json(); } catch {} throw Error("conta " + c.nome + ": " + (d?.error || r.error.message)); } return r.data.id; };
  const contas = {
    bradesco: await conta({ nome: "Bradesco · Locações", tipo: "corrente", banco: "Bradesco (237)", agencia: "3415", conta: "0078214-6", titular_nome: "Acervo Demonstração Locações Ltda",
      titular_documento: cnpjA, pix_tipo: "cnpj", pix_chave: cnpjA, saldo_inicial: 85000, saldo_inicial_data: "2026-06-01", saldo_minimo: 20000, ativo: true, observacoes: "Conta principal: locações." }),
    itau: await conta({ nome: "Itaú · Serviços", tipo: "corrente", banco: "Itaú (341)", agencia: "0981", conta: "45127-3", titular_nome: "Acervo Serviços de Montagem Ltda",
      titular_documento: cnpjB, pix_tipo: "cnpj", pix_chave: cnpjB, saldo_inicial: 22000, saldo_inicial_data: "2026-06-01", saldo_minimo: 5000, ativo: true, observacoes: "Frete e montagem." }),
    caixa: await conta({ nome: "Caixa da loja", tipo: "caixa", saldo_inicial: 1500, saldo_inicial_data: "2026-06-01", saldo_minimo: 0, ativo: true, observacoes: "Dinheiro em espécie no escritório." }),
  };
  await rpc("fin_salvar_config", { p_empresa: C.EMPRESA, p_dados: { conta_locacao: contas.bradesco, conta_frete: contas.itau, conta_montagem: contas.itau } });
  await rpc("fin_cnpj_salvar", { p_empresa: C.EMPRESA, p_id: null, p_dados: { razao_social: "Acervo Demonstração Locações Ltda", cnpj: cnpjA, entrada_min: 60000, entrada_max: 150000, saida_min: 0, saida_max: null, ativo: true }, p_contas: [contas.bradesco] });
  await rpc("fin_cnpj_salvar", { p_empresa: C.EMPRESA, p_id: null, p_dados: { razao_social: "Acervo Serviços de Montagem Ltda", cnpj: cnpjB, entrada_min: 15000, entrada_max: 40000, saida_min: 0, saida_max: null, ativo: true }, p_contas: [contas.itau] });
  const cart = {};
  cart.visa = (await rpc("fin_cartao_salvar", { p_empresa: C.EMPRESA, p_dados: { nome: "Bradesco Empresarial Visa", bandeira: "Visa", final: "4521", conta_id: contas.bradesco, dia_virada: 5, dia_vencimento: 12, limite: 30000, ativo: true } }));
  cart.master = (await rpc("fin_cartao_salvar", { p_empresa: C.EMPRESA, p_dados: { nome: "Itaú Empresas Mastercard", bandeira: "Mastercard", final: "7788", conta_id: contas.itau, dia_virada: 10, dia_vencimento: 17, limite: 15000, ativo: true } }));
  // contas fixas com previsão por mês (DRE › Plano de contas)
  const cats = C.check(await sb.from("fin_categorias").select("id,chave").eq("empresa_id", C.EMPRESA));
  const cc = Object.fromEntries(C.check(await sb.from("fin_centros_custo").select("id,nome").eq("empresa_id", C.EMPRESA)).map((x) => [x.nome, x.id]));
  const cat = (k) => cats.find((x) => x.chave === k).id;
  const prev = { aluguel: [[13800, 5], "Administrativo"], folha: [[78500, 5], "Administrativo"], marketing: [[3200, 15], "Comercial"], tarifas: [[380, 10], "Administrativo"] };
  for (const [k, [[v, dia], centro]] of Object.entries(prev)) {
    const meses = Array.from({ length: 12 }, (_, m) => k === "folha" && m === 11 ? v * 1.5 : k === "marketing" && [8, 9].includes(m) ? v * 1.6 : v);
    C.check(await sb.from("fin_categorias").update({ natureza: "fixo", previsao_meses: meses, previsao_dia: dia, centro_custo_id: cc[centro] }).eq("id", cat(k)), "previsão " + k);
  }
  for (const [k, centro] of [["fretes", "Logística"], ["equipe_free", "Logística"], ["uber", "Logística"], ["manutencao", "Estoque e manutenção"], ["almoxarifado", "Estoque e manutenção"], ["sublocacao", "Comercial"], ["bv_decoradores", "Comercial"]])
    C.check(await sb.from("fin_categorias").update({ centro_custo_id: cc[centro] }).eq("id", cat(k)), "centro " + k);
  C.gravarEstado({ contas, cartoes: cart, cnpjs: { A: cnpjA, B: cnpjB } });
  console.log("ok - contas", JSON.stringify(contas), "cartões", JSON.stringify(cart));
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
