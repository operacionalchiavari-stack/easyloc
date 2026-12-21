// Etapa 10: operação dos pedidos reservados, pelas mesmas funções das telas (copiado de demo-diretoria/3-operacao.cjs).
// recebimentos → escala → triagem "1 clique" → carregamento → App do Montador (montagem/desmontagem) → entrega e coleta
// confirmadas → descarregamento → triagem da volta (algumas com peça danificada ou faltando) → posição final.
// Uso: DEMO_SENHA=... node Scripts/demo-acervo/10-operacao.cjs [P001 ...]
const C = require("./comum.cjs");
const { abrirNavegador } = require("./navegador.cjs");
const { chromium } = require("playwright");
const HOJE = "2026-12-18";
const RANK = { triagem: 1, separado: 2, carregado: 3, montado: 4, coletado: 5, volta: 6, posicao: 7, fechado: 8 };
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const somar = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const log = (m) => console.log(m);
const SENHA = process.env.DEMO_SENHA;

(async () => {
  const E = C.lerEstado();
  E.operacao ||= {};
  const so = process.argv.slice(2);
  const { client: sb, sessao } = await C.sessaoDe(E.gestora.email, SENHA);
  const rpc = async (nome, args, volta = 0) => { const { data, error } = await sb.rpc(nome, args);
    if (error && /statement timeout/.test(error.message) && volta < 3) return rpc(nome, args, volta + 1);
    if (error && /j[aá] (foi )?(confirmada|conclu[ií]da)/i.test(error.message)) return null; // etapa já gravada numa rodada anterior
    if (error) throw Error(nome + ": " + error.message); return data; };
  const nav = await abrirNavegador(sessao, "Fernanda Duarte");
  const browser = await chromium.launch({ channel: "msedge" });
  const fotoEquipe = "data:image/jpeg;base64," + (await C.fotoFicticia(browser, { tipo: "equipe", seed: "equipe-acervo" })).toString("base64");
  const fotoPapel = "data:image/jpeg;base64," + (await C.fotoFicticia(browser, { tipo: "papel", seed: "lista-acervo" })).toString("base64");
  await browser.close();
  const frota = C.check(await sb.from("caminhoes").select("id,codigo,capacidade_m3,tipo,freteiro_id").eq("empresa_id", C.EMPRESA).neq("status", "inativo"));
  const cam = (cod) => frota.find((c) => c.codigo === cod);
  const freteiros = frota.filter((c) => c.freteiro_id);
  const setoresOS = (await rpc("acervo_setores_os", { p_empresa: C.EMPRESA })).map((s) => s.nome || s);
  const fin = C.check(await C.admin.from("empresa_financeiro").select("baixa_manual_receber").eq("empresa_id", C.EMPRESA).single());
  // App do Montador: cada líder entra pela própria conta no sistema (o login por CPF + PIN é só da Chiavari)
  const apps = {};
  for (const nomeL of ["Rodrigo Teixeira", "Bruno Lacerda"]) {
    const sL = await C.sessaoDe(E.equipe[nomeL].email, SENHA);
    const n = await abrirNavegador(sL.sessao, nomeL);
    const pg = await n.abrir("Modulos/Chiavari/Cronograma/montador.html");
    await pg.waitForFunction(() => window.ACERVO_LOCAL && window.ACERVO_LOCAL.MONT_loginConta, null, { timeout: 60000 });
    const t = (await pg.evaluate(() => window.ACERVO_LOCAL.MONT_loginConta(false))).token;
    if (!t) throw Error("login do montador falhou: " + nomeL);
    await pg.evaluate((x) => localStorage.setItem("montadorToken", x), t);
    apps[nomeL] = { nav: n, pg, tok: t };
  }
  let app, tok;
  const navApp = { browser: { close: async () => { for (const a of Object.values(apps)) await a.nav.browser.close(); } } };
  const L = (fn, ...args) => app.evaluate(([fn, args]) => window.ACERVO_LOCAL[fn](...args), [fn, args]);

  // pedidos que ficam com o saldo em atraso (inadimplência para o Financeiro e o Comercial cobrarem)
  const fechados = E.planoPedidos.filter((p) => p.etapa === "fechado" && p.ev >= "2026-10-01").map((p) => p.k);
  const DEVENDO = new Set([fechados[1], fechados[4], fechados[8]].filter(Boolean));
  // volta com peça danificada / faltando
  const AVARIA = new Set(fechados.filter((k, i) => i % 3 === 0).slice(0, 5));
  const FALTA = new Set([fechados[2], fechados[6]].filter(Boolean));

  if (!fin.baixa_manual_receber) C.check(await C.admin.from("empresa_financeiro").update({ baixa_manual_receber: true }).eq("empresa_id", C.EMPRESA));
  try {
    for (const p of E.planoPedidos) {
      const reg = E.pedidos[p.k];
      if (!reg || (so.length && !so.includes(p.k))) continue;
      const k = p.k, h = hash(k);
      const alvo = RANK[p.etapa] || 0;
      const ped = C.check(await C.admin.from("separacoes_pedidos").select("*").eq("id", reg.id).single());
      if (ped.status_comercial !== "aprovado") continue;
      const nome = `${k} · pedido ${ped.numero_pedido} · ${ped.cliente_nome}`;
      const feito = () => E.operacao[k] || 0;
      const marcar = (r) => { E.operacao[k] = r; C.gravarEstado({ operacao: { [k]: r } }); };
      try {
        /* recebimentos: tudo que já venceu entra (com 0 a 3 dias de atraso), menos os saldos de quem está devendo */
        if (!E.operacao[k + ":pago"]) {
          const titulos = C.check(await sb.from("fin_receber").select("id,parcela,valor,aberto,vencimento,status,conta_id").eq("pedido_id", reg.id).neq("status", "cancelado").order("vencimento"));
          let n = 0;
          for (const t of titulos) {
            if (t.vencimento > HOJE || Number(t.aberto) <= 0) continue;
            if (DEVENDO.has(k) && t.parcela > 1) continue;
            let d = somar(t.vencimento, (h + t.parcela) % 4 === 0 ? 3 : (h + t.parcela) % 3 === 0 ? -1 : 0);
            if (d > HOJE) d = HOJE;
            await rpc("fin_baixar", { p_empresa: C.EMPRESA, p_tipo: "receber", p_id: t.id, p_data: d, p_valor: Number(t.aberto), p_juros: 0, p_multa: 0, p_desconto: 0, p_tarifa: 0, p_conta: t.conta_id || E.contas.bradesco, p_forma: t.parcela === 1 ? "pix" : (h % 4 === 0 ? "boleto" : "pix"), p_obs: t.parcela === 1 ? "Sinal recebido por PIX" : "Saldo do evento" });
            n++;
          }
          E.operacao[k + ":pago"] = true; C.gravarEstado({ operacao: { [k + ":pago"]: true } });
          if (n) log(`ok - ${nome}: ${n} recebimento(s)`);
        }
        if (!alvo || feito() >= alvo) continue;
        const etapas = C.check(await sb.from("operacao_etapas").select("id,tipo,data,hora").eq("pedido_id", reg.id));
        const et = (t) => etapas.find((e) => e.tipo === t);
        const v = Number(ped.valor_total);
        const caminhao = (h % 7 === 0 && freteiros.length) ? freteiros[h % freteiros.length] : h % 9 === 0 ? cam("T1") : v > 14000 ? cam("G1") : v > 9000 ? cam(h % 2 ? "G2" : "M1") : v > 5000 ? cam("M1") : cam("P1");
        const montadores = h % 2 ? ["Rodrigo Teixeira", ["Felipe Andrade", "Diego Ramos"]] : ["Bruno Lacerda", ["Diego Ramos", "Felipe Andrade"]];
        app = apps[montadores[0]].pg; tok = apps[montadores[0]].tok;

        // material de proteção (capas): conta o que foi junto em cada etapa, como a tela da conferência
        const capas = async (etapa) => {
          const l = ((await rpc("capas_pedido", { p_pedido: reg.id, p_etapa: etapa })) || []).filter((x) => x.usa_capa && !x.concluida); if (!l.length) return;
          await rpc("capas_contagem_salvar", { p_pedido: reg.id, p_etapa: etapa, p_contagens: l.map((x) => ({ chave: x.chave, quantidade: Math.max(0, Number(x.enviadas ?? x.esperado ?? 0)), danificadas: 0, observacao: "", versao: x.versao, protecao_aplicada: true })) });
        };
        if (feito() < 1) {
          const escala = [["triagem_ida", "Camila Rocha", ["Juliana Reis"], []], ["carregamento", "Thiago Moura", ["Wesley Prado"], [caminhao.codigo]],
            ["montagem", montadores[0], montadores[1], [caminhao.codigo]], ["desmontagem", montadores[0], montadores[1], [caminhao.codigo]],
            ["descarregamento", "Thiago Moura", ["Wesley Prado"], [caminhao.codigo]], ["triagem_volta", "Camila Rocha", ["Juliana Reis"], []]];
          for (const [tipo, resp, equipe, cams] of escala) if (et(tipo)) await rpc("operacao_escala_salvar", { p_etapa: et(tipo).id, p_responsavel: resp, p_equipe: equipe, p_caminhoes: cams, p_forcar: true });
          marcar(1);
        }
        if (alvo >= 2 && feito() < 2 && ["separado", "concluido"].includes(C.check(await C.admin.from("separacoes_pedidos").select("status").eq("id", reg.id).single()).status)) marcar(2);
        if (alvo >= 2 && feito() < 2) {
          // mesmas chamadas do "1 clique" da tela da Triagem, sem abrir a tela (com 60 pedidos na fila ela recarrega tudo a cada item)
          await rpc("separacao_definir_modo", { p_pedido: reg.id, p_modo: "um-clique" });
          const linhas = C.check(await sb.from("separacoes_itens").select("id,item_id,quantidade_solicitada,quantidade_separada,componentes").eq("separacao_pedido_id", reg.id));
          const kits = C.check(await C.admin.from("kit_itens").select("kit_id,item_id,quantidade").in("kit_id", linhas.map((x) => x.item_id)));
          for (const x of linhas) {
            const q = Number(x.quantidade_solicitada); if (Number(x.quantidade_separada || 0) >= q) continue;
            const comps = kits.filter((y) => y.kit_id === x.item_id);
            const dados = { modo_separacao: "um-clique", quantidade_separada: q, status: "concluido", ...(comps.length ? { componentes: Object.fromEntries(comps.map((y) => [y.item_id, { separado: q * Number(y.quantidade || 1), patrimonios: [] }])) } : {}) };
            await rpc("operacao_atualizar_separacao", { p_item: x.id, p_dados: dados, p_quantidade_anterior: x.quantidade_separada || 0, p_componentes_anteriores: x.componentes || {}, p_etiqueta: null });
          }
          await capas("triagem");
          C.check(await sb.from("separacoes_pedidos").update({ status: "separado", finalizado_por: E.equipe["Camila Rocha"].id, finalizado_em: new Date().toISOString() }).eq("id", reg.id), "finalizar triagem");
          const st = C.check(await C.admin.from("separacoes_pedidos").select("status").eq("id", reg.id).single()).status;
          if (st !== "separado") throw Error("triagem não concluiu (" + st + ")");
          marcar(2); log(`ok - ${nome}: triagem concluída`);
        }
        const pecasDe = async (etapa, grupo) => { await rpc("operacao_iniciar_conferencia", { p_pedido: reg.id, p_etapa: etapa }); return rpc("operacao_conferencia_pecas", { p_pedido: reg.id, p_grupo: grupo }); };
        const qtds = (pecas, menos) => { const q = {}; for (const x of pecas) q[x.chave || `${x.linha_id || x.linha}|${x.item_id}`] = Number(x.esperado ?? x.quantidade ?? 0); if (menos) { const c = Object.keys(q).sort((a, b) => q[b] - q[a])[0]; q[c] -= 1; } return q; };
        if (alvo >= 3 && feito() < 3) {
          const pecas = await pecasDe("carregamento", false);
          await rpc("operacao_registrar_caminhoes", { p_pedido: reg.id, p_caminhoes: [caminhao.id] });
          await capas("carregamento");
          await rpc("operacao_concluir_conferencia", { p_pedido: reg.id, p_etapa: "carregamento", p_aceitar_faltas: false, p_quantidades: qtds(pecas), p_observacoes: {}, p_primeira: null });
          marcar(3); log(`ok - ${nome}: carregado no caminhão ${caminhao.codigo}`);
        }
        const local = C.check(await sb.from("locais_empresas").select("latitude,longitude").eq("id", ped.local_id).single());
        const fotosItens = C.check(await sb.from("itens").select("foto_url").in("id", (C.check(await sb.from("separacoes_itens").select("item_id").eq("separacao_pedido_id", reg.id))).map((x) => x.item_id)).not("foto_url", "is", null)).map((x) => x.foto_url).slice(0, 3);
        const confirmar = async (etapa) => {
          const base = await rpc("logistica_confirmacao_base", { p_pedido: reg.id, p_etapa: etapa });
          const itens = (base.itens || []).map((x) => etapa === "entrega" ? { chave: x.chave, entregue: Number(x.previsto), voltou_antes: 0, retirado_lista: 0, motivo_id: null, observacao: "" }
            : { chave: x.chave, coletado: Number(x.previsto), danificado: 0, retirado_lista: 0, motivo_id: null, observacao: "" });
          await rpc("logistica_confirmacao_salvar", { p_pedido: reg.id, p_etapa: etapa, p_token: base.token, p_itens: itens, p_responsavel: montadores[0], p_observacao: "" });
        };
        const jaTem = async (etapa, tipo) => C.check(await C.admin.from("operacao_registros").select("id").eq("etapa_id", etapa).eq("tipo", tipo)).length > 0;
        if (alvo >= 4 && feito() < 4) {
          const m = et("montagem");
          if (!(await jaTem(m.id, "lista_assinada"))) {
          const ap = await L("MONT_iniciarApontamento", tok, m.id);
          await L("salvarEquipeTerceirizada", { idCronograma: m.id, foto: fotoEquipe, latitude: local.latitude, longitude: local.longitude, precisaoGPS: 12, quantidade: 3 });
          await L("salvarSacolasProtecao", { idCronograma: m.id, sacolas: [{ codigo: "SAC-" + ped.numero_pedido + "-1", foto: fotoPapel }] });
          await L("salvarPosicionamentoItens", { idCronograma: m.id, fotos: fotosItens.length ? fotosItens : [fotoEquipe], observacao: ["Móveis posicionados conforme a planta da decoradora.", "Lounge montado perto da pista, como pediu a cerimonialista.", "Mesas alinhadas; bar montado no deck."][h % 3], correto: true });
          await L("salvarListaAssinada", { idCronograma: m.id, nome: ["Recebido pela cerimonialista", "Conferido pela decoradora", "Recebido pelo gerente do espaço"][h % 3], foto: fotoPapel });
          if (ap?.id) await L("MONT_finalizarApontamento", tok, ap.id);
          }
          await confirmar("entrega");
          marcar(4); log(`ok - ${nome}: montado (App do Montador) e entrega confirmada`);
        }
        if (alvo >= 5 && feito() < 5) {
          const d = et("desmontagem");
          if (!(await jaTem(d.id, "desmontagem_concluida"))) {
          const ap = await L("MONT_iniciarApontamento", tok, d.id);
          await L("salvarEquipeTerceirizada", { idCronograma: d.id, foto: fotoEquipe, latitude: local.latitude, longitude: local.longitude, precisaoGPS: 15, quantidade: 3 });
          await L("salvarListaConferidaDesmontagem", { idCronograma: d.id, fotos: [fotoPapel] });
          const cont = await L("MONT_contagemItens", tok, d.id);
          const q = {}; for (const it of cont.itens || []) q[it.chave] = it.esperado;
          await L("MONT_contagemSalvar", tok, d.id, q);
          await L("concluirDesmontagem", { idCronograma: d.id }).catch((e) => { if (!/já foi conclu/i.test(e.message)) throw e; });
          if (ap?.id) await L("MONT_finalizarApontamento", tok, ap.id);
          }
          await confirmar("coleta");
          marcar(5); log(`ok - ${nome}: desmontado e coleta confirmada`);
        }
        if (alvo >= 6 && feito() < 6) {
          const pecas = await pecasDe("descarregamento", true);
          const q = qtds(pecas, FALTA.has(k));
          await capas("descarregamento");
          await rpc("operacao_concluir_conferencia", { p_pedido: reg.id, p_etapa: "descarregamento", p_aceitar_faltas: FALTA.has(k), p_quantidades: q, p_observacoes: {}, p_primeira: FALTA.has(k) ? q : null });
          marcar(6); log(`ok - ${nome}: descarregado no galpão${FALTA.has(k) ? " (1 peça faltando)" : ""}`);
        }
        if (alvo >= 7 && feito() < 7) {
          const pecas = await pecasDe("retorno", true);
          const q = qtds(pecas, FALTA.has(k));
          const dan = {}, fotos = {}, setores = {}, obs = {};
          if (AVARIA.has(k)) {
            const alvoP = pecas.find((x) => /poltrona|sofá|sofa|puff|banqueta|recamier/i.test(x.nome || x.item_nome || "")) || pecas[0];
            const estof = /poltrona|sofá|sofa|puff|banqueta|recamier/i.test(alvoP.nome || alvoP.item_nome || "");
            const item = C.check(await sb.from("itens").select("foto_url").eq("id", alvoP.item_id).single());
            if (item.foto_url) {
              const bytes = Buffer.from(await (await fetch(item.foto_url)).arrayBuffer());
              const caminho = `${C.EMPRESA}/${reg.id}/avaria-${require("crypto").randomUUID()}.jpg`;
              C.check(await sb.storage.from("evidencias-operacionais").upload(caminho, bytes, { contentType: "image/jpeg" }), "foto");
              fotos[alvoP.chave] = [caminho];
            }
            dan[alvoP.chave] = 1;
            setores[alvoP.chave] = (estof ? setoresOS.find((s) => /Forra/i.test(s)) : setoresOS.find((s) => /Marcen/i.test(s))) || setoresOS[0];
            obs[alvoP.chave] = estof ? ["Tecido do assento com mancha de vinho tinto.", "Costura do encosto abriu na lateral.", "Almofada rasgada no canto (arrasto no deck)."][h % 3] : ["Pé lascado na descida do caminhão.", "Tampo arranhado na quina.", "Encaixe da travessa solto."][h % 3];
          }
          await capas("retorno");
          await rpc("operacao_concluir_retorno_avarias", { p_pedido: reg.id, p_etapa: "retorno", p_aceitar_faltas: FALTA.has(k), p_quantidades: q, p_observacoes: obs, p_primeira: FALTA.has(k) ? q : null, p_danificados: dan, p_fotos: fotos, p_setores: setores });
          marcar(7); log(`ok - ${nome}: triagem da volta concluída${AVARIA.has(k) ? " (1 peça danificada → " + Object.values(setores)[0] + ")" : ""}`);
        }
        if (alvo >= 8 && feito() < 8) {
          const b = await rpc("fin_posicao_final_base", { p_empresa: C.EMPRESA, p_pedido: reg.id });
          const temAvaria = (b.ocorrencias || b.linhas || []).length > 0;
          const bv = b.bv && b.bv.aprovacao === "pendente" ? { decisao: "aprovar", desconto: temAvaria && h % 2 ? Math.min(150, Number(b.bv.valor || 0)) : 0, motivo: temAvaria && h % 2 ? "Desconto da peça danificada no evento." : "" } : null;
          if (bv && !bv.desconto) delete bv.motivo;
          await rpc("fin_posicao_final_salvar", { p_empresa: C.EMPRESA, p_pedido: reg.id, p_fonte: b.fonte, p_versao: b.salvo?.versao || 0, p_decisoes: [], p_confirmar: true, p_bv: bv });
          marcar(8); log(`ok - ${nome}: posição final confirmada${bv ? " (BV aprovado)" : ""}`);
        }
      } catch (e) { log(`PAROU ${nome}: ${e.message.split("\n")[0]}`); }
    }
  } finally {
    if (!fin.baixa_manual_receber) C.check(await C.admin.from("empresa_financeiro").update({ baixa_manual_receber: false }).eq("empresa_id", C.EMPRESA));
    if (nav.erros.length) log("Erros de tela: " + [...new Set(nav.erros)].slice(0, 8).join(" | "));
    await nav.browser.close(); await navApp.browser.close();
  }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
