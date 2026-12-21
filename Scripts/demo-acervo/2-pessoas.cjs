// Etapa 2: dados da empresa, setores e cargos, a gestora que opera a carga (administradora) e a equipe com login,
// pelo Cadastro de Funcionários (Edge Function funcionarios-admin), com foto, PIN e permissões por função.
// A senha de todos vem de DEMO_SENHA (nunca escrita no repositório).
const C = require("./comum.cjs");
const { chromium } = require("playwright");
const SENHA = process.env.DEMO_SENHA; if (!SENHA || SENHA.length < 8) throw Error("Defina DEMO_SENHA (8+ caracteres)");
const DOM = "acervodemo.com.br";

const SETORES = [["Forração", true, "estofados", "Troca de capas, estofamento e tecidos"], ["Marcenaria", true, "estrutura", "Madeira: pés soltos, tampos, riscos, colagem"],
  ["Limpeza de Estofados", true, "estofados", "Manchas e higienização de estofados"], ["Triagem", false, null, ""], ["Logística", false, null, ""], ["Financeiro", false, null, ""],
  ["Recursos Humanos", false, null, ""], ["Compras", false, null, ""]];
const CARGOS = ["Gerente geral", "Consultora comercial", "Analista financeira", "Analista de RH", "Supervisor de logística", "Montador líder", "Montador",
  "Líder de carregamento", "Auxiliar de carregamento", "Líder de triagem", "Auxiliar de triagem", "Almoxarife", "Costureira", "Marceneiro", "Pintor", "Comprador"];

const comum = ["geral.solicitacoes.visualizar", "geral.solicitacoes.criar", "geral.manutencao.visualizar", "geral.manutencao.criar", "gestao.fluxo.visualizar", "logistica.cronograma.visualizar"];
const P = {
  comercial: ["comercial.clientes.visualizar", "comercial.clientes.criar", "comercial.clientes.editar", "comercial.locais.visualizar", "comercial.locais.criar", "comercial.locais.editar",
    "comercial.pedidos.visualizar", "comercial.pedidos.criar", "comercial.pedidos.editar", "comercial.pedidos.cancelar", "comercial.pedidos.aprovar", "comercial.pedidos.valores",
    "comercial.renderizacoes.visualizar", "comercial.sublocacoes.visualizar", "comercial.contas_receber.visualizar", "comercial.cancelamentos.visualizar", "comercial.contratos.visualizar",
    "comercial.contratos.criar", "comercial.contratos.editar", "comercial.posvenda.visualizar", "comercial.brindes.visualizar", "comercial.brindes.selecionar", "comercial.disponibilidade.visualizar",
    "comercial.catalogo.visualizar", "comercial.creditos.visualizar", "estoque.itens.visualizar", "estoque.tabelas_preco.visualizar", "gestao.historico.visualizar", "gestao.produtividade.visualizar", "geral.complexidade.visualizar"],
  financeiro: ["financeiro.fluxo.visualizar", "financeiro.fluxo.criar", "financeiro.fluxo.editar", "financeiro.dados_bancarios.ver", "financeiro.contas_receber.visualizar", "financeiro.contas_receber.editar",
    "financeiro.contas_pagar.visualizar", "financeiro.contas_pagar.editar", "comercial.pedidos.visualizar", "comercial.pedidos.valores", "comercial.contas_receber.visualizar", "comercial.clientes.visualizar",
    "comercial.creditos.visualizar", "comercial.creditos.editar", "estoque.compras.visualizar", "estoque.fornecedores.visualizar"],
  rh: ["rh.colaboradores.visualizar", "rh.colaboradores.criar", "rh.colaboradores.editar", "rh.dados_sensiveis.ver", "rh.funcionarios.visualizar", "rh.funcionarios.criar", "rh.funcionarios.editar",
    "rh.ocorrencias.visualizar", "rh.ocorrencias.criar", "rh.ideias.visualizar", "rh.ideias.avaliar", "gestao.central_metas.visualizar"],
  logistica: ["logistica.planejamento.visualizar", "logistica.planejamento.editar", "logistica.separacao.visualizar", "logistica.separacao.executar", "logistica.separacao.finalizar",
    "logistica.expedicao.visualizar", "logistica.expedicao.distribuir", "logistica.expedicao.carregamento", "logistica.uber.supervisor", "logistica.cronograma.editar", "logistica.cronograma.montagem",
    "logistica.cronograma.internas", "logistica.cronograma.expedicao", "logistica.cronograma.agenda", "comercial.pedidos.visualizar", "comercial.disponibilidade.visualizar", "geral.ocorrencias.visualizar",
    "geral.complexidade.visualizar", "estoque.itens.visualizar", "comercial.locais.visualizar"],
  montagem: ["logistica.cronograma.montagem"],
  triagem: ["logistica.separacao.visualizar", "logistica.separacao.executar", "logistica.separacao.finalizar", "estoque.itens.visualizar"],
  carregamento: ["logistica.expedicao.visualizar", "logistica.expedicao.carregamento", "logistica.separacao.visualizar", "logistica.cronograma.expedicao"],
  almox: ["estoque.almoxarifado.visualizar", "estoque.almoxarifado.movimentar", "estoque.almoxarifado.aprovar", "estoque.insumos.visualizar", "estoque.insumos.criar", "estoque.insumos.editar",
    "estoque.compras.visualizar", "estoque.compras.receber", "producao.ordens.visualizar", "estoque.itens.visualizar"],
  producao: ["producao.ordens.visualizar", "producao.ordens.executar", "estoque.almoxarifado.visualizar"],
  compras: ["estoque.compras.visualizar", "estoque.compras.criar", "estoque.compras.editar", "estoque.compras.receber", "estoque.fornecedores.visualizar", "estoque.fornecedores.editar",
    "estoque.almoxarifado.visualizar", "financeiro.contas_pagar.visualizar"],
};
// nome, login, setor, cargo, nível, permissões, equipe operacional, líder, salário
const EQUIPE = [
  ["Larissa Mendes", "larissa", "Comercial", "Consultora comercial", "Gestor", "comercial", "", false, 4200],
  ["Rafael Nogueira", "rafael", "Comercial", "Consultora comercial", "Operador", "comercial", "", false, 3600],
  ["Patrícia Gomes", "patricia", "Financeiro", "Analista financeira", "Financeiro", "financeiro", "", false, 4500],
  ["Simone Araújo", "simone", "Recursos Humanos", "Analista de RH", "Recursos Humanos", "rh", "", false, 4100],
  ["Marcelo Braga", "marcelo", "Logística", "Supervisor de logística", "Gestor", "logistica", "", true, 5200],
  ["Rodrigo Teixeira", "rodrigo", "Montagem", "Montador líder", "Líder de setor", "montagem", "montagem", true, 3300],
  ["Felipe Andrade", "felipe", "Montagem", "Montador", "Operador", "montagem", "montagem", false, 2600],
  ["Diego Ramos", "diego", "Montagem", "Montador", "Operador", "montagem", "montagem", false, 2600],
  ["Bruno Lacerda", "bruno", "Montagem", "Montador líder", "Líder de setor", "montagem", "montagem", true, 3200],
  ["Thiago Moura", "thiago", "Logística", "Líder de carregamento", "Líder de setor", "carregamento", "carregamento", true, 3000],
  ["Wesley Prado", "wesley", "Logística", "Auxiliar de carregamento", "Operador", "carregamento", "carregamento", false, 2300],
  ["Camila Rocha", "camila", "Triagem", "Líder de triagem", "Líder de setor", "triagem", "triagem", true, 2900],
  ["Juliana Reis", "juliana", "Triagem", "Auxiliar de triagem", "Operador", "triagem", "triagem", false, 2200],
  ["André Pacheco", "andre", "Almoxarifado", "Almoxarife", "Almoxarifado", "almox", "", false, 2800],
  ["Ana Martins", "ana", "Costura", "Costureira", "Operador", "producao", "producao", false, 2700],
  ["Luciana Prates", "luciana", "Forração", "Costureira", "Operador", "producao", "producao", false, 2700],
  ["Lucas Santos", "lucas", "Marcenaria", "Marceneiro", "Operador", "producao", "producao", false, 2900],
  ["Gustavo Costa", "gustavo", "Acabamento e Pintura", "Pintor", "Operador", "producao", "producao", false, 2800],
  ["Vanessa Lima", "vanessa", "Compras", "Comprador", "Gestor", "compras", "", false, 3900],
];

(async () => {
  const E = C.lerEstado();
  /* empresa */
  C.check(await C.admin.from("empresas").update({ razao_social: "Acervo Demonstração Locações Ltda", cnpj: C.cnpj("acervo-demo"), telefone: "2422420000",
    email: "contato@" + DOM, logradouro: "Estrada União e Indústria", numero: "9800", bairro: "Itaipava", cidade: "Petrópolis", uf: "RJ", cep: "25730-745",
    endereco_google: "Estrada União e Indústria, 9800 - Itaipava, Petrópolis - RJ, 25730-745", inscricao_estadual: "isento" }).eq("id", C.EMPRESA), "empresa");
  /* setores e cargos */
  const op = C.check(await C.admin.from("rh_cadastro_opcoes").select("tipo,nome,ordem").eq("empresa_id", C.EMPRESA));
  const tem = (t, n) => op.some((x) => x.tipo === t && x.nome === n);
  let ordem = Math.max(0, ...op.map((x) => x.ordem || 0));
  const novos = [];
  for (const [nome, os, grupo, desc] of SETORES) if (!tem("setor", nome)) novos.push({ empresa_id: C.EMPRESA, tipo: "setor", nome, os_manutencao: os, grupo_comissao: grupo, descricao: desc || null, ativo: true, ordem: ++ordem });
  for (const nome of CARGOS) if (!tem("cargo", nome)) novos.push({ empresa_id: C.EMPRESA, tipo: "cargo", nome, ativo: true, os_manutencao: false, ordem: ++ordem });
  if (novos.length) C.check(await C.admin.from("rh_cadastro_opcoes").insert(novos), "setores");
  console.log("ok - empresa, setores e cargos");

  const browser = await chromium.launch({ channel: "msedge" });
  try {
    /* gestora que opera a carga (administradora, sem cadastro de funcionário: tem acesso a tudo) */
    if (!E.gestora) {
      const email = "fernanda@" + DOM;
      let u = (await C.admin.auth.admin.createUser({ email, password: SENHA, email_confirm: true, user_metadata: { nome: "Fernanda Duarte" } })).data?.user;
      if (!u) u = (await C.admin.auth.admin.listUsers({ perPage: 1000 })).data.users.find((x) => x.email === email);
      await C.admin.from("usuarios_empresas").upsert({ user_id: u.id, empresa_id: C.EMPRESA, role: "admin" }, { onConflict: "user_id,empresa_id" });
      const ux = await C.admin.from("usuarios").upsert({ id: u.id, nome: "Fernanda Duarte" }); if (ux.error) console.log("  usuarios: " + ux.error.message);
      const foto = await C.fotoFicticia(browser, { seed: "fernanda-duarte" });
      await C.admin.storage.from("avatares").upload(`${C.EMPRESA}/${u.id}.jpg`, foto, { contentType: "image/jpeg", upsert: true });
      E.gestora = { id: u.id, email }; C.gravarEstado({ gestora: E.gestora });
      console.log("ok - gestora Fernanda Duarte (" + email + ")");
    }
    const { client: sb } = await C.sessaoDe(E.gestora.email, SENHA);
    E.equipe ||= {};
    for (const [i, [nome, login, setor, cargo, nivel, perfil, equipe, lider, salario]] of EQUIPE.entries()) {
      if (E.equipe[nome]) continue;
      const foto = await C.fotoFicticia(browser, { seed: "demo-func-" + nome });
      const cpf = C.cpf("demo-func" + nome), pin = String(2100 + i);
      const r = await sb.functions.invoke("funcionarios-admin", { body: { action: "save", empresa_id: C.EMPRESA, photo: "data:image/jpeg;base64," + foto.toString("base64"),
        permissions: [...new Set([...comum, ...P[perfil]])],
        employee: { nome, setor, cargo, acesso_sistema: true, login, email: login + "@" + DOM, senha: SENHA, ativo: true, pin, nivel_acesso: nivel, cpf,
          telefone: "2499" + String(3100000 + i * 7919).slice(0, 7), equipe_operacional: equipe, salario_bruto: salario, data_admissao: C.dia(-1500 + i * 70),
          dados_rh: { rg: String(20000000 + i * 1234567).slice(0, 9), data_nascimento: `19${85 + (i % 14)}-${String(1 + (i * 5) % 12).padStart(2, "0")}-${String(3 + (i * 7) % 25).padStart(2, "0")}`,
            whatsapp: "2499" + String(3100000 + i * 7919).slice(0, 7), endereco: ["Rua Teresa, 300 - Centro, Petrópolis - RJ", "Rua Bingen, 1450 - Bingen, Petrópolis - RJ", "Estrada União e Indústria, 4200 - Corrêas, Petrópolis - RJ", "Rua Dr. Thouzet, 90 - Quitandinha, Petrópolis - RJ"][i % 4], observacoes: "" } } } });
      if (r.error) { let d; try { d = await r.error.context.json(); } catch {} throw Error("funcionário " + nome + ": " + (d?.error || r.error.message)); }
      const id = r.data.id;
      if (lider) C.check(await sb.rpc("rh_definir_lider", { p_empresa_id: C.EMPRESA, p_funcionario: id, p_lider: true }), "líder");
      E.equipe[nome] = { id, login, email: login + "@" + DOM, cpf, pin, setor, perfil }; C.gravarEstado({ equipe: E.equipe });
      console.log("ok - " + nome + " · " + setor + " · login " + login + "@" + DOM + " · PIN " + pin);
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
