// Etapa 16: freelancers, Uber e fretes. Os apps públicos (Free, Motorista, Freteiro) só entram na Chiavari, então a parte
// que seria feita no celular deles (confirmar, check-in/out, lançar frete) é gravada aqui; o resto usa as funções das telas.
const C = require("./comum.cjs"); const D = C.dia, EMP = C.EMPRESA, HOJE = "2026-12-18", S = process.env.DEMO_SENHA;
const hash = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const ts = (d, h) => new Date(`${d}T${h}:00-03:00`).toISOString(), mais = (iso, m) => new Date(+new Date(iso) + m * 6e4).toISOString();
(async () => {
  const E = C.lerEstado(); E.logis ||= {}; const g = (await C.sessaoDe(E.gestora.email, S)).client, adm = C.admin;
  const call = async (n, a) => { const { data, error } = await g.rpc(n, a); if (error) throw Error(n + ": " + error.message); return data; };
  const passo = async (k, fn) => { if (E.logis[k]) return; try { const n = await fn(); E.logis[k] = true; C.gravarEstado({ logis: { [k]: true } }); console.log("ok - " + k + (n != null ? " (" + n + ")" : "")); } catch (e) { console.log("PAROU " + k + ": " + e.message); } };
  const ins = async (t, x) => C.check(await adm.from(t).insert({ empresa_id: EMP, ...x }).select("*").single(), t);
  const pl = E.planoPedidos.filter((p) => p.st === "aprovado"), ids = pl.map((p) => E.pedidos[p.k].id);
  const ped = Object.fromEntries(C.check(await adm.from("separacoes_pedidos").select("id,numero_pedido,local_id,local_nome,data_evento,data_entrega,data_coleta").in("id", ids)).map((x) => [x.id, x]));
  const loc = Object.fromEntries(C.check(await adm.from("locais_empresas").select("id,latitude,longitude").eq("empresa_id", EMP)).map((x) => [x.id, x]));
  const et = C.check(await adm.from("operacao_etapas").select("id,pedido_id,tipo,data,hora").in("pedido_id", ids));
  const etapa = (p, t) => et.find((x) => x.pedido_id === E.pedidos[p.k].id && x.tipo === t), hora = (e) => String(e?.hora || "08:00").slice(0, 5);
  const passados = pl.filter((p) => p.ev >= "2026-11-01" && p.ev < "2026-12-17"), futuros = pl.filter((p) => p.ev > "2026-12-19").slice(0, 4);
  const frees = Object.entries(E.free).filter(([, x]) => x.status === "aprovado").map(([nome, x]) => ({ nome, id: x.id })), lider = (p) => (hash(p.k) % 2 ? "Rodrigo Teixeira" : "Bruno Lacerda");
  await Promise.all([
    passo("free", async () => { let n = 0; const velhas = [];
      for (const [i, p] of passados.slice(-9).entries()) for (const t of i % 2 ? ["montagem"] : ["montagem", "desmontagem"]) {
        const e = etapa(p, t); if (!e || e.data >= HOJE) continue; const P = ped[e.pedido_id], l = loc[P.local_id] || {}, h = hora(e), ini = ts(e.data, h);
        const v = await ins("free_vagas", { etapa_id: e.id, horario: h, ponto_encontro: "Galpão · Itaipava", ponto_lat: l.latitude, ponto_lng: l.longitude, lider: lider(p), quantidade: 2, valor: 200, modo: "TODOS", status: "ENCERRADA", criado_em: mais(ini, -6 * 1440) });
        for (let j = 0; j < 2; j++) { const f = frees[(i * 2 + j + (t === "montagem" ? 0 : 2)) % frees.length], falta = i === 3 && j === 1, atraso = i === 5 && j === 0 ? 35 : (i + j) % 3 * 3 - 4, extra = i === 6 ? 105 : 10;
          const r = await ins("free_inscricoes", { vaga_id: v.id, free_id: f.id, nome: f.nome, status: "CONFIRMADO", confirmado_em: mais(ini, -4 * 1440), data_ciente: e.data, horario_ciente: h, ...(falta ? {} : { checkin_em: mais(ini, atraso), checkin_lat: l.latitude, checkin_lng: l.longitude, checkin_distancia: i === 4 && j ? 2400 : 40 + i * 12, checkin_via: "qr", checkout_em: mais(ini, 480 + extra), checkout_lat: l.latitude, checkout_lng: l.longitude, checkout_distancia: 55 }) });
          const { error } = await adm.from("operacao_etapa_pessoas").insert({ etapa_id: e.id, empresa_id: EMP, free_id: f.id, nome: f.nome, papel: "equipe" }); if (error && n === 0) console.log("  equipe da etapa:", error.message);
          if (!falta && i < 6) { await adm.from("free_rh_uniforme").insert({ inscricao_id: r.id, empresa_id: EMP, avaliacao: i === 2 && j ? "INCOMPLETO" : "OK", responsavel_etapa: lider(p), avaliado_por: "Simone Araújo", avaliado_em: mais(ini, 2880) }); if (i < 4) velhas.push({ inscricao: r.id, valor: 200 }); } n++; } }
      try { await call("free_rh_enviar_financeiro", { p_empresa: EMP, p_itens: velhas, p_vencimento: D(3), p_obs: "Diárias de novembro" }); console.log("  " + velhas.length + " diárias no Contas a Pagar"); } catch (e) { console.log("  envio ao financeiro:", e.message); }
      for (const [i, p] of futuros.entries()) { const e = etapa(p, "montagem"); if (!e) continue; const h = hora(e); const v = await ins("free_vagas", { etapa_id: e.id, horario: h, ponto_encontro: "Galpão · Itaipava", lider: lider(p), quantidade: 3, valor: 200, modo: "TODOS", status: "ABERTA" });
        for (let j = 0; j < [2, 3, 1, 0][i]; j++) { const f = frees[(i + j) % frees.length]; await ins("free_inscricoes", { vaga_id: v.id, free_id: f.id, nome: f.nome, status: "CONFIRMADO", data_ciente: e.data, horario_ciente: h }); await adm.from("operacao_etapa_pessoas").insert({ etapa_id: e.id, empresa_id: EMP, free_id: f.id, nome: f.nome, papel: "equipe" }); n++; } }
      return n + " confirmações"; }),
    passo("uber", async () => { await call("uber_faixas_salvar", { p_empresa: EMP, p_faixas: [{ de: 0, ate: 15, valor: 45 }, { de: 15, ate: 35, valor: 80 }, { de: 35, ate: 70, valor: 130 }, { de: 70, ate: null, valor: 210 }] }); const mot = Object.values(E.uber); let n = 0;
      for (const [i, p] of [...passados.slice(-7), ...futuros.slice(0, 3)].entries()) { const e = etapa(p, i % 3 === 1 ? "desmontagem" : "montagem"); if (!e) continue; const P = ped[e.pedido_id], l = loc[P.local_id] || {};
        const vj = await call("uber_vaga_salvar", { p_empresa: EMP, p_dados: { etapa_id: e.id, quantidade: i === 8 ? 2 : 1, ida_volta: i % 2 === 0, ponto_encontro: "Galpão, Estrada União e Indústria, 9800 - Itaipava", ponto_lat: -22.3838, ponto_lng: -43.1336, destino: P.local_nome, destino_lat: l.latitude, destino_lng: l.longitude, km: 12 + (hash(p.k) % 40), obs: "Levar 3 montadores com ferramentas" } });
        if (e.data < HOJE) { const ini = ts(e.data, hora(e)); const c = await ins("uber_corridas", { vaga_id: vj.id, motorista_id: mot[i % mot.length], valor: vj.valor, status: "concluida", confirmado_em: mais(ini, -2000), checkin_em: mais(ini, -8), checkin_lat: -22.3838, checkin_lng: -43.1336, checkout_em: mais(ini, 52), checkout_lat: l.latitude, checkout_lng: l.longitude });
          if (i < 4) await call("uber_conferir", { p_empresa: EMP, p_corrida: c.id, p_valor: Number(vj.valor) + (i === 2 ? 20 : 0), p_obs: i === 2 ? "Espera de 40 minutos no local" : "" }); }
        else if (i !== 9) await ins("uber_corridas", { vaga_id: vj.id, motorista_id: mot[i % mot.length], valor: vj.valor, status: "confirmada" }); n++; } return n; }),
    passo("fretes", async () => { const fr = C.check(await adm.from("frete_freteiros").select("id,nome,fornecedor_id,veiculo_modelo,veiculo_placa").eq("empresa_id", EMP).eq("status", "aprovado")); let n = 0; const A = ["2026-11-28", "2026-12-04"], B = ["2026-12-05", "2026-12-11"], ab = ["2026-12-12", "2026-12-18"];
      const linhas = pl.flatMap((p) => { const P = ped[E.pedidos[p.k].id]; return [[P, "entrega", P.data_entrega], [P, "coleta", P.data_coleta]]; });
      const naJ = (j, dis) => linhas.filter(([, , d]) => d >= j[0] && d <= j[1]).filter((x, i) => i % fr.length === dis);
      const finalizar = [];
      for (const [fi, f] of fr.entries()) { const cam = f.veiculo_modelo + " · " + f.veiculo_placa;
        for (const [ji, j] of [A, B, ab].entries()) { const ls = naJ(j, fi); if (!ls.length) continue; const aberto = ji === 2; const rel = aberto ? null : await ins("frete_relatorios", { freteiro_id: f.id, periodo_ini: j[0], periodo_fim: j[1], enviado_em: ts(j[1], "18:30") }); let tot = 0, div = false;
          for (const [i, [P, dir, d]] of ls.entries()) { const val = 240 + (hash(P.id) % 14) * 15, ini = ts(d, "07:30"), an = await ins("frete_anuncios", { pedido_id: P.id, direcao: dir, data: d, hora: "07:30", ponto_encontro: "Galpão · Itaipava", destino: P.local_nome, km: 28, m3: 12, valor: val, status: "aceito", freteiro_id: f.id, aceito_em: mais(ini, -2900), ...(d < HOJE ? { checkin_em: mais(ini, 4), checkout_em: mais(ini, 230) } : {}) });
            n++; if (aberto) continue; const mau = ji === 1 && fi === 0 && i < 2, nl = ji === 1 && fi === 1 && i === 0; const cob = mau ? val + 60 + i * 25 : nl ? 0 : val; tot += cob; div = div || mau || nl;
            await ins("frete_lancamentos", { freteiro_id: f.id, relatorio_id: rel.id, origem_lanc: nl ? "sistema" : "freteiro", data: d, origem: dir === "entrega" ? "Galpão" : P.local_nome, destino: dir === "entrega" ? P.local_nome : "Galpão", valor: cob, caminhao: nl ? null : cam, anuncio_id: an.id, valor_sistema: val, valor_final: mau || nl ? null : val, situacao: mau || nl ? "divergente" : "ok", divergencia: mau ? "valor" : nl ? "nao_lancado" : null, pedido_id: P.id, direcao: dir, ...(mau && i === 0 ? { explicacao: "O salão pediu para descarregar pelos fundos; precisei de um ajudante e mais uma hora.", explicacao_em: new Date().toISOString() } : {}) }); }
          if (rel) { await adm.from("frete_relatorios").update({ total_informado: tot }).eq("id", rel.id); if (!div) finalizar.push(rel.id); } } }
      for (const r of finalizar) C.sql(`select set_config('request.jwt.claims', json_build_object('sub','${E.gestora.id}','role','authenticated')::text, true), frete_relatorio_finalizar('${r}');`);
      return n + " fretes, " + finalizar.length + " relatórios fechados"; })]);
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
