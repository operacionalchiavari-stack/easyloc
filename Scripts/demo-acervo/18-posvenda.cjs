// Etapa 18: pós-venda. As ligações são agrupadas como o sistema faria ao longo dos meses (1 dia depois da posição final e
// pelo menos 15 dias entre ligações para o mesmo cliente), registradas pelo Comercial e datadas no dia em que ocorreriam.
const C = require("./comum.cjs"); const S = process.env.DEMO_SENHA, EMP = C.EMPRESA, D = C.dia;
(async () => {
  const E = C.lerEstado(), eq = E.equipe;
  if (E.posvenda?.ok) return console.log("já feito");
  const cs = {}; for (const n of ["Larissa Mendes", "Rafael Nogueira"]) cs[n] = (await C.sessaoDe(eq[n].email, S)).client;
  const call = async (n, f, a) => { const { data, error } = await cs[n].rpc(f, a); if (error) throw Error(f + ": " + error.message); return data; };
  const ps = C.check(await C.admin.from("separacoes_pedidos").select("id,numero_pedido,cliente_id,cliente_nome,contato_cliente,data_coleta,fin_posicoes_finais!inner(status,confirmado_em)").eq("empresa_id", EMP).eq("fin_posicoes_finais.status", "confirmado"));
  const conf = (p) => { const f = p.fin_posicoes_finais; return (Array.isArray(f) ? f[0] : f).confirmado_em.slice(0, 10); };
  ps.sort((a, b) => conf(a).localeCompare(conf(b)));
  const dif = (a, b) => Math.round((new Date(a) - new Date(b)) / 864e5), G = {}, lig = [];
  for (const p of ps) { const c = (G[p.cliente_id] ||= []), ult = c.at(-1), dc = D(1, conf(p));
    if (ult && conf(p) <= ult.feita) { ult.ped.push(p); continue; }
    let disp = dc; if (ult && dif(dc, ult.feita) < 15) disp = D(15, ult.feita);
    const l = { ped: [p], disp, feita: D(1 + (lig.length % 3), disp), novo: !ult }; c.push(l); lig.push(l); }
  const hoje = D(0); let i = 0, n = { ok: 0, ruim: 0, aberta: 0 };
  const boas = ["Tudo dentro do combinado. A noiva elogiou muito o lounge.", "Cliente adorou as poltronas e pediu para deixar reservado para o próximo evento.", "Disse que a equipe foi cuidadosa com o piso do salão.", "Gostou da conferência na entrega, deu segurança.", "Quer conhecer as peças novas para os casamentos de maio.", "Sem reclamações. Pediu a tabela de 2027."];
  const ruins = [["coleta", "c2", "A coleta atrasou mais de uma hora e o salão cobrou hora extra.", "Conversado com o espaço; a hora extra foi abatida no próximo pedido.", true, { montagem: "Avisar o cliente quando a equipe atrasar para a coleta." }], ["moveis", "m3", "Duas cadeiras chegaram com o assento manchado.", "Enviado pedido de desculpas e desconto no próximo evento.", true, { triagem: "Conferir manchas nos assentos antes de embalar." }], ["entrega", "e3", "A equipe chegou 50 minutos depois do horário e faltou uma mesa lateral, que foi levada depois.", null, false, { carregamento: "Faltou uma mesa lateral no caminhão.", montagem: "Chegada com 50 minutos de atraso." }], ["retorno", "r2", "Quer falar com a gerência sobre um pacote para quatro casamentos em 2027.", null, false, {}], ["moveis", "m3", "O aparador chegou com um risco na lateral.", null, null, { triagem: "Risco na lateral do aparador." }]];
  let r = 0;
  // grava todas as ligações de uma vez (a rotina do sistema também cria ligações para pedidos sem nenhuma)
  for (const l of lig) l.id = require("crypto").randomUUID(); const q = (v) => v == null ? "null" : "'" + String(v).replace(/'/g, "''") + "'";
  C.sql(`begin; delete from posvenda_equipe_feedback where empresa_id='${EMP}'; delete from posvenda_contato_pedidos where contato_id in (select id from posvenda_contatos where empresa_id='${EMP}'); delete from posvenda_contatos where empresa_id='${EMP}';
   insert into posvenda_contatos(id,empresa_id,cliente_chave,cliente_id,cliente_nome,telefone,novo,disponivel_em,prazo) values ${lig.map((l) => { const p = l.ped[0]; return `('${l.id}','${EMP}','${p.cliente_id}','${p.cliente_id}',${q(p.cliente_nome)},${q(p.contato_cliente)},${l.novo},'${l.disp}','${D(5, l.disp)}')`; }).join(",")};
   insert into posvenda_contato_pedidos(contato_id,pedido_id) values ${lig.flatMap((l) => l.ped.map((p) => `('${l.id}','${p.id}')`)).join(",")}; commit;`);
  for (const l of lig) { i++; const quem = i % 3 ? "Larissa Mendes" : "Rafael Nogueira", p0 = l.ped[0];
    const ct = { id: l.id };
    const restam = lig.length - i;
    if (l.feita > hoje || restam < 4) { n.aberta++; if (restam === 2) { await call(quem, "posvenda_registrar", { p_empresa: EMP, p_contato: ct.id, p_acao: "nao_atendeu" }); } continue; }
    const ruim = i % 3 === 0 && r < ruins.length ? ruins[r++] : null;
    const resp = { atendimento: i % 5 ? "a1" : "a2", entrega: i % 6 === 1 ? "e2" : "e1", moveis: i % 7 === 2 ? "m2" : "m1", coleta: "c1", gostou: [["g1", "g3"], ["g2", "g5"], ["g3"], ["g4", "g5"]][i % 4], indicaria: i % 8 === 3 ? "i2" : "i1", retorno: "r1" }; if (ruim) resp[ruim[0]] = ruim[1];
    await call(quem, "posvenda_registrar", { p_empresa: EMP, p_contato: ct.id, p_acao: "concluir", p_respostas: resp, p_observacao: ruim ? ruim[2] : boas[i % boas.length] });
    if (ruim && Object.keys(ruim[5]).length) await call(quem, "posvenda_observacoes_setor", { p_empresa: EMP, p_contato: ct.id, p_obs: ruim[5] });
    if (ruim && ruim[4] !== null) await call(quem, "posvenda_tratativa", { p_empresa: EMP, p_contato: ct.id, p_responsavel: ruim[4] ? "Marcelo Braga" : "Fernanda Duarte", p_obs: ruim[3], p_concluir: ruim[4] });
    const et = C.check(await C.admin.from("operacao_etapas").select("tipo,operacao_etapa_pessoas(nome)").eq("pedido_id", p0.id).in("tipo", ["montagem", "desmontagem"]));
    const alvo = et.find((x) => x.tipo === (ruim?.[0] === "coleta" ? "desmontagem" : "montagem")), nomes = [...new Set((alvo?.operacao_etapa_pessoas || []).map((x) => x.nome))];
    if (nomes.length) await call(quem, "posvenda_equipe_marcar", { p_empresa: EMP, p_contato: ct.id, p_pedido: p0.id, p_etapa: alvo.tipo, p_nome: nomes[i % nomes.length], p_tipo: ruim && ["coleta", "entrega"].includes(ruim[0]) ? "negativo" : "elogio" });
    n[ruim ? "ruim" : "ok"]++; l.fim = l.feita; }
  const v = lig.filter((l) => l.fim).map((l, j) => `('${l.id}'::uuid,('${l.fim} ${String(10 + (j % 7)).padStart(2, "0")}:${(17 * j) % 50 + 10}'::timestamp at time zone 'America/Sao_Paulo'))`).join(",");
  C.sql(`create temp table z as select * from (values ${v}) x(id,w);
   update posvenda_contatos c set concluido_em=least(w,now()), ultima_tentativa_em=least(w,now()), created_at=c.disponivel_em, tentativas_log=(select jsonb_agg(x||jsonb_build_object('em',w)) from jsonb_array_elements(tentativas_log) x), tratativa_concluida_em=case when tratativa_concluida_em is not null then least(w+interval '2 days',now()) end from z where z.id=c.id;
   update posvenda_equipe_feedback f set criado_em=least(w,now()) from z where z.id=f.contato_id;`);
  C.gravarEstado({ posvenda: { ok: true } }); console.log("ok - pós-venda:", JSON.stringify(n), "de", lig.length, "ligações");
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
