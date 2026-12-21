// Etapa 1: cópia de uma seleção do acervo da Chiavari para a demo, com fotos e modelos 3D copiados para arquivos da demo
// (nada aponta para os arquivos da Chiavari). Kits vêm com os componentes. Preços das tabelas 2026 e 2027.
const C = require("./comum.cjs");
const crypto = require("crypto");
const COTA = { "Aparadores": 8, "Armários e Estantes": 8, "Bancos": 5, "Banquetas e Bistrôs Altos": 8, "Bares": 8, "Cadeiras": 14,
  "Estofados": 34, "Mesas Auxiliares": 12, "Mesas de Convidados e Destaque": 12, "Objetos": 4 };
const BASE = new URL(process.env.SUPABASE_URL).origin + "/storage/v1/object/public/";

async function baixar(url) { const r = await fetch(url); if (!r.ok) throw Error("baixar " + r.status + " " + url); return Buffer.from(await r.arrayBuffer()); }
function caminhoDe(url) { const i = url.indexOf("/object/public/"); if (i < 0) return null; const [b, ...p] = decodeURIComponent(url.slice(i + 15).split("?")[0]).split("/"); return { bucket: b, path: p.join("/") }; }

(async () => {
  const E = C.lerEstado();
  if (E.itensCopiados) return console.log("itens já copiados:", Object.keys(E.mapaItens).length);
  // setores do estoque e grupos de separação iguais aos da Chiavari
  for (const t of ["estoque_setores", "separacao_grupos"]) {
    const orig = C.check(await C.admin.from(t).select("*").eq("empresa_id", C.CHIAVARI));
    const ja = new Set(C.check(await C.admin.from(t).select("nome").eq("empresa_id", C.EMPRESA)).map((x) => x.nome));
    const novos = orig.filter((x) => !ja.has(x.nome)).map(({ id, criado_em, created_at, ...r }) => ({ ...r, empresa_id: C.EMPRESA }));
    if (novos.length) C.check(await C.admin.from(t).insert(novos), t);
  }
  // seleção: itens e kits ativos, no site, com foto; com 3D primeiro, um por nome base (sem repetir a mesma peça em cores)
  const cand = C.sql(`select i.id, i.categoria, i.tipo, i.produto_base, i.produto, i.descricao_total,
      exists(select 1 from itens_modelos_3d m where m.item_id=i.id) tem3d
    from itens i where i.empresa_id='${C.CHIAVARI}' and i.ativo and i.exibir_no_site and i.foto_url is not null and i.tipo in ('Item','Kit')
    order by tem3d desc, i.ordem_exposicao_site nulls last, i.descricao_total`);
  const escolhidos = [], porCat = {}, nomes = {};
  for (const x of cand) {
    const cota = COTA[x.categoria]; if (!cota) continue;
    const chave = x.categoria + "|" + (x.produto_base || "") + "|" + (x.produto || "");
    nomes[chave] = (nomes[chave] || 0) + 1;
    if (nomes[chave] > 2) continue;   // no máximo 2 variações da mesma peça
    if ((porCat[x.categoria] || 0) >= cota) continue;
    porCat[x.categoria] = (porCat[x.categoria] || 0) + 1; escolhidos.push(x.id);
  }
  // componentes dos kits escolhidos
  const kitItens = C.check(await C.admin.from("kit_itens").select("kit_id,item_id,quantidade").in("kit_id", escolhidos));
  const todos = [...new Set([...escolhidos, ...kitItens.map((k) => k.item_id)])];
  console.log("escolhidos:", escolhidos.length, "com componentes:", todos.length, JSON.stringify(porCat));
  const orig = [];
  for (let i = 0; i < todos.length; i += 200) orig.push(...C.check(await C.admin.from("itens").select("*").in("id", todos.slice(i, i + 200))));
  // id fixo por item (rodar de novo reaproveita os mesmos arquivos)
  const uid = (x) => { const h = crypto.createHash("sha1").update(C.LOTE + x).digest("hex"); return h.slice(0, 8) + "-" + h.slice(8, 12) + "-4" + h.slice(13, 16) + "-a" + h.slice(17, 20) + "-" + h.slice(20, 32); };
  const mapa = {}; for (const o of orig) mapa[o.id] = uid(o.id);
  // fotos (principal e slots gerais) e modelos 3D
  const fotos = C.check(await C.admin.from("itens_fotos").select("*").in("item_id", todos).is("cliente_id", null));
  const modelos = C.check(await C.admin.from("itens_modelos_3d").select("*").in("item_id", todos));
  const copiar = async (url, novoItem, nome) => {
    const c = caminhoDe(url); if (!c) return { url, path: null };
    const destino = `${C.EMPRESA}/${novoItem}/${nome || c.path.split("/").pop()}`;
    const bytes = await baixar(BASE + c.bucket + "/" + c.path.split("/").map(encodeURIComponent).join("/"));
    const ext = destino.split(".").pop().toLowerCase();
    const tipo = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", glb: "model/gltf-binary" }[ext] || "application/octet-stream";
    const up = await C.admin.storage.from(c.bucket).upload(destino, bytes, { contentType: tipo, upsert: true, cacheControl: "31536000" });
    if (up.error) throw Error("upload " + destino + ": " + up.error.message);
    return { url: C.admin.storage.from(c.bucket).getPublicUrl(destino).data.publicUrl, path: destino, bucket: c.bucket, tamanho: bytes.length };
  };
  let nFotos = 0;
  const linhas = [];
  const fila = [...orig];
  const trabalhar = async () => {
    while (fila.length) {
      const o = fila.shift(); const nid = mapa[o.id];
      const { id, empresa_id, qr_code, created_at, updated_at, fornecedor_id, ...resto } = o;
      let foto_url = null;
      if (o.foto_url) { try { foto_url = (await copiar(o.foto_url, nid, "principal." + (o.foto_url.split("?")[0].split(".").pop() || "jpg"))).url; nFotos++; } catch (e) { console.log("  foto falhou " + o.descricao_total + ": " + e.message); } }
      linhas.push({ ...resto, codigo: (o.codigo || o.referencia || nid.slice(0, 8)) + "-DM", id: nid, empresa_id: C.EMPRESA, foto_url, fornecedor_id: null, estoque_total: o.tipo === "Kit" ? 0 : Math.max(Number(o.estoque_total || 0), o.tipo === "Componente" ? 4 : 2) });
    }
  };
  await Promise.all(Array.from({ length: 6 }, trabalhar));
  for (let i = 0; i < linhas.length; i += 100) C.check(await C.admin.from("itens").insert(linhas.slice(i, i + 100)), "itens");
  console.log("itens gravados:", linhas.length, "fotos principais:", nFotos);
  // slots de foto
  const filaF = [...fotos]; const novasF = [];
  await Promise.all(Array.from({ length: 6 }, async () => { while (filaF.length) { const f = filaF.shift(); try {
    const c = await copiar(f.url, mapa[f.item_id], "geral/" + f.slot + "." + (f.url.split("?")[0].split(".").pop() || "jpg"));
    const { id, empresa_id, item_id, criado_em, atualizado_em, ...r } = f;
    novasF.push({ ...r, empresa_id: C.EMPRESA, item_id: mapa[f.item_id], url: c.url, path: c.path, tamanho_bytes: c.tamanho || f.tamanho_bytes });
  } catch (e) { console.log("  slot falhou: " + e.message); } } }));
  for (let i = 0; i < novasF.length; i += 100) C.check(await C.admin.from("itens_fotos").insert(novasF.slice(i, i + 100)), "itens_fotos");
  // modelos 3D
  const novosM = [];
  for (const m of modelos) { try {
    const c = await copiar(m.url || (BASE + "itens/" + m.path), mapa[m.item_id], "modelo-3d/" + (m.nome_arquivo || "modelo.glb"));
    const { id, empresa_id, item_id, criado_em, atualizado_em, ...r } = m;
    novosM.push({ ...r, empresa_id: C.EMPRESA, item_id: mapa[m.item_id], url: c.url + "?v=demo-20261218", path: c.path, tamanho_bytes: c.tamanho || m.tamanho_bytes });
  } catch (e) { console.log("  3D falhou: " + e.message); } }
  if (novosM.length) C.check(await C.admin.from("itens_modelos_3d").insert(novosM), "modelos 3D");
  console.log("slots de foto:", novasF.length, "modelos 3D:", novosM.length);
  // composição dos kits
  C.check(await C.admin.from("kit_itens").insert(kitItens.map((k) => ({ empresa_id: C.EMPRESA, kit_id: mapa[k.kit_id], item_id: mapa[k.item_id], quantidade: k.quantidade }))), "kit_itens");
  // preços das tabelas 2026 e 2027
  const tabs = async (emp) => Object.fromEntries(C.check(await C.admin.from("tabelas_preco").select("id,nome").eq("empresa_id", emp)).map((t) => [t.nome, t.id]));
  const tO = await tabs(C.CHIAVARI), tD = await tabs(C.EMPRESA);
  const precos = [];
  for (const nome of ["TABELA 2026", "TABELA 2027"]) {
    const ps = C.check(await C.admin.from("itens_precos").select("item_id,valor_locacao").eq("tabela_preco_id", tO[nome]).in("item_id", todos));
    for (const p of ps) precos.push({ empresa_id: C.EMPRESA, tabela_preco_id: tD[nome], item_id: mapa[p.item_id], valor_locacao: p.valor_locacao });
  }
  for (let i = 0; i < precos.length; i += 200) C.check(await C.admin.from("itens_precos").upsert(precos.slice(i, i + 200), { onConflict: "tabela_preco_id,item_id" }), "preços");
  console.log("preços:", precos.length);
  C.gravarEstado({ itensCopiados: true, mapaItens: mapa, escolhidos: escolhidos.map((x) => mapa[x]) });
})().catch((e) => { console.error("ERRO:", e.message); process.exit(1); });
