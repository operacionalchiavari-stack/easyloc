// Etapa 14: Recursos Humanos — fichas, exames, treinamentos, benefícios, férias, admissão/desligamento, ocorrências,
// ideias premiadas (cada uma pelo login do autor; a RH avalia), comunicados e agenda.
const C = require("./comum.cjs");
const S = process.env.DEMO_SENHA, D = C.dia;
(async () => {
  const E = C.lerEstado(); E.rh ||= {};
  const eq = E.equipe, f = (n) => eq[n].id, nomes = Object.keys(eq), emp = { empresa_id: C.EMPRESA };
  const simone = (await C.sessaoDe(eq["Simone Araújo"].email, S)).client, g = (await C.sessaoDe(E.gestora.email, S)).client;
  const passo = async (k, fn) => { if (E.rh[k]) return; try { const n = await fn(); E.rh[k] = true; C.gravarEstado({ rh: { [k]: true } }); console.log("ok - " + k + (n ? " (" + n + ")" : "")); } catch (e) { console.log("PAROU " + k + ": " + e.message); } };
  const ins = async (t, linhas) => C.check(await C.admin.from(t).insert(linhas.map((x) => ({ ...emp, ...x }))).select("*"), t);
  const foto = async (c, r, a) => { const { data, error } = await c.rpc(r, a); if (error) throw Error(r + ": " + error.message); return data; };
  await passo("fichas", async () => { for (const [i, n] of nomes.entries()) await foto(g, "rh_ficha_salvar", { p_empresa: C.EMPRESA, p_funcionario: f(n), p_dados: { tipo_contrato: "clt", matricula: String(101 + i), emergencia_nome: ["Mãe", "Esposa", "Irmão", "Marido"][i % 4] + " de " + n.split(" ")[0], emergencia_telefone: "2499" + (7100000 + i * 3331), dependentes: i % 3 } }); return nomes.length; });
  await passo("exames", async () => {
    let cad = C.check(await C.admin.from("rh_exames_cadastro").select("*").eq("empresa_id", C.EMPRESA));
    if (!cad.length) cad = await ins("rh_exames_cadastro", [{ nome: "ASO periódico", tipo: "periodico", validade_meses: 12 }, { nome: "ASO admissional", tipo: "admissional", validade_meses: 12 }, { nome: "Audiometria", tipo: "complementar", validade_meses: 12 }]);
    const per = cad.find((x) => x.tipo === "periodico") || cad[0];
    // dois vencidos, dois vencendo, um sem exame; o resto em dia
    const l = nomes.slice(0, 18).map((n, i) => { const dias = i < 2 ? 385 : i < 4 ? 350 : 40 + i * 14; return { funcionario_id: f(n), exame_cadastro_id: per.id, tipo: "periodico", nome: per.nome, data_realizacao: D(-dias), validade: D(365 - dias), resultado: i === 7 ? "apto_restricao" : "apto", clinica: "Clínica Vida Ocupacional", observacao: i === 7 ? "Evitar carregar peso acima de 20 kg por 60 dias." : null }; });
    await ins("rh_exames", l); return l.length; });
  await passo("treinamentos", async () => {
    let tr = C.check(await C.admin.from("rh_treinamentos").select("*").eq("empresa_id", C.EMPRESA));
    if (!tr.length) tr = await ins("rh_treinamentos", [{ nome: "NR-35 Trabalho em altura", categoria: "Segurança", carga_horaria: 8, validade_meses: 24 }, { nome: "NR-06 Uso de EPI", categoria: "Segurança", carga_horaria: 2, validade_meses: 12 }, { nome: "Integração", categoria: "Integração", carga_horaria: 4 }]);
    const l = []; const t35 = tr.find((x) => /35/.test(x.nome)) || tr[0], t6 = tr.find((x) => /06/.test(x.nome)) || tr[1] || tr[0];
    const turma = await ins("rh_turmas", [{ treinamento_id: t35.id, data: D(-200), instrutor: "Carlos Menezes (SegTrab)", local: "Galpão", carga_horaria: 8 }, { treinamento_id: t6.id, data: D(-340), instrutor: "Simone Araújo", local: "Galpão", carga_horaria: 2 }]);
    for (const n of nomes.filter((x) => ["Montagem", "Logística", "Triagem"].includes(eq[x].setor))) { l.push({ funcionario_id: f(n), categoria: "Treinamento", nome: t35.nome, emissao: D(-200), validade: D(530), treinamento_id: t35.id, turma_id: turma[0].id }); l.push({ funcionario_id: f(n), categoria: "Treinamento", nome: t6.nome, emissao: D(-340), validade: D(25), treinamento_id: t6.id, turma_id: turma[1].id }); }
    nomes.forEach((n, i) => l.push({ funcionario_id: f(n), categoria: "Contrato", nome: "Contrato de trabalho", emissao: D(-900 + i * 30) }));
    l.push({ funcionario_id: f("Thiago Moura"), categoria: "CNH", nome: "CNH categoria D", emissao: D(-1500), validade: D(18) }, { funcionario_id: f("Wesley Prado"), categoria: "CNH", nome: "CNH categoria C", emissao: D(-1850), validade: D(-6) });
    await ins("rh_documentos", l.map((x) => ({ validade: null, treinamento_id: null, turma_id: null, ...x }))); return l.length; });
  await passo("beneficios", async () => {
    const b = await ins("rh_beneficios", [
      { nome: "Vale-transporte", descricao: "Cartão Riocard", meses_carencia: 0, valor: 290, adesao: "quem_aderir", cobranca: "dividido" }, { nome: "Vale-refeição", descricao: "R$ 28 por dia trabalhado", meses_carencia: 0, valor: 616, adesao: "todos", cobranca: "empresa" },
      { nome: "Plano de saúde Unimed", descricao: "Enfermaria regional", meses_carencia: 3, valor: 340, valor_dependente: 290, adesao: "quem_aderir", cobranca: "dividido" }, { nome: "Seguro de vida", descricao: "Cobertura de 24 salários", meses_carencia: 0, valor: 18, adesao: "todos", cobranca: "empresa" }].map((x) => ({ valor_dependente: null, ...x })));
    const ad = nomes.flatMap((n, i) => [...(i % 4 ? [{ funcionario_id: f(n), beneficio_id: b[0].id, desde: D(-700 + i * 20), dependentes: 0 }] : []), ...(i % 2 ? [{ funcionario_id: f(n), beneficio_id: b[2].id, desde: D(-500 + i * 12), dependentes: i % 3 }] : [])]);
    await ins("rh_beneficio_adesoes", ad); return ad.length + " adesões"; });
  await passo("ferias", async () => {
    const fer = (n, per, ini, dias, abono, status) => ({ funcionario_id: f(n), periodo_inicio: D(per), inicio: D(ini), fim: D(ini + dias - 1), dias, abono_dias: abono, status, aprovado_por: status === "aprovada" ? E.gestora.id : null, aprovado_em: status === "aprovada" ? new Date().toISOString() : null });
    const l = [fer("Ana Martins", -700, -120, 30, 0, "aprovada"), fer("Lucas Santos", -650, -75, 20, 10, "aprovada"), fer("Juliana Reis", -600, -8, 15, 0, "aprovada"), fer("André Pacheco", -500, 24, 30, 0, "aprovada"), fer("Rafael Nogueira", -480, 45, 20, 10, "programada"), fer("Gustavo Costa", -450, 60, 15, 0, "programada"), fer("Patrícia Gomes", -420, 95, 30, 0, "programada")];
    await ins("rh_ferias", l); return l.length; });
  await passo("checklists", async () => {
    const op = C.check(await C.admin.from("rh_cadastro_opcoes").select("nome,tipo,ordem").eq("empresa_id", C.EMPRESA).like("tipo", "check_%").order("ordem"));
    const it = (t, n) => op.filter((x) => x.tipo === t).map((x, i) => ({ nome: x.nome, feito: i < n, ...(i < n ? { em: D(-3), por: "Simone Araújo" } : {}) }));
    const ex = C.check(await C.admin.from("rh_checklists").select("itens").limit(1)); if (ex[0]) console.log("  formato:", JSON.stringify(ex[0].itens).slice(0, 200));
    await ins("rh_checklists", [{ funcionario_id: f("Vanessa Lima"), tipo: "admissao", itens: it("check_admissao", 6), concluido_em: null }, { funcionario_id: f("Wesley Prado"), tipo: "admissao", itens: it("check_admissao", 99), concluido_em: new Date(Date.now() - 60 * 864e5).toISOString() }]); });
  await passo("ocorrencias", async () => {
    const T = [["Atraso", "Chegou 25 minutos atrasado; avisou pelo WhatsApp."], ["Falta justificada", "Consulta médica com atestado."], ["Elogio", "Elogiado pela decoradora pela montagem rápida e cuidadosa."], ["Falta sem justificativa", "Não compareceu e não avisou."], ["Advertência verbal", "Carregou móvel sem luva de proteção."], ["Elogio", "Ficou até mais tarde para ajudar na carga do caminhão."], ["Atestado", "Atestado de 2 dias por gripe."], ["Atraso", "Pneu furado no caminho; chegou 40 minutos depois."]];
    const cols = C.check(await C.admin.from("controle_rh_ocorrencias").select("tipo").eq("empresa_id", C.CHIAVARI).limit(50)); const tipos = [...new Set(cols.map((x) => x.tipo))]; if (tipos.length) console.log("  tipos usados:", tipos.join(", "));
    const l = []; for (let i = 0; i < 26; i++) { const n = nomes[(i * 7 + 3) % nomes.length], [t, o] = T[i % T.length]; l.push({ data_ocorrencia: D(-3 - i * 7), hora_ocorrencia: ["07:25", "08:10", "14:30", "17:45"][i % 4], funcionario_id: f(n), funcionario_nome: n, setor: eq[n].setor, tipo: t, observacao: o, responsavel: "Simone Araújo", registrado_por: f("Simone Araújo") }); }
    await ins("controle_rh_ocorrencias", l); return l.length; });
  const IDEIAS = [
    ["Camila Rocha", "Etiquetas coloridas por evento na triagem", "Triagem", "Quando há dois eventos no mesmo dia, as peças se misturam no corredor de saída.", "Usar uma cor de etiqueta para cada evento do dia; o carregamento só pega a cor do caminhão dele.", "Menos troca de peças e cerca de 30 minutos a menos por carregamento.", "premiada", "Ideia simples e que já funcionou no primeiro fim de semana.", "R$ 300 no vale-presente e um dia de folga"],
    ["Wesley Prado", "Cintas com catraca no lugar de corda", "Logística", "A corda solta no caminho e os tampos chegam riscados.", "Comprar 12 cintas com catraca e deixar 3 em cada caminhão.", "Menos mesas na pintura depois dos eventos; a economia paga as cintas em um mês.", "premiada", "Aprovada: reduziu os riscos nas mesas já em novembro.", "R$ 200 no vale-presente"],
    ["Ana Martins", "Reaproveitar retalhos para almofadas", "Costura", "Jogamos fora retalhos bons de linho e veludo toda semana.", "Separar os retalhos acima de 50 cm e fazer capas de almofada decorativa.", "Cerca de 20 capas novas por mês sem comprar tecido.", "em_analise", "Vamos calcular o tempo de costura antes de decidir.", null],
    ["Diego Ramos", "Foto do salão vazio antes da montagem", "Montagem", "Às vezes cobram da gente riscos no piso que já existiam.", "Tirar 4 fotos do salão vazio assim que chegar e guardar no aplicativo.", "Evita discussão e cobrança indevida do espaço.", "recebida", null, null],
    ["Juliana Reis", "Carrinho para cadeiras empilhadas", "Triagem", "Levamos as cadeiras no braço, de quatro em quatro, até a doca.", "Carrinho estreito para 12 cadeiras empilhadas.", "Separação de um casamento de 150 cadeiras em metade do tempo.", "recebida", null, null],
    ["Lucas Santos", "Trocar todas as luzes por sensores", "Marcenaria", "As luzes do fundo ficam acesas o dia inteiro.", "Instalar sensores de presença em todo o galpão.", "Economia na conta de energia.", "nao_priorizada", "O orçamento ficou alto para a economia prevista; podemos rever no próximo ano.", null]];
  for (const [n, titulo, area, problema, proposta, beneficio, st, ret, premio] of IDEIAS) await passo("ideia:" + titulo, async () => {
    const c = (await C.sessaoDe(eq[n].email, S)).client;
    await foto(c, "ideias_premiadas_enviar", { p_empresa: C.EMPRESA, p_dados: { titulo, area, problema, proposta, beneficio } });
    if (st === "recebida") return; const r = C.check(await C.admin.from("ideias_premiadas").select("id,updated_at").eq("empresa_id", C.EMPRESA).eq("titulo", titulo).single());
    await foto(g, "ideias_premiadas_avaliar", { p_empresa: C.EMPRESA, p_id: r.id, p_status: st, p_retorno: ret, p_premio: premio, p_updated_at: r.updated_at }); });
  await passo("avisos", async () => { const a = (i, titulo, texto, x = {}) => ({ id: "AVI_DEMO" + i, titulo, texto, prioridade: "INFO", fixado: false, valido_ate: D(20), autor: "Simone Araújo", autor_id: f("Simone Araújo"), cor: "neutro", ...x });
    await ins("portal_avisos", [a(1, "Recesso de fim de ano", "O escritório fecha nos dias 24, 25 e 31/12 e 1º/01. A escala da operação para os eventos está no cronograma.", { prioridade: "IMPORTANTE", fixado: true, cor: "areia" }), a(2, "Confraternização da equipe", "Dia 22/12, às 18h, no galpão. Confirme com a Simone até sexta.", { cor: "verde" }), a(3, "Uniforme novo", "As camisetas novas chegaram. Retire a sua no almoxarifado com o André.", { cor: "azul" }), a(4, "13º salário", "A segunda parcela cai na conta até o dia 20/12.", { cor: "lavanda" })]); return 4; });
  await passo("agenda", async () => { await ins("operacao_agenda", [[1, "09:00", "Comercial", "Visita", "Visita técnica com a Mariana Albuquerque no Solar das Palmeiras", "Larissa Mendes"], [3, "14:00", "Logística", "Manutenção", "Revisão do caminhão M1 na oficina", "Marcelo Braga"], [4, "18:00", "Recursos Humanos", "Evento interno", "Confraternização da equipe no galpão", "Simone Araújo"], [0, "16:30", "Compras", "Recebimento", "Chegada do feltro e do plástico bolha (Ferragens Base Sul)", "Vanessa Lima"]].map(([d, hora, setor, tipo, descricao, por]) => ({ data: D(d), hora, setor, tipo, descricao, enviado_por: por }))); return 4; });
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
