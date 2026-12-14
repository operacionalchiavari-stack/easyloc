/* Adicionar ao pedido sem abrir a página do móvel (14/12/2026): o mesmo caminho do botão "Adicionar ao pedido" da página
   do item (item.js, prepararPedidoItem) — a conta do site escolhe o pedido e o ambiente nas janelas do catálogo
   (catalogo-projetos.mjs) e os itens entram direto no pedido. Usado nos cartões da categoria (categoria.js). */
import { carregarAcervo, sessao, acessoConta, EMPRESA } from "./site.js?v=20261214-sem-inspire";

let pronto = null;
// Também usado pela categoria logo ao abrir: liga o dock (Projeto / Ambiente) e os botões "− ＋ Qtd." dos cartões.
export function preparar(aviso) {
  if (!pronto) pronto = (async () => {
    const quem = await acessoConta;
    if (!quem || !sessao()) throw new Error("Entre novamente para adicionar ao pedido.");
    const [contexto, projetos, dados] = await Promise.all([
      import("./projetos-contexto.js?v=20261214-vinculado"),
      import("../Modulos/Comercial/Catalogo/catalogo-projetos.mjs?v=20261214-site-dock"),
      carregarAcervo(),
    ]);
    await Promise.all(["../Modulos/Comercial/Catalogo/catalogo-projetos.css?v=20261210-status-numero", "pedidos.css?v=20261214-vinculado"].map((href) => new Promise((ok, erro) => {
      if (document.querySelector(`link[href="${href}"]`)) return ok();
      const link = document.createElement("link"); link.rel = "stylesheet"; link.href = href;
      link.onload = ok; link.onerror = () => erro(new Error("Não foi possível abrir os pedidos.")); document.head.append(link);
    })));
    const client = await contexto.clienteEditor();
    const porId = new Map((dados?.itens || []).map((row) => [String(row.id), contexto.item3d(row)]));
    projetos.initCatalogProjetos({ supabase: client, semAmbientesNaCriacao: true,
      getSession: () => ({ token: sessao()?.token, empresa_id: EMPRESA, cliente_id: quem.cliente_id }),
      isStaff: () => false, restaurarAtivo: true, findItem: (id) => porId.get(String(id)), garantirItens: async () => {},
      notify: (n) => aviso(n), openProjetos: () => { location.href = "lista.html"; }, goCatalog: () => { location.href = "catalogo.html"; }, goStudio: () => { location.href = "modulo-3d.html"; },
    });
    return projetos;
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

export async function adicionarAoPedido(itemId, quantidade, aviso = () => {}) {
  const projetos = await preparar(aviso);
  return projetos.adicionarItensAoProjeto([{ item_id: itemId, quantidade }]);
}
