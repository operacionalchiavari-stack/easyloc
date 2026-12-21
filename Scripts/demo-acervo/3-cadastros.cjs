// Etapa 3: decoradoras (com acesso ao catálogo e equipes), locais, fornecedores, sublocações (cópia com fotos),
// frota, freteiros, motoristas de aplicativo e freelancers.
const C = require("./comum.cjs");
const { chromium } = require("playwright");
const crypto = require("crypto");
const SENHA = process.env.DEMO_SENHA; if (!SENHA) throw Error("Defina DEMO_SENHA");
const DOM = "acervodemo.com.br";
const DEC = [
  { nome: "Mariana Albuquerque", pf: true, tel: "24998127745", email: "mariana@decor-demo.com.br", end: "Rua do Imperador, 288 - Centro, Petrópolis - RJ, 25620-000", estilo: ["Clássico", "Luxo"], orc: "Premium", comp: ["Detalhista"], bv: 10, excl: true },
  { nome: "Ateliê Flor de Lis", pf: false, tel: "24992214580", email: "contato@florde-lis-demo.com.br", end: "Estrada União e Indústria, 9153 - Itaipava, Petrópolis - RJ, 25730-745", estilo: ["Boho", "Rústico"], orc: "Intermediário", comp: ["Objetivo"], bv: 0 },
  { nome: "Bruna Campos Eventos", pf: false, tel: "21987451230", email: "bruna@brunacampos-demo.com.br", end: "Rua Visconde de Pirajá, 414 - Ipanema, Rio de Janeiro - RJ, 22410-002", estilo: ["Moderno", "Luxo"], orc: "Premium", comp: ["Exigente"], bv: 12, desconto: 5, excl: true },
  { nome: "Casa Lume Decoração", pf: false, tel: "24999031256", email: "ola@casalume-demo.com.br", end: "Rua Paulo Barbosa, 81 - Centro, Petrópolis - RJ, 25620-030", estilo: ["Moderno"], orc: "Intermediário", comp: ["Indeciso"], bv: 0 },
  { nome: "Patrícia Moreira", pf: true, tel: "24988765012", email: "patricia.moreira@decor-demo.com.br", end: "Rua Teresa, 1280 - Alto da Serra, Petrópolis - RJ, 25635-530", estilo: ["Clássico"], orc: "Econômico", comp: ["Objetivo"], bv: 0 },
  { nome: "Juliana Prado Design", pf: false, tel: "21996632104", email: "juliana@julianaprado-demo.com.br", end: "Av. das Américas, 4666 - Barra da Tijuca, Rio de Janeiro - RJ, 22640-102", estilo: ["Moderno", "Boho"], orc: "Premium", comp: ["Detalhista", "Exigente"], bv: 15, excl: true },
  { nome: "Studio Ramos Festas", pf: false, tel: "24992458871", email: "studio@ramosfestas-demo.com.br", end: "Rua Luiz Winter, 120 - Duarte da Silveira, Petrópolis - RJ, 25665-431", estilo: ["Rústico"], orc: "Intermediário", comp: ["Objetivo"], bv: 0 },
  { nome: "Carolina Vieira", pf: true, tel: "21991127730", email: "carolvieira@decor-demo.com.br", end: "Rua Duque de Caxias, 54 - Várzea, Teresópolis - RJ, 25953-020", estilo: ["Boho"], orc: "Intermediário", comp: ["Indeciso"], bv: 8 },
  { nome: "Renata Lins Decorações", pf: false, tel: "24988103347", email: "renata@renatalins-demo.com.br", end: "Estrada das Arcas, 1500 - Itaipava, Petrópolis - RJ, 25745-125", estilo: ["Clássico", "Luxo"], orc: "Premium", comp: ["Detalhista"], bv: 10, desconto: 8 },
  { nome: "Aline Duarte Eventos", pf: true, tel: "24999560218", email: "aline.duarte@decor-demo.com.br", end: "Rua Coronel Veiga, 870 - Coronel Veiga, Petrópolis - RJ, 25655-151", estilo: ["Moderno", "Rústico"], orc: "Econômico", comp: ["Objetivo"], bv: 0 },
  { nome: "Beatriz Nunes", pf: true, tel: "21994412288", email: "beatriz.nunes@decor-demo.com.br", end: "Rua Barão da Torre, 210 - Ipanema, Rio de Janeiro - RJ, 22411-000", estilo: ["Moderno"], orc: "Premium", comp: ["Objetivo"], bv: 0 },
  { nome: "Carla Lins", pf: true, tel: "24988103399", email: "carla.lins@decor-demo.com.br", end: "Estrada das Arcas, 1500 - Itaipava, Petrópolis - RJ, 25745-125", estilo: ["Clássico"], orc: "Premium", comp: ["Detalhista"], bv: 0 },
];
const EQUIPES = [["Equipe Juliana Prado", "Juliana Prado Design", [["Beatriz Nunes", "Assistente"]]], ["Equipe Renata Lins", "Renata Lins Decorações", [["Carla Lins", "Sócio(a)"]]]];
const LOC = [
  { nome: "Quinta das Araucárias", end: "Estrada das Arcas, 3920 - Itaipava, Petrópolis - RJ, 25745-125", num: "3920", lat: -22.3921, lng: -43.1239, tipo: "Casa de Festa", orc: "Premium", obs: ["Caminhão para em frente"], part: "Gramado com irrigação automática: o caminhão não pode entrar no gramado. Descarregar no estacionamento." },
  { nome: "Recanto Serra Verde", end: "Estrada União e Indústria, 11800 - Itaipava, Petrópolis - RJ, 25730-735", num: "11800", lat: -22.4104, lng: -43.1371, tipo: "Pousada", orc: "Intermediário", obs: ["Tem escadas", "Caminhão para perto"], part: "Salão no 2º andar, escada estreita (sem elevador). Levar carrinho." },
  { nome: "Casa Alvorada Eventos", end: "Rua Teresa, 455 - Centro, Petrópolis - RJ, 25625-020", num: "455", lat: -22.5051, lng: -43.1802, tipo: "Casa de Festa", orc: "Intermediário", obs: ["Rígido com horários"], part: "Entrega só até 10h: depois disso a rua fica fechada para carga." },
  { nome: "Fazenda Vale do Cuiabá", end: "Estrada do Cuiabá, 2100 - Itaipava, Petrópolis - RJ, 25745-330", num: "2100", lat: -22.3601, lng: -43.0752, tipo: "Residência", orc: "Premium", obs: ["Necessita Baldeação"], part: "Estrada de terra no último km: caminhão grande não passa, fazer baldeação com o pequeno." },
  { nome: "Pousada Bosque das Hortênsias", end: "Rua Ipiranga, 760 - Nogueira, Petrópolis - RJ, 25720-110", num: "760", lat: -22.4571, lng: -43.1462, tipo: "Pousada", orc: "Intermediário", obs: ["Caminhão para perto"], part: "" },
  { nome: "Hotel Mirante da Serra", end: "Estrada Bernardo Coutinho, 4300 - Araras, Petrópolis - RJ, 25725-025", num: "4300", lat: -22.4333, lng: -43.2331, tipo: "Hotel", orc: "Premium", obs: ["Tem Elevador", "Rígido com horários"], part: "Montagem só depois das 14h (check-out dos hóspedes). Usar o elevador de serviço." },
  { nome: "Espaço Lago Azul", end: "Estrada Teresópolis-Friburgo, km 12 - Vargem Grande, Teresópolis - RJ, 25995-000", num: "km 12", lat: -22.4152, lng: -42.9663, tipo: "Clube", orc: "Econômico", obs: ["Caminhão para em frente"], part: "" },
  { nome: "Solar das Palmeiras", end: "Estrada União e Indústria, 21400 - Pedro do Rio, Petrópolis - RJ, 25750-225", num: "21400", lat: -22.3302, lng: -43.1271, tipo: "Casa de Festa", orc: "Premium", obs: ["Tem escadas"], part: "Deck de madeira: proteger os pés dos móveis com feltro." },
  { nome: "Casa Joá", end: "Estrada do Joá, 3600 - Joá, Rio de Janeiro - RJ, 22611-020", num: "3600", lat: -23.0153, lng: -43.2879, tipo: "Casa de Festa", orc: "Premium", obs: ["Rígido com horários", "Tem escadas"], part: "Entrada de serviço pela rua de baixo; vigia libera o portão." },
  { nome: "Villa Itaipava", end: "Estrada Ministro Salgado Filho, 1050 - Itaipava, Petrópolis - RJ, 25745-500", num: "1050", lat: -22.3989, lng: -43.1301, tipo: "Casa de Festa", orc: "Intermediário", obs: ["Caminhão para em frente"], part: "" },
];
const FORN = [
  { nome: "Tintas Horizonte", cat: "materiais", resp: "Sérgio Paiva", tel: "2422314455", email: "vendas@tintashorizonte-demo.com.br", rua: "Rua Dr. Thouzet", num: "310", bairro: "Quitandinha", cidade: "Petrópolis", cond: "28 dias", fech: ["mensal", 30] },
  { nome: "Ferragens Base Sul", cat: "materiais", resp: "Cláudio Mendes", tel: "2422427788", email: "pedidos@basesul-demo.com.br", rua: "Rua Washington Luiz", num: "88", bairro: "Centro", cidade: "Petrópolis", cond: "À vista no PIX" },
  { nome: "Tecidos Aurora Ltda", cat: "insumos", resp: "Mônica Aurora", tel: "2125078899", email: "comercial@tecidosaurora-demo.com.br", rua: "Rua Senhor dos Passos", num: "214", bairro: "Centro", cidade: "Rio de Janeiro", cond: "30/60 dias", fech: ["mensal", 30] },
  { nome: "Marcenaria Forma & Arte", cat: "madeira", resp: "Antônio Reis", tel: "24988012233", email: "contato@formaearte-demo.com.br", rua: "Estrada Mineira", num: "1420", bairro: "Corrêas", cidade: "Petrópolis", cond: "50% entrada / 50% entrega" },
  { nome: "Limpeza Brilho Total", cat: "limpeza", resp: "Rosana Freitas", tel: "24999324411", email: "atendimento@brilhototal-demo.com.br", rua: "Rua General Rondon", num: "75", bairro: "Quitandinha", cidade: "Petrópolis", cond: "21 dias" },
  { nome: "Transportes Caminho Certo", cat: "servicos", resp: "Wagner Lopes", tel: "24992216677", email: "operacao@caminhocerto-demo.com.br", rua: "Estrada União e Indústria", num: "5300", bairro: "Itaipava", cidade: "Petrópolis", cond: "Fechamento semanal", fech: ["semanal", 5] },
  { nome: "Elétrica Serrana Serviços", cat: "servicos", resp: "Paulo Henrique", tel: "24992330011", email: "servicos@eletricaserrana-demo.com.br", rua: "Rua Bingen", num: "900", bairro: "Bingen", cidade: "Petrópolis", cond: "À vista no PIX" },
];
const FROTA = [["P1", "Fiat Fiorino", "RJD4A12", "VUC", 3.2], ["M1", "Iveco Daily 35-150", "RJE8B34", "3/4", 14], ["G1", "Mercedes Accelo 1016", "RJF2C56", "Toco", 28], ["G2", "VW Delivery 11.180", "RJG6D78", "Toco", 32]];
const FREE = ["Douglas Pereira Silva", "Matheus Oliveira Costa", "Rafaela Souza Lima", "Kauã Ribeiro Santos", "Jéssica Almeida Rocha", "Vinícius Carvalho Dias", "Leandro Moura Batista", "Paulo Sérgio Freitas"];
const UBER = [["Carlos Eduardo Mendes", "Onix", "RJA1B23"], ["Fernando Alves Pinto", "HB20", "RJB2C34"], ["Roberta Santos Cruz", "Spin", "RJC3D45"]];
const FRETEIROS = [["Jorge Luiz Martins", "Iveco Daily Baú", "RJK7L89", 16], ["Edson Barbosa Lima", "Kia Bongo Baú", "RJL8M90", 9]];

(async () => {
  const E = C.lerEstado();
  const { client: sb } = await C.sessaoDe(E.gestora.email, SENHA);
  const browser = await chromium.launch({ channel: "msedge" });
  const prot = async (tabela, documento) => { const r = await sb.functions.invoke("cadastro-protegido", { body: { action: "proteger", tabela, empresa_id: C.EMPRESA, documento } });
    if (r.error) { let x; try { x = await r.error.context.json(); } catch {} throw Error("documento: " + (x?.error || r.error.message)); } return r.data; };
  const fotoPub = async (bucket, pth, img) => { C.check(await sb.storage.from(bucket).upload(pth, img, { contentType: "image/jpeg", upsert: true, cacheControl: "31536000" }), "foto " + pth); return sb.storage.from(bucket).getPublicUrl(pth).data.publicUrl; };
  try {
    /* decoradoras */
    E.clientes ||= {};
    for (const [i, d] of DEC.entries()) {
      if (E.clientes[d.nome]) continue;
      const documento = d.pf ? C.cpf("demo" + d.nome) : C.cnpj("demo" + d.nome);
      const p = await prot("cliente", documento);
      const id = crypto.randomUUID();
      C.check(await sb.from("clientes_empresas").insert({ id, empresa_id: C.EMPRESA, nome_razao: d.nome, telefone: d.tel, email: d.email, endereco: d.end,
        numero_endereco: (d.end.match(/,\s*([^ -]+)\s*-/) || [])[1] || "", ponto_referencia: i % 2 ? "Próximo à praça" : "Em frente à padaria", status: "Ativo",
        tipo_pessoa: d.pf ? "PF" : "PJ", inscricao_estadual: d.pf ? null : "isento",
        tags: { estilo: d.estilo, canal: ["WhatsApp", "Ligação", "WhatsApp", "Email"][i % 4], horario: ["Manhã", "Tarde", "Noite"][i % 3], orcamento: d.orc, comportamento: d.comp },
        bv_recebe: d.bv > 0, bv_percentual: d.bv || 0, bv_observacao: d.bv ? "Parceira antiga, BV combinado na tabela de 2026." : null, bv_negociado_por: d.bv ? "Larissa Mendes" : null, bv_aprovado_por: d.bv ? "Fernanda Duarte" : null,
        desconto_fixo_ativo: !!d.desconto, desconto_fixo_percentual: d.desconto || 0, desconto_fixo_observacao: d.desconto ? "Condição especial por volume de eventos." : null,
        site_exclusivo: !!d.excl, cpf_cnpj: p.cpf_cnpj, cpf_cnpj_hash: p.cpf_cnpj_hash, cofre_mascaras: { cpf_cnpj: p.mascara || "" } }), "cliente " + d.nome);
      const img = await C.fotoFicticia(browser, d.pf ? { seed: "demo-cli-" + d.nome } : { tipo: "logo", seed: "demo-cli-" + d.nome, texto: d.nome.split(" ").slice(-1)[0] });
      const url = await fotoPub("catalogo-clientes", `${C.EMPRESA}/${id}/logo-${Date.now()}.jpg`, img);
      C.check(await sb.from("clientes_empresas").update({ catalogo_logo_url: url }).eq("id", id), "logo");
      C.check(await sb.rpc("configurar_acesso_catalogo", { p_cliente_id: id, p_email: d.email, p_senha: SENHA, p_ativo: true }), "acesso catálogo");
      E.clientes[d.nome] = { id, email: d.email, documento }; C.gravarEstado({ clientes: E.clientes });
      console.log("ok - decoradora " + d.nome + " (catálogo: " + d.email + ")");
    }
    /* equipes */
    if (!E.equipesOk) {
      const papeis = C.check(await sb.from("clientes_equipe_papeis").select("id,nome").eq("empresa_id", C.EMPRESA));
      const papel = (n) => (papeis.find((p) => p.nome === n) || papeis[0]).id;
      for (const [nome, titular, membros] of EQUIPES) {
        const eq = C.check(await sb.from("clientes_equipes").insert({ empresa_id: C.EMPRESA, nome, titular_id: E.clientes[titular].id, ativo: true, observacao: "Equipe cadastrada na carga da demonstração." }).select().single(), "equipe");
        C.check(await sb.from("clientes_equipe_membros").insert([{ equipe_id: eq.id, empresa_id: C.EMPRESA, cliente_id: E.clientes[titular].id, papel_id: papel("Titular") },
          ...membros.map(([m, pp]) => ({ equipe_id: eq.id, empresa_id: C.EMPRESA, cliente_id: E.clientes[m].id, papel_id: papel(pp) }))]), "membros");
      }
      E.equipesOk = true; C.gravarEstado({ equipesOk: true }); console.log("ok - equipes de clientes");
    }
    /* locais */
    E.locais ||= {};
    for (const [i, l] of LOC.entries()) {
      if (E.locais[l.nome]) continue;
      const id = crypto.randomUUID(), dist = C.km(l.lat, l.lng);
      const p = await prot("local", C.cnpj("demo-local" + l.nome));
      C.check(await sb.from("locais_empresas").insert({ id, empresa_id: C.EMPRESA, nome_razao: l.nome, telefone: "24" + String(22430000 + i * 17311).slice(0, 8), email: "eventos@" + l.nome.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "") + "-demo.com.br",
        endereco: l.end, numero_endereco: l.num, ponto_referencia: "Portão principal", particularidades: l.part || null, status: "Ativo", tipo_pessoa: "PJ", inscricao_estadual: "isento",
        latitude: l.lat, longitude: l.lng, distancia_galpao_km: dist, distancia_galpao_texto: String(dist).replace(".", ",") + " km", distancia_calculada_em: new Date().toISOString(),
        tags: { tipo: l.tipo, canal: "WhatsApp", horario: ["Manhã", "Tarde"][i % 2], orcamento: l.orc, observacoes: l.obs },
        cpf_cnpj: p.cpf_cnpj, cpf_cnpj_hash: p.cpf_cnpj_hash, cofre_mascaras: { cpf_cnpj: p.mascara || "" } }), "local " + l.nome);
      E.locais[l.nome] = { id, km: dist }; C.gravarEstado({ locais: E.locais });
      console.log("ok - local " + l.nome + " (" + dist + " km)");
    }
    /* fornecedores */
    E.forn ||= {};
    for (const f of FORN) {
      if (E.forn[f.nome]) continue;
      const id = crypto.randomUUID();
      const url = await fotoPub("itens", `${C.EMPRESA}/fornecedores/${id}-logo.jpg`, await C.fotoFicticia(browser, { tipo: "logo", seed: "demo-forn-" + f.nome, texto: f.nome.split(" ")[0] }));
      C.check(await sb.from("fornecedores").insert({ id, empresa_id: C.EMPRESA, nome_razao_social: f.nome + (/Ltda/.test(f.nome) ? "" : " Ltda"), nome_fantasia: f.nome, documento: C.cnpj("demo-forn" + f.nome),
        tipo: f.cat === "servicos" ? "servicos" : f.cat === "insumos" ? "insumos" : "materiais", categoria: f.cat, status: "ativo", logradouro: f.rua, numero: f.num, bairro: f.bairro, cidade: f.cidade, estado: "RJ",
        endereco_google: `${f.rua}, ${f.num} - ${f.bairro}, ${f.cidade} - RJ`, telefone: f.tel, email: f.email, responsavel: f.resp, contato_responsavel: f.resp,
        tags_operacional: ["Entrega própria"], condicao_pagamento_padrao: f.cond, forma_pagamento_padrao: /PIX/i.test(f.cond) ? "pix" : "boleto", observacoes: "Fornecedor homologado em 2025.",
        foto_url: url, foto_path: `${C.EMPRESA}/fornecedores/${id}-logo.jpg`,
        fechamento_mensal: !!f.fech, fechamento_periodo: f.fech ? f.fech[0] : "mensal", fechamento_dia: f.fech && f.fech[0] === "mensal" ? f.fech[1] : null, fechamento_dia_semana: f.fech && f.fech[0] === "semanal" ? f.fech[1] : null }), "fornecedor " + f.nome);
      E.forn[f.nome] = id; C.gravarEstado({ forn: E.forn }); console.log("ok - fornecedor " + f.nome);
    }
    /* sublocações: 2 parceiras da Chiavari com os itens e as fotos copiados */
    if (!E.sublocOk) {
      const parceiras = C.sql(`select f.id, f.nome_fantasia, f.nome_razao_social, f.foto_url, f.telefone, f.email, f.cidade, count(t.id) n from fornecedores f join terceirizacao_itens t on t.fornecedor_id=f.id and t.ativo and t.foto_url is not null
        where f.empresa_id='${C.CHIAVARI}' group by 1,2,3,4,5,6,7 order by n desc limit 2`);
      for (const pz of parceiras) {
        const id = crypto.randomUUID(), nome = pz.nome_fantasia || pz.nome_razao_social;
        let foto = null;
        if (pz.foto_url) { const b = Buffer.from(await (await fetch(pz.foto_url)).arrayBuffer()); foto = await fotoPub("itens", `${C.EMPRESA}/fornecedores/${id}-logo.jpg`, b); }
        C.check(await sb.from("fornecedores").insert({ id, empresa_id: C.EMPRESA, nome_razao_social: pz.nome_razao_social || nome, nome_fantasia: nome, documento: C.cnpj("demo-sub" + nome), tipo: "servicos", categoria: "locacao_moveis",
          status: "ativo", cidade: pz.cidade || "Rio de Janeiro", estado: "RJ", telefone: pz.telefone || "2133330000", email: pz.email || "contato@parceira-demo.com.br", tags_operacional: ["Entrega própria"],
          foto_url: foto, foto_path: foto ? `${C.EMPRESA}/fornecedores/${id}-logo.jpg` : null, fechamento_mensal: true, fechamento_periodo: "mensal", fechamento_dia: 30, condicao_pagamento_padrao: "Fechamento mensal", forma_pagamento_padrao: "pix" }), "parceira");
        C.check(await sb.rpc("terceirizacao_empresa_marcar", { p_empresa: C.EMPRESA, p_fornecedor: id, p_sim: true }), "marcar sublocação");
        const itens = C.check(await C.admin.from("terceirizacao_itens").select("*").eq("fornecedor_id", pz.id).eq("ativo", true).not("foto_url", "is", null).limit(9));
        for (const t of itens) {
          const nid = crypto.randomUUID();
          const b = Buffer.from(await (await fetch(t.foto_url)).arrayBuffer());
          const fp = `${C.EMPRESA}/terceirizados/${nid}/principal.jpg`;
          const furl = await fotoPub("itens", fp, b);
          const { id: _i, empresa_id, fornecedor_id, criado_em, atualizado_em, fotos, modelo_3d_url, modelo_3d_path, modelo_3d_nome, modelo_3d_tamanho, ...resto } = t;
          C.check(await sb.from("terceirizacao_itens").insert({ ...resto, id: nid, empresa_id: C.EMPRESA, fornecedor_id: id, foto_url: furl, foto_path: fp, fotos: { principal: { url: furl, path: fp } } }), "item sublocado");
        }
        E.forn[nome] = id; console.log("ok - parceira de sublocação " + nome + " (" + itens.length + " itens com foto)");
      }
      E.sublocOk = true; C.gravarEstado({ forn: E.forn, sublocOk: true });
    }
    /* frota própria + caminhão da transportadora */
    if (!E.frota) {
      E.frota = {};
      for (const [cod, modelo, placa, cat, m3] of FROTA) {
        const c = C.check(await sb.from("caminhoes").insert({ empresa_id: C.EMPRESA, codigo: cod, modelo, placa, tipo: "proprio", categoria: cat, capacidade_m3: m3, status: "ativo" }).select().single(), "caminhão");
        E.frota[cod] = c.id;
      }
      const t = C.check(await sb.from("caminhoes").insert({ empresa_id: C.EMPRESA, codigo: "T1", modelo: "Mercedes Atego Baú", placa: "RJH9E01", tipo: "terceirizado", categoria: "Truck", capacidade_m3: 40, status: "ativo",
        fornecedor_id: E.forn["Transportes Caminho Certo"], empresa_nome: "Transportes Caminho Certo" }).select().single(), "caminhão terceirizado");
      E.frota.T1 = t.id; C.gravarEstado({ frota: E.frota }); console.log("ok - frota: " + Object.keys(E.frota).join(", "));
    }
    /* freteiros (aprovados: viram fornecedor + caminhão) */
    E.freteiros ||= {};
    for (const [i, [nome, veic, placa, m3]] of FRETEIROS.entries()) {
      if (E.freteiros[nome]) continue;
      const f = C.check(await C.admin.from("frete_freteiros").insert({ empresa_id: C.EMPRESA, nome, telefone: "2499" + String(4100000 + i * 3331).slice(0, 7), senha_hash: "x", chave_pix: nome.split(" ")[0].toLowerCase() + "@pix-demo.com.br",
        veiculo_modelo: veic, veiculo_placa: placa, veiculo_tipo: "Branco", capacidade_m3: m3, status: "pendente" }).select().single(), "freteiro");
      C.check(await sb.rpc("frete_freteiro_status", { p_empresa: C.EMPRESA, p_freteiro: f.id, p_status: "aprovado", p_motivo: null }), "aprovar freteiro");
      E.freteiros[nome] = f.id; C.gravarEstado({ freteiros: E.freteiros }); console.log("ok - freteiro " + nome);
    }
    /* motoristas de aplicativo */
    E.uber ||= {};
    for (const [i, [nome, carro, placa]] of UBER.entries()) {
      if (E.uber[nome]) continue;
      const m = C.check(await C.admin.from("uber_motoristas").insert({ empresa_id: C.EMPRESA, nome, telefone: "2199" + String(5200000 + i * 4441).slice(0, 7), senha_hash: "x",
        chave_pix: "2199" + String(5200000 + i * 4441).slice(0, 7), carro_modelo: carro, carro_placa: placa, carro_cor: ["Prata", "Branco", "Preto"][i], status: "ativo" }).select().single(), "motorista");
      E.uber[nome] = m.id; C.gravarEstado({ uber: E.uber }); console.log("ok - motorista " + nome);
    }
    /* freelancers (6 aprovados, 1 aguardando aprovação, 1 bloqueado) */
    E.free ||= {};
    for (const [i, nome] of FREE.entries()) {
      if (E.free[nome]) continue;
      const cpf = C.cpf("demo-free" + nome), pix = cpf;
      const foto = await fotoPub("operacao-fotos", `${C.EMPRESA}/free/${crypto.randomUUID()}.jpg`, await C.fotoFicticia(browser, { seed: "demo-free-" + nome }));
      const status = i === 6 ? "pendente" : i === 7 ? "bloqueado" : "aprovado";
      const f = C.check(await C.admin.from("free_cadastros").insert({ empresa_id: C.EMPRESA, nome, telefone: "2499" + String(6100000 + i * 5557).slice(0, 7), foto_url: foto, senha_hash: "x", status,
        cpf: C.cifrar(cpf, `free:${C.EMPRESA}:cpf`), cpf_hash: C.indice(cpf, "cpf"), chave_pix: C.cifrar(pix, `free:${C.EMPRESA}:pix`), cofre_mascaras: { cpf: C.mascara("cpf", cpf), pix: C.mascara("pix", pix) },
        nota: status === "bloqueado" ? 2.5 : 4 + (i % 3) * 0.4, observacao: status === "bloqueado" ? "Faltou em dois eventos sem avisar." : null,
        created_at: new Date(Date.now() - (200 - i * 20) * 864e5).toISOString() }).select().single(), "free");
      E.free[nome] = { id: f.id, status }; C.gravarEstado({ free: E.free }); console.log("ok - freelancer " + nome + " (" + status + ")");
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
