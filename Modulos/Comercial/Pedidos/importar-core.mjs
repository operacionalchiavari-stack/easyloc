// Importação dos pedidos do sistema anterior (dez/2026): casa o que a Helena leu no PDF com o nosso cadastro e monta o
// pedido no mesmo formato que a tela do pedido grava (js/pedido/pedido.mjs, montarPayloadPedido). Sem DOM: testado em node.
export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const limpar = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const VAZIAS = new Set("de da do das dos e com em o a kit".split(" "));
const semMedidas = (v) => String(v || "").replace(/\(\s*[LAPD]\s*\)\s*[\d.,]+\s*m?/gi, " ").replace(/\d+(?:[.,]\d+)?\s*[lap]\b/gi, " ").replace(/\s[xX](?=\s|$)/g, " ").replace(/-\s*KIT\b.*$/i, " ").replace(/\(\d{3,}\)/g, " ").replace(/^\s*\*+/, " ");
export const nomeLimpo = (v) => limpar(semMedidas(v));
const palavras = (v) => new Set(nomeLimpo(v).split(" ").filter((p) => p && !VAZIAS.has(p)));
// {l,a,p} em metros, tanto de "0.40l X 0.92a" quanto de "(L) 0.4 m (A) 0.92 m"
export function medidas(v) {
  const m = {};
  for (const x of String(v || "").matchAll(/\(\s*([LAP])\s*\)\s*([\d.,]+)/gi)) m[x[1].toLowerCase()] = Number(x[2].replace(",", "."));
  for (const x of String(v || "").matchAll(/(\d+(?:[.,]\d+)?)\s*([lap])\b/gi)) m[x[2].toLowerCase()] ??= Number(x[1].replace(",", "."));
  return m;
}
const medidasDiferem = (a, b) => ["l", "a", "p"].some((k) => a[k] > 0.011 && b[k] > 0.011 && Math.abs(a[k] - b[k]) > 0.021);

// "Entrepôsto", "Retta", "Bege/Beige": uma letra trocada na leitura não é outro item.
function quase(a, b) {
  if (a === b) return true;
  if (a.length < 4 || b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
const mesmasPalavras = (a, b) => a.size === b.size && [...a].every((p) => b.has(p) || [...b].some((x) => !a.has(x) && quase(p, x)));

export function prepararItens(itens) {
  return itens.map((i) => ({ ...i, _nome: nomeLimpo(i.descricao_total || i.produto), _pal: palavras(i.descricao_total || i.produto), _med: medidas(i.descricao_total) }));
}
export const medidasSublocado = (i) => ["L", "A", "P"].map((k, n) => `(${k}) ${Number([i.largura, i.altura, i.profundidade][n]) || 0} m`).join(" ");
export function prepararSublocados(itens) {
  return prepararItens(itens.map((i) => ({ ...i, tipo: "Sublocado", descricao_total: i.produto, _sublocado: true })))
    .map((i) => ({ ...i, _med: medidas(medidasSublocado(i)) }));
}
// Marcadores explícitos impedem reservar uma peça do acervo por engano.
export function casarLinha(linha, itens, sublocados = [], codigos = {}) {
  const texto = limpar(`${linha.descricao} ${linha.observacao || ""}`);
  const fornecedor = /\bvimoso\b/.test(texto) ? "vimoso" : "";
  const marcada = Boolean(fornecedor || /\bsublocad[oa]s?\b|\bsublocacao\b/.test(texto));
  const limpa = { ...linha, descricao: String(linha.descricao || "").replace(/\b(?:vimoso|sublocad[oa]s?|subloca[çc][aã]o)\b/gi, " ").replace(/\(\s*\)/g, " ").replace(/\s+-\s*$/, "") };
  const parceiros = fornecedor ? sublocados.filter((i) => limpar(i.fornecedor_nome).includes(fornecedor)) : sublocados;
  const propria = casarItem(linha, itens, codigos), terceira = casarItem(limpa, parceiros);
  if (marcada) return terceira;
  if (propria.certeza === "certa" && terceira.certeza === "certa") return { item: null, certeza: "duvida", motivo: "Existe no acervo e em sublocação: escolha a origem", opcoes: [propria.item, terceira.item] };
  if (propria.certeza === "certa") return propria;
  if (terceira.certeza === "certa") return terceira;
  if (propria.certeza === "nenhuma" && terceira.opcoes.length) return terceira;
  return propria;
}
// { item, certeza: 'certa' | 'duvida' | 'nenhuma', motivo, opcoes: [itens parecidos] }
export function casarItem(linha, itens, codigos = {}) {
  const nome = nomeLimpo(linha.descricao), pal = palavras(linha.descricao), med = medidas(linha.descricao);
  const opcoes = itens.map((i) => {
    let comuns = 0; for (const p of pal) if (i._pal.has(p)) comuns++;
    return { i, n: (2 * comuns) / ((pal.size + i._pal.size) || 1) - (medidasDiferem(med, i._med) ? 0.08 : 0) - (i.ativo === false ? 0.05 : 0) - (i.tipo === "Componente" ? 0.05 : 0) };
  }).filter((o) => o.n > 0.35).sort((a, b) => b.n - a.n).slice(0, 6);
  const lista = opcoes.map((o) => o.i);
  const aprendido = linha.codigo && itens.find((i) => i.id === codigos[linha.codigo]);
  if (aprendido && opcoes.find((o) => o.i === aprendido)?.n > 0.6) return { item: aprendido, certeza: "certa", motivo: "", opcoes: lista };
  const iguais = itens.filter((i) => i._nome === nome && i.ativo !== false && i.tipo !== "Componente" && !medidasDiferem(med, i._med));
  if (nome && iguais.length === 1) return { item: iguais[0], certeza: "certa", motivo: "", opcoes: lista };
  if (iguais.length > 1) return { item: null, certeza: "duvida", motivo: "Há mais de um item com esse nome", opcoes: iguais };
  const parecidos = itens.filter((i) => i.ativo !== false && i.tipo !== "Componente" && !medidasDiferem(med, i._med) && mesmasPalavras(pal, i._pal));
  if (parecidos.length === 1) return { item: parecidos[0], certeza: "certa", motivo: "", opcoes: lista };
  const fora = nome && itens.find((i) => i._nome === nome);
  if (fora) return { item: fora, certeza: "duvida", motivo: fora.ativo === false ? "Este item está inativo no cadastro" : fora.tipo === "Componente" ? "No cadastro ele é uma peça de kit (componente)" : "As medidas são diferentes", opcoes: lista };
  if (aprendido) return { item: aprendido, certeza: "duvida", motivo: "O código é conhecido, mas o nome está diferente", opcoes: lista };
  if (opcoes[0]?.n >= 0.8) return { item: opcoes[0].i, certeza: "duvida", motivo: medidasDiferem(med, opcoes[0].i._med) ? "As medidas são diferentes" : "O nome não é exatamente igual", opcoes: lista };
  return { item: null, certeza: "nenhuma", motivo: "Não achei este item no cadastro", opcoes: lista };
}

const foneIgual = (a, b) => { const x = String(a || "").replace(/\D/g, ""), y = String(b || "").replace(/\D/g, ""); return x.length >= 8 && y.length >= 8 && x.slice(-8) === y.slice(-8); };
const GENERICAS = new Set("decor decoracao decoracoes eventos evento flor flores design studio cerimonial casa pousada hotel fazenda sitio espaco villa vila residencia hospedagem resort centro nacional parque convencoes rio janeiro clube club praia serra monte santa santo sao castelo mansao solar".split(" "));
export function casarNome(nome, cadastro, { telefone = "" } = {}) {
  const alvo = limpar(nome); if (!alvo) return { registro: null, certeza: "nenhuma", opcoes: [] };
  const pal = [...palavras(nome)];
  const opcoes = cadastro.map((c) => {
    const n = limpar(c.nome_razao), p = palavras(c.nome_razao);
    const peso = (x) => (GENERICAS.has(x) ? 0.25 : 1);
    let comuns = 0, total = 0; for (const x of pal) total += peso(x); for (const x of p) { total += peso(x); if (pal.includes(x)) comuns += 2 * peso(x); }
    return { c, n: n === alvo ? 2 : comuns / (total || 1) + (telefone && foneIgual(telefone, c.telefone) ? 0.6 : 0) };
  }).filter((o) => o.n >= 0.4).sort((a, b) => b.n - a.n);
  const [um, dois] = opcoes;
  const certa = um && (um.n >= 2 || um.n >= 1.2) && !(dois && dois.n >= um.n - 0.05);
  return { registro: um && um.n >= 0.75 ? um.c : null, certeza: certa ? "certa" : um && um.n >= 0.75 ? "duvida" : "nenhuma", opcoes: opcoes.slice(0, 6).map((o) => o.c) };
}

// "Parece ser": até 4 cadastros para a pessoa vincular com um clique — pelo nome, pelo telefone (cliente) ou pela rua e número (local).
export function parecidos(nome, cadastro, { telefone = "", endereco = "" } = {}) {
  const lista = new Set(casarNome(nome, cadastro, { telefone }).opcoes);
  if (telefone) for (const c of cadastro) if (foneIgual(telefone, c.telefone)) lista.add(c);
  const rua = (v) => new Set(limpar(String(v || "").split(/,| - /)[0]).split(" ").filter((x) => x.length > 2 && !/^(rua|avenida|estrada|rodovia|alameda|das|dos)$/.test(x)));
  const r = rua(endereco), numero = (String(endereco).split(",")[1] || "").match(/\d+/)?.[0];
  if (r.size && numero) for (const c of cadastro) if (new RegExp(`\\b${numero}\\b`).test(`${c.endereco || ""} ${c.numero_endereco || ""}`)) { const x = rua(c.endereco); if ([...r].every((t) => x.has(t))) lista.add(c); }
  const alvo = limpar(nome).split(" ").filter((x) => x.length > 3 && !GENERICAS.has(x));
  if (lista.size < 4) for (const c of cadastro) if (lista.size < 4 && alvo.some((t) => limpar(c.nome_razao).split(" ").some((y) => quase(t, y)))) lista.add(c);
  return [...lista].slice(0, 4);
}

// "Pedido de orçamento - 1870_2 - Purpurata Decor - 28.08.2027 - Pousada Brisa da Serra.pdf": segunda fonte para pegar erro de leitura
export function lerNomeArquivo(nome) {
  const m = String(nome || "").match(/-\s*(\d+)(?:_\d+)?\s*-\s*(.+?)\s*-\s*(\d{2})\.(\d{2})\.(\d{4})\s*-\s*(.+?)(?:\s*\(\d+\))?\.pdf$/i);
  return m ? { numero: m[1].replace(/^0+/, ""), cliente: m[2], data: `${m[5]}-${m[4]}-${m[3]}`, local: m[6] } : null;
}
// Vínculo feito numa conferência vale para os próximos PDFs: o mesmo nome (e, no local, o mesmo endereço) já vem vinculado.
export const chaveVinculo = (nome, endereco = "") => limpar(nome) && limpar(nome + " | " + (endereco || ""));
// Versão do orçamento: o número depois da barra ("1764/3", "1764_3" → "3"). Sem barra: "".
export const versaoDoNumero = (n) => (String(n || "").match(/^\s*\d+\s*[\/_]\s*(\d+)/) || [])[1]?.replace(/^0+(?=\d)/, "") || "";
export const versaoDoPedido = (leitura, arquivo = "") => versaoDoNumero(leitura?.numero) || versaoDoNumero((String(arquivo).match(/-\s*(\d+\s*[\/_]\s*\d+)\s*-/) || [])[1]);
export const numeroBase = (n) => String(n || "").split(/[\/_]/)[0].replace(/\D/g, "").replace(/^0+(?=\d)/, "");
export const TIPOS_EVENTO = ["Casamento", "Pré-wedding", "Noivado", "Bodas", "Aniversário", "15 Anos", "Batizado", "Chá de Bebê", "Formatura", "Corporativo", "Almoço", "Natal", "Réveillon", "Editorial", "Ensaio", "Filmagem", "Outro"];
// Ordem importa: o mais específico primeiro ("pré-wedding" antes de "casamento", "noivado" antes de "noivos").
const TIPOS = [[/pre ?wedding/, "Pré-wedding"], [/noivado/, "Noivado"], [/bodas/, "Bodas"], [/casament|wedding|noiv/, "Casamento"], [/15 anos|debut/, "15 Anos"],
  [/anivers/, "Aniversário"], [/batizad/, "Batizado"], [/cha de bebe|cha bebe|cha revelacao/, "Chá de Bebê"], [/formatura/, "Formatura"],
  [/reveillon|ano novo/, "Réveillon"], [/natal/, "Natal"], [/almoco/, "Almoço"], [/filmage/, "Filmagem"], [/ensaio/, "Ensaio"], [/editorial/, "Editorial"],
  [/corporat|empres|congres|confraterniz/, "Corporativo"]];
export const tipoEvento = (t) => (TIPOS.find(([r]) => r.test(limpar(t))) || [0, t ? "Outro" : ""])[1];
// Nome da lista que corresponde a um valor gravado antes (ex.: "Aniversario" → "Aniversário").
export const tipoEventoNome = (t) => TIPOS_EVENTO.find((x) => limpar(x) === limpar(t)) || t || "";
const somarDias = (iso, d) => { const x = new Date(iso + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };

// "30% + 70% / Transferência/ Pix" → 2 pagamentos com valor; as datas são só sugestão (quitar 10 dias antes do evento,
// regra 4 do próprio PDF) e precisam ser conferidas.
export function parcelasDoTexto(texto, total, dataEvento, hoje) {
  if (!(r2(total) > 0)) return [];
  const pcts = [...String(texto || "").matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => Number(m[1].replace(",", ".")));
  const usar = pcts.length && Math.abs(pcts.reduce((a, b) => a + b, 0) - 100) < 0.01 ? pcts : [100];
  const metodo = /pix/i.test(texto) ? "PIX" : /transf/i.test(texto) ? "Transferencia" : /boleto/i.test(texto) ? "Boleto" : /cart/i.test(texto) ? "Cartao" : "PIX";
  let resta = r2(total);
  const fim = dataEvento ? somarDias(dataEvento, -10) : hoje;
  return usar.map((p, i) => {
    const valor = i === usar.length - 1 ? resta : r2(total * p / 100); resta = r2(resta - valor);
    return { valor, metodo, vencimento: i === usar.length - 1 ? (fim > hoje ? fim : hoje) : hoje };
  });
}

// Serviços do PDF (montagem extra, baldeação…) viram serviços do pedido. Os do bloco "Serviços" já estão somados na montagem
// do PDF, então saem dela; os cobrados por fora (outros_valores) só entram. Montagem/desmontagem extra vai para o cronograma
// (servicos_adicionais.etapa_operacao) e por isso exige data e horário.
// A Helena às vezes lê o mesmo serviço no bloco "Serviços" e de novo em "outros valores" (pedido 1902, dez/2026): o que
// repete um serviço (mesmo valor e mesma descrição) não conta duas vezes.
export function outrosSemRepetir(leitura) {
  const serv = (leitura?.servicos || []).map((s) => ({ d: limpar(s.descricao).replace(/\(?outros\)?/g, "").trim(), v: r2(Number(s.valor_total ?? s.quantidade * s.valor_unitario) || 0) }));
  return (leitura?.outros_valores || []).filter((o) => { const d = limpar(o.descricao).replace(/\(?outros\)?/g, "").trim(), v = r2(o.valor); return !serv.some((s) => Math.abs(s.v - v) < 0.01 && (s.d.includes(d) || d.includes(s.d))); });
}
export function servicosDoPdf(leitura, catalogo = []) {
  const tipo = (t) => { const x = limpar(t), chave = /desmont/.test(x) ? "desmont" : /montag/.test(x) ? "montag" : /baldea|translad|traslad/.test(x) ? "baldea" : ""; return chave && catalogo.find((s) => { const n = limpar(s.nome); return n.includes(chave) && (chave !== "montag" || !n.includes("desmont")); }); };
  const um = (descricao, observacao, quantidade, valor) => { const s = tipo(descricao), nome = `${descricao} ${observacao || ""}`.replace(/\(OUTROS\)/gi, " ").replace(/\(\*\)/g, " · ").replace(/\s+/g, " ").replace(/^[\s·]+|[\s·]+$/g, ""); return { nome, servico_id: s?.id || "", etapa: s?.etapa_operacao || "", quantidade: quantidade || 1, valor: r2(valor), data: "", hora: "" }; };
  return [...(leitura.servicos || []).map((s) => ({ ...um(s.descricao, s.observacao, s.quantidade, s.valor_unitario), na_montagem: true })), ...outrosSemRepetir(leitura).map((o) => ({ ...um(o.descricao, "", 1, o.valor), na_montagem: false }))];
}

// Leituras antigas também trazem a escolha apenas no recado: "*** VERDE PADRÃO ***".
export function personalizacaoDaLinha(i) {
  const obs = String(i.observacao || ""), marcada = obs.match(/\*{2,}\s*(.+?)\s*\*{2,}/)?.[1] || "";
  const explicita = obs.match(/(?:personaliza[çc][aã]o|customiza[çc][aã]o)\s*[:\-]\s*(.+)/i)?.[1];
  const recado = /\b(entreg|colet|retir|montag|desmont|separ|confer|nao|não|usar)/i.test(marcada);
  const escolha = marcada && !recado && (/customiz|personaliz/i.test(i.descricao) || /\b(verde|azul|vermelh|amarel|branc|pret|rosa|bege|linho|veludo|suede|sarja|tecido|pintura)/i.test(marcada)) ? marcada : "";
  const texto = String(i.personalizacao_nome || explicita || escolha).replace(/\*+/g, "").trim();
  const dinheiro = texto.match(/(?:R\$|valor\s*[:=])\s*([\d.]+(?:,\d{1,2})?)/i);
  const valor = i.personalizacao_valor ?? (dinheiro ? Number(dinheiro[1].replace(/\./g, "").replace(",", ".")) : 0);
  return { nome: texto.replace(/\s*[-·|]?\s*(?:R\$|valor\s*[:=])\s*[\d.,]+(?:\s*\/\s*un\.?)?/i, "").trim().slice(0, 300), valor: r2(valor) };
}
export function completarPersonalizacoes(c) {
  let mudou = false;
  for (const a of c.ambientes) for (const i of a.itens) if (!i.personalizacao) {
    i.personalizacao = personalizacaoDaLinha(i);
    if (i.personalizacao.nome) mudou = true;
  }
  if (mudou && c.conferido) c.conferido.itens = false;
  return c;
}

// Estado inicial da conferência a partir da leitura + cadastro
export function montarConferencia(leitura, { itens, codigos, clientes, locais, hoje, arquivo = "", vinculos = { cliente: {}, local: {} }, servicos = [], sublocados = [] }) {
  const doNome = lerNomeArquivo(arquivo);
  const cli = casarNome(leitura.cliente, clientes, { telefone: leitura.telefone }), loc = casarNome(leitura.entrega?.local_nome || doNome?.local, locais);
  const lembrar = (achado, cadastro, id) => { const r = id && cadastro.find((x) => x.id === id); if (r) { achado.registro = r; achado.certeza = "certa"; } };
  lembrar(cli, clientes, vinculos.cliente[chaveVinculo(leitura.cliente)]);
  lembrar(loc, locais, vinculos.local[chaveVinculo(leitura.entrega?.local_nome, leitura.entrega?.endereco)]);
  const reservar = leitura.pre_reserva_ate && leitura.pre_reserva_ate >= hoje;
  const total = leitura.valor_total;
  return {
    numero: numeroBase(leitura.numero), versao: versaoDoPedido(leitura, arquivo), status: reservar ? "pre_reserva" : /^reservad|^confirmad|^aprovad/.test(limpar(leitura.situacao)) ? "aprovado" : "orcamento", pre_reserva_ate: leitura.pre_reserva_ate || "",
    cliente_id: cli.registro?.id || "", cliente_certo: cli.certeza === "certa", telefone: cli.registro?.telefone || String(leitura.telefone || "").replace(/\D/g, ""),
    local_id: loc.registro?.id || "", local_certo: loc.certeza === "certa",
    tipo_evento: tipoEvento(leitura.tipo_evento), data_evento: leitura.data_evento, data_evento_fim: leitura.data_evento_fim && leitura.data_evento_fim > leitura.data_evento ? leitura.data_evento_fim : "",
    data_entrega: leitura.entrega?.data || "", hora_entrega: leitura.entrega?.hora || "", data_coleta: leitura.coleta?.data || "", hora_coleta: leitura.coleta?.hora || "",
    observacoes: leitura.observacoes || "", alertas: {},
    observacoes_entrega: "", servicos: servicosDoPdf(leitura, servicos),
    ambientes: leitura.ambientes.map((a) => ({ nome: a.nome, itens: a.itens.map((i) => {
      const m = casarLinha(i, itens, sublocados, codigos);
      return { ...i, personalizacao: personalizacaoDaLinha(i), item_id: m.item?._sublocado ? "" : m.item?.id || "", terceirizado_id: m.item?._sublocado ? m.item.id : "", certo: m.certeza === "certa", motivo: m.motivo, servico: false };
    }) })),
    frete: leitura.valor_frete, montagem: r2(leitura.valor_montagem - servicosNaMontagem(leitura)), desconto: leitura.desconto,
    parcelas: parcelasDoTexto(leitura.condicoes_pagamento, total, leitura.data_evento, hoje), conferido: {},
  };
}

// Tirar um serviço na conferência (21/12/2026): o que veio somado na montagem do PDF volta para a montagem (o total
// continua igual ao PDF); o cobrado por fora só sai. Rascunho antigo sem a marca: vale o que o PDF tinha no bloco Serviços.
export function tirarServico(c, n, leitura) {
  const s = c.servicos?.[n]; if (!s) return c;
  const naMontagem = s.na_montagem ?? Boolean(leitura?.servicos?.length);
  if (naMontagem) c.montagem = r2(Number(c.montagem || 0) + s.quantidade * s.valor);
  c.servicos.splice(n, 1);
  return c;
}
export const servicosNaMontagem = (l) => r2((l.servicos || []).reduce((s, x) => s + x.quantidade * x.valor_unitario, 0));
// Diárias (21/12/2026): evento de vários dias cobra a locação por diária (10/01 a 14/01 = 4). c.diarias guarda o número
// mudado à mão; sem ele, vem das datas.
export function diariasAuto(c) {
  const ini = c?.data_evento, fim = c?.data_evento_fim;
  if (!ini || !fim || fim <= ini) return 1;
  return Math.max(1, Math.round((Date.parse(fim + "T12:00:00") - Date.parse(ini + "T12:00:00")) / 864e5));
}
export const diariasDe = (c) => { const n = Math.round(Number(c?.diarias)); return n >= 1 ? n : diariasAuto(c); };
export function totais(c) {
  let locacao = 0, servicos = 0; const d = diariasDe(c);
  for (const a of c.ambientes) for (const i of a.itens) { if (i.servico) servicos += r2(i.quantidade * i.valor_unitario); else locacao += r2(i.quantidade * i.valor_unitario * d); }
  for (const s of c.servicos || []) servicos += r2(s.quantidade * s.valor);
  const bruto = r2(locacao + servicos + c.frete + c.montagem);
  return { locacao: r2(locacao), servicos: r2(servicos), bruto, total: r2(bruto - (Number(c.desconto) || 0)), parcelas: r2(c.parcelas.reduce((s, p) => s + (Number(p.valor) || 0), 0)) };
}

// Lista do que impede o OK: [{ secao, texto }]
// Pedido extra (21/12/2026): c.extra = true marca o PDF como extra do pedido que já está no sistema com o mesmo número.
// principal = { id, numero_pedido, status_comercial, pedido_origem_id, data_coleta } (null enquanto não foi achado).
export const RESERVADO = ["aprovado", "finalizado", "enviado"];
export function pendenciasExtra(c, principal) {
  if (!c.extra) return [];
  if (!principal) return [`Importe primeiro o pedido ${c.numero || "principal"}: o extra só entra depois dele`];
  if (principal.pedido_origem_id) return [`O pedido ${principal.numero_pedido} já é um pedido extra`];
  const p = [];
  if (!RESERVADO.includes(principal.status_comercial)) p.push(`O pedido ${principal.numero_pedido} precisa estar Reservado para receber um extra`);
  if (c.data_entrega && principal.data_coleta && c.data_entrega > principal.data_coleta) p.push("A entrega do extra precisa ser até a coleta do pedido principal");
  return p;
}
export function pendencias(c, leitura, { hoje, numeros = new Set(), arquivo = "", principal = null }) {
  const p = [], add = (secao, texto) => p.push({ secao, texto });
  if (!/^\d+$/.test(c.numero)) add("dados", "Informe o número do pedido"); else if (!c.extra && numeros.has(c.numero)) add("dados", `Já existe o pedido ${c.numero} no sistema`);
  for (const t of pendenciasExtra(c, principal)) add("dados", t);
  const doNome = lerNomeArquivo(arquivo);
  if (doNome && c.data_evento && doNome.data !== c.data_evento && !c.alertas?.data) add("dados", "A data do evento é diferente da data no nome do arquivo: confirme no PDF");
  if (doNome && c.numero && doNome.numero !== c.numero && !c.alertas?.numero) add("dados", "O número é diferente do nome do arquivo: confirme no PDF");
  if (/cancelad/.test(limpar(leitura.situacao)) && !c.alertas?.cancelado) add("dados", "No PDF este pedido está cancelado: descarte ou confirme");
  if (!c.cliente_id) add("dados", "Escolha o cliente"); else if (!c.cliente_certo) add("dados", "Confirme se o cliente é este mesmo");
  if (!c.local_id) add("dados", "Escolha ou cadastre o local"); else if (!c.local_certo) add("dados", "Confirme se o local é este mesmo");
  if (!c.tipo_evento) add("dados", "Escolha o tipo de evento");
  if (!c.extra && !/^\d+$/.test(String(c.versao ?? "").trim())) add("dados", "Informe a versão do pedido");
  if (!c.data_evento) add("dados", "Informe a data do evento"); if (!c.data_entrega) add("dados", "Informe a data de entrega"); if (!c.hora_entrega) add("dados", "Informe o horário da entrega"); if (!c.data_coleta) add("dados", "Informe a data de coleta"); if (!c.hora_coleta) add("dados", "Informe o horário da coleta");
  if (!c.extra && c.data_entrega && c.data_evento && c.data_entrega > c.data_evento) add("dados", "A entrega está depois do evento");
  if (c.data_coleta && c.data_evento && c.data_coleta < (c.data_evento_fim || c.data_evento)) add("dados", "A coleta está antes do fim do evento");
  if (c.status === "pre_reserva" && (!c.pre_reserva_ate || c.pre_reserva_ate < hoje)) add("dados", "A validade da pré-reserva precisa ser de hoje em diante");
  for (const a of c.ambientes) for (const i of a.itens) {
    if (i.servico) continue;
    if (!i.item_id && !i.terceirizado_id) add("itens", `${a.nome}: escolha o item de "${i.descricao.slice(0, 50)}"`); else if (!i.certo) add("itens", `${a.nome}: confirme "${i.descricao.slice(0, 50)}"`);
    if (!(i.quantidade > 0)) add("itens", `${a.nome}: quantidade de "${i.descricao.slice(0, 50)}"`);
    const pers = i.personalizacao;
    if (pers?.nome && (!Number.isFinite(Number(pers.valor)) || pers.valor < 0 || pers.valor > i.valor_unitario)) add("itens", `${a.nome}: revise o valor da personalização de "${i.descricao.slice(0, 50)}"`);
    if (!pers?.nome && Number(pers?.valor)) add("itens", `${a.nome}: informe o nome da personalização`);
  }
  for (const s of c.servicos || []) if (s.etapa && (!s.data || !s.hora)) add("itens", `Informe a data e o horário do serviço "${s.nome.slice(0, 40)}"`);
  const t = totais(c);
  if (leitura.valor_total && Math.abs(t.total - leitura.valor_total) > 0.05 && !c.alertas?.total) add("valores", `O total (${t.total.toFixed(2)}) está diferente do PDF (${leitura.valor_total.toFixed(2)}): confira ou confirme a mudança`);
  for (const a of c.ambientes) if (!a.itens.length) add("itens", `O ambiente "${a.nome}" está sem itens: inclua um item ou tire o ambiente`);
  if (Math.abs(t.parcelas - t.total) > 0.009) add("valores", "A soma dos pagamentos não bate com o total");
  // Pedido zerado (100% de desconto, cortesia): não tem pagamento; parcela em branco é ignorada (dez/2026).
  if (c.parcelas.some((x) => (t.total > 0.009 || Number(x.valor) > 0) && (!x.vencimento || !(x.valor > 0)))) add("valores", "Complete a data e o valor dos pagamentos");
  if (c.desconto > t.locacao) add("valores", "O desconto é maior que a locação");
  for (const [s, n] of [["dados", "os dados"], ["itens", "os itens"], ["valores", "os valores e pagamentos"]]) if (!c.conferido?.[s]) add(s, `Marque "Conferi ${n}"`);
  return p;
}

// { pedido, itens, codigos } para pedido_importacao_confirmar
export function montarPedido(c, leitura, { empresa, porId, cliente, local, uuid, sublocadosPorId = new Map(), principal = null }) {
  if (c.extra && !principal) throw new Error(`Importe primeiro o pedido ${c.numero}`);
  const t = totais(c), porItem = new Map(), codigos = [], servicos = [], operacionais = [], terceirizados = [];
  const ambientes = c.ambientes.map((a) => {
    const linhas = new Map(), ambienteId = uuid();
    for (const i of a.itens) {
      if (i.terceirizado_id && !i.servico) {
        const cad = sublocadosPorId.get(i.terceirizado_id);
        if (!cad || cad.ativo === false) throw new Error(`Revise o item sublocado: ${i.descricao}`);
        terceirizados.push({ id: uuid(), terceirizado_id: cad.id, nome: cad.produto, foto: cad.foto_url || "", medidas: medidasSublocado(cad), codigo: cad.codigo || "", fornecedor_id: cad.fornecedor_id, fornecedor_nome: cad.fornecedor_nome || "", nome_fornecedor: cad.nome_fornecedor || "", ambiente_id: ambienteId, quantidade: i.quantidade, valor: r2(i.valor_unitario), valor_reposicao: Number(i.valor_reposicao) || Number(cad.valor_reposicao) || 0, custo: Number(cad.custo) || 0 });
        continue;
      }
      if (i.servico) { servicos.push({ id: uuid(), servico_id: null, nome: i.descricao, quantidade: i.quantidade, valor: r2(i.valor_unitario) }); continue; }
      const pers = i.personalizacao, valorPers = pers?.nome ? r2(pers.valor) : 0;
      if (valorPers < 0 || valorPers > i.valor_unitario) throw new Error("Revise o valor da personalização");
      const chave = JSON.stringify([i.item_id, pers?.nome || "", valorPers]);
      const linha = linhas.get(chave) || { id: uuid(), item_id: i.item_id, quantidade: 0, ...(pers?.nome ? { personalizacao_nome: pers.nome, personalizacao_descricao: pers.nome, personalizacao_valor: valorPers, personalizacao_escolhas: {}, personalizacao_importada: true } : {}) };
      linha.quantidade += i.quantidade; linhas.set(chave, linha);
      const g = porItem.get(i.item_id) || { q: 0, v: 0, obs: [] }; g.q += i.quantidade; g.v += i.quantidade * (i.valor_unitario - valorPers); if (i.valor_reposicao) g.rep = i.valor_reposicao;
      if (i.observacao) g.obs.push(`${a.nome}: ${i.observacao}`); porItem.set(i.item_id, g);
      if (i.codigo) codigos.push({ codigo: i.codigo, item_id: i.item_id });
    }
    return { id: ambienteId, nome: a.nome, itens: [...linhas.values()], renders: [], notas: a.itens.filter((i) => i.observacao).map((i) => `${i.descricao}: ${i.observacao}`).join("\n") };
  });
  for (const s of c.servicos || []) servicos.push({ id: uuid(), servico_id: s.servico_id || null, nome: s.nome, quantidade: s.quantidade, valor: r2(s.valor), ...(s.etapa ? { etapa: s.etapa, data: s.data, hora: s.hora } : {}) });
  const itens = [...porItem].map(([id, g], index) => {
    const i = porId.get(id), nome = i.descricao_total || i.produto;
    if (g.obs.length) { const texto = g.obs.join(" · "); operacionais.push({ index, item_id: id, codigo_item: i.codigo || "", item_nome: nome, texto, observacoes: { separacao: texto, entrega: "" }, destinos: { separacao: true, entrega: false } }); }
    return { item_id: id, item_nome: nome, codigo_item: i.codigo || "", foto_url: i.foto_url || "", quantidade_solicitada: g.q, valor_locacao: g.v / g.q, valor_reposicao: g.rep || Number(i.valor_reposicao) || 0,
      volume_cubico: Number(i.volume_cubico) || 0, quantidade_separada: 0, tipo_controle: "quantidade", status: "pendente" };
  });
  const customizacoes = r2(ambientes.flatMap((a) => a.itens).reduce((s, i) => s + i.quantidade * (i.personalizacao_valor || 0), 0));
  const dPed = diariasDe(c);
  const valorTerceiros = r2(terceirizados.reduce((s, i) => s + i.quantidade * i.valor, 0) * dPed);
  const parcelas = t.total > 0.009 ? c.parcelas : c.parcelas.filter((p) => Number(p.valor) > 0);
  const motivo = "Valor do orçamento do sistema anterior (nº " + (leitura.numero || c.numero) + ")", n = parcelas.length, locacao = r2(t.locacao + t.servicos), desconto = r2(c.desconto);
  return { itens, codigos, pedido: {
    // pedido extra: o banco numera (1845/2…) e copia cliente, local, evento e coleta do principal
    ...(c.extra && principal ? { pedido_origem_id: principal.id } : {}),
    empresa_id: empresa, atualizado_em: new Date().toISOString(), numero_pedido: c.numero, cliente_id: cliente.id, cliente_nome: cliente.nome_razao, contato_cliente: c.telefone || cliente.telefone || "",
    tipo_evento: c.tipo_evento, local_id: local.id, local_nome: local.nome_razao, data_evento: c.data_evento, data_evento_fim: c.data_evento_fim || null,
    data_entrega: c.data_entrega, data_coleta: c.data_coleta, data_hora: c.data_evento + "T12:00:00", valor_total: t.bruto, status_comercial: c.status, pre_reserva_ate: c.status === "pre_reserva" ? c.pre_reserva_ate : null,
    observacoes: {
      origem: "importado", projeto_comercial: { id: uuid(), noivos: cliente.nome_razao, status: "rascunho", data_evento: c.data_evento, data_evento_fim: c.data_evento_fim || null, local_evento: local.nome_razao, dados: { ambientes, plantas: [], servicos, terceirizados } },
      versao_pedido: c.extra ? "" : String(c.versao ?? "").trim(), clientes_finais: [], tem_contrato: c.status !== "aprovado", bv: null, observacoes_entrega: c.observacoes_entrega || "", observacoes_coleta: "", observacoes_separacao: c.observacoes || "", financeiro: String(c.obs_financeiro ?? leitura.condicoes_pagamento ?? "").trim(),
      parcelas_financeiras: parcelas.map((p, i) => ({ numero: String(i + 1), tipo: n === 1 ? "Pagamento" : `Pagamento ${i + 1} de ${n}`, vencimento: p.vencimento, valor: r2(p.valor), recebido: 0, metodo: p.metodo, status: "Programado", componente: "pedido" })),
      pagamento_config: { metodo: parcelas[0]?.metodo || "PIX", diaFixo: "", entrada: "0", parcelas: String(n), dataEntrada: "", abatidoBV: "0", descontoBV: "0", creditoCliente: "0", descontoBvPedido: 0, usoSaldoConta: false, descontoFixo: null,
        descontosAreas: { locacao: desconto, frete: 0, montagem: 0, customizacao: 0 }, descontoComercial: desconto, descontoComercialArea: desconto ? "locacao" : "" },
      itens_operacionais: operacionais, itens_comerciais: itens,
      logistica_snapshot: { km: Number(local.distancia_galpao_km) || 0, distancia: local.distancia_galpao_texto || "" },
      logistica_manual: { frete: { valor: r2(c.frete), observacao: motivo }, montagem: { valor: r2(c.montagem), observacao: motivo } },
      diarias: { qtd: dPed, manual: Math.round(Number(c.diarias)) >= 1 && Math.round(Number(c.diarias)) !== diariasAuto(c) },
      valores: { diarias: dPed, locacao, locacao_bv: r2(t.locacao - valorTerceiros - customizacoes * dPed), customizacoes, servicos: t.servicos, terceirizados: valorTerceiros, frete: r2(c.frete), montagem: r2(c.montagem), frete_bruto: r2(c.frete), frete_desconto: 0, montagem_bruto: r2(c.montagem), montagem_desconto: 0, subtotal: t.locacao, total: t.bruto },
      horario_entrega: c.hora_entrega || "", horario_coleta: c.hora_coleta || "", horarios_pedido: { entrega: c.hora_entrega || "", coleta: c.hora_coleta || "" },
    },
  } };
}
