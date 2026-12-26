/* Folha dos relatórios operacionais (26/12/2026): Separação (Triagem) e listas da Expedição (carregamento,
   descarregamento, triagem da volta) no mesmo desenho da lista do decorador e das listas de entrega/coleta:
   faixa na cor do menu com a logo da empresa, decorador solicitante, título + nº do pedido, local e datas.
   Uso: RelatorioPapel.imprimir({ sb, empresa, pedidoId, titulo, corpo, css, deitado })
   - corpo: HTML do conteúdo (tabela, observações, assinaturas), com as classes rp-* abaixo.
   Devolve o HTML (fica também em window.__ultimoRelatorioPapel, para os testes). */
(function () {
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const raiz = (() => { const s = document.currentScript?.src || ""; return s ? new URL("../../", s) : new URL("/", location.href); })();
  let api = null;
  const preparar = async () => (api ||= await import(new URL("Modulos/Comercial/Catalogo/projeto-apresentacao.mjs?v=20261219-um-clique", raiz)));
  const dataBr = (v) => { if (!v) return "—"; const d = new Date(String(v).slice(0, 10) + "T12:00:00"); return isNaN(d) ? "—" : d.toLocaleDateString("pt-BR"); };
  const hora = (v) => (v ? String(v).slice(0, 5) : "");

  async function dados(sb, empresa, pedidoId) {
    const { data: p, error } = await sb.from("separacoes_pedidos")
      .select("id,numero_pedido,cliente_nome,cliente_id,tipo_evento,local_nome,local_id,data_evento,data_evento_fim,data_entrega,data_coleta,observacoes")
      .eq("empresa_id", empresa).eq("id", pedidoId).maybeSingle();
    if (error || !p) throw new Error(error?.message || "Pedido não encontrado.");
    const obs = p.observacoes && typeof p.observacoes === "object" ? p.observacoes : {};
    const [emp, dec, loc] = await Promise.all([
      sb.from("empresas").select("nome,logo_url").eq("id", empresa).maybeSingle(),
      p.cliente_id ? sb.from("clientes_empresas").select("nome_razao,catalogo_logo_url").eq("id", p.cliente_id).maybeSingle()
        : sb.from("clientes_empresas").select("nome_razao,catalogo_logo_url").eq("empresa_id", empresa).eq("nome_razao", p.cliente_nome || "").limit(1).maybeSingle(),
      p.local_id ? sb.from("locais_empresas").select("endereco,numero_endereco").eq("id", p.local_id).maybeSingle() : Promise.resolve({ data: null }),
    ]);
    const snap = obs.empresa_snapshot || {};
    const empresaDados = { nome: snap.nome || emp.data?.nome || "", logo_url: snap.logo_url || emp.data?.logo_url || "" };
    let endereco = "";
    if (loc.data?.endereco) { const e = loc.data.endereco.trim(), n = String(loc.data.numero_endereco || "").trim(); endereco = [e, n && !e.includes(n) ? n : ""].filter(Boolean).join(", "); }
    return { p, obs, empresaDados, decorador: { nome: p.cliente_nome || "", logo_url: dec.data?.catalogo_logo_url || "" }, endereco };
  }

  async function montar({ sb, empresa, pedidoId, titulo, corpo, css = "", deitado = false }) {
    const a = await preparar();
    const { p, obs, empresaDados, decorador, endereco } = await dados(sb, empresa, pedidoId);
    let cab = a.cabecalhoPedidoHtml(empresaDados, decorador, { numero: p.numero_pedido });
    cab = cab.replace(/<span class="cpj-order-kind">[^<]*<\/span>/, '<span class="cpj-order-kind rp-kind"><span>' + esc(String(titulo).toUpperCase()) + '</span><b>PEDIDO Nº ' + esc(p.numero_pedido || "-") + "</b></span>");
    const evento = '<div class="cpj-order-event"><div class="cpj-order-event-info">' +
      '<div class="cpj-order-local"><span>Local do evento</span><h2>' + esc(p.local_nome || "Não informado") + "</h2>" + (endereco ? '<p class="cpj-order-local-endereco">' + esc(endereco) + "</p>" : "") + "</div>" +
      '<dl class="cpj-order-datas">' +
      "<div><dt>Data do evento</dt><dd>" + esc(dataBr(p.data_evento)) + (p.data_evento_fim ? " a " + esc(dataBr(p.data_evento_fim)) : "") + "</dd></div>" +
      "<div><dt>Entrega</dt><dd>" + esc(dataBr(p.data_entrega)) + (hora(obs.horario_entrega) ? " · " + esc(hora(obs.horario_entrega)) : "") + "</dd></div>" +
      "<div><dt>Coleta</dt><dd>" + esc(dataBr(p.data_coleta)) + (hora(obs.horario_coleta) ? " · " + esc(hora(obs.horario_coleta)) : "") + "</dd></div>" +
      "</dl></div></div>";
    const estilo = a.estilosImpressaoPedido(deitado) + (deitado ? "@page{size:A4 landscape;margin:0 0 10mm}" : "") + ESTILO + css;
    return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>' + esc(titulo) + " · Pedido " + esc(p.numero_pedido || "") + "</title>" +
      '<link rel="stylesheet" href="' + new URL("Modulos/Comercial/Catalogo/catalogo-projetos.css?v=20261219-imprimir", raiz) + '">' +
      "<style>" + estilo + "</style></head><body><article class=\"cpj-order-paper rp-papel\">" + cab + evento + corpo +
      '<p class="rp-impresso">Impresso em ' + esc(new Date().toLocaleString("pt-BR")) + "</p></article></body></html>";
  }

  async function imprimir(op) {
    const html = await montar(op);
    window.__ultimoRelatorioPapel = html;
    const quadro = document.createElement("iframe");
    quadro.title = op.titulo || "Relatório";
    quadro.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(quadro);
    const doc = quadro.contentDocument; doc.open(); doc.write(html); doc.close();
    const prontas = () => Promise.all([...doc.images].map((i) => (i.complete ? null : new Promise((ok) => { i.onload = i.onerror = ok; }))));
    const folha = () => new Promise((ok) => { const l = doc.querySelector('link[rel="stylesheet"]'); if (!l || l.sheet) ok(); else { l.onload = l.onerror = ok; setTimeout(ok, 3000); } });
    await Promise.race([Promise.all([prontas(), folha()]), new Promise((ok) => setTimeout(ok, 4000))]);
    if (!op.semImprimir) { try { quadro.contentWindow.focus(); quadro.contentWindow.print(); } catch (e) { console.error(e); } }
    setTimeout(() => quadro.remove(), 60000);
    return html;
  }

  // Classes do conteúdo (rp-*): tabela no mesmo estilo da tabela do pedido.
  const ESTILO =
    ".rp-papel{font-family:Arial,Helvetica,sans-serif}" +
    ".rp-papel .cpj-order-letterhead{gap:16px}.rp-papel .cpj-order-brand{flex:0 0 auto;max-width:42%}.rp-papel .cpj-order-logo{max-width:100%;height:56px}.rp-papel .cpj-order-logo.is-quadrada{width:200px;height:56px}" +
    ".rp-papel .cpj-order-letterhead-side{flex:1 1 auto;justify-content:flex-end;gap:16px;min-width:0}.rp-papel .cpj-order-letterhead .cpj-order-requester>img{width:52px;height:52px}.rp-papel .cpj-order-letterhead .cpj-order-requester strong{font-size:16px}" +
    ".rp-papel .cpj-order-brand{max-width:32%}.rp-papel .cpj-order-logo{height:46px!important}.rp-papel .cpj-order-logo.is-quadrada{width:170px!important;height:46px!important}" +
    ".rp-papel .cpj-order-letterhead .cpj-order-requester{max-width:210px}.rp-papel .cpj-order-letterhead .cpj-order-requester strong{white-space:normal!important;font-size:14px!important;line-height:1.25}.rp-papel .cpj-order-letterhead .cpj-order-requester span{font-size:8px!important}.rp-papel .cpj-order-letterhead .cpj-order-requester>img{width:44px!important;height:44px!important;flex:none}" +
    ".rp-papel .cpj-order-letterhead-side{flex-shrink:1!important}.rp-papel .cpj-order-kind-bloco{flex:none}" +
    ".rp-papel .rp-kind{display:flex;flex-direction:column;align-items:flex-end;gap:3px;font-size:10px!important;letter-spacing:.14em!important;text-align:right;white-space:nowrap}.rp-papel .rp-kind b{font-size:14px;letter-spacing:.1em}" +
    ".rp-resumo{display:flex;flex-wrap:wrap;gap:8px 22px;margin:4mm 0 3mm;font-size:11px;color:#4f4f4f}.rp-resumo b{color:#1f2020;font-size:13px}" +
    ".rp-aviso{margin:0 0 4mm;padding:7px 11px;border:1px solid #ead9a8;border-left:3px solid #c9a24f;border-radius:6px;background:#fbf4de;font-size:11px;color:#5c4a1f;white-space:pre-wrap}" +
    ".rp-papel table.rp-tabela{width:100%;border-collapse:collapse;margin-top:2mm;table-layout:fixed}" +
    ".rp-papel table.rp-tabela th.rp-c-kit{width:17mm}.rp-papel table.rp-tabela th.rp-c-foto{width:14mm}.rp-papel table.rp-tabela th.rp-c-cod{width:22mm}.rp-papel table.rp-tabela th.rp-num{width:15mm}.rp-papel table.rp-tabela th.rp-ok{width:9mm}.rp-papel table.rp-tabela th.rp-c-obs{width:17%}.rp-papel table.rp-tabela th.rp-c-volta{width:22mm}" +
    ".rp-tabela thead{display:table-header-group}" +
    ".rp-papel table.rp-tabela th{font:600 8.5px/1.3 Arial,sans-serif!important;letter-spacing:.08em;text-transform:uppercase;text-align:left;color:#6b6b6b;padding:5px 5px;border-bottom:1.5px solid #34352f;white-space:normal}.rp-papel table.rp-tabela th.rp-num,.rp-papel table.rp-tabela th.rp-ok{text-align:center}" +
    ".rp-papel table.rp-tabela td{overflow-wrap:anywhere;padding:6px;border-bottom:1px solid #e3e7ec;vertical-align:middle;font-size:11px;color:#1f2020}" +
    ".rp-tabela tr{break-inside:avoid}" +
    ".rp-tabela tr.rp-grupo td{background:#f1f2f4;font:600 10px Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#34352f;padding:6px 8px;border-bottom:1px solid #d9dde3}" +
    ".rp-tabela td.rp-foto img,.rp-tabela td.rp-foto span{display:block;width:12mm;height:12mm;object-fit:contain;background:#fff;border:1px solid #eef1f4;border-radius:2mm}" +
    ".rp-tabela td.rp-kit{text-align:center;border-bottom:0;background:#fafbfc}.rp-tabela td.rp-kit img{display:block;width:14mm;height:13mm;object-fit:contain;margin:0 auto 1mm;background:#fff;border-radius:2mm}.rp-tabela td.rp-kit b{font-size:9.5px;color:#4f4f4f}" +
    ".rp-tabela tr.rp-fim-kit td.rp-kit{border-bottom:1px solid #e3e7ec}" +
    ".rp-tabela td strong{font-weight:600;font-size:11.5px}.rp-tabela td small{display:block;font-size:9.5px;color:#6b6b6b;margin-top:1px}.rp-tabela td small.rp-nota{color:#8a4b04}" +
    ".rp-tabela .rp-num{text-align:center;width:17mm;font-size:13px;font-weight:600}" +
    ".rp-tabela .rp-cod{font-family:'Courier New',monospace;font-size:9.5px;width:26mm;color:#4f4f4f}" +
    ".rp-caixa{display:inline-block;width:12mm;height:7.5mm;border:1.2px solid #34352f;border-radius:1.5mm;vertical-align:middle}.rp-caixa.rp-pq{width:5.5mm;height:5.5mm}.rp-caixa.rp-cheia{background:#34352f}" +
    ".rp-tabela .rp-ok{text-align:center;width:11mm}.rp-tabela td.rp-obs{width:24%;border-bottom:1px solid #9aa3ad}" +
    ".rp-tabela td .rp-sistema{display:block;font-size:8px;color:#6b6b6b;margin-top:1px}" +
    ".rp-secao{margin-top:6mm;break-inside:avoid}.rp-secao h3{margin:0 0 2mm;font:600 11px Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#34352f}" +
    ".rp-obs{margin-top:6mm;border:1px solid #d9dde3;border-radius:2mm;min-height:16mm;padding:2mm 3mm;font-size:10px;color:#6b6b6b;break-inside:avoid}" +
    ".rp-assin{display:flex;gap:8mm;margin-top:12mm;break-inside:avoid}.rp-assin div{flex:1;border-top:1px solid #34352f;padding-top:1.5mm;font-size:10px;color:#4f4f4f}" +
    ".rp-impresso{margin:5mm 0 0;font-size:9px;color:#9aa3ad;text-align:right}";

  window.RelatorioPapel = { imprimir, montar };
})();
