// Etapa 20: mais eventos já realizados entre junho e novembro (uma empresa desse porte faz ~10 por mês). Cada um parte de um
// evento fechado de verdade (pedido, contrato, escala, App do Montador, recebimentos, posição final…), em outra semana, com
// outro cliente e outros contratantes; todos os ids, datas, nomes e o número do pedido são trocados de ponta a ponta.
const C = require("./comum.cjs"), crypto = require("crypto"); const E = C.lerEstado(), EMP = C.EMPRESA;
const N = 30, q = (v) => "'" + v.replace(/'/g, "''") + "'";
const NOMES = "Amanda Figueiredo,Caio Monteiro,Isabela Trindade,Vitor Salgado,Letícia Barcellos,Gabriel Antunes,Marina Coutinho,Felipe Sardinha,Carolina Vilela,Rafael Bittencourt,Beatriz Amorim,Lucas Peçanha,Helena Cardim,Thiago Novaes,Priscila Werneck,Eduardo Lessa,Bianca Furtado,Daniel Medina,Sofia Arruda,André Valadão,Camila Guedes,Henrique Paes,Laura Pimentel,Gustavo Serpa,Renata Vasques,Marcos Drumond,Paula Brandão,Igor Siqueira,Tatiana Moura,Leonardo Braz,Cecília Rangel,Otávio Linhares,Yasmin Torres,Murilo Sampaio,Débora Lacerda,Fábio Quintela,Natália Prado,Renan Cordeiro,Elisa Machado,Bruno Telles,Alice Noronha,João Vidal,Manuela Porto,Pedro Galvão,Lívia Aragão,Samuel Dantas,Clarice Motta,Hugo Campelo,Luana Freire,Davi Boaventura,Rebeca Salles,Artur Neves,Mirela Castro,Nicolas Faria,Joana Prates,Alan Teixeira,Vera Cunha,Cássio Leal,Flávia Rios,Túlio Andrade".split(",");
const cpf = (s) => { const d = String(100000000 + (s * 7919317) % 899999999).slice(0, 9).split("").map(Number); for (const n of [10, 11]) { const x = d.reduce((a, v, i) => a + v * (n - i), 0) * 10 % 11; d.push(x === 10 ? 0 : x); } return d.join(""); };
const fmt = (c) => c.replace(/(\d{3})(\d{3})(\d{3})(\d\d)/, "$1.$2.$3-$4");
const T = [["separacoes_pedidos", "id"], ["separacoes_itens", "separacao_pedido_id"], ["contratos_pedidos", "pedido_id"], ["comercial_historico", "pedido_id"], ["logistica_confirmacoes", "pedido_id"], ["operacao_etapas", "pedido_id"], ["fin_receber", "pedido_id"], ["fin_posicoes_finais", "pedido_id"], ["fin_bv_comissoes", "pedido_id"], ["fin_bv_partes", "pedido_id"],
  ["operacao_etapa_pessoas", "etapa_id", "operacao_etapas"], ["operacao_etapa_caminhoes", "etapa_id", "operacao_etapas"], ["operacao_registros", "etapa_id", "operacao_etapas"], ["operacao_apontamentos", "etapa_id", "operacao_etapas"], ["fin_baixas", "receber_id", "fin_receber"], ["fin_movimentos", "baixa_id", "fin_baixas"], ["fin_pagar", "id", "fin_bv_partes", "pagar_id"]];
(async () => {
  if (E.clones?.ok) return console.log("já feito");
  const fech = E.planoPedidos.filter((p) => p.st === "aprovado" && p.etapa === "fechado" && E.operacao[p.k] === 8 && p.ev <= "2026-12-06");
  const cli = C.check(await C.admin.from("clientes_empresas").select("id,nome:nome_razao,telefone").eq("empresa_id", EMP)), ger = {};
  for (const x of C.sql(`select table_name t,column_name c from information_schema.columns where table_schema='public' and (is_generated='ALWAYS' or identity_generation='ALWAYS')`)) (ger[x.t] ||= []).push(x.c);
  const plano = []; for (let i = 0; plano.length < N; i++) { const p = fech[(i * 7 + 3) % fech.length], mes = plano.length % 6, alvo = new Date(Date.UTC(2026, 5 + mes, 4 + 6 * Math.floor(plano.length / 6), 12)), d = Math.round((alvo - new Date(p.ev + "T12:00Z")) / 6048e5) * 7; if (Math.abs(d) < 14 || plano.some((y) => y.p === p && Math.abs(y.d - d) < 28)) { if (i > 500) break; if (i % 3) continue; } plano.push({ p, d }); }
  // leitura de todos os eventos de origem de uma vez
  const ids = [...new Set(plano.map((x) => E.pedidos[x.p.k].id))], L = ids.map((x) => `'${x}'`).join(",");
  const onde = (t) => { const [n, c, pai, cp] = T.find((x) => x[0] === t); if (!pai) return `${c} in (${L})`; return `${c} in (select ${cp || "id"} from ${pai} where ${onde(pai)})`; };
  const base = {}; const linhas = C.sql(T.map(([t]) => `select '${t}' t, to_jsonb(x)::text j from ${t} x where ${onde(t)}`).join(" union all ")); for (const x of linhas) (base[x.t] ||= []).push(JSON.parse(x.j));
  let num = Math.max(...C.sql(`select max(numero_pedido::int) n from separacoes_pedidos where empresa_id='${EMP}' and numero_pedido ~ '^[0-9]+$'`).map((x) => +x.n)); let nn = 0; const out = {}; const hoje = C.dia(0);
  for (const [i, { p, d }] of plano.entries()) { num++; const pid = E.pedidos[p.k].id, R = {}; const de = (t) => { if (R[t]) return R[t]; const [, c, pai, cp] = T.find((x) => x[0] === t); const s = new Set(pai ? de(pai).map((y) => y[cp || "id"]) : [pid]); return (R[t] = (base[t] || []).filter((y) => s.has(y[c]))); };
    for (const [t] of T) de(t);
    const m = new Map(); for (const [t] of T) for (const y of R[t]) if (y.id) m.set(y.id, crypto.randomUUID());
    const ped = R.separacoes_pedidos[0], novo = R.fin_bv_partes.length ? null : cli[(i * 5 + 2) % cli.length], velho = cli.find((x) => x.id === ped.cliente_id), troca = [];
    if (novo && velho && novo.id !== velho.id) { m.set(velho.id, novo.id); troca.push([velho.nome, novo.nome]); if (velho.telefone) troca.push([velho.telefone, novo.telefone || ""]); }
    for (const f of ped.observacoes?.clientes_finais || []) { if (String(f.documento || "").length !== 11) continue; const n = NOMES[nn++ % NOMES.length], c = cpf(nn + 400); troca.push([f.nome, n], [f.documento, c], [fmt(f.documento), fmt(c)], [f.email, n.split(" ")[0].normalize("NFD").replace(/[^A-Za-z]/g, "").toLowerCase() + (nn + 70) + "@exemplo.com.br"], [f.telefone, "2499" + (7100000 + nn * 7331)]); }
    const mexe = (s) => { for (const [a, b] of troca) if (a) s = s.split(a).join(b); return s.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (x) => m.get(x) || x)
      .replace(/\b(20\d\d)-(\d\d)-(\d\d)/g, (_, a, b, c) => new Date(Date.UTC(+a, b - 1, +c + d)).toISOString().slice(0, 10)).replace(/\b(\d\d)\/(\d\d)\/(20\d\d)\b/g, (_, c, b, a) => new Date(Date.UTC(+a, b - 1, +c + d)).toISOString().slice(0, 10).split("-").reverse().join("/"))
      .replace(new RegExp(`nº <strong>${ped.numero_pedido}</strong>`, "g"), `nº <strong>${num}</strong>`).replace(new RegExp(`SAC-${ped.numero_pedido}-`, "g"), `SAC-${num}-`); };
    for (const [t] of T) for (const y of R[t]) { const z = JSON.parse(mexe(JSON.stringify(y))); if (t === "separacoes_pedidos") z.numero_pedido = String(num); for (const g of ger[t] || []) delete z[g]; if (t === "fin_pagar") z.descricao = String(z.descricao || "").replace(new RegExp(`\\b${ped.numero_pedido}\\b`), num); (out[t] ||= []).push(z); }
  }
  const fim = plano.map((x) => C.dia(x.d, x.p.ev)).sort(); console.log("eventos novos:", plano.length, "de", fim[0], "a", fim.at(-1), "·", Object.entries(out).map(([t, l]) => t + "=" + l.length).join(" "));
  const fut = Object.entries(out).flatMap(([t, l]) => l.filter((z) => t === "fin_baixas" && z.data > hoje)).length; if (fut) throw Error(fut + " recebimentos no futuro");
  if (!process.argv.includes("--aplicar")) return;
  const s = Object.entries(out).map(([t, l]) => { const cols = Object.keys(l[0]).map((c) => `"${c}"`).join(","); const partes = []; for (let i = 0; i < l.length; i += 200) partes.push(`insert into ${t}(${cols}) select ${cols} from jsonb_populate_recordset(null::${t},${q(JSON.stringify(l.slice(i, i + 200)))}::jsonb);`); return partes.join("\n"); }).join("\n");
  C.sql("begin; set local session_replication_role=replica;\n" + s + "\ncommit;"); C.gravarEstado({ clones: { ok: true, n: plano.length, pedidos: out.separacoes_pedidos.map((x) => x.id) } }); console.log("ok - gravado");
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
