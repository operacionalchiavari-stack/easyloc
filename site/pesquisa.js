/* Pesquisa do catálogo do site (14/12/2026): filtra as peças da própria página (sem caixa de resultados).
   Avisa a página pelo evento "site-pesquisa" (detail = texto); quem filtra é categoria.js / categorias-filtro.js.
   O texto fica no endereço (?q=), então voltar ou recarregar mantém a pesquisa. */
const barra = document.querySelector(".navegacao");
if (barra && !document.body.classList.contains("item-tela-cheia")) {
  barra.classList.add("com-pesquisa");
  barra.insertAdjacentHTML("beforeend", `<form class="catalogo-pesquisa" role="search" aria-label="Pesquisar no catálogo" autocomplete="off">
    <div class="catalogo-pesquisa-campo"><input type="search" name="q" placeholder="Pesquisar móveis" aria-label="Pesquisar móveis"><button type="submit" aria-label="Pesquisar"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button></div>
  </form>`);
  const form = barra.querySelector("form"), input = form.querySelector("input");
  let atraso;
  const avisar = () => {
    const q = input.value.trim();
    window.sitePesquisa = q;
    const url = new URL(location.href);
    q ? url.searchParams.set("q", q) : url.searchParams.delete("q");
    history.replaceState(history.state, "", url);
    window.dispatchEvent(new CustomEvent("site-pesquisa", { detail: q }));
  };
  input.value = new URLSearchParams(location.search).get("q") || "";
  window.sitePesquisa = input.value.trim();
  form.addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(atraso); avisar(); });
  input.addEventListener("input", () => { clearTimeout(atraso); atraso = setTimeout(avisar, 150); });
  input.addEventListener("keydown", (e) => { if (e.key === "Escape" && input.value) { e.preventDefault(); input.value = ""; avisar(); } });
}
// Central de Pedidos: F4 abre o acervo já com o cursor na pesquisa (?pesquisar=1).
if (new URLSearchParams(location.search).has("pesquisar")) document.querySelector(".catalogo-pesquisa input")?.focus();
