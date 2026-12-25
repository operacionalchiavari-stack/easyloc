/**
 * MENU LATERAL — dado + renderização
 *
 * Antes, o menu do dashboard.html era ~325 linhas de HTML escrito à mão,
 * com módulos "escondidos a pedido" preservados dentro de comentários HTML
 * (<!-- ... -->) e dois jeitos diferentes de abrir tela (carregarNaMain /
 * shellNavigate) misturados item a item. Achar ou mudar um item exigia ler
 * esse bloco inteiro.
 *
 * Agora existe UM lugar só: a lista ACERVO_MENU abaixo. Cada item marcado
 * "oculto: true" continua com o caminho salvo (não é removido, só não é
 * desenhado no menu) — reativar é trocar oculto para false.
 *
 * `href` = tela já convertida para o modelo novo (abre via shellNavigate,
 * dentro do <iframe id="appModuleFrame">).
 * `legado` = tela ainda no modelo antigo (abre via carregarNaMain, cola um
 * fragmento HTML dentro de <div id="main-content">). Desde out/2026 todos os
 * módulos existentes estão visíveis (pedido do usuário), então os módulos
 * antigos Contratos, Compras etc. abrem por esse caminho.
 */
(function () {
  "use strict";

  const ACERVO_MENU = {
    favoritos: [
      {
        titulo: "Central de Pedidos",
        rotulo: "Pedidos",
        icone: "clipboard-list",
        href: "Modulos/Comercial/Pedidos/CentralPedidos.html",
      },
      {
        titulo: "Separação de Materiais",
        rotulo: "Separação",
        icone: "package-check",
        href: "Modulos/Estoque/SeparacaoMateriais/separacao-materiais.html",
      },
    ],

    // Quando um sistema da Chiavari (Modulos/Chiavari, vindo do Apps Script)
    // faz a mesma coisa que um módulo do Acervo, vale o da Chiavari e o do
    // Acervo sai do menu (pedido do usuário, out/2026). Saíram: Almoxarifado,
    // Cronograma Logístico, Equipe das Rotas, Ordem de Serviços, Controle de
    // Qualidade e Gestão de Pessoas — os arquivos continuam no repositório.
    categorias: [
      {
        id: "geral",
        icone: "layout-grid",
        rotulo: "Geral",
        itens: [
          // Reuniões (nov/2026): agenda, gravação e ata pela IA. Aberto a toda a equipe; quem vê cada reunião é decidido no banco.
          // Central de Ajuda (dez/2026): apostilas com passo a passo e imagens; aberta a toda a equipe.
          { rotulo: "Central de Ajuda", href: "Modulos/Geral/Ajuda/ajuda.html" },
          { rotulo: "Reuniões", href: "Modulos/Gestao/Reunioes/reunioes.html" },
          { rotulo: "Solicitação de compra", href: "Modulos/Geral/SolicitacoesCompra/solicitacoes.html" },
          { rotulo: "Solicitação de manutenção", href: "Modulos/Geral/SolicitacoesManutencao/solicitacoes.html" },
          // Cronograma era uma categoria própria; com o menu no topo foi para dentro de Geral (pedido do usuário).
          { rotulo: "Cronograma", href: "Modulos/Chiavari/Cronograma/cronograma.html" },
          // Site da Chiavari (dez/2026): abre numa aba nova. O catálogo saiu do menu (15/12/2026): a vitrine é o site, editado pelo marketing nele mesmo.
          { rotulo: "Site", href: "site/index.html", novaAba: true, selo: "Em construção" },
          { rotulo: "Painel de Complexidade", href: "Modulos/Chiavari/Costura/costura.html" },
          { rotulo: "Ocorrências operacionais", href: "Modulos/Chiavari/Ocorrencias/OcorrenciasOperacionais.html" },
        ],
      },
      {
        id: "comercial",
        icone: "handshake",
        rotulo: "Comercial",
        itens: [
          {
            rotulo: "Cadastros",
            grupo: [
              { rotulo: "Clientes", href: "Modulos/Comercial/CadastroClientes/cadastro-clientes.html" },
              { rotulo: "Clientes finais", href: "Modulos/Comercial/ClientesFinais/clientes-finais.html" }, // quem contrata o evento (18/11/2026)
              { rotulo: "Locais", href: "Modulos/Comercial/CadastroLocais/cadastro-locais.html" },
            ],
          },
          { rotulo: "Pedidos e Orçamentos", href: "Modulos/Comercial/Pedidos/CentralPedidos.html" },
          { rotulo: "Renderizações", href: "Modulos/Comercial/PersonalizacoesIA/personalizacoes-ia.html" },
          { rotulo: "Sublocações", href: "Modulos/Comercial/Terceirizacoes/terceirizacoes.html" }, // empresas e itens sublocados (nov/2026)
          { rotulo: "Contas a receber", href: "Modulos/Comercial/ContasReceber/contas-receber.html" },
          { rotulo: "Cancelamentos", href: "Modulos/Comercial/Cancelamentos/cancelamentos.html" },
          {
            rotulo: "Contratos",
            legado: {
              html: "Modulos/Comercial/Contratos/contratos.html?v=20261122-regras-formatar",
              js: "Modulos/Comercial/Contratos/contratos.mjs?v=20261122-regras-formatar",
              css: "Modulos/Comercial/Contratos/contratos.css?v=20261122-regras-formatar",
            },
          },
          { rotulo: "Pós-venda", href: "Modulos/Chiavari/Feedback/feedback.html" },
          { rotulo: "Brindes de fim de ano", href: "Modulos/Comercial/Brindes/brindes.html" }, // ranking, lista, kits, link de endereços e entregas (dez/2026)
          {
            rotulo: "Disponibilidade de Itens",
            legado: {
              html: "Modulos/Estoque/DisponibilidadeItens/disponibilidade-itens.html?v=20261209-sem-simulacao",
              js: "Modulos/Estoque/DisponibilidadeItens/disponibilidade-itens.js?v=20261224-acentos",
              css: "Modulos/Estoque/DisponibilidadeItens/disponibilidade-itens.css?v=20261209-sem-simulacao",
            },
          },
        ],
      },
      {
        id: "estoque",
        icone: "warehouse",
        rotulo: "Estoque",
        itens: [
          {
            // flyout: abre como extensão do menu para a direita (js/ui/portalNav.js)
            rotulo: "Cadastros",
            flyout: true,
            grupo: [
              { rotulo: "Cadastro de Itens", href: "Modulos/Estoque/CadastroItens/cadastro-itens.html" },
              { rotulo: "Cadastro de Personalizações", href: "Modulos/Estoque/Personalizacoes/estoque-personalizacoes.html" },
              { rotulo: "Cadastro de Fornecedores", href: "Modulos/Estoque/CadastroFornecedores/fornecedores.html" },
              { rotulo: "Material de proteção", href: "Modulos/Estoque/CapasProtecao/capas.html" },
            ],
          },
          { rotulo: "Gestão do acervo", href: "Modulos/Estoque/Acervo/acervo.html" },
          { rotulo: "Almoxarifado", href: "Modulos/Almoxarifado/almoxarifado.html" },
          // 16/11/2026: Ordens de serviço e de produção numa tela só, com abas; saiu do menu principal (era a categoria Produção).
          { rotulo: "Ordens de serviço e Ordens de produção", href: "Modulos/Producao/ordens-painel.html" },
          {
            rotulo: "Compras",
              href: "Modulos/Estoque/Compras/compras.html",
          },
        ],
      },
      {
        id: "logistica",
        icone: "truck",
        rotulo: "Logística",
        itens: [
          {
            rotulo: "Cadastros",
            grupo: [
              { rotulo: "Caminhões", href: "Modulos/Logistica/cadastro-caminhoes.html" },
              { rotulo: "Freelancer", href: "Modulos/Logistica/cadastro-prestadores.html?tipo=free" },
              { rotulo: "Uber", href: "Modulos/Logistica/cadastro-prestadores.html?tipo=uber" },
            ],
          },
          { rotulo: "Painel Logístico", href: "Modulos/Logistica/PainelLogistico/painel-logistico.html" },
          { rotulo: "Rastreamento", href: "Modulos/Logistica/Rastreamento/rastreamento.html" },
          { rotulo: "Câmeras ao vivo", href: "Modulos/Logistica/Cameras/cameras.html" },
          // Triagem era categoria própria; com o menu no topo foi para dentro de Logística (pedido do usuário).
          { rotulo: "Triagem", href: "Modulos/Estoque/SeparacaoMateriais/separacao-materiais.html" },
          { rotulo: "Controle de Uber", href: "Modulos/Chiavari/Uber/index.html" },
          { rotulo: "Expedição", href: "Modulos/Logistica/Expedicao/expedicao.html" },
        ],
      },
      {
        id: "rh",
        icone: "users",
        rotulo: "Recursos Humanos",
        // Nov/2026: Cadastro de Funcionários, Controle RH, Ideia Premiada e Freelancer viraram abas dentro de Gestão de Pessoas;
        // com um destino só, a categoria abre a tela direto (sem painel).
        href: "Modulos/RH/Pessoas/pessoas.html",
      },
      {
        id: "financeiro",
        icone: "wallet",
        rotulo: "Financeiro",
        href: "Modulos/Financeiro/financeiro.html",
      },
      {
        id: "gestao",
        icone: "clipboard-list",
        rotulo: "Gestão",
        itens: [
          // Fluxograma do sistema, aberto para toda a equipe (nov/2026).
          { rotulo: "Fluxo do sistema", href: "Modulos/Gestao/Fluxograma/fluxograma.html" },
          { rotulo: "Histórico", href: "Modulos/Comercial/Historico/historico.html" },
          { rotulo: "Central de Metas", href: "Modulos/Chiavari/CentralMetas/central.html" },
          // Saiu do Comercial a pedido (15/11/2026): é tela de gestão do time comercial.
          { rotulo: "Produtividade comercial", href: "Modulos/Comercial/Produtividade/produtividade.html" },
          // Time de agentes (nov/2026, ex-"Uso de IA", saiu de Geral a pedido): os agentes de IA, franquia mensal de
          // créditos, uso por pessoa e excedente na próxima fatura.
          { rotulo: "Time de agentes", href: "Modulos/Geral/UsoIA/uso-ia.html" },
          { rotulo: "Parâmetros", href: "Modulos/Configuracoes/Parametros/parametros.html" },
          // Era categoria própria; com o menu no topo foi para dentro de Gestão (pedido do usuário).
          { rotulo: "Importar Itens", href: "Modulos/Importacao/ImportarItens/importar-itens.html" },
          {
            rotulo: "Integrações",
            grupo: [
              {
                rotulo: "WhatsApp",
                legado: {
                  html: "Modulos/Configuracoes/Integracoes/WhatsApp/whatsapp.html?v=20261128-arquivo",
                  js: "Modulos/Configuracoes/Integracoes/WhatsApp/whatsapp.js?v=20261128-arquivo",
                  css: "Modulos/Configuracoes/Integracoes/WhatsApp/whatsapp.css?v=20261128-arquivo",
                },
              },
              // E-mails do pedido para o cliente (16/12/2026): conexão com o Resend, feita pela própria empresa.
              { rotulo: "E-mail", href: "Modulos/Configuracoes/Integracoes/Email/email.html" },
            ],
          },
        ],
      },
      {
        // Apps de celular usados no campo (montadores, freelancers, motoristas, equipe).
        id: "apps",
        icone: "smartphone",
        rotulo: "Apps",
        itens: [
          { rotulo: "App do Montador", href: "Modulos/Chiavari/Cronograma/montador.html" },
          { rotulo: "App da Triagem", href: "Modulos/Estoque/TriagemApp/triagem.html" },
          { rotulo: "Vagas Free", href: "Modulos/Chiavari/Cronograma/free.html" },
          { rotulo: "App do Motorista", href: "Modulos/Chiavari/Uber/motorista.html" },
          { rotulo: "App do Freteiro", href: "Modulos/Chiavari/Fretes/freteiro.html" },
          { rotulo: "Meu Bônus", href: "Modulos/Chiavari/CentralMetas/equipe.html" },
        ],
      },
    ],
  };

  window.ACERVO_MENU = ACERVO_MENU;

  /* -------------------------------------------------------------------
     Desenho no formato do menu do Portal Interno da Chiavari
     (o antigo Modulos/Chiavari/Portal/portal.html): trilho escuro à esquerda que
     abre ao passar o mouse, "Início" no topo, uma linha por categoria
     com ícone, e as categorias com vários destinos abrem os sub-itens
     logo abaixo (um grupo aberto por vez). Estilo em
     styles/portal-shell.css; abrir/fechar em js/ui/portalNav.js.
  ------------------------------------------------------------------- */
  function esc(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function legadoOnclick(legado) {
    return `carregarNaMain('${legado.html}', '${legado.js}', this, '${legado.css}')`;
  }

  let contadorFlyout = 0;
  function slugify(str) {
    return String(str).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  }

  /* Só entra no menu o que a pessoa pode abrir (out/2026, pedido do usuário: "o que a pessoa
     não tiver acesso eu nem quero que apareça no menu... se todos os html daquele módulo ela não
     tiver acesso, nem o módulo aparece"). Quem decide é EasyLocPermissions.canNavigate — a mesma
     regra que já barra a tela ao abrir (routes em js/core/permissions.js). Grupo ou categoria
     sem nenhum item visível some junto. */
  function podeVer(alvo) {
    const P = window.EasyLocPermissions;
    return !!(alvo && P && P.canNavigate && P.canNavigate(alvo));
  }

  function renderItem(item, filho) {
    if (item.oculto) return "";
    if (item.href && !podeVer(item.href)) return "";
    if (item.legado && !podeVer(item.legado.html)) return "";
    const classe = "sub-item" + (filho ? " sub-filho" : "");

    if (item.grupo) {
      // Todo grupo abre como extensão para fora (painel à direita do painel da
      // categoria). No celular abre logo abaixo. Pedido do usuário: "essas extensões
      // sempre devem abrir pra fora do menu, igual cadastro dentro de estoque".
      const filhos = item.grupo.map((f) => renderItem(f, false)).join("");
      if (!filhos) return "";
      const id = "flyout-" + slugify(item.rotulo) + "-" + (++contadorFlyout);
      return `<div class="flyout" id="${id}"><button class="sub-item sub-flyout" type="button" aria-expanded="false" onclick="portalAlternarFlyout('${id}')">${esc(item.rotulo)}<i class="seta" data-lucide="chevron-right"></i></button><div class="flyout-painel" role="menu" aria-label="${esc(item.rotulo)}"><div class="flyout-titulo">${esc(item.rotulo)}</div>${filhos}</div></div>`;
    }

    const selo = item.selo ? ` <span class="menu-selo">${esc(item.selo)}</span>` : "";
    if (item.href && item.novaAba) {
      return `<button class="${classe}" type="button" data-module-href="${esc(item.href)}" onclick="window.open('${item.href}','_blank','noopener')">${esc(item.rotulo)}${selo}</button>`;
    }

    if (item.href) {
      return `<button class="${classe}" type="button" data-module-href="${esc(item.href)}" onclick="shellNavigate('${item.href}')">${esc(item.rotulo)}${selo}</button>`;
    }

    if (item.legado) {
      return `<button class="${classe}" type="button" data-legado-href="${esc(item.legado.html)}" onclick="${legadoOnclick(item.legado)}">${esc(item.rotulo)}</button>`;
    }

    return "";
  }

  function renderCategoria(categoria) {
    if (categoria.oculto) return "";
    const icone = `<i data-lucide="${esc(categoria.icone)}"></i>`;

    // Categoria com um destino só (ex.: Catálogo) — linha simples, sem seta.
    if (categoria.href) {
      if (!podeVer(categoria.href)) return "";
      return `<button class="menu-item" type="button" data-module-href="${esc(categoria.href)}" onclick="shellNavigate('${categoria.href}')">${icone}<span class="rotulo">${esc(categoria.rotulo)}</span></button>`;
    }

    const itens = categoria.itens.map((item) => renderItem(item, false)).join("");
    if (!itens) return "";
    // A categoria abre um painel para fora do menu, à direita (js/ui/portalNav.js).
    const id = "grupo-" + esc(categoria.id);
    return `
      <div class="flyout flyout-categoria" id="${id}">
        <button class="menu-item" type="button" aria-expanded="false" onclick="portalAlternarFlyout('${id}')">${icone}<span class="rotulo">${esc(categoria.rotulo)}</span><i class="seta" data-lucide="chevron-right"></i></button>
        <div class="flyout-painel" role="menu" aria-label="${esc(categoria.rotulo)}"><div class="flyout-titulo">${esc(categoria.rotulo)}</div>${itens}</div>
      </div>`;
  }

  let ultimoMenu = null;
  function montar() {
    const lista = document.getElementById("appMenu");
    if (!lista) return;
    contadorFlyout = 0;
    const html = ACERVO_MENU.categorias.map(renderCategoria).join("");
    if (html === ultimoMenu) return; // nada mudou: não redesenha (não fecha o que estiver aberto)
    ultimoMenu = html;
    lista.innerHTML = html;
    if (window.lucide) window.lucide.createIcons();
  }

  // Chamado de novo por js/core/permissions.js quando as permissões são revalidadas.
  window.portalRedesenharMenu = montar;

  /* O menu só é desenhado depois que as permissões carregam (permissions.js vem
     depois deste arquivo no dashboard): antes disso ninguém vê item nenhum. */
  (async function () {
    for (let i = 0; i < 200 && !window.EasyLocPermissions; i++) {
      await new Promise((ok) => setTimeout(ok, 25));
    }
    try { await window.EasyLocPermissions?.load(); } catch (e) { /* sem permissões: menu vazio */ }
    montar();
  })();
})();
