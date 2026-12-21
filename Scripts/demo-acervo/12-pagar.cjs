// Etapa 12: contas a pagar do dia a dia (jun/2026 a mar/2027) pelo "Novo pagamento" do Financeiro (fin_criar_titulo),
// pagas com a baixa do Financeiro quando já venceram (a opção de baixa manual fica ligada só durante a carga).
// Dez/2026 fica com algumas vencidas em aberto; jan a mar/2027 ficam a pagar.
const C = require("./comum.cjs");
const HOJE = "2026-12-18";
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const MESES = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"];
const prox = (m) => { const [a, b] = m.split("-").map(Number); return b === 12 ? `${a + 1}-01` : `${a}-${String(b + 1).padStart(2, "0")}`; };
const ultimo = (m) => { const [a, b] = m.split("-").map(Number); return new Date(Date.UTC(a, b, 0)).toISOString().slice(0, 10); };
(async () => {
  const E = C.lerEstado(); E.pagar ||= {};
  const { client: sb } = await C.sessaoDe(E.equipe["Patrícia Gomes"].email, process.env.DEMO_SENHA);
  const rpc = async (n, a) => { const { data, error } = await sb.rpc(n, a); if (error) throw Error(n + ": " + error.message); return data; };
  const cats = Object.fromEntries(C.check(await sb.from("fin_categorias").select("id,chave,centro_custo_id").eq("empresa_id", C.EMPRESA)).filter((c) => c.chave).map((c) => [c.chave, c]));
  const forn = C.check(await sb.from("fornecedores").select("id,nome_fantasia,nome_razao_social").eq("empresa_id", C.EMPRESA));
  const fornId = (re) => forn.find((f) => re.test(f.nome_fantasia || f.nome_razao_social || ""))?.id || "";
  const cartoes = C.check(await sb.from("fin_cartoes").select("id,nome").eq("empresa_id", C.EMPRESA));
  // receita por mês do evento (para os impostos)
  const peds = C.check(await C.admin.from("separacoes_pedidos").select("valor_total,data_evento,status_comercial").eq("empresa_id", C.EMPRESA).eq("status_comercial", "aprovado"));
  const receita = {}; for (const p of peds) { const m = String(p.data_evento).slice(0, 7); receita[m] = (receita[m] || 0) + Number(p.valor_total); }
  const fin = C.check(await C.admin.from("empresa_financeiro").select("baixa_manual_pagar").eq("empresa_id", C.EMPRESA).single());
  if (!fin.baixa_manual_pagar) C.check(await C.admin.from("empresa_financeiro").update({ baixa_manual_pagar: true }).eq("empresa_id", C.EMPRESA));
  try {
    for (const m of MESES) {
      const h = hash(m), pm = prox(m), futuro = m > "2026-12";
      const lista = [
        ["aluguel", "Aluguel do galpão de Itaipava", "Imobiliária Serrana", 13800, `${m}-10`, "Boleto"],
        ["aluguel", "Energia elétrica do galpão", "Enel Distribuição Rio", 1150 + (h % 9) * 55, `${m}-15`, "Boleto"],
        ["aluguel", "Água e esgoto", "Águas do Imperador", 190 + (h % 5) * 12, `${m}-18`, "Boleto"],
        ["aluguel", "Internet e telefone", "Vivo Empresas", 289.9, `${m}-12`, "Débito automático"],
        ["folha", m.endsWith("-12") ? "Folha de dezembro + 13º salário" : "Folha de pagamento", "Folha de pagamento", m.endsWith("-12") ? 117750 : 78500, `${pm}-05`, "Transferência"],
        ["folha", "FGTS e INSS da folha", "Receita Federal / Caixa", m.endsWith("-12") ? 31200 : 21400, `${pm}-07`, "Boleto"],
        ["marketing", "Anúncios no Instagram e fotógrafo", "Studio Luz Fotografia", 3200, `${m}-20`, "PIX"],
        ["tarifas", "Tarifas bancárias e maquininha", "Bradesco", 380 + (h % 4) * 20, `${m}-28`, "Débito automático"],
        ["outras_despesas", "Honorários da contabilidade", "Contabilidade Serra Contábil", 1850, `${m}-10`, "Boleto"],
        ["outras_despesas", "Assinatura do sistema e softwares", "Acervo Sistemas", 690, `${m}-05`, "Cartão de crédito"],
      ];
      if (!futuro) {
        lista.push(["impostos", "Simples Nacional (DAS)", "Receita Federal", Math.round((receita[m] || 40000) * 0.068 * 100) / 100, `${pm}-20`, "Boleto"]);
        lista.push(["manutencao", ["Reforma de estofados no ateliê parceiro", "Troca de rodízios e ferragens", "Envernizamento de mesas"][h % 3], "Marcenaria Forma & Arte", 900 + (h % 7) * 230, `${m}-25`, "PIX"]);
        lista.push(["almoxarifado", "Material de limpeza e embalagens", "Ferragens Base Sul", 640 + (h % 6) * 95, `${m}-22`, "Boleto"]);
      }
      for (const [chave, desc, quem, valor, venc, forma] of lista) {
        const ch = `${m}:${desc}`; if (E.pagar[ch]) continue;
        const cartao = forma === "Cartão de crédito" ? cartoes[0] : null;
        const competencia = `${m}-01`;
        const cab = { descricao: desc, documento: "", categoria_id: cats[chave]?.id || "", centro_custo_id: cats[chave]?.centro_custo_id || "", conta_id: E.contas.bradesco, forma, emissao: competencia, competencia, observacoes: "",
          fornecedor_id: fornId(new RegExp(quem.split(" ")[0], "i")), fornecedor_nome: quem, codigo_barras: "", requer_aprovacao: false };
        if (cartao) Object.assign(cab, { cartao_id: cartao.id, cartao_compra_em: `${m}-03` });
        const r = await rpc("fin_criar_titulo", { p_empresa: C.EMPRESA, p_tipo: "pagar", p_cab: cab, p_parcelas: [{ vencimento: venc, valor }] });
        const ids = (Array.isArray(r) ? r : r?.ids || [r?.id || r]).filter(Boolean);
        // paga o que já venceu (cartão é pago pela fatura na conciliação), menos 2 contas de dezembro deixadas em atraso
        const atraso = m === "2026-11" && /Energia|contabilidade/i.test(desc);
        let pago = false;
        if (!cartao && venc <= HOJE && !atraso) {
          for (const id of ids) {
            const t = C.check(await sb.from("fin_pagar").select("id,aberto,vencimento").eq("id", typeof id === "object" ? id.id : id).single());
            await rpc("fin_baixar", { p_empresa: C.EMPRESA, p_tipo: "pagar", p_id: t.id, p_data: t.vencimento, p_valor: Number(t.aberto), p_juros: 0, p_multa: 0, p_desconto: 0, p_tarifa: 0, p_conta: E.contas.bradesco, p_forma: forma.toLowerCase(), p_obs: "" });
          }
          pago = true;
        }
        E.pagar[ch] = { ids, pago }; C.gravarEstado({ pagar: { [ch]: E.pagar[ch] } });
      }
      console.log(`ok - ${m}: ${lista.length} contas`);
    }
  } finally {
    if (!fin.baixa_manual_pagar) C.check(await C.admin.from("empresa_financeiro").update({ baixa_manual_pagar: false }).eq("empresa_id", C.EMPRESA));
  }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
