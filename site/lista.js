/* Site: Minha lista e pedido de orçamento (13/12/2026). A lista fica no navegador; ao enviar, vira um projeto do
   catálogo da conta (projeto_criar + projeto_salvar + projeto_enviar_pedido) e aparece na Central de Pedidos,
   aba Catálogo, como os pedidos que os decoradores mandam pelo catálogo. */
import { esc, foto, sessao, chamar, lista, sairDaConta, EMPRESA } from "./site.js?v=20261213-pesquisa";

const s = sessao(), host = document.getElementById("listaItens"), form = document.getElementById("fPedido");
if (!s) location.replace("entrar.html?volta=lista.html");

function pintar() {
  const l = lista.ler();
  form.hidden = !l.length;
  host.innerHTML = l.length ? l.map((i, n) => `<article class="lista-linha">
      <img src="${esc(foto(i.foto, 240))}" alt="" loading="lazy"><div class="lista-nome"><b>${esc(i.nome)}</b>${i.cor ? `<small>${esc(i.cor)}</small>` : ""}</div>
      <div class="lista-qtd" role="group" aria-label="Quantidade de ${esc(i.nome)}"><button type="button" data-m="-1" data-n="${n}" aria-label="Menos uma">−</button><input type="number" min="1" max="9999" value="${i.qtd}" data-n="${n}" aria-label="Quantidade"><button type="button" data-m="1" data-n="${n}" aria-label="Mais uma">+</button></div>
      <button type="button" class="lista-tirar" data-x="${n}" aria-label="Tirar ${esc(i.nome)} da lista">Tirar</button></article>`).join("")
    : '<p class="cat-vazio">A sua lista está vazia. Escolha as peças no <a href="catalogo.html"><u>catálogo</u></a> e use "Adicionar à minha lista".</p>';
}
host.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return; const l = lista.ler();
  if (b.dataset.m) { const i = l[+b.dataset.n]; i.qtd = Math.max(1, i.qtd + +b.dataset.m); }
  if (b.dataset.x) l.splice(+b.dataset.x, 1);
  lista.gravar(l); pintar();
});
host.addEventListener("change", (e) => { const n = e.target.dataset.n; if (n == null) return; const l = lista.ler(); l[+n].qtd = Math.max(1, Math.min(9999, parseInt(e.target.value, 10) || 1)); lista.gravar(l); pintar(); });

const hoje = new Date(); hoje.setMinutes(hoje.getMinutes() - hoje.getTimezoneOffset());
form.data.min = hoje.toISOString().slice(0, 10);
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = form.querySelector(".msg"), bt = form.querySelector("button[type=submit]"), d = Object.fromEntries(new FormData(form)), l = lista.ler();
  msg.textContent = "";
  if (!d.tipo || !d.data || !String(d.local).trim()) { msg.textContent = "Informe o tipo, a data e o local do evento."; return; }
  if (d.data < form.data.min) { msg.textContent = "A data do evento já passou."; return; }
  bt.disabled = true; bt.textContent = "Enviando…";
  try {
    const base = { p_token: s.token, p_empresa_id: EMPRESA };
    const p = await chamar("projeto_criar", { ...base, p_noivos: String(d.noivos || "").trim() || null, p_data_evento: d.data, p_local_evento: String(d.local).trim(), p_ambientes: ["Itens"], p_evento: { tipo: d.tipo } });
    const dados = p.dados; dados.ambientes[0].itens = l.map((i) => ({ item_id: i.id, quantidade: i.qtd }));
    await chamar("projeto_salvar", { ...base, p_id: p.id, p_noivos: String(d.noivos || "").trim() || null, p_data_evento: d.data, p_local_evento: String(d.local).trim(), p_dados: dados });
    await chamar("projeto_enviar_pedido", { ...base, p_id: p.id, p_observacao: String(d.obs || "").trim() || null });
    lista.gravar([]);
    document.querySelector(".lista-grade").innerHTML = '<div class="lista-ok"><h2>Pedido enviado!</h2><p>Recebemos o seu pedido de orçamento. A nossa equipe confere a disponibilidade e entra em contato.</p><a class="bt" href="catalogo.html">Voltar ao catálogo</a></div>';
  } catch (err) {
    if (/sess[aã]o|login|permiss/i.test(err.message)) { sairDaConta(); msg.innerHTML = 'Sua sessão terminou. <a href="entrar.html?volta=lista.html"><u>Entre de novo</u></a> para enviar.'; }
    else msg.textContent = err.message;
  } finally { bt.disabled = false; bt.textContent = "Enviar pedido de orçamento"; }
});
pintar();
