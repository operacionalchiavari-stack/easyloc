// Gestão › Integrações › WhatsApp: abas Conexão / Mensagens automáticas / Fila / Histórico com banco simulado (nov/2026).
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), assert = require("assert");
const raiz = path.resolve(__dirname, ".."), BASE = "http://localhost:5598/";
const DIR = "Modulos/Configuracoes/Integracoes/WhatsApp/";
const FOTO = process.env.FOTO, FD = process.env.FOTODIR;

const host = `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="/styles/global.css"><link rel="stylesheet" href="/${DIR}whatsapp.css"></head>
<body><main id="main-content"></main>
<script>
(async () => {
  document.getElementById("main-content").innerHTML = await (await fetch("/${DIR}whatsapp.html")).text();
  const s = document.createElement("script"); s.src = "/${DIR}whatsapp.js";
  s.onload = () => window.__moduleInit(); document.body.appendChild(s);
})();
</script></body></html>`;

const mock = () => {
  window.__CONTEXT = { empresa_id: "e1" };
  window.alerta = (m) => { (window.__alertas = window.__alertas || []).push(m); };
  window.__rpcs = [];
  const catalogo = [
    { tipo: "orcamento_enviado", grupo: "cliente", rotulo: "Orçamento ou pré-reserva pronto", quando: "Quando…", texto: "Olá, {cliente}! Pedido *{pedido}*: {link}" },
    { tipo: "pagamento_lembrete", grupo: "cliente", rotulo: "Lembrete de pagamento", quando: "Dias antes…", dias: "3,0", hora: "09:00", texto: "Olá, {cliente}! Vence {vencimento}: {link}" },
    { tipo: "resumo_dia", grupo: "equipe", rotulo: "Resumo do dia", quando: "Todo dia…", hora: "07:00", destinatarios: true, texto: "Bom dia! {resumo}" },
    { tipo: "vaga_free", grupo: "prestador", rotulo: "Vaga nova para freelancer", quando: "Quando…", texto: "Olá, {nome}! Vaga {etapa}" },
  ];
  const painel = {
    config: { ativo: false, hora_inicio: "08:00:00", hora_fim: "20:00:00", dias: [1, 2, 3, 4, 5, 6], limite_dia: 300, site_url: "https://easyloc-zeta.vercel.app/", mensagens: {}, destinatarios: {} },
    catalogo,
    pessoas: [{ id: "f1", nome: "Ana Souza", setor: "Logística", tem_fone: true }, { id: "f2", nome: "Bruno Lima", setor: "Montagem", tem_fone: false }],
    fila: { aguardando: 1, hoje: 4, falhas: 1 },
    proximas: [{ id: "q1", tipo: "orcamento_enviado", telefone: "5524999998888", texto: "Olá, Kelly! Pedido *3*", enviar_apos: new Date().toISOString(), tentativas: 5, erro: "WhatsApp nao conectado" }],
    optout: [{ telefone: "5524988887777", criado_em: new Date().toISOString() }],
  };
  window.supabaseClient = {
    auth: { getSession: async () => ({ data: { session: { access_token: "t", user: { id: "u1" } } } }) },
    from() { const q = { select: () => q, eq: () => q, then: (ok) => Promise.resolve({ data: [{ empresa_id: "e1" }], error: null }).then(ok) }; return q; },
    functions: { invoke: async (n, o) => ({ data: { ok: true, integration: { status: "desconectado", mensagens_enviadas: 3 }, history: [{ created_at: new Date().toISOString(), numero: "5524999998888", origem: "automatico:pagamento_lembrete", status: "enviado", mensagem: "Olá" }] }, error: null }) },
    channel() { const c = { on: () => c, subscribe: () => c }; return c; }, removeChannel() {},
    async rpc(nome, args) { window.__rpcs.push({ nome, args: JSON.parse(JSON.stringify(args || {})) }); if (nome === "wpp_painel") return { data: JSON.parse(JSON.stringify(painel)), error: null }; return { data: null, error: null }; },
  };
};

(async () => {
  const browser = await chromium.launch({ channel: "msedge" });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const erros = []; page.on("pageerror", (e) => erros.push(e.message));
  await page.addInitScript(mock);
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (!u.href.startsWith(BASE)) return r.abort();
    if (u.pathname === "/__host.html") return r.fulfill({ contentType: "text/html", body: host });
    const f = path.join(raiz, decodeURIComponent(u.pathname));
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({ body: fs.readFileSync(f), contentType: { ".html": "text/html", ".css": "text/css" }[path.extname(f)] || "text/javascript" });
  });
  await page.goto(BASE + "__host.html");
  await page.waitForSelector("[data-zapi-aba]");
  assert.equal(await page.locator("[data-zapi-aba]").count(), 4);
  assert.ok(await page.isVisible("#zapiQrBox"), "aba Conexão aberta");
  assert.match(await page.textContent(".zapi-passos"), /chip só para o sistema/);
  if (FD) await page.screenshot({ path: FD + "/w1.png", fullPage: true });
  console.log("ok 1 - abas e passos da conexão");

  await page.click('[data-zapi-aba="mensagens"]');
  await page.waitForSelector(".zapi-msg");
  assert.equal(await page.locator(".zapi-msg").count(), 4);
  assert.match(await page.textContent(".zapi-auto-geral"), /Envio automático desligado/);
  assert.match(await page.textContent(".zapi-auto-geral"), /ainda não está conectado/);
  assert.equal(await page.isDisabled("#zapiAutoSalvar"), true);
  await page.click(".zapi-geral-topo .zapi-switch");
  assert.match(await page.textContent(".zapi-auto-geral"), /Envio automático ligado/);
  await page.click('.zapi-msg[data-tipo="pagamento_lembrete"] .zapi-switch');
  await page.fill('.zapi-msg[data-tipo="pagamento_lembrete"] [data-campo="dias"]', "5,1,0");
  await page.click('.zapi-msg[data-tipo="pagamento_lembrete"] [data-texto-toggle]');
  await page.fill('.zapi-msg[data-tipo="pagamento_lembrete"] [data-campo="texto"]', "Oi {cliente}, lembrete!");
  assert.match(await page.textContent('.zapi-msg[data-tipo="pagamento_lembrete"] [data-previa]'), /Oi Kelly, lembrete!/, "prévia troca a variável pelo exemplo");
  await page.click('.zapi-msg[data-tipo="pagamento_lembrete"] .zapi-var');
  assert.match(await page.inputValue('.zapi-msg[data-tipo="pagamento_lembrete"] [data-campo="texto"]'), /{/, "botão insere a variável");
  await page.fill('.zapi-msg[data-tipo="pagamento_lembrete"] [data-campo="texto"]', "Oi {cliente}, *lembrete*!");
  assert.equal(await page.textContent('.zapi-msg[data-tipo="pagamento_lembrete"] [data-previa] b'), "lembrete", "negrito na prévia");
  if (FD) await page.screenshot({ path: FD + "/w5.png", fullPage: true });
  await page.fill('.zapi-msg[data-tipo="pagamento_lembrete"] [data-campo="texto"]', "Oi {cliente}, lembrete!");
  await page.click('.zapi-msg[data-tipo="resumo_dia"] .zapi-switch');
  assert.match(await page.textContent('.zapi-msg[data-tipo="resumo_dia"]'), /Escolha pelo menos uma pessoa/);
  await page.click('.zapi-msg[data-tipo="resumo_dia"] .zapi-chip:has-text("Ana Souza")');
  await page.click('[data-grupo-todas="prestador"]');
  await page.click('.zapi-chip:has([data-dia="7"])');
  if (FOTO || FD) await page.screenshot({ path: FOTO || FD + "/w2.png", fullPage: true });
  await page.click("#zapiAutoSalvar");
  await page.waitForFunction(() => window.__rpcs.some((r) => r.nome === "wpp_config_salvar"));
  const cfg = await page.evaluate(() => window.__rpcs.find((r) => r.nome === "wpp_config_salvar").args.p_config);
  assert.equal(cfg.ativo, true);
  assert.equal(cfg.mensagens.pagamento_lembrete.ativo, true);
  assert.equal(cfg.mensagens.pagamento_lembrete.dias, "5,1,0");
  assert.equal(cfg.mensagens.pagamento_lembrete.texto, "Oi {cliente}, lembrete!");
  assert.deepEqual(cfg.destinatarios.resumo_dia, ["f1"]);
  assert.equal(cfg.mensagens.vaga_free.ativo, true);
  assert.deepEqual([...cfg.dias].sort(), [1, 2, 3, 4, 5, 6, 7]);
  console.log("ok 2 - liga o envio, escolhe mensagens, dias, texto, quem recebe e salva");

  await page.click('[data-zapi-aba="fila"]');
  await page.waitForSelector(".zapi-fila-nums");
  if (FD) await page.screenshot({ path: FD + "/w3.png", fullPage: true });
  assert.match(await page.textContent("#zapiFila"), /Não conseguiram sair\s*1/);
  assert.equal(await page.textContent("#zapiAbaFila"), "1");
  await page.click('[data-fila="reenviar"]');
  await page.waitForFunction(() => window.__rpcs.some((r) => r.nome === "wpp_fila_acao" && r.args.p_acao === "reenviar" && r.args.p_id === "q1"));
  await page.click("[data-optout-remover]");
  await page.waitForFunction(() => window.__rpcs.some((r) => r.nome === "wpp_fila_acao" && r.args.p_acao === "optout_remover"));
  console.log("ok 3 - fila: falhas, tentar de novo e lista de quem não recebe");

  await page.click('[data-zapi-aba="historico"]');
  assert.match(await page.textContent("#zapiHistoryBody"), /Automática · Lembrete de pagamento/);
  if (FD) await page.screenshot({ path: FD + "/w4.png", fullPage: true });
  console.log("ok 4 - histórico mostra a origem automática");
  assert.deepEqual(erros, []);
  await browser.close();
  console.log("todos os testes passaram");
})().catch((e) => { console.error(e); process.exit(1); });
