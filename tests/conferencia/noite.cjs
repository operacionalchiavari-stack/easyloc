// Noite de testes (25/12/2026): cria pedidos todos diferentes (cliente, local, tipo de evento, itens, quantidades,
// ambientes, datas, um ou vários dias, parcelas, contrato, modo da triagem, faltas na volta) e leva cada um do Comercial
// ao Pós-venda pelo robô tests/conferencia/fluxo-demo.cjs, na empresa de DEMONSTRAÇÃO (nunca a Chiavari).
// Uso: node tests/conferencia/noite.cjs <de> <ate>     ex.: 1 10   (o número do cenário é a semente: o mesmo número dá o mesmo pedido)
//      PASSOS=1-13 (padrão) · SO_CRIAR=1 só gera os arquivos dos cenários
const fs = require("fs"), path = require("path"), { spawnSync } = require("child_process");
const C = require("../../Scripts/demo-acervo/comum.cjs");
const EMP = C.EMPRESA, DIR = path.join(C.raiz, ".tmp", "noite");
fs.mkdirSync(DIR, { recursive: true });

function aleatorio(semente) { let s = semente * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
const AMBIENTES = ["Cerimônia", "Mesa de convidados", "Lounge", "Bar", "Mesa de bolo", "Mesa da família", "Recepção", "Bistrôs", "Pista de dança"];
const TIPOS = ["Casamento", "15 Anos", "Aniversário", "Corporativo", "Bodas", "Noivado", "Batizado", "Formatura", "Chá de Bebê", "Almoço"];
const HORAS = ["07:00", "08:00", "09:30", "11:00", "13:00", "15:00"];

function gerar(n) {
  const r = aleatorio(n), um = (l) => l[Math.floor(r() * l.length)];
  const clientes = C.sql(`select nome_razao n from clientes_empresas where empresa_id='${EMP}' order by nome_razao`).map((x) => x.n);
  const locais = C.sql(`select nome_razao n from locais_empresas where empresa_id='${EMP}' order by nome_razao`).map((x) => x.n);
  // datas: cada cenário num dia diferente (2 a 90 dias à frente), para a escala não brigar
  const diaEvento = 3 + ((n * 7) % 88), dias = r() < 0.25 ? 1 + Math.floor(r() * 3) : 0;
  const antes = r() < 0.7 ? 1 : 2, depois = r() < 0.7 ? 1 : 2;
  const ini = C.dia(diaEvento - antes), fim = C.dia(diaEvento + dias + depois);
  const livres = C.sql(`select l.item_id id, l.livre, i.tipo, coalesce(i.descricao_total,i.produto) nome, i.locar_somente_kit sk
    from operacao_livre_calc('${EMP}','${ini}','${fim}',null) l join itens i on i.id=l.item_id
    where i.ativo and i.tipo in ('Item','Kit') and l.livre>=2 and coalesce(i.valor_locacao,0)>0 and not coalesce(i.locar_somente_kit,false) order by i.id`);
  const qtd = 2 + Math.floor(r() * 4), usados = new Set(), itens = [];
  const nAmb = 1 + Math.floor(r() * 3), ambs = [...AMBIENTES].sort(() => r() - 0.5).slice(0, nAmb);
  for (let k = 0; k < qtd && livres.length; k++) {
    let it, t = 0; do { it = um(livres); t++; } while (usados.has(it.id) && t < 30);
    if (usados.has(it.id)) continue; usados.add(it.id);
    const max = Math.max(1, Math.min(Number(it.livre), it.tipo === "Kit" ? 12 : 60));
    itens.push({ id: it.id, tipo: it.tipo, nome: String(it.nome).split("(L)")[0].replace(/\s+/g, " ").trim(), qtd: 1 + Math.floor(r() * max), ambiente: um(ambs) });
  }
  // faltas na volta: metade dos cenários perde peça(s) de um item avulso (Item) que tenha 2 ou mais
  const faltas = [];
  const cand = itens.filter((i) => i.tipo === "Item" && i.qtd >= 2);
  if (cand.length && r() < 0.5) { const f = um(cand); faltas.push({ nome: f.nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 40), item: f.id, qtd: 1 + Math.floor(r() * Math.min(2, f.qtd - 1)) }); }
  return {
    n, cliente: clientes[n % clientes.length], local: locais[(n * 3) % locais.length], tipo: um(TIPOS),
    diaEvento, dias, antes, depois, horaEntrega: um(HORAS), horaColeta: um(HORAS),
    servicos: r() < 0.45 ? [{ i: Math.floor(r() * 4), qtd: 1 + Math.floor(r() * 2) }] : [],
    desconto: r() < 0.35 ? Math.round(50 + r() * 400) : 0,
    itens, faltas, modo: r() < 0.4 ? "um-clique" : "manual", contrato: r() < 0.35, parcelas: 1 + Math.floor(r() * 3),
    clienteFinal: { nome: um(["Ana Paula Ribeiro", "Marcos Vinícius Souza", "Helena Duarte", "Rafael Antunes"]), cpf: um(["52998224725", "11144477735", "39053344705"]) },
  };
}

const [de, ate] = [Number(process.argv[2] || 1), Number(process.argv[3] || process.argv[2] || 1)];
const resumo = path.join(DIR, "resumo.jsonl");
for (let n = de; n <= ate; n++) {
  // o cenário já gerado é reaproveitado (o pedido criado depende dele; gerar de novo mudaria os itens livres)
  const arqCen = path.join(DIR, `cenario-${n}.json`);
  const cen = fs.existsSync(arqCen) && !process.env.NOVO ? JSON.parse(fs.readFileSync(arqCen, "utf8")) : gerar(n);
  fs.writeFileSync(arqCen, JSON.stringify(cen, null, 1));
  console.log(`\n### cenário ${n}: ${cen.cliente} · ${cen.local} · ${cen.tipo} · ${cen.itens.length} itens · ${cen.modo} · faltas ${cen.faltas.length} · dias ${cen.dias}`);
  if (process.env.SO_CRIAR) continue;
  const env = { ...process.env, FLUXO_CENARIO: arqCen, FLUXO_ESTADO: path.join(DIR, `estado-${n}.json`), FLUXO_FOTOS: path.join(C.raiz, "outputs", "conferencia", "noite", "c" + n) };
  const passos = process.env.PASSOS || "1-13";
  const ini = Date.now();
  const r = spawnSync(process.execPath, [path.join(__dirname, "fluxo-demo.cjs"), passos], { env, encoding: "utf8", maxBuffer: 1 << 26, timeout: 40 * 60 * 1000 });
  const saida = (r.stdout || "") + (r.stderr || "");
  fs.writeFileSync(path.join(DIR, `log-${n}.txt`), saida);
  const falhou = r.status !== 0, ultimo = (saida.match(/== passo (\d+)/g) || []).pop();
  const achados = (saida.split("ACHADOS:")[1] || "").trim();
  const erro = (saida.match(/FALHOU: (.*)/) || [])[1] || "";
  const linha = { n, ok: !falhou, passo: ultimo, erro: erro.slice(0, 500), achados: achados.slice(0, 1500), min: Math.round((Date.now() - ini) / 60000) };
  fs.appendFileSync(resumo, JSON.stringify(linha) + "\n");
  console.log(falhou ? `   FALHOU no ${ultimo}: ${erro.slice(0, 300)}` : `   ok (${linha.min} min)`);
  if (achados) console.log("   achados: " + achados.slice(0, 600));
}
