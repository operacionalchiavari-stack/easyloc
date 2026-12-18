/* Botão "✦ Personalizar" das peças personalizáveis (15/12/2026), nos cartões da categoria e na página do item.
   Igual ao catálogo (catalogo.mjs, bindCustomization / openCustomizeDialog / generateFabricVariation):
   - Peça com personalização cadastrada (cartela de tecidos/tintas): abre a janela da cartela do catálogo
     (catalogo-projetos.mjs, abrirPersonalizarItem), com "✦ Ver como fica com IA" para o acesso exclusivo.
   - Sem cartela: "Experimente seu tecido / sua cor" — a pessoa envia a foto de um tecido ou de uma cor de referência e a IA
     aplica no móvel (Edge Function studio-ai-engine, referencePolicy "fabric_customization", créditos pelo
     catalogo-creditos.js, que o site.js configura). O resultado pode entrar no pedido com a foto personalizada.
   - A IA é do acesso exclusivo (o servidor recusa as outras contas); sem conta, vai para Entrar. */
import { sessao, acessoConta, prepararCreditos, esc, EMPRESA } from "./site.js?v=20261215-marketing";

const IMAGEM = "../Modulos/Comercial/Catalogo/catalogo-personalizacao-imagem.mjs?v=20261118-personalizacao";
const SO_EXCLUSIVO = "Experimentar tecido ou cor com IA é do acesso exclusivo. Fale com a Chiavari para liberar.";
const regraFundo = "O fundo deve ser liso, uniforme e totalmente opaco no branco puro exato do catálogo #FFFFFF, sem cenário, textura, gradiente, preto ou transparência. O contorno do móvel deve permanecer limpo, natural e sem halos.";
const ehTinta = (tipo) => /tint|pint|laca|esmalt|verniz|^cor\b/i.test(String(tipo || ""));
const descreverEscolha = (tipo, o) => `${String(tipo || "").toLowerCase()} ${o.codigo} ${o.nome}${o.fornecedor ? ` (${o.fornecedor})` : ""}${o.cor ? `, cor ${o.cor}` : ""}`;
const lerArquivo = (f) => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result || "")); r.onerror = () => erro(r.error); r.readAsDataURL(f); });

function avisar(texto, acao) {
  let el = document.querySelector(".site-pers-aviso");
  if (!el) { el = document.createElement("div"); el.className = "site-pers-aviso"; el.setAttribute("role", "status"); document.body.append(el); }
  el.innerHTML = `<span>${esc(texto)}</span>${acao ? `<button type="button">${esc(acao.rotulo)}</button>` : ""}`;
  el.hidden = false;
  if (acao) el.querySelector("button").onclick = () => { el.hidden = true; acao.fazer(); };
  clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, acao ? 15000 : 5000);
}
// Espera a lista de personalizações do catálogo chegar (carregada ao iniciar os pedidos), no máximo 4 s.
function aguardarPersonalizacoes(projetos, id) {
  if (projetos.personalizacoesDoItem(id).length) return Promise.resolve(true);
  return new Promise((ok) => {
    const fim = setTimeout(() => { document.removeEventListener("catalog-personalizacoes", ouvir); ok(projetos.personalizacoesDoItem(id).length > 0); }, 4000);
    function ouvir() { clearTimeout(fim); ok(projetos.personalizacoesDoItem(id).length > 0); }
    document.addEventListener("catalog-personalizacoes", ouvir, { once: true });
  });
}

// Uma geração por vez (como no catálogo); a janela pode ser fechada e reaberta enquanto gera.
const estado = { gerando: false, peca: null, resultado: null, obterProjetos: null, modo: "tecido", amostra: "", cartela: null };
let dlg;
function janela() {
  if (dlg) return dlg;
  document.body.insertAdjacentHTML("beforeend", `<dialog class="sp-dlg" aria-labelledby="spTitulo">
    <button type="button" class="sp-fechar" data-sp-fechar aria-label="Fechar">×</button>
    <p class="sp-sobre">Sob medida</p><h2 id="spTitulo">Experimente seu tecido</h2>
    <div class="sp-modo" role="group" aria-label="O que você quer experimentar"><button type="button" data-sp-modo="tecido" aria-pressed="true">Tecido</button><button type="button" data-sp-modo="cor" aria-pressed="false">Cor</button></div>
    <p class="sp-intro" data-sp-intro></p>
    <div id="catalogFabricCredits" class="sp-creditos" hidden aria-live="polite"></div>
    <div class="sp-imagens">
      <figure><img id="spProduto" alt=""><figcaption data-sp-nome></figcaption></figure>
      <label class="sp-envio" data-sp-envio><input type="file" id="catalogFabricInput" accept="image/jpeg,image/png,image/webp" hidden>
        <span data-sp-envio-rotulo>Adicionar tecido</span><small>JPG, PNG ou WebP · foto nítida</small><img id="catalogFabricPreview" alt="Amostra escolhida" hidden></label>
    </div>
    <div class="sp-resultado" data-sp-resultado hidden><img alt="Peça personalizada"><div><button type="button" class="bt cheio" data-sp-add>Adicionar ao pedido</button><a class="bt" data-sp-baixar>Baixar imagem</a><button type="button" class="bt" data-sp-outro>Experimentar outro</button></div></div>
    <button type="button" class="bt cheio sp-gerar" id="catalogCustomizeGenerate" disabled>Aplicar tecido com IA</button>
    <p class="sp-status" data-sp-status aria-live="polite"></p>
  </dialog>`);
  dlg = document.querySelector(".sp-dlg");
  dlg.querySelector("[data-sp-fechar]").onclick = () => dlg.close();
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.querySelectorAll("[data-sp-modo]").forEach((b) => { b.onclick = () => { if (!estado.gerando) pintarModo(b.dataset.spModo); }; });
  const input = dlg.querySelector("#catalogFabricInput"), previa = dlg.querySelector("#catalogFabricPreview");
  input.onchange = async () => {
    const f = input.files?.[0]; if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type) || f.size > 12 * 1024 * 1024) { status("Envie uma imagem JPG, PNG ou WebP de até 12 MB."); return; }
    estado.amostra = await lerArquivo(f);
    previa.src = estado.amostra; previa.hidden = false; dlg.querySelector("[data-sp-envio]").classList.add("tem");
    status(""); liberar();
  };
  dlg.querySelector("#catalogCustomizeGenerate").onclick = () => gerar();
  dlg.querySelector("[data-sp-outro]").onclick = () => { estado.resultado = null; estado.cartela = null; limparEnvio(); pintarModo(estado.modo); mostrarResultado(); };
  dlg.querySelector("[data-sp-add]").onclick = async (e) => {
    const botao = e.currentTarget;
    try { const projetos = await estado.obterProjetos(); if (await projetos.adicionarPersonalizacaoAoProjeto(estado.resultado, { botao })) dlg.close(); }
    catch (erro) { status(erro.message || "Não foi possível adicionar ao pedido."); }
  };
  return dlg;
}
const status = (t) => { if (dlg) dlg.querySelector("[data-sp-status]").textContent = t; };
function pintarModo(modo) {
  estado.modo = modo;
  const cor = modo === "cor";
  dlg.querySelectorAll("[data-sp-modo]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.spModo === modo)));
  dlg.querySelector("#spTitulo").textContent = cor ? "Experimente sua cor" : "Experimente seu tecido";
  dlg.querySelector("[data-sp-intro]").textContent = cor ? "Envie uma amostra da cor e do acabamento. A IA aplica somente a pintura, preservando o desenho e as proporções do móvel." : "Envie uma foto nítida da trama. A IA aplica somente o revestimento, preservando desenho, estrutura e proporções do móvel.";
  dlg.querySelector("[data-sp-envio-rotulo]").textContent = cor ? "Adicionar amostra de cor" : "Adicionar tecido";
  liberar();
}
function liberar() {
  const botao = dlg.querySelector("#catalogCustomizeGenerate");
  if (!estado.gerando) botao.textContent = estado.modo === "cor" ? "Aplicar cor com IA" : "Aplicar tecido com IA";
  if (window.CatalogCredits) window.CatalogCredits.syncFabric(); // saldo, custo e trava pelo saldo (igual ao catálogo)
  else botao.disabled = estado.gerando || !estado.amostra;
}
function limparEnvio() {
  estado.amostra = ""; const input = dlg.querySelector("#catalogFabricInput"), previa = dlg.querySelector("#catalogFabricPreview");
  input.value = ""; previa.removeAttribute("src"); previa.hidden = true; dlg.querySelector("[data-sp-envio]").classList.remove("tem");
}
function mostrarResultado() {
  const r = estado.resultado, caixa = dlg.querySelector("[data-sp-resultado]");
  caixa.hidden = !r;
  dlg.querySelector(".sp-imagens").hidden = Boolean(r) || Boolean(estado.cartela);
  dlg.querySelector("#catalogCustomizeGenerate").hidden = Boolean(r) || Boolean(estado.cartela);
  dlg.querySelector(".sp-modo").hidden = Boolean(r) || Boolean(estado.cartela);
  if (!r) { liberar(); return; }
  caixa.querySelector("img").src = r.url;
  const baixar = caixa.querySelector("[data-sp-baixar]"); baixar.href = r.url;
  baixar.download = `${String(estado.peca?.nome || "peca").normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase()}-personalizado.png`;
}
function mostrarPeca(p) {
  dlg.querySelector("#spProduto").src = p.foto || ""; dlg.querySelector("#spProduto").alt = p.nome || "";
  dlg.querySelector("[data-sp-nome]").textContent = p.nome || "";
}

async function abrirTecido(p, obterProjetos) {
  janela();
  if (!estado.gerando) {
    if (estado.peca?.id !== p.id) { estado.resultado = null; limparEnvio(); }
    estado.peca = p; estado.cartela = null;
  }
  estado.obterProjetos = obterProjetos;
  mostrarPeca(estado.peca);
  pintarModo(estado.modo);
  mostrarResultado();
  if (!dlg.open) dlg.showModal();
  if (!estado.gerando && !estado.resultado) { status(""); if (await prepararCreditos()) window.CatalogCredits?.prepareFabric(); }
}

async function gerar(cartela = null) {
  const p = estado.peca; if (estado.gerando || !p) return;
  const pintura = cartela ? cartela.ehTinta : estado.modo === "cor";
  const referencia = cartela ? cartela.referencia : estado.amostra;
  if (!referencia) return;
  estado.gerando = true; estado.cartela = cartela;
  const botao = dlg?.querySelector("#catalogCustomizeGenerate");
  if (botao) { botao.disabled = true; botao.textContent = "Criando sua versão…"; }
  dlg?.querySelector("#catalogFabricInput")?.setAttribute("disabled", "");
  status(`Aplicando ${pintura ? "a cor" : "o tecido"}. Pode levar cerca de 2 minutos — você pode fechar esta janela e continuar navegando.`);
  try {
    const { prepararImagemPersonalizacao } = await import(IMAGEM);
    const imagemProduto = await prepararImagemPersonalizacao({ photo: p.foto, details: (p.fotos || []).map((img) => ({ img })) });
    const creditos = await prepararCreditos();
    if (!creditos) throw new Error(SO_EXCLUSIVO);
    const prompt = cartela ? cartela.prompt : pintura
      ? `Edite exclusivamente a pintura das superfícies pintadas do móvel ${p.nome} da primeira imagem, aplicando a cor e o acabamento da amostra da segunda imagem. Preserve geometria, estrutura, perspectiva, iluminação e sombras. Preserve tecidos, vidros, metais e partes não pintadas. Fundo branco puro #FFFFFF.`
      : `Edite exclusivamente o revestimento têxtil do móvel da primeira imagem, aplicando com alta fidelidade o tecido fornecido na segunda imagem. Preserve absolutamente o mesmo ${p.nome}: geometria, desenho, estrutura, junco, madeira, metal, pés, costuras, almofadas, volumes, perspectiva, enquadramento, iluminação, sombras e resolução. ${regraFundo} Não redesenhe o móvel, não altere cores de partes não estofadas e não modifique o ambiente. A textura deve acompanhar dobras, costuras e direção real do tecido.`;
    const { data, error } = await creditos.invoke("studio-ai-engine", { body: {
      empresa_id: EMPRESA, catalog_token: sessao()?.token, prompt,
      scene: {
        referencePolicy: "fabric_customization",
        personalizacao: { item_id: p.id, tipo: pintura ? "tinta" : "tecido", descricao: cartela?.descricao || (pintura ? "Tinta personalizada" : "Tecido personalizado"), escolha: cartela?.escolha || null },
        fabricReference: referencia, preview: imagemProduto,
        objects: [{ itemId: p.id, itemName: cartela ? cartela.descricao : pintura ? "Amostra de cor" : "Amostra de tecido", itemImage: referencia }],
        options: { formato: { largura: 1536, altura: 1024 }, convidados: "Sem convidados", ambientacao: [] },
      },
      provider: "openai", versions: 1,
    } });
    if (error) throw new Error(/precisa ser liberado/i.test(error.message) ? SO_EXCLUSIVO : error.message);
    if (data?.providerStatus !== "ok") throw new Error(data?.error?.message || data?.erro || "A IA não conseguiu processar as imagens.");
    const r = data?.images?.[0];
    const bruto = r?.base64 ? (String(r.base64).startsWith("data:") ? r.base64 : `data:image/png;base64,${r.base64}`) : r?.url;
    if (!bruto) throw new Error("A IA não retornou a imagem.");
    const resultado = data.personalizacaoSalva || { url: bruto, personalizacao: { item_id: p.id, tipo: pintura ? "tinta" : "tecido", descricao: cartela?.descricao || "", escolha: cartela?.escolha || null } };
    if (cartela?.escolha) resultado.personalizacao = { ...resultado.personalizacao, escolha: structuredClone(cartela.escolha) };
    estado.resultado = resultado;
    const projetos = await estado.obterProjetos?.().catch(() => null);
    projetos?.registrarPersonalizacaoGerada?.(p.id, resultado);
    status(data.reutilizada ? "Essa versão já estava pronta: nenhum crédito usado." : "Sua personalização ficou pronta.");
    if (dlg?.open) mostrarResultado();
    else avisar(`${p.nome}: sua personalização ficou pronta.`, { rotulo: "Ver resultado", fazer: () => { janela(); mostrarPeca(p); mostrarResultado(); dlg.showModal(); } });
  } catch (e) {
    console.error(e);
    const msg = /billing|quota/i.test(e.message || "") ? "O limite de uso da IA foi atingido. Tente mais tarde." : (e.message || "Não foi possível gerar esta versão. Tente novamente.");
    status(msg); if (!dlg?.open) avisar(msg);
    if (cartela) estado.cartela = null;
  } finally {
    estado.gerando = false;
    dlg?.querySelector("#catalogFabricInput")?.removeAttribute("disabled");
    if (dlg) { liberar(); if (!estado.resultado) mostrarResultado(); }
  }
}

// "✦ Ver como fica com IA" a partir da cartela: a amostra escolhida (foto ou, sem foto, a cor) vira a referência da IA.
async function amostra(escolha) {
  if (escolha?.foto_url) { try { return await lerArquivo(await (await fetch(escolha.foto_url, { mode: "cors" })).blob()); } catch { /* sem foto: tenta a cor */ } }
  if (escolha?.cor) { const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); g.fillStyle = escolha.cor; g.fillRect(0, 0, 512, 512); return c.toDataURL("image/png"); }
  return "";
}
async function gerarComCartela(p, escolha) {
  const entradas = Object.entries(escolha?.escolhas || {}).filter(([, o]) => o?.opcao_id);
  if (!entradas.length || estado.gerando) return;
  let referencia = "", principal = entradas[0];
  for (const e of entradas) { referencia = await amostra(e[1]); if (referencia) { principal = e; break; } }
  if (!referencia) { avisar("A opção escolhida não tem foto nem cor cadastrada."); return; }
  const [tipo, o] = principal;
  const descricao = entradas.map(([t, x]) => descreverEscolha(t, x)).join(" e ");
  const outras = entradas.filter((e) => e !== principal).map(([t, x]) => descreverEscolha(t, x));
  const acao = ehTinta(tipo)
    ? `Edite exclusivamente a pintura das partes pintadas do móvel da primeira imagem, aplicando com alta fidelidade a cor e o acabamento da amostra da segunda imagem (${descreverEscolha(tipo, o)}). Partes estofadas, tecidos, vidros e metais não pintados continuam como estão.`
    : `Edite exclusivamente o revestimento têxtil do móvel da primeira imagem, aplicando com alta fidelidade o tecido da amostra da segunda imagem (${descreverEscolha(tipo, o)}). A textura deve acompanhar dobras, costuras e a direção real do tecido. Não altere as cores de partes não estofadas.`;
  const preserva = `Preserve absolutamente o mesmo ${p.nome}: geometria, desenho, estrutura, pés, costuras, volumes, perspectiva, enquadramento, iluminação, sombras e resolução. Não redesenhe o móvel e não modifique o ambiente.`;
  janela(); estado.peca = p; estado.resultado = null; estado.cartela = { descricao };
  mostrarPeca(p);
  dlg.querySelector("#spTitulo").textContent = "Vendo como fica com IA";
  dlg.querySelector("[data-sp-intro]").textContent = descricao;
  mostrarResultado();
  if (!dlg.open) dlg.showModal();
  if (await prepararCreditos()) await window.CatalogCredits?.prepareFabric();
  gerar({ referencia, descricao, escolha: structuredClone(escolha), ehTinta: ehTinta(tipo), prompt: `${acao}${outras.length ? ` Aplique também: ${outras.join("; ")}.` : ""} ${preserva} ${regraFundo}` });
}

// p = peça ({ id, nome, foto, fotos, personalizavel }); obterProjetos = função que devolve (Promise) o catalogo-projetos já iniciado.
export async function personalizar(p, obterProjetos) {
  if (!p) return;
  if (!sessao()) { location.href = "entrar.html?volta=" + encodeURIComponent(location.pathname.split("/").pop() + location.search); return; }
  const quem = await acessoConta;
  const exclusivo = quem?.exclusivo === true;
  try {
    if (p.personalizavel) {
      const projetos = await obterProjetos();
      if (await aguardarPersonalizacoes(projetos, p.id)) {
        estado.obterProjetos = obterProjetos;
        return projetos.abrirPersonalizarItem(p.id, exclusivo ? { aoIA: (escolha) => gerarComCartela(p, escolha), infoIA: async () => {
          const c = await (await prepararCreditos())?.refresh(); const custo = c?.custos?.tecido;
          return Number.isInteger(custo) ? `Usa ${custo} créditos · saldo ${c.saldo}` : "";
        } } : {});
      }
    }
    if (!exclusivo) { avisar(SO_EXCLUSIVO); return; }
    abrirTecido(p, obterProjetos);
  } catch (e) { console.warn(e); avisar(e.message || "Não foi possível abrir a personalização."); }
}
