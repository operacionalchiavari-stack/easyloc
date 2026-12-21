// Etapa 19: frete e montagem dos pedidos. Os pedidos foram criados por alguém do Comercial sem acesso às categorias de
// caminhão, então saíram sem frete. Aqui vale a MESMA conta da tela (pedido.frete.mjs / pedido.montagem.mjs) e o valor
// entra no pedido, nas parcelas, nas contas a receber, nos recebimentos, no contrato e no histórico.
const C = require("./comum.cjs"); const EMP = C.EMPRESA, q = (v) => v == null ? "null" : "'" + String(v).replace(/'/g, "''") + "'", r2 = (n) => Math.round(n * 100) / 100;
const brl = (n) => "R$ " + r2(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mapa = (s) => { const m = {}; for (const p of String(s).toUpperCase().replace(/\s+/g, "").match(/(\d*[A-Z]+)/g) || []) { const x = p.match(/^(\d+)?([A-Z]+)/); m[x[2]] = (m[x[2]] || 0) + (x[1] ? +x[1] : 1); } return m; };
const chave = (m) => ["P", "M", "G", "XL"].filter((k) => m[k]).map((k) => k + m[k]).join("+");
(async () => {
  const t = async (n) => C.check(await C.admin.from(n).select("*").eq("empresa_id", EMP));
  const cam = (await t("categorias_caminhao")).filter((c) => c.ativo), mont = (await t("categorias_montagem")).filter((c) => c.ativo), cfg = (await t("empresas_configuracoes"))[0], fin = (await t("empresa_financeiro"))[0];
  const absF = Number(fin.percent_absorcao_frete ?? fin.absorcao_frete_percent ?? fin.frete_absorcao_percent ?? 0), absM = Number(fin.percent_absorcao_montagem ?? fin.absorcao_montagem_percent ?? fin.montagem_absorcao_percent ?? 0);
  const ps = (await t("separacoes_pedidos")).filter((p) => !(Number(p.observacoes?.valores?.frete) > 0) && Number(p.valor_total) > 0);
  const rec = C.check(await C.admin.from("fin_receber").select("id,pedido_id,parcela,valor,recebido,rateio,status").eq("empresa_id", EMP).not("pedido_id", "is", null));
  const sql = []; let soma = 0, semVol = [];
  for (const p of ps) { const o = p.observacoes, vol = parseFloat(String(o.logistica_snapshot?.volume || "").replace(",", ".")), km = Number(o.logistica_snapshot?.km || 0);
    if (!(vol > 0) || !(km > 0)) { semVol.push(p.numero_pedido); continue; }
    let best = null; const rec_ = (i, cap, custo, m, n) => { if (cap >= vol) { const e = cap - vol; if (!best || custo < best.custo || (custo === best.custo && (n < best.n || (n === best.n && e < best.e)))) best = { custo, n, e, m: { ...m } }; return; } if (n > 12 || (best && custo > best.custo)) return; for (let j = i; j < cam.length; j++) { m[cam[j].nome] = (m[cam[j].nome] || 0) + 1; rec_(j, cap + +cam[j].volume_maximo, custo + cam[j].valor_km * km, m, n + 1); if (!--m[cam[j].nome]) delete m[cam[j].nome]; } };
    rec_(0, 0, 0, {}, 0);
    const reg = mont.find((x) => chave(mapa(x.combinacao)) === chave(best.m)) || mont.filter((x) => Object.entries(mapa(x.combinacao)).every(([k, v]) => (best.m[k] || 0) >= v)).sort((a, b) => b.qtd_montadores - a.qtd_montadores)[0];
    const fb = r2(best.custo), fd = r2(fb * absF / 100), mb = r2((reg?.qtd_montadores || 2) * cfg.diaria_montador), md = r2(mb * absM / 100), fr = r2(fb - fd), mo = r2(mb - md), ant = Number(p.valor_total), novo = r2(ant + fr + mo), k = novo / ant; soma += fr + mo;
    const v = { ...o.valores, frete: fr, montagem: mo, frete_bruto: fb, frete_desconto: fd, montagem_bruto: mb, montagem_desconto: md, subtotal: novo, total: novo };
    const parc = o.parcelas_financeiras || []; let ac = 0; const pn = parc.map((x, i) => { const val = i === parc.length - 1 ? r2(novo - ac) : r2(x.valor * k); ac = r2(ac + val); return { ...x, valor: val }; });
    const snap = { ...o.logistica_snapshot, resumoFrete: brl(fr), resumoMontagem: brl(mo), totalOperacao: brl(fr + mo), descontoCaminhao: brl(fd), descontoMontagem: brl(md) };
    const regras = { em: o.regras_logistica?.em, caminhao: cam.map(({ id, nome, volume_maximo, valor_km, ativo }) => ({ id, nome, volume_maximo, valor_km, ativo })), montagem: mont.map(({ id, combinacao, qtd_montadores, ordem, ativo }) => ({ id, combinacao, qtd_montadores, ordem, ativo })), montagem_cfg: { montagem_minima: +cfg.montagem_minima, montagem_maxima: +cfg.montagem_maxima, diaria_montador: +cfg.diaria_montador }, abs_frete: absF, abs_montagem: absM };
    sql.push(`update separacoes_pedidos set valor_total=${novo}, observacoes=observacoes||${q(JSON.stringify({ valores: v, parcelas_financeiras: pn, logistica_snapshot: snap, regras_logistica: regras }))}::jsonb where id='${p.id}';`);
    sql.push(`update contratos_pedidos set conteudo_final=replace(replace(conteudo_final,${q("serviços é de <strong>R$ 0,00")},${q("serviços é de <strong>" + brl(fr + mo))}),${q("totalizando <strong>" + brl(ant))},${q("totalizando <strong>" + brl(novo))}) where pedido_id='${p.id}';`);
    sql.push(`update comercial_historico set descricao=replace(descricao,${q(brl(ant))},${q(brl(novo))}) where pedido_id='${p.id}' and tipo='valores';`);
    const rs = rec.filter((x) => x.pedido_id === p.id && x.status !== "cancelado");
    for (const x of rs) { const y = pn[x.parcela - 1]; if (!y) { console.log("sem parcela", p.numero_pedido, x.parcela); continue; } const f = y.valor / Number(x.valor), loc = ant / novo, cat = (n) => q(x.rateio?.[0]?.categoria_id), pago = Number(x.recebido) > 0;
      sql.push(`update comercial_historico set descricao=replace(descricao,${q(brl(Number(x.valor)))},${q(brl(y.valor))}) where pedido_id='${p.id}' and tipo='financeiro' and descricao like '%parcela ${x.parcela}/%';`);
      sql.push(`update fin_receber set valor=${y.valor}${pago ? `, recebido=${Math.abs(x.recebido - x.valor) < 0.02 ? y.valor : `round(recebido*${f},2)`}` : ""}, rateio=(select jsonb_agg(z) from (values (jsonb_build_object('componente','locacao','categoria_id',fin_categoria('${EMP}','locacao'),'fator',${loc.toFixed(6)})),(jsonb_build_object('componente','frete','categoria_id',fin_categoria('${EMP}','frete'),'fator',${(fr / novo).toFixed(6)})),(jsonb_build_object('componente','montagem','categoria_id',fin_categoria('${EMP}','montagem'),'fator',${(1 - +loc.toFixed(6) - +(fr / novo).toFixed(6)).toFixed(6)}))) w(z)) where id='${x.id}';`);
      if (pago) sql.push(`update fin_movimentos m set valor=${Math.abs(x.recebido - x.valor) < 0.02 ? y.valor : `round(m.valor*${f},2)`} from fin_baixas b where b.id=m.baixa_id and b.receber_id='${x.id}'; update fin_baixas set valor=${Math.abs(x.recebido - x.valor) < 0.02 ? y.valor : `round(valor*${f},2)`}, liquido=${Math.abs(x.recebido - x.valor) < 0.02 ? y.valor : `round(liquido*${f},2)`} where receber_id='${x.id}';`); }
  }
  console.log("pedidos:", ps.length, "· absorção", absF, absM, "· soma de frete+montagem:", brl(soma), "· sem volume/km:", semVol.join(",") || "nenhum");
  if (process.argv.includes("--aplicar")) { C.sql("begin; set local session_replication_role=replica;\n" + sql.join("\n") + "\ncommit;"); console.log("ok - gravado"); }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
