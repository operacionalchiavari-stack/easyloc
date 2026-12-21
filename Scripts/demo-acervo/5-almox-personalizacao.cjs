// Etapa 5: Almoxarifado (endereços, materiais com entrada de estoque, EPIs) e personalizações de itens (forração e pintura)
// com materiais e etapas de produção — os pedidos com essas personalizações geram ordens de produção.
const C = require("./comum.cjs");
const SENHA = process.env.DEMO_SENHA; if (!SENHA) throw Error("Defina DEMO_SENHA");
// nome, tipo (sigla), categoria, unidade, mínimo, ideal, valor, quantidade inicial, fornecedor
const MAT = [
  ["Tecido linho off white", "TEC", "Matéria-prima", "M", 30, 100, 42.5, 64, "Tecidos Aurora Ltda"],
  ["Tecido veludo verde musgo", "TEC", "Matéria-prima", "M", 20, 60, 58.9, 18, "Tecidos Aurora Ltda"],
  ["Tecido suede caqui", "TEC", "Matéria-prima", "M", 20, 60, 39.9, 41, "Tecidos Aurora Ltda"],
  ["Espuma D33 5 cm (placa)", "ESP", "Matéria-prima", "UN", 6, 20, 89, 11, "Tecidos Aurora Ltda"],
  ["Cola de contato 2,8 kg", "COL", "Consumível", "UN", 2, 6, 96, 5, "Tecidos Aurora Ltda"],
  ["Grampo 80/08 (caixa)", "AVI", "Consumível", "UN", 4, 12, 23.5, 9, "Ferragens Base Sul"],
  ["Esmalte sintético branco neve 3,6 L", "TIN", "Pintura", "L", 7, 25, 32, 18, "Tintas Horizonte"],
  ["Verniz marítimo 3,6 L", "TIN", "Pintura", "L", 7, 22, 49.5, 6, "Tintas Horizonte"],
  ["Primer para madeira 3,6 L", "TIN", "Pintura", "L", 4, 14, 27, 10, "Tintas Horizonte"],
  ["Lixa d'água grão 220", "CON", "Consumível", "UN", 50, 150, 2.4, 120, "Tintas Horizonte"],
  ["Feltro adesivo para pés de móveis (pacote)", "CON", "Consumível", "UN", 10, 30, 18.9, 6, "Ferragens Base Sul"],
  ["Plástico bolha 1,30 m x 100 m", "EMB", "Embalagem", "UN", 4, 12, 145, 9, "Ferragens Base Sul"],
  ["Fita crepe 48 mm", "EMB", "Embalagem", "UN", 24, 60, 9.8, 30, "Ferragens Base Sul"],
  ["Parafuso philips 4,0 x 40 (caixa 500)", "FER", "Manutenção", "UN", 2, 6, 54, 4, "Ferragens Base Sul"],
  ["Detergente neutro 5 L", "LIM", "Limpeza", "UN", 4, 10, 38, 7, "Limpeza Brilho Total"],
  ["Luva de proteção nitrílica (par)", "EPI", "EPI", "UN", 20, 60, 6.5, 44, "Ferragens Base Sul"],
  ["Bota de segurança nº 41", "EPI", "EPI", "UN", 2, 6, 129, 4, "Ferragens Base Sul"],
  ["Óculos de proteção incolor", "EPI", "EPI", "UN", 5, 15, 14.9, 12, "Ferragens Base Sul"],
  ["Carrinho de carga plataforma 300 kg", "FRM", "Ferramenta", "UN", 1, 2, 690, 1, "Ferragens Base Sul"],
  ["Parafusadeira 12 V", "FRM", "Ferramenta", "UN", 2, 4, 389, 3, "Ferragens Base Sul"],
];
const LOCAIS = [["A1", "Prateleira A1 · tecidos"], ["A2", "Prateleira A2 · espumas e colas"], ["B1", "Prateleira B1 · tintas"], ["B2", "Prateleira B2 · consumíveis"], ["C1", "Armário C1 · EPI"], ["D1", "Bancada D1 · ferramentas"]];

(async () => {
  const E = C.lerEstado();
  const { client: sb } = await C.sessaoDe(E.gestora.email, SENHA);
  const rpc = async (n, a) => C.check(await sb.rpc(n, a), n);
  const tipos = Object.fromEntries(C.check(await sb.from("warehouse_material_types").select("id,sigla").eq("empresa_id", C.EMPRESA)).map((x) => [x.sigla, x.id]));
  E.locaisAlmox ||= {};
  for (const [cod, nome] of LOCAIS) {
    if (E.locaisAlmox[cod]) continue;
    const l = C.check(await C.admin.from("warehouse_locations").insert({ empresa_id: C.EMPRESA, codigo: cod, nome, descricao: "Galpão principal", ativo: true }).select().single(), "endereço");
    E.locaisAlmox[cod] = l.id;
  }
  C.gravarEstado({ locaisAlmox: E.locaisAlmox });
  E.materiais ||= {};
  for (const [i, [nome, sig, cat, un, min, ideal, valor, qtd, forn]] of MAT.entries()) {
    if (E.materiais[nome]) continue;
    const loc = { TEC: "A1", ESP: "A2", COL: "A2", TIN: "B1", EPI: "C1", FRM: "D1" }[sig] || "B2";
    const m = C.check(await sb.from("warehouse_materials").insert({ empresa_id: C.EMPRESA, codigo: "", nome, especificacao: nome, categoria: cat, unidade: un, valor_unitario: valor,
      estoque_minimo: min, estoque_ideal: ideal, status: "disponivel", type_id: tipos[sig], location_id: E.locaisAlmox[loc], localizacao: loc, fornecedor: forn }).select().single(), "material " + nome);
    await rpc("register_warehouse_manual_movement", { p_material_id: m.id, p_tipo: "entrada", p_quantidade: qtd,
      p_payload: { unidade: un, documento: "NF " + (41200 + i * 37), observacao: "Estoque inicial (implantação)", valor_unitario: valor, fornecedor: forn, origem: "entrada" } });
    E.materiais[nome] = { id: m.id, codigo: m.codigo }; C.gravarEstado({ materiais: E.materiais });
    console.log("ok - material " + (m.codigo || "") + " " + nome + " (" + qtd + " " + un + ")");
  }
  /* EPIs ligados aos materiais */
  if (!E.episOk) {
    for (const [nome, troca] of [["Luva de proteção nitrílica (par)", 30], ["Bota de segurança nº 41", 365], ["Óculos de proteção incolor", 180]])
      C.check(await C.admin.from("rh_epis").insert({ empresa_id: C.EMPRESA, nome: nome.replace(" (par)", ""), ca: String(31000 + troca), ca_validade: "2028-06-30", troca_dias: troca, ativo: true, material_id: E.materiais[nome].id }), "EPI");
    E.episOk = true; C.gravarEstado({ episOk: true }); console.log("ok - EPIs");
  }
  /* compra automática ao chegar no mínimo */
  await rpc("almox_compra_config_salvar", { p_empresa: C.EMPRESA, p_automatica: true, p_edita_financeiro: false });
  /* personalizações */
  if (!E.personalizacoes) {
    const itens = C.check(await sb.from("itens").select("id,descricao_total,categoria,tipo").eq("empresa_id", C.EMPRESA).in("tipo", ["Item", "Kit"]).in("id", E.escolhidos));
    const achar = (re, cat) => itens.find((x) => re.test(x.descricao_total) && (!cat || x.categoria === cat));
    const M = (n) => E.materiais[n].id;
    const PZ = [
      ["Forração", /Poltrona/i, "Estofados", [["Tecido linho off white", 2.5], ["Espuma D33 5 cm (placa)", 1], ["Cola de contato 2,8 kg", 0.2], ["Grampo 80/08 (caixa)", 0.1]], [["Desmontar e cortar o tecido", "forracao", 1, 1.5], ["Costurar e forrar", "forracao", 2, 2.5]], "Forração nova em linho off white.", 7],
      ["Forração", /Sofá/i, "Estofados", [["Tecido suede caqui", 6], ["Espuma D33 5 cm (placa)", 3], ["Cola de contato 2,8 kg", 0.4], ["Grampo 80/08 (caixa)", 0.3]], [["Cortar tecido e espuma", "forracao", 1, 3], ["Costurar capas", "forracao", 2, 4], ["Montar e conferir", "forracao", 3, 1]], "Sofá forrado em suede caqui.", 10],
      ["Forração", /Banqueta|Banco/i, null, [["Tecido veludo verde musgo", 1], ["Espuma D33 5 cm (placa)", 0.5], ["Grampo 80/08 (caixa)", 0.05]], [["Forrar assento", "forracao", 1, 0.8]], "Assento em veludo verde musgo.", 5],
      ["Pintura", /Aparador/i, "Aparadores", [["Primer para madeira 3,6 L", 0.5], ["Esmalte sintético branco neve 3,6 L", 1], ["Lixa d'água grão 220", 6]], [["Lixar e aplicar primer", "pintura", 1, 1.5], ["Pintar (2 demãos)", "pintura", 2, 2]], "Aparador pintado em branco neve.", 7],
      ["Pintura", /Mesa/i, "Mesas Auxiliares", [["Verniz marítimo 3,6 L", 0.5], ["Lixa d'água grão 220", 4]], [["Lixar", "pintura", 1, 0.8], ["Envernizar", "pintura", 2, 1]], "Mesa com verniz renovado.", 5],
      ["Pintura", /Cadeira/i, "Cadeiras", [["Esmalte sintético branco neve 3,6 L", 0.3], ["Lixa d'água grão 220", 3]], [["Lixar e pintar", "pintura", 1, 0.6]], "Cadeira pintada em branco neve.", 5],
    ];
    E.personalizacoes = {};
    for (const [tipo, re, cat, mats, etapas, desc, dias] of PZ) {
      const it = achar(re, cat); if (!it) { console.log("sem item para " + tipo + " " + re); continue; }
      const horas = etapas.reduce((s, e) => s + e[3], 0);
      const custoMat = mats.reduce((s, [n, q]) => s + q * MAT.find((x) => x[0] === n)[6], 0);
      const custo = Math.round((custoMat + horas * 45) * 100) / 100, preco = Math.round(custo * 1.35 * 100) / 100;
      const p = C.check(await sb.from("personalizacoes").insert({ empresa_id: C.EMPRESA, tipo, alvo: "ITEM", vinculo_id: it.id, vinculo_nome: it.descricao_total,
        producao_etapas: etapas.map(([nome, setor, grupo, h]) => ({ nome, setor, grupo, horas: h })), observacoes: "Conferir a cor com a amostra antes de começar.", descricao_cliente: desc,
        dias_antecedencia: dias, tempo: horas, custo_hora: 45, complexidade: 1, margem: 35, preco_manual_ativo: false, preco_manual: 0, custo_total: custo, preco_sugerido: preco, status: "ATIVO" }).select().single(), "personalização");
      C.check(await sb.from("personalizacoes_insumos").insert(mats.map(([n, q]) => ({ empresa_id: C.EMPRESA, personalizacao_id: p.id, almox_produto_id: M(n), material_nome: n, unidade: MAT.find((x) => x[0] === n)[3], quantidade: q }))), "insumos");
      E.personalizacoes[it.id] = { id: p.id, tipo, item: it.descricao_total, preco };
      console.log("ok - personalização " + tipo + " · " + it.descricao_total.replace(/ \(L\).*/, "") + " · R$ " + preco);
    }
    C.gravarEstado({ personalizacoes: E.personalizacoes });
  }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
