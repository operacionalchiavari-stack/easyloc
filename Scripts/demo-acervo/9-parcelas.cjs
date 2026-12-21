// Etapa 9: pagamentos coerentes com cada evento (sinal depois do fechamento, saldo antes do evento) e data de criação do pedido.
// A tela grava um pagamento único vencendo hoje; aqui ele vira sinal + saldo nas datas certas. O Financeiro refaz as contas a receber sozinho.
const C = require("./comum.cjs");
const HOJE = "2026-12-18";
const somar = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
(async () => {
  const E = C.lerEstado(); const so = process.argv.slice(2);
  E.criacao ||= {};
  for (const p of E.planoPedidos) {
    const reg = E.pedidos[p.k]; if (!reg || (so.length && !so.includes(p.k))) continue;
    const h = hash(p.k);
    // quando o pedido foi feito: de 20 a 75 dias antes do evento, nunca depois de hoje
    let criado = somar(p.ev, -(20 + (h % 56)));
    if (criado > HOJE) criado = somar(HOJE, -(h % 9));
    const ped = C.check(await C.admin.from("separacoes_pedidos").select("observacoes,valor_total").eq("id", reg.id).single());
    const obs = ped.observacoes || {};
    const pars = obs.parcelas_financeiras || [];
    const total = Math.round(pars.reduce((s, x) => s + Number(x.valor || 0), 0) * 100) / 100;
    if (!total) { console.log("sem valor", p.k); continue; }
    const sinal = Math.round(total * (h % 3 === 0 ? 0.5 : 0.3) * 100) / 100;
    let vSinal = somar(criado, 2 + (h % 4));
    let vSaldo = somar(p.ev, -(3 + (h % 6)));
    if (vSaldo <= vSinal) vSaldo = somar(vSinal, 2);
    const base = { tipo: "Pagamento", metodo: "PIX", status: "Programado", recebido: 0, componente: "pedido" };
    const nova = [
      { ...base, numero: "1", valor: sinal, vencimento: vSinal },
      { ...base, numero: "2", valor: Math.round((total - sinal) * 100) / 100, vencimento: vSaldo, metodo: h % 4 === 0 ? "Boleto" : "PIX" },
    ];
    C.check(await C.admin.from("separacoes_pedidos").update({ observacoes: { ...obs, parcelas_financeiras: nova } }).eq("id", reg.id));
    E.criacao[p.k] = criado; C.gravarEstado({ criacao: { [p.k]: criado } });
    const fr = C.check(await C.admin.from("fin_receber").select("parcela,valor,vencimento,status").eq("pedido_id", reg.id).neq("status", "cancelado").order("parcela"));
    console.log(`ok - ${p.k} criado ${criado} · sinal ${sinal} em ${vSinal} · saldo em ${vSaldo} · contas: ${fr.map((t) => t.parcela + ":" + t.valor + "@" + t.vencimento).join(" ")}`);
  }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
