// Plano dos pedidos (determinístico): datas, cliente, local, tipo, itens por ambiente, situação e até onde a operação vai.
// Grava em .tmp/demo-acervo.json (planoPedidos). Rodar de novo não muda o plano já gravado (apague planoPedidos para refazer).
const C = require("./comum.cjs");
const fs = require("fs"), crypto = require("crypto");
const HOJE = "2026-12-18";
let semente = 7; const rnd = () => { semente = (semente * 16807) % 2147483647; return (semente - 1) / 2147483646; };
const escolher = (a) => a[Math.floor(rnd() * a.length)];
const entre = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const soma = (d, n) => C.dia(n, d);
const dow = (d) => new Date(d + "T12:00:00").getDay();

(async () => {
  const E = C.lerEstado();
  if (E.planoPedidos && !process.argv.includes("--refazer")) return console.log("plano já existe:", E.planoPedidos.length);
  const itens = JSON.parse(fs.readFileSync(require("path").join(C.raiz, ".tmp", "demo-acervo-itens.json"), "utf8"));
  const est = Object.fromEntries(C.check(await C.admin.from("itens").select("id,estoque_total,tipo").eq("empresa_id", C.EMPRESA)).map((x) => [x.id, Number(x.estoque_total || 0)]));
  const kits = C.check(await C.admin.from("kit_itens").select("kit_id,item_id,quantidade").eq("empresa_id", C.EMPRESA));
  const comp = {}; for (const k of kits) (comp[k.kit_id] ||= []).push([k.item_id, Number(k.quantidade)]);
  const pecas = (id, q) => (comp[id] || [[id, 1]]).map(([c, n]) => [c, n * q]);
  const nome = (i) => i.d.replace(/ \(L\).*/, "");
  const pool = (cat, re, excl) => itens.filter((i) => i.categoria === cat && (!re || re.test(i.d)) && (!excl || !excl.test(i.d)) && Number(i.preco) > 0);
  const P = { cad: pool("Cadeiras"), mesa: pool("Mesas de Convidados e Destaque"), pol: pool("Estofados", /Poltrona|Namoradeira/), sofa: pool("Estofados", /Sofá/),
    aux: pool("Mesas Auxiliares"), bar: pool("Bares"), banq: pool("Banquetas e Bistrôs Altos", null, /Mesa/), bistro: pool("Banquetas e Bistrôs Altos", /Mesa/),
    banco: pool("Bancos"), apar: pool("Aparadores"), est: pool("Armários e Estantes", /Estante|Armário/), obj: pool("Objetos") };
  // reservas por peça física (componente) e janela entrega..coleta
  const reservas = [];
  const usado = (peca, ini, fim) => reservas.filter((r) => r.peca === peca && !(r.fim < ini || r.ini > fim)).reduce((s, r) => s + r.q, 0);
  const cabe = (id, q, ini, fim) => pecas(id, q).every(([p, n]) => usado(p, ini, fim) + n <= (est[p] || 0));
  const reservar = (id, q, ini, fim) => pecas(id, q).forEach(([p, n]) => reservas.push({ peca: p, q: n, ini, fim }));
  const pegar = (lista, q, ini, fim, tent = 8) => { for (let t = 0; t < tent; t++) { const i = escolher(lista); let qq = q; while (qq > 0 && !cabe(i.id, qq, ini, fim)) qq = Math.floor(qq * 0.6); if (qq > 0) return [i, qq]; } return null; };

  const DEC = ["Mariana Albuquerque", "Ateliê Flor de Lis", "Bruna Campos Eventos", "Casa Lume Decoração", "Patrícia Moreira", "Juliana Prado Design", "Studio Ramos Festas",
    "Carolina Vieira", "Renata Lins Decorações", "Aline Duarte Eventos", "Beatriz Nunes", "Carla Lins", "Mariana Albuquerque", "Juliana Prado Design", "Renata Lins Decorações", "Bruna Campos Eventos"];
  const LOC = ["Quinta das Araucárias", "Recanto Serra Verde", "Casa Alvorada Eventos", "Fazenda Vale do Cuiabá", "Pousada Bosque das Hortênsias", "Hotel Mirante da Serra",
    "Espaço Lago Azul", "Solar das Palmeiras", "Casa Joá", "Villa Itaipava"];
  const TIPOS = [["casamento", 6], ["15 anos", 2], ["aniversário", 2], ["corporativo", 2], ["bodas", 1]];
  const tipoRnd = () => { const t = TIPOS.flatMap(([n, p]) => Array(p).fill(n)); return escolher(t); };
  const NOMES = ["Ana", "Beatriz", "Camila", "Daniela", "Eduarda", "Fernanda", "Gabriela", "Helena", "Isabela", "Júlia", "Larissa", "Marina", "Natália", "Olívia", "Paula", "Rafaela", "Sofia", "Tatiana", "Vitória"];
  const NOIVOS = ["André", "Bruno", "Caio", "Diego", "Eduardo", "Felipe", "Gustavo", "Henrique", "Igor", "João", "Leonardo", "Mateus", "Pedro", "Rafael", "Thiago", "Vinícius"];
  const SOBR = ["Albuquerque", "Barros", "Cardoso", "Duarte", "Fontes", "Guimarães", "Lacerda", "Monteiro", "Nogueira", "Prates", "Queiroz", "Rezende", "Siqueira", "Teixeira", "Vidal"];

  // datas dos eventos: sábados de jun/2026 a mar/2027, às vezes 2 no mesmo fim de semana; alguns em sexta ou domingo
  const datas = [];
  for (let d = "2026-06-06"; d <= "2027-03-27"; d = soma(d, 7)) {
    const n = d < "2026-12-01" ? (rnd() < 0.45 ? 2 : 1) : d < "2027-01-10" ? 2 : rnd() < 0.5 ? 2 : 1;
    for (let k = 0; k < n; k++) datas.push(k === 1 && rnd() < 0.5 ? soma(d, rnd() < 0.5 ? -1 : 1) : d);
  }
  // semana atual com a operação em andamento
  for (const d of ["2026-12-18", "2026-12-19", "2026-12-19", "2026-12-20", "2026-12-23", "2026-12-23"]) datas.push(d);
  datas.sort();
  const plano = [];
  for (const [n, ev] of datas.entries()) {
    const tipo = tipoRnd();
    const sab = dow(ev) === 6;
    const entrega = soma(ev, rnd() < 0.7 ? -1 : 0), coleta = soma(ev, sab ? (rnd() < 0.6 ? 2 : 1) : 1);
    const ini = soma(entrega, -1), fim = soma(coleta, 1);
    const amb = [];
    const add = (ambiente, lista, q) => { const r = pegar(lista, q, ini, fim); if (r) { reservar(r[0].id, r[1], ini, fim); amb.push([r[0].id, r[1], ambiente, nome(r[0])]); } };
    const conv = tipo === "corporativo" ? entre(30, 60) : tipo === "aniversário" ? entre(30, 60) : entre(60, 140);
    if (tipo !== "corporativo" || rnd() < 0.6) { add("Mesa dos convidados", P.cad, conv); add("Mesa dos convidados", P.mesa, Math.max(3, Math.round(conv / 10))); }
    add("Lounge", P.pol, entre(2, 4)); if (rnd() < 0.7) add("Lounge", P.sofa, 1); add("Lounge", P.aux, entre(1, 3));
    if (tipo === "casamento" || tipo === "corporativo" || rnd() < 0.4) { add("Bar", P.bar, 1); add("Bar", P.banq, entre(4, 8)); if (tipo === "corporativo") add("Bar", P.bistro, entre(2, 4)); }
    if (tipo === "casamento" && rnd() < 0.7) add("Cerimônia", P.banco, entre(6, 14));
    if (tipo !== "corporativo") add("Mesa do bolo", P.apar, 1);
    if (rnd() < 0.35) add("Mesa do bolo", P.est, 1);
    if (rnd() < 0.3) add("Lounge", P.obj, 1);
    const cli = escolher(DEC), local = escolher(LOC);
    const nm1 = escolher(NOMES) + " " + escolher(SOBR) + " " + escolher(SOBR), nm2 = escolher(NOIVOS) + " " + escolher(SOBR) + " " + escolher(SOBR);
    const finais = tipo === "casamento" ? [[nm1, n * 2 + 1], [nm2, n * 2 + 2]] : tipo === "corporativo" ? [[escolher(["Grupo Serra", "Vale Verde", "Construtora Monte Belo", "Petro Serra", "Laboratório Vita"]) + " " + escolher(["Ltda", "S.A."]), n * 2 + 1, true]] : [[nm1, n * 2 + 1]];
    // situação e até onde vai a operação
    let st = "aprovado", etapa = null, ate = null, cancelar = null;
    if (ev < "2026-12-05") etapa = "fechado";
    else if (ev < "2026-12-10") etapa = rnd() < 0.5 ? "posicao" : "fechado";
    else if (ev < "2026-12-15") etapa = rnd() < 0.5 ? "coletado" : "volta";
    else if (ev === "2026-12-18") etapa = "montado";
    else if (ev === "2026-12-19") etapa = plano.some((p) => p.ev === ev && p.etapa === "carregado") ? "separado" : "carregado";
    else if (ev === "2026-12-20") etapa = "separado";
    else if (ev === "2026-12-23") etapa = plano.some((p) => p.ev === ev && p.etapa === "triagem") ? null : "triagem";
    else if (ev > "2026-12-30") { const r = rnd(); st = r < 0.4 ? "aprovado" : r < 0.68 ? "pre_reserva" : "orcamento"; if (st === "pre_reserva") ate = Math.min(entre(2, 20), Math.max(1, Math.round((new Date(ev) - new Date(HOJE)) / 864e5) - 3)); }
    plano.push({ k: "P" + String(n + 1).padStart(3, "0"), ev, entrega, coleta, tipo, cli, local, finais, itens: amb.map(([i, q, a]) => [i, q, a]), resumo: amb.map(([, q, a, nm]) => `${q}× ${nm} (${a})`), st, etapa, ate, cancelar });
  }
  // cancelamentos: alguns orçamentos/pré-reservas que não fecharam
  const MOTIVOS = ["Fechou com outro fornecedor", "Evento cancelado pelo cliente", "Achou o valor alto", "Mudou a data do evento", "Cliente desistiu da decoração"];
  const passados = plano.filter((p) => p.ev < "2026-12-01");
  for (const [i, p] of [passados[3], passados[11], passados[19], passados[27], passados[35]].filter(Boolean).entries()) { p.st = i % 2 ? "pre_reserva" : "orcamento"; p.etapa = null; p.cancelar = MOTIVOS[i]; p.ate = 5; }
  const futuros = plano.filter((p) => p.ev > "2026-12-30" && p.st !== "aprovado");
  for (const [i, p] of futuros.slice(0, 2).entries()) { p.cancelar = MOTIVOS[(i + 2) % MOTIVOS.length]; }
  E.planoPedidos = plano; C.gravarEstado({ planoPedidos: plano });
  const c = (f) => plano.filter(f).length;
  console.log("pedidos:", plano.length, "| fechados:", c((p) => p.etapa === "fechado"), "| em andamento:", c((p) => p.etapa && p.etapa !== "fechado"), "| reservados futuros sem operação:", c((p) => p.st === "aprovado" && !p.etapa),
    "| pré-reservas:", c((p) => p.st === "pre_reserva" && !p.cancelar), "| orçamentos:", c((p) => p.st === "orcamento" && !p.cancelar), "| cancelados:", c((p) => p.cancelar));
  for (const p of plano.slice(0, 3)) console.log(p.k, p.ev, p.tipo, p.cli, "·", p.local, "\n   " + p.resumo.join("\n   "));
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
