// Etapa 11: Comercial do dia a dia (mesmas funções da Central de Pedidos): contatos de acompanhamento em orçamentos e
// pré-reservas (alguns atrasados, outros para hoje), os que "não vão fechar" com motivo, e confirmação de datas.
const C = require("./comum.cjs");
const HOJE = "2026-12-18";
const somar = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const OBS = [
  "Decoradora vai apresentar o orçamento para os noivos no fim de semana.",
  "Cliente achou o lounge lindo, mas pediu um desconto no frete.",
  "Pediram trocar as cadeiras por uma opção em madeira escura e reenviar.",
  "Reunião com a família marcada; ligar depois para saber a resposta.",
  "Pré-reserva confirmada por WhatsApp; aguardando o sinal.",
  "Mãe da aniversariante quer ver as poltronas pessoalmente no showroom.",
  "Não atendeu; mandei mensagem no WhatsApp.",
  "Está comparando com outro fornecedor; reforcei a qualidade das peças e a montagem inclusa.",
];
(async () => {
  const E = C.lerEstado(); E.comercial ||= {};
  const sess = {};
  for (const n of ["Larissa Mendes", "Rafael Nogueira"]) sess[n] = (await C.sessaoDe(E.equipe[n].email, process.env.DEMO_SENHA)).client;
  const rpcDe = (n) => async (nome, args) => { const { data, error } = await sess[n].rpc(nome, args); if (error) throw Error(nome + ": " + error.message); return data; };
  const motivos = (await rpcDe("Larissa Mendes")("comercial_followup_lista", { p_empresa: C.EMPRESA }))?.config?.motivos || [];
  if (!motivos.length) throw Error("sem motivos de acompanhamento em Parâmetros");
  for (const p of E.planoPedidos) {
    const reg = E.pedidos[p.k]; if (!reg) continue;
    const ped = C.check(await C.admin.from("separacoes_pedidos").select("status_comercial,numero_pedido,data_evento,data_entrega").eq("id", reg.id).single());
    const rpc = rpcDe(reg.vendedor || "Larissa Mendes"); const h = hash(p.k);
    try {
      if (["orcamento", "pre_reserva"].includes(ped.status_comercial)) {
        // 1 a 3 contatos; o próximo contato fica entre 3 dias atrás (atrasado) e 6 dias à frente
        const n = 1 + (h % 3);
        for (let i = 0; i < n; i++) {
          const ch = `contato${i}:${p.k}`; if (E.comercial[ch]) continue;
          const ultimo = i === n - 1;
          let prox = ultimo ? somar(HOJE, (h % 10) - 3) : somar(HOJE, 0);
          if (prox < HOJE) prox = HOJE; // a função só aceita hoje ou depois; os atrasados vêm do ajuste de datas no fim
          await rpc("comercial_followup_registrar", { p_empresa: C.EMPRESA, p_tipo: "pedido", p_alvo: reg.id, p_motivo: motivos[(h + i) % motivos.length], p_proximo: prox, p_observacao: OBS[(h + i) % OBS.length] });
          E.comercial[ch] = { prox: ultimo ? somar(HOJE, (h % 10) - 3) : null, i }; C.gravarEstado({ comercial: E.comercial });
        }
        if (p.cancelar && !E.comercial["naofechou:" + p.k]) {
          await rpc("comercial_followup_nao_fechou", { p_empresa: C.EMPRESA, p_tipo: "pedido", p_alvo: reg.id, p_motivo: motivos[h % motivos.length], p_observacao: p.cancelar });
          E.comercial["naofechou:" + p.k] = true; C.gravarEstado({ comercial: E.comercial });
          console.log(`ok - pedido ${ped.numero_pedido} não vai fechar: ${p.cancelar}`);
        } else console.log(`ok - pedido ${ped.numero_pedido}: ${n} contato(s) de acompanhamento`);
      }
      // confirmar datas: reservados que entregam nos próximos 10 dias (a maioria; deixa 2 para a equipe confirmar)
      if (ped.status_comercial === "aprovado" && ped.data_entrega > HOJE && ped.data_entrega <= somar(HOJE, 10) && h % 3 && !E.comercial["confirmou:" + p.k]) {
        await rpc("comercial_confirmar_datas_registrar", { p_empresa: C.EMPRESA, p_pedido: reg.id, p_observacao: "Decoradora confirmou por WhatsApp a entrega e a coleta." });
        E.comercial["confirmou:" + p.k] = true; C.gravarEstado({ comercial: E.comercial });
        console.log(`ok - datas do pedido ${ped.numero_pedido} confirmadas`);
      }
    } catch (e) { console.log(`PAROU ${p.k}: ${e.message}`); }
  }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
