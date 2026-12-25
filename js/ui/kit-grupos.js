/* 26/12/2026: listas de conferência (Triagem, Expedição, apps) agrupadas por kit, como a lista da montagem:
   a foto do kit à esquerda (com quantos kits) e os componentes ao lado, um embaixo do outro. Sem o nome do kit.
   EasyLocKitGrupos.agrupar(linhas, info): linhas = elementos já na tela, na ordem; info(i) = {chave, foto, qtd} do kit
   da linha i (chave vazia = item avulso). Os componentes do mesmo kit ficam juntos, na ordem em que o kit aparece. */
(function () {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => Number(v || 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  function agrupar(linhas, info) {
    const lista = [...linhas];
    if (!lista.length) return;
    const pai = lista[0].parentElement;
    if (!pai || !lista.some((_, i) => info(i)?.chave)) return; // sem kit nenhum: a lista fica como está
    const grupos = [], porChave = new Map();
    lista.forEach((el, i) => {
      const k = info(i) || {};
      if (!k.chave) { grupos.push({ itens: [el] }); return; }
      let g = porChave.get(k.chave);
      if (!g) { g = { kit: k, itens: [] }; porChave.set(k.chave, g); grupos.push(g); }
      g.itens.push(el);
    });
    const ancora = document.createComment("kits");
    pai.insertBefore(ancora, lista[0]);
    pai.classList.add("kg-com-kits");
    for (const g of grupos) {
      const caixa = document.createElement("div");
      caixa.className = "kg-grupo" + (g.kit ? " kg-e-kit" : " kg-avulso");
      const lado = document.createElement("div");
      lado.className = "kg-kit";
      if (g.kit) {
        lado.innerHTML = (g.kit.foto ? '<img src="' + esc(g.kit.foto) + '" alt="" loading="lazy">' : '<span class="kg-sem-foto">Kit</span>') +
          (g.kit.qtd ? '<b>' + num(g.kit.qtd) + (Number(g.kit.qtd) === 1 ? " kit" : " kits") + "</b>" : "");
        lado.title = g.kit.nome || "";
      }
      const itens = document.createElement("div");
      itens.className = "kg-itens";
      itens.append(...g.itens);
      caixa.append(lado, itens);
      pai.insertBefore(caixa, ancora);
    }
    ancora.remove();
  }
  // Foto e quantidade de cada kit do pedido, pela linha do pedido (separacoes_itens.id): {linha: {foto, qtd, nome}}
  const cache = new Map();
  async function carregarKits(sb, linhas) {
    const faltam = [...new Set((linhas || []).map(String))].filter((l) => l && !cache.has(l));
    if (faltam.length && sb) {
      try {
        const { data: ls } = await sb.from("separacoes_itens").select("id,item_id,quantidade_solicitada").in("id", faltam);
        const ids = [...new Set((ls || []).map((l) => l.item_id))];
        const { data: cad } = ids.length ? await sb.from("itens").select("id,foto_url,descricao_total").in("id", ids) : { data: [] };
        const porItem = new Map((cad || []).map((c) => [String(c.id), c]));
        (ls || []).forEach((l) => { const c = porItem.get(String(l.item_id)) || {}; cache.set(String(l.id), { foto: c.foto_url || "", qtd: l.quantidade_solicitada, nome: c.descricao_total || "" }); });
      } catch (e) { console.warn("kits:", e); }
      faltam.forEach((l) => { if (!cache.has(l)) cache.set(l, {}); });
    }
    return cache;
  }
  window.EasyLocKitGrupos = { agrupar, carregarKits };
  if (!document.getElementById("kg-estilo")) {
    const st = document.createElement("style");
    st.id = "kg-estilo";
    st.textContent = ".kg-grupo{display:grid;grid-template-columns:118px minmax(0,1fr);gap:0;border-bottom:1px solid #e3e7ec}" +
      ".kg-grupo.kg-e-kit{border:1px solid #e3e7ec;border-radius:14px;margin:8px 0;overflow:hidden}" +
      ".kg-kit{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:10px 8px;background:#fafbfc;border-right:1px solid #eef1f4}" +
      ".kg-avulso .kg-kit{background:transparent;border-right:0}" +
      ".kg-kit img{width:100px;height:84px;object-fit:contain;background:#fff;border-radius:8px}" +
      ".kg-kit b{font-size:13px;font-weight:600;color:#1f2020}" +
      ".kg-sem-foto{width:100px;height:84px;border-radius:8px;background:#f1f3f5;display:grid;place-items:center;color:#6b6b6b;font-size:12px}" +
      ".kg-itens{min-width:0}.kg-itens>*{margin-left:0!important;margin-right:0!important}" +
      ".kg-e-kit .kg-itens>*+*{border-top:1px solid #eef1f4}" +
      "@media(max-width:600px){.kg-grupo{grid-template-columns:76px minmax(0,1fr)}.kg-kit img,.kg-sem-foto{width:64px;height:56px}.kg-kit b{font-size:12px}}";
    document.head.append(st);
  }
})();
