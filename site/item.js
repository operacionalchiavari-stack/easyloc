import { carregarAcervo, esc, foto, caminhoItem, sessao, chamar, sairDaConta, acessoConta, EMPRESA } from "./site.js?v=20261215-marketing";

const host = document.getElementById("item");
const id = new URLSearchParams(location.search).get("id");
const reduzido = matchMedia("(prefers-reduced-motion: reduce)");
const titulo = p => [p.produto_base, p.produto].filter(Boolean).join(" ").trim() || p.descricao_total || "Peça do acervo";
const normalizar = v => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR");
const grupo = p => {
  let nome = titulo(p), cor = String(p.cor || "").trim();
  if (cor && normalizar(nome).endsWith(normalizar(cor))) nome = nome.slice(0, -cor.length).trim();
  return [normalizar(nome), p.largura, p.altura, p.profundidade].join("|");
};
// Nome da variação: a Cor; se outras variações têm a mesma Cor, o que as diferencia é a descrição complementar.
const limparComp = v => String(v || "").replace(/^\s*\(|\)\s*$/g, "").trim();
// Tira o começo que todas as descrições complementares têm igual ("Encosto Palhinha e Almofada Assento …"), sobra o que muda.
function semComum(texto, todos) {
  const palavras = todos.map((t) => t.split(/\s+/).filter(Boolean));
  if (palavras.length < 2) return texto;
  let n = 0;
  while (palavras.every((p) => p.length > n + 1 && p[n].toLowerCase() === palavras[0][n].toLowerCase())) n++;
  return n ? texto.split(/\s+/).filter(Boolean).slice(n).join(" ") : texto;
}
function rotuloVariante(v, todas) {
  const cor = String(v.cor || "").trim(), comp = limparComp(v.descricao_complementar);
  const mesma = x => String(x.cor || "").trim().toLowerCase() === cor.toLowerCase();
  if (todas.filter(mesma).length < 2 || !comp) return cor || comp;
  const curto = semComum(comp, todas.map(x => limparComp(x.descricao_complementar)).filter(Boolean));
  return todas.every(mesma) ? curto : `${cor} · ${curto}`;
}
const linkItem = p => `item.html?id=${encodeURIComponent(p.id)}&c=${encodeURIComponent(p.categoria || "")}`;
const seta = direcao => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${direcao < 0 ? "M15 5 8 12l7 7" : "m9 5 7 7-7 7"}"/></svg>`;
let acervo = [], atual, timer = 0, clienteFotos = null;

function galeria(p, tipo) {
  return (p.itens_fotos || []).filter(f => f.url && f.tipo === tipo && (!f.cliente_id || String(f.cliente_id) === clienteFotos)).sort((a,b) => (a.ordem || 0) - (b.ordem || 0));
}
function medidas(p) {
  return [["Largura", p.largura], ["Altura", p.altura], ["Profundidade", p.profundidade]]
    .filter(([,n]) => Number(n) > .015).map(([nome,n]) => [nome, `${Math.round(Number(n) * 100)} cm`]);
}
function controles(tipo, quantidade) {
  if (quantidade < 2) return "";
  const ambiente = tipo === "ambiente";
  return `<button type="button" class="item-foto-nav anterior" data-foto="-1" aria-label="${ambiente ? "Foto ambientada anterior" : "Foto anterior"}">${seta(-1)}</button>
    <button type="button" class="item-foto-nav proxima" data-foto="1" aria-label="${ambiente ? "Próxima foto ambientada" : "Próxima foto"}">${seta(1)}</button>
    <span class="item-foto-contador" aria-live="polite">1 / ${quantidade}</span>
    ${ambiente ? '<button type="button" class="item-foto-pausa" aria-label="Pausar fotos ambientadas" aria-pressed="false">Ⅱ</button>' : ""}`;
}
function iniciarFotos(el, fotos, ambiente = false) {
  if (!el) return;
  let indice = 0, pedido = 0, pausado = reduzido.matches;
  const img = el.querySelector("img"), contador = el.querySelector(".item-foto-contador"), pausa = el.querySelector(".item-foto-pausa");
  async function mudar(n) {
    indice = (n + fotos.length) % fotos.length;
    const requisicao = ++pedido, f = fotos[indice], nova = new Image();
    nova.src = foto(f.url, 1400);
    await nova.decode().catch(() => {});
    if (requisicao !== pedido || !el.isConnected) return;
    img.getAnimations().forEach(a => a.cancel());
    img.src = nova.src; img.alt = f.titulo || titulo(atual); img.dataset.original = f.url;
    if (!reduzido.matches) img.animate([{opacity:.25},{opacity:1}], {duration:650,easing:"ease-in-out"});
    if (contador) contador.textContent = `${indice + 1} / ${fotos.length}`;
  }
  el.querySelectorAll("[data-foto]").forEach(b => b.addEventListener("click", () => mudar(indice + Number(b.dataset.foto))));
  function estadoPausa() {
    if (!pausa) return;
    pausa.setAttribute("aria-pressed", String(pausado));
    pausa.setAttribute("aria-label", pausado ? "Retomar fotos ambientadas" : "Pausar fotos ambientadas");
    pausa.textContent = pausado ? "▷" : "Ⅱ";
  }
  pausa?.addEventListener("click", () => { pausado = !pausado; estadoPausa(); });
  estadoPausa();
  if (ambiente && fotos.length > 1) timer = setInterval(() => {
    if (!pausado && !reduzido.matches && !document.hidden && !document.querySelector(".item-zoom[open]")) mudar(indice + 1);
  }, 10000);
}
function relacionados(p, variantes) {
  if (!p.subcategoria) return [];
  const ids = new Set(variantes.map(v => v.id)), vistos = new Set();
  return acervo.filter(c => {
    const chave = grupo(c);
    if (!c.foto_url || ids.has(c.id) || c.categoria !== p.categoria || normalizar(c.subcategoria) !== normalizar(p.subcategoria) || vistos.has(chave)) return false;
    vistos.add(chave); return true;
  }).slice(0,12);
}
function pintar(p) {
  clearInterval(timer); atual = p;
  document.title = `${titulo(p)} | Chiavari`;
  caminhoItem(titulo(p), p.categoria);
  const variantes = acervo.filter(v => v.foto_url && grupo(v) === grupo(p) && v.categoria === p.categoria);
  const detalhes = galeria(p, "detalhe"), ambientes = galeria(p, "galeria");
  // Prévia local solicitada para avaliar a coluna; não altera o cadastro do acervo.
  if (!ambientes.length && p.id === "9801fdda-f913-4e43-a09b-286338df2fc5") {
    ambientes.push({ url: "fotos/previa-evento-sofa-ilha.jpg", titulo: "Prévia de ambientação — Haras Pedra do Elefante. Foto: Ana Paula Astino." });
  }
  const fotos = [{url:p.foto_url,titulo:titulo(p)}, ...detalhes].filter(f => f.url);
  const specs = [...(p.referencia ? [["Referência",p.referencia]] : []), ...medidas(p), ...[["Material",p.material],["Cor",p.cor],["Estilo",Array.isArray(p.estilo) ? p.estilo.join(", ") : p.estilo]].filter(([,v]) => String(v || "").trim())];
  const rel = relacionados(p,variantes);

  host.innerHTML = `<div class="item-painel"><div class="item-apresentacao">
    <div class="item-texto"><h1>${esc(titulo(p))}</h1>
      ${p.personalizable || p.customizavel ? '<button type="button" class="site-personalizar site-personalizar-item" data-personalizar title="Personalizar: escolha o tecido ou a cor">✦ Personalizar</button>' : ""}
      ${variantes.length > 1 ? `<div class="item-variantes" role="group" aria-label="Variações disponíveis">${variantes.map(v => `<a href="${esc(linkItem(v))}" ${v.id === p.id ? 'aria-current="true"' : ""} aria-label="${esc(rotuloVariante(v, variantes) || titulo(v))}"><img src="${esc(foto(v.foto_url,180))}" alt=""><span>${esc(rotuloVariante(v, variantes) || "Variação")}</span></a>`).join("")}</div>` : ""}
      <dl class="item-especificacoes">${specs.map(([k,v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      ${p.descricao_complementar ? `<p class="item-descricao">${esc(p.descricao_complementar)}</p>` : ""}
      <div class="item-pedir" id="itemPedir"></div>
    </div>
    <div class="item-fotos" data-galeria="principal"><button type="button" class="item-ampliar" aria-label="Ampliar foto da peça"><img src="${esc(foto(fotos[0].url,1400))}" data-original="${esc(fotos[0].url)}" alt="${esc(titulo(p))}" fetchpriority="high"></button>${controles("principal",fotos.length)}</div>
  </div>
  ${rel.length ? `<section class="item-combinacoes" aria-label="Peças que combinam"><div class="item-combinacoes-cab"><h2>Combine também com</h2>${rel.length > 1 ? '<button type="button" class="item-combinacoes-pausa" aria-pressed="false">Pausar</button>' : ""}</div><div class="item-combinacoes-janela"><div class="item-combinacoes-trilha ${rel.length > 1 ? "passando" : ""}" style="--duracao:${Math.max(24,rel.length*5)}s">${(rel.length > 1 ? [rel,rel] : [rel]).map((lista,copia) => `<div class="item-combinacoes-grupo"${copia ? ' aria-hidden="true" inert' : ""}>${lista.map(r => `<a href="${esc(linkItem(r))}" aria-label="Ver ${esc(titulo(r))}"><img src="${esc(foto(r.foto_url,320))}" alt="" loading="lazy"><span>${esc(titulo(r))}</span></a>`).join("")}</div>`).join("")}</div></div></section>` : ""}
  </div>
  <aside class="item-ambiente ${ambientes.length ? "" : "item-ambiente-vazio"}" data-galeria="ambiente" aria-label="Fotos da peça em eventos">${ambientes.length ? `<button type="button" class="item-ampliar" aria-label="Ampliar foto ambientada"><img src="${esc(foto(ambientes[0].url,1400))}" data-original="${esc(ambientes[0].url)}" alt="${esc(ambientes[0].titulo || titulo(p))}" fetchpriority="high"></button>${controles("ambiente",ambientes.length)}` : '<p>Foto da peça em evento<br><span>Ainda não cadastrada</span></p>'}</aside>`;

  host.setAttribute("aria-busy","false");
  pintarPedir(p);
  iniciarFotos(host.querySelector('[data-galeria="principal"]'), fotos);
  if (ambientes.length) iniciarFotos(host.querySelector('[data-galeria="ambiente"]'), ambientes, true);
  const botaoPausa = host.querySelector(".item-combinacoes-pausa");
  if (botaoPausa && reduzido.matches) botaoPausa.hidden = true;
  botaoPausa?.addEventListener("click", () => {
    const pausado = botaoPausa.getAttribute("aria-pressed") !== "true";
    botaoPausa.setAttribute("aria-pressed",String(pausado)); botaoPausa.textContent = pausado ? "Retomar" : "Pausar";
    host.querySelector(".item-combinacoes-trilha").classList.toggle("pausada",pausado);
  });
  window.dispatchEvent(new CustomEvent("site-item", { detail: p })); // modo edição do site (editar.js)
}
// Modo edição do site: o marketing trocou as fotos ambientadas deste item (gerais ou de um decorador) e vê na hora.
window.siteItem = {
  atual: () => atual,
  fotos(itemId, lista, cliente) {
    const p = acervo.find((x) => x.id === itemId); if (!p) return;
    p.itens_fotos = lista; clienteFotos = cliente || null;
    if (atual?.id === itemId) pintar(p);
  },
};

// A inclusão é salva diretamente num pedido e ambiente escolhidos pelo cliente.
let projetosItem;
async function prepararPedidoItem(){
  if(!projetosItem) projetosItem = (async()=>{
    const quem = await acessoConta;
    if(!quem || !sessao()) throw new Error("Entre novamente para adicionar ao pedido.");
    const [contexto,projetos] = await Promise.all([
      import("./projetos-contexto.js?v=20261215-marketing"),
      import("../Modulos/Comercial/Catalogo/catalogo-projetos.mjs?v=20261215-dock-foto")
    ]);
    await Promise.all(["../Modulos/Comercial/Catalogo/catalogo-projetos.css?v=20261215-dock-foto","pedidos.css?v=20261215-titulo-linha"].map(href=>new Promise((resolve,reject)=>{
      const link=document.createElement("link"); link.rel="stylesheet"; link.href=href;
      link.onload=resolve; link.onerror=()=>reject(new Error("Não foi possível abrir os pedidos.")); document.head.append(link);
    })));
    const client = await contexto.clienteEditor(), byId = new Map(acervo.map(row=>[String(row.id),contexto.item3d(row)]));
    projetos.initCatalogProjetos({supabase:client,semAmbientesNaCriacao:true,
      getSession:()=>({token:sessao()?.token,empresa_id:EMPRESA,cliente_id:quem.cliente_id}),
      isStaff:()=>false,findItem:id=>byId.get(String(id)),garantirItens:async()=>{},
      notify:({title,message})=>{document.querySelector(".item-pedir-msg").textContent=[title,message].filter(Boolean).join(". ");},
      openProjetos:()=>{},goCatalog:()=>{location.href="catalogo.html";},goStudio:()=>{location.href="modulo-3d.html";}
    });
    return projetos;
  })().catch(e=>{projetosItem=null;throw e;});
  return projetosItem;
}
const brl = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
async function pintarPedir(p) {
  const el = document.getElementById("itemPedir"); if (!el) return;
  const s = sessao(), volta = encodeURIComponent("item.html" + location.search);
  if (!s) { el.innerHTML = `<p class="item-pedir-entrar"><a href="entrar.html?volta=${volta}">Entre</a> ou <a href="entrar.html?criar=1&volta=${volta}">cadastre-se</a> para montar seu pedido e solicitar um orçamento.</p>`; return; }
  el.innerHTML = `<div class="item-preco" hidden></div><div class="item-pedir-linha"><label>Quantidade<input type="number" min="1" max="9999" value="1" inputmode="numeric"></label><button type="button" class="bt cheio" data-por-lista>Adicionar ao pedido</button></div><p class="item-pedir-msg" role="status"></p>`;
  el.querySelector("[data-por-lista]").addEventListener("click", async event => {
    const botao=event.currentTarget, msg=el.querySelector(".item-pedir-msg"); botao.disabled=true; msg.textContent="";
    const qtd = Math.max(1, Math.min(9999, parseInt(el.querySelector("input").value, 10) || 1));
    try {
      const projetos=await prepararPedidoItem();
      if(await projetos.adicionarItensAoProjeto([{item_id:p.id,quantidade:qtd}]))
        msg.innerHTML = `${qtd} ${qtd > 1 ? "unidades adicionadas" : "unidade adicionada"} ao pedido. <a href="lista.html">Ver meus pedidos</a>`;
    } catch(e){msg.textContent=e.message;}
    finally{botao.disabled=false;}
  });
  try {
    const r = await chamar("site_itens_conta", { p_token: s.token, p_categoria: p.categoria });
    const x = (r?.itens || []).find((i) => String(i.id) === String(p.id));
    if (r?.ve_preco && x?.valor != null) { const pr = el.querySelector(".item-preco"); pr.hidden = false; pr.innerHTML = `${brl(x.valor)} <small>por unidade, locação</small>`; }
  } catch (e) { if (/sessão/i.test(e.message)) { sairDaConta(); pintarPedir(p); } }
}

const dialog = document.querySelector(".item-zoom"), ampliada = dialog.querySelector("img");
let escala = 1;
const aplicarZoom = () => { ampliada.style.width = `${escala * 100}%`; ampliada.style.height = `${escala * 100}%`; };
host.addEventListener("click", e => {
  if (e.target.closest("[data-personalizar]") && atual) {
    import("./personalizar.js?v=20261215-marketing").then(m => m.personalizar({ ...atual, nome: titulo(atual), foto: atual.foto_url, fotos: galeria(atual, "detalhe").map(f => f.url), personalizavel: atual.personalizable === true }, prepararPedidoItem));
    return;
  }
  const botao = e.target.closest(".item-ampliar"); if (!botao) return;
  const img = botao.querySelector("img"); ampliada.src = foto(img.dataset.original,2400); ampliada.alt = img.alt;
  escala = 1; aplicarZoom(); dialog.showModal();
});
dialog.querySelector(".item-zoom-fechar").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
dialog.querySelectorAll("[data-zoom]").forEach(b => b.addEventListener("click", () => { escala = Math.max(1,Math.min(3,escala + (b.dataset.zoom === "mais" ? .5 : -.5))); aplicarZoom(); }));
const voltar = document.querySelector("[data-voltar]");
voltar?.setAttribute("aria-keyshortcuts", "Escape");
window.addEventListener("keydown", e => {
  // Com uma foto ampliada, o primeiro Esc fecha somente o diálogo.
  if (e.key !== "Escape" || e.defaultPrevented || e.repeat || e.isComposing || document.querySelector("dialog[open]")) return;
  e.preventDefault();
  voltar?.click();
});
window.addEventListener("pagehide", () => clearInterval(timer));
window.addEventListener("site-saiu", () => {
  clearInterval(timer); clienteFotos = null; dialog.close();
  acervo = acervo.map(p => ({ ...p, itens_fotos:(p.itens_fotos || []).filter(f => !f.cliente_id) }));
  if (atual) pintar(acervo.find(p => p.id === atual.id));
});
if (!id) {
  caminhoItem("Peça", ""); host.setAttribute("aria-busy","false");
  host.innerHTML = '<p class="item-estado">Escolha uma peça no <a href="catalogo.html">catálogo</a>.</p>';
} else carregarAcervo().then(dados => {
  if (!Array.isArray(dados?.itens)) throw new Error("Acervo indisponível");
  acervo = dados.itens;
  clienteFotos = dados.exclusivo === true ? String(dados.cliente_id) : null;
  const p = acervo.find(p => String(p.id) === id && p.foto_url && p.categoria);
  if (!p) { caminhoItem("Peça não encontrada", ""); host.innerHTML = '<p class="item-estado">Esta peça não está disponível. <a href="catalogo.html">Voltar ao catálogo</a></p>'; host.setAttribute("aria-busy","false"); return; }
  pintar(p);
}).catch(() => {
  host.setAttribute("aria-busy","false");
  host.innerHTML = '<p class="item-estado" role="alert">Não foi possível carregar esta peça. Atualize a página ou <a href="catalogo.html">acesse o catálogo</a>.</p>';
});
