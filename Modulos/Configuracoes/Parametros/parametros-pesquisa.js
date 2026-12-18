/* Parâmetros: pesquisa (16/12/2026). Campo no topo do menu da esquerda que acha qualquer card de qualquer aba, pelo
   título ou pelos campos de dentro, e leva até ele (abre a aba, rola até o card e destaca).
   INDICE = [aba, título do card, termos] levantado de todas as abas em 16/12/2026; as abas já abertas também são
   pesquisadas na própria tela, então um card novo aparece depois de a aba ser aberta uma vez. Card novo importante:
   acrescentar uma linha no INDICE. */
(function () {
  'use strict';
  const INDICE = [["emails","Relatórios do Financeiro por e-mail","Resumo diário · Resumo semanal · Fechamento do mês · Alertas · diretoria · e-mail · saldo negativo · inadimplência"],["emails","Fechamento do mês (Central de Metas)","e-mail · bônus · Central de Metas · fechamento · quem recebe"],["dados","Dados da empresa","Nome Fantasia · Razão Social · CNPJ · Inscrição Estadual · Telefone · Email · Endereço · Endereço Google · Logradouro · Número · Bairro · Cidade · CEP · Logo"],["tributacao","Impostos","Simples Nacional · Tipo de Tributação · Natureza de Tributação · Regime de Tributação · Alíquota ISS · Alíquota IR"],["identidade","Identidade visual","Cores do sistema · Temas festivos do sistema · Período de exibição · Logo · Cor do menu · Natal"],["comercial","Serviços adicionais","Nome · Grupo · No cronograma · Fixo (R$) · M.O (R$) · KM (R$) · m³ (R$) · Status"],["comercial","Quem pode ajustar frete e montagem no pedido","Frete · Quem pode ajustar · Montagem"],["comercial","Etiquetas do cadastro de clientes","Obrigatório"],["comercial","Etiquetas do cadastro de locais","Obrigatório"],["comercial","Motivos de cancelamento do pedido",""],["comercial","Motivos de negociação do BV",""],["comercial","Papéis nas equipes de clientes",""],["comercial","Condições de pagamento do catálogo","Nome · Entrada (%) · Parcelas do saldo · Quitar até (dias antes do evento) · Forma"],["comercial","Pós-venda: regras das ligações",""],["comercial","Pós-venda: formulário da ligação","Obrigatória · ruim"],["comercial","Acompanhamento de orçamentos","Dias até o próximo contato · Motivos de o cliente ainda não ter fechado"],["comercial","Confirmar datas com o decorador","Dias de antecedência da entrega"],["comercial","Alterar data de recebimento","Dias do vencimento sem aprovação do Financeiro"],["comercial","Valor mínimo por distância","Usar valor mínimo por distância · Comparar o mínimo com · Valor da locação (itens, serviços e sublocados, sem frete e montagem) · Valor total do pedido · Distância do galpão · Até (km) · Valor mínimo (R$)"],["comercial","Aviso no documento do pedido","Orçamento (card azul) · Pré-reserva (card amarelo)"],["emails","E-mails do pedido","Enviar e-mails do pedido · Pedido criado · Assunto · Texto · Pré-reserva · Reservado (confirmado) · Pedido alterado · Pedido cancelado"],["comercial","Assinatura da empresa","Nome de quem assina · Imagem da assinatura (PNG ou JPG)"],["comercial","Produtividade e acompanhamentos do Comercial","Participantes · Adriano Tavares da Silveira · Aparecida Fontes Alves dos Santos · Brener Amaral da Silva · Bruno Gomes Emiliano · Camila Mattos · Carolina Caldeira Garcia · Eliane Martins de Souza · Fabio Luiz Cordonel da Silva · Gabriela de Carvalho · Guilherme Nascimento · Iago da Costa Ramos · Igor Marques Ramos dos Santos · Joana Darc Alves Silva · João Pedro Maestrini da Silva · Joao Phelipp Werneck Barbosa · Jonatan de Almeida Falck · Jonathan Alves do Nascimento · Jonathan Gomes Carneiro Marcelino · Jose Fernando Rabello · Jose Guilherme Azevedo da Costa · Juliana Montmor Vieira · Kauã Bernardes Pereira · Kelly Pinheiro de Souza · Larissa Marques Lemos Silva · Lorraine de Carvalho Correa · Lucas de Freitas de Almeida Americo · Lucas Gomes Emiliano · Lucas Macedo Senra · Maicon Martins de Souza"],["catalogo","Preço",""],["catalogo","Quantidade em estoque",""],["catalogo","Quantidade disponível",""],["catalogo","Site: fotos da entrada",""],["catalogo","Site: foto de cada estilo",""],["financeiro","Desconto automático de frete e montagem","Absorção automática de Frete (%) · Absorção automática de Montagem (%)"],["financeiro","Pagamento mínimo para liberar o pedido",""],["financeiro","Baixa manual de recebimentos e pagamentos",""],["financeiro","Recebimentos previstos",""],["financeiro","Liberação financeira da Produção",""],["financeiro","Posição final: motivos para não cobrar",""],["logistica","Quais pedidos entram no cronograma",""],["logistica","Datas e horário das etapas",""],["logistica","Visualização do cronograma","Repetir a coluna de pedidos após"],["logistica","Pré-reservas e retorno após a coleta","Mostrar pré-reservas para consulta na Triagem e em Entrega · Retorno após a coleta · Prazo da manutenção antes do carregamento · Período de reserva do estoque · Reservar antes da entrega · Manter reservado depois da desmontagem · Posição final"],["logistica","Triagem: responsável e equipe",""],["logistica","Conferência às cegas (descarregamento)",""],["logistica","Modos de separação","Manualmente · Disponível · Liberar para · Camila Mattos · Gabriela de Carvalho · Juliana Montmor Vieira · Larissa Marques Lemos Silva · QR Code · 1 clique"],["logistica","Setores da separação","Pessoa · Todos os setores · Almoxarifado · Decoração · Estoque Geral · Iluminação · Louças · Móveis · Futtons · Setor 01 · Setor 02 · Setor 03 · Setor 04 · Vidros · Sem setor · Camila Mattos · Gabriela de Carvalho · Juliana Montmor Vieira · Larissa Marques Lemos Silva"],["logistica","Grupos de separação",""],["logistica","Divergências de contagem",""],["logistica","Carregamento sem caminhão programado",""],["logistica","Inventário · colunas da contagem","Coluna · Ordem · Ativa"],["logistica","Escala automática","Montar a escala automaticamente"],["logistica","Regras da escala por etapa","Etapa · Equipe operacional · m³ por pessoa · Mínimo · Máximo · Duração (h) · Usa caminhão · Triagem (ida e volta) · Carregamento · Descarregamento · Montagem · Desmontagem"],["logistica","Equipes fixas por responsável",""],["logistica","Publicação dos anúncios","Anunciar sem o Comercial confirmar as datas?"],["logistica","Pessoas que não podem trabalhar juntas","Primeira pessoa · Segunda pessoa · Motivo (opcional)"],["logistica","App do Montador: etapas que aparecem",""],["logistica","Frete","Frete mín (R$) · Frete máx (R$)"],["logistica","Montagem","Montagem mín (R$) · Montagem máx (R$) · Diária (R$)"],["logistica","Valores do Uber por km","De (km) · Até (km) · Valor por trecho"],["logistica","Período de fechamento do Uber","Período · O período termina na · O período termina no dia"],["logistica","Período padrão dos freteiros","Período · O período termina na · O período termina no dia"],["logistica","Tipos de problema da separação","Etapa · Nome do motivo · Ativo"],["logistica","Motivos das pendências","Etapa · Nome do motivo · Ativo"],["logistica","Motivos das divergências","Tipo · Quando usar · Nome do motivo · Ativo"],["acervo","Sinalizações · Próximas saídas","Falta de peças · Número piscando · Antecedência (dias) · Nenhuma peça livre · Poucas peças livres · Peças em manutenção · Peças fora do galpão · Contagem pendente · Sem proteção cadastrada · Proteções nunca contadas · Falta de capas ou caixas · Pedidos em pré-reserva"],["almoxarifado","Solicitação de compra automática","estoque mínimo · estoque ideal"],["almoxarifado","Recebimento de mercadorias","Compras"],["almoxarifado","Justificativas de divergência de contagem","Justificativas (uma por linha)"],["almoxarifado","Teto de gastos por setor","Setor · Jan % · Fev % · Mar % · Abr % · Mai % · Jun % · Jul % · Ago % · Set % · Out % · Nov % · Dez %"],["almoxarifado","Tipos de item","Tipo · Sigla · Unidade · Ativo · Itens"],["almoxarifado","Categorias de insumos","Nova categoria"],["producao","Funcionamento da empresa","Dom · Seg · Ter · Qua · Qui · Sex · Sáb · Abertura · Fechamento · Início do intervalo · Fim do intervalo · Feriados e dias sem expediente"],["producao","Produção dos pedidos","Concluir antes da entrega · Permitir iniciar com materiais incompletos · Exigir conferência do responsável para concluir cada etapa"],["producao","Responsáveis por área","Pintura · Forração · Personalização"],["producao","Personalizações","Novo tipo de personalização · Custo por hora · Margem desejada sobre o custo (%) · Taxa de complexidade Simples (%) · Taxa de complexidade Média (%) · Taxa de complexidade Alta (%)"],["complexidade","Como a nota de complexidade é calculada",""],["complexidade","Fatores gerais","Pergunta e regra automática · Pontos se Sim · Pontos se Não · Peso na nota de cada setor"],["complexidade","Estofados","Pergunta e regra automática · Pontos se Sim · Pontos se Não · Peso na nota do setor"],["complexidade","Pintura","Pergunta e regra automática · Pontos se Sim · Pontos se Não · Peso na nota do setor"],["complexidade","Montagem","Pergunta e regra automática · Pontos se Sim · Pontos se Não · Peso na nota do setor"],["complexidade","Triagem","Pergunta e regra automática · Pontos se Sim · Pontos se Não · Peso na nota do setor"],["complexidade","Carregamento","Pergunta e regra automática · Pontos se Sim · Pontos se Não · Peso na nota do setor"],["complexidade","Cores do resultado","de 0% até % · acima disso até %"],["complexidade","Limites e referências das regras","Limite de peças personalizadas · Limite de peças físicas · Limite de caminhões · Antecedência mínima da confirmação (horas) · Início do expediente · Fim do expediente · Eventos com operação especial (um por linha) · Grupos de móveis volumosos (um por linha) · Dias de expediente · Dom · Seg · Ter · Qua · Qui · Sex · Sáb"],["ocorrencias","Avaliação e responsabilidade das ocorrências","Supervisor de logística · Substituto da supervisão · Responsáveis dos setores · Responsável · Substituto · Pesquisar tipo de ocorrência · Registros do RH · Pontos · Aplicar pontos · Encaminhar para · Opções de responsabilidade · Setor de referência · Substituto desta regra · Aplicar pontos ao responsável definido nesta regra · Identificadas automaticamente pelo sistema"],["ocorrencias","Como as ocorrências funcionam",""],["ocorrencias","Tempos das regras","Tolerância de atraso · Antecedência para cobrar a escala · Prazo da triagem de volta"],["ocorrencias","Escala e equipe",""],["ocorrencias","Horários e presença",""],["ocorrencias","Conferências e quantidades",""],["ocorrencias","Evidências e qualidade",""],["ocorrencias","Acervo e materiais",""],["ocorrencias","Cliente e transporte",""],["rh","Setores","Nome · Recebe O.S. de manutenção · Grupo da comissão · O que esse setor conserta · O.S. de manutenção · Status"],["rh","Cargos e funções","Nome · Status"],["rh","Checklist de admissão","Nome · Status"],["rh","Checklist de desligamento","Nome · Status"],["rh","Tipos de desligamento","Nome · Status"],["rh","Motivos de desligamento","Nome · Status"],["rh","Ideia Premiada na Início","Dias de celebração"],["rh","Regras de bônus","Comissão dos eventos · Estofados · Pintura / estrutura · Supervisor de manutenção · Comissão das O.S concluídas · percentuais · bônus"],["seguranca","Pessoas com acesso ao sistema","Nome · WhatsApp · Última confirmação"],["seguranca","Registro de segurança","Quando · Quem · O quê"],["seguranca","Backup e recuperação",""],["ia","Assistente de compras",""]];
    const NOMES_ABAS = {"dados": "Dados da empresa", "tributacao": "Impostos", "identidade": "Identidade visual", "comercial": "Comercial", "catalogo": "Catálogo", "financeiro": "Financeiro", "logistica": "Logística e operação", "acervo": "Acervo", "almoxarifado": "Almoxarifado", "producao": "Produção", "complexidade": "Complexidade", "ocorrencias": "Ocorrências", "rh": "Recursos humanos", "seguranca": "Segurança", "ia": "Agentes de IA", "emails": "E-mails"};
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/-/g, '').toLowerCase();
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  function cardsVivos() {
    const lista = [];
    document.querySelectorAll('[data-parametro-aba]').forEach((b) => {
      const aba = b.dataset.parametroAba;
      const raizes = [document.getElementById('pr-painel-' + aba), ...document.querySelectorAll('[data-empresa-secao="' + aba + '"]')].filter(Boolean);
      raizes.forEach((r) => r.querySelectorAll('.pr-card').forEach((c) => {
        const h = c.querySelector(':scope > h2, :scope > h3, :scope > header h2, :scope > header h3, :scope > legend, :scope > div > h2, :scope > div > h3');
        const t = (h?.textContent || '').replace(/\s+/g, ' ').trim();
        if (t) lista.push([aba, t, (c.textContent || '').replace(/\s+/g, ' ').slice(0, 2000)]);
      }));
    });
    return lista;
  }

  function buscar(q) {
    const palavras = norm(q).split(/\s+/).filter((p) => p.length > 1);
    if (!palavras.length) return [];
    const vistos = new Map();
    [...INDICE, ...cardsVivos()].forEach(([aba, titulo, termos]) => {
      const chave = aba + '|' + norm(titulo);
      const tudo = norm(titulo + ' ' + termos + ' ' + (NOMES_ABAS[aba] || ''));
      if (!palavras.every((p) => tudo.includes(p))) return;
      const nt = norm(titulo); const pontos = palavras.filter((p) => nt.includes(p)).length * 10 + (nt.startsWith(palavras[0]) ? 5 : 0);
      const ant = vistos.get(chave);
      if (!ant || ant.pontos < pontos) vistos.set(chave, { aba, titulo, termos, pontos });
    });
    return [...vistos.values()].sort((a, b) => b.pontos - a.pontos || a.titulo.localeCompare(b.titulo)).slice(0, 30);
  }

  function trecho(termos, q) {
    const palavras = norm(q).split(/\s+/).filter((p) => p.length > 1);
    const partes = String(termos || '').split(' · ').filter((t) => palavras.some((p) => norm(t).includes(p)));
    return partes.slice(0, 3).join(' · ');
  }

  async function irPara(r) {
    document.querySelector('[data-parametro-aba="' + r.aba + '"]')?.click();
    const alvo = norm(r.titulo);
    for (let i = 0; i < 60; i++) {
      await new Promise((ok) => setTimeout(ok, 150));
      const raizes = [document.getElementById('pr-painel-' + r.aba), ...document.querySelectorAll('[data-empresa-secao="' + r.aba + '"]')].filter((x) => x && x.offsetParent !== null);
      let card = null;
      raizes.some((raiz) => [...raiz.querySelectorAll('.pr-card, section, fieldset')].some((c) => {
        const h = c.querySelector(':scope > h2, :scope > h3, :scope > header h2, :scope > header h3, :scope > legend, :scope > div > h2, :scope > div > h3');
        if (h && norm(h.textContent).replace(/\s+/g, ' ').trim() === alvo) { card = c; return true; }
        return false;
      }));
      if (!card && i > 8 && raizes.length && ['dados', 'tributacao', 'identidade'].includes(r.aba)) card = raizes[0];
      if (card) {
        // A aba ainda pode estar montando cards acima deste: rola de novo até a posição parar de mudar.
        const rolar = () => { const y = card.getBoundingClientRect().top + window.scrollY - 16; window.scrollTo({ top: Math.max(0, y), behavior: 'auto' }); };
        rolar();
        let antes = -1;
        for (let k = 0; k < 20; k++) {
          await new Promise((ok) => setTimeout(ok, 200));
          const agora = card.getBoundingClientRect().top;
          if (Math.abs(agora - 16) > 4) rolar(); else if (Math.abs(agora - antes) < 1) break;
          antes = agora;
        }
        card.classList.remove('pr-achado'); void card.offsetWidth; card.classList.add('pr-achado');
        setTimeout(() => card.classList.remove('pr-achado'), 2600);
        return;
      }
    }
  }

  function montar() {
    const menu = document.querySelector('.pr-menu');
    if (!menu || menu.querySelector('.pr-pesquisa')) return;
    const caixa = document.createElement('div');
    caixa.className = 'pr-pesquisa';
    caixa.innerHTML = '<label class="pr-pesquisa-campo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" placeholder="Pesquisar" aria-label="Pesquisar nos parâmetros" autocomplete="off"></label><ul class="pr-pesquisa-lista" role="listbox" hidden></ul>';
    menu.prepend(caixa);
    const input = caixa.querySelector('input'), lista = caixa.querySelector('ul');
    let ativo = -1, res = [];
    const nav = () => menu.querySelector('details, .pr-abas');
    const pintar = () => {
      const q = input.value.trim();
      res = q ? buscar(q) : [];
      ativo = res.length ? 0 : -1;
      lista.hidden = !q;
      if (nav()) nav().hidden = !!q;
      lista.innerHTML = !q ? '' : res.length
        ? res.map((r, i) => `<li role="option" data-i="${i}" class="${i === ativo ? 'is-ativo' : ''}"><b>${esc(r.titulo)}</b><small>${esc(NOMES_ABAS[r.aba] || r.aba)}${trecho(r.termos, q) ? ' · ' + esc(trecho(r.termos, q)) : ''}</small></li>`).join('')
        : '<li class="pr-pesquisa-vazio">Nada encontrado.</li>';
    };
    const escolher = (i) => { const r = res[i]; if (!r) return; input.value = ''; pintar(); irPara(r); };
    input.addEventListener('input', pintar);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { input.value = ''; pintar(); return; }
      if (!res.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); ativo = (ativo + (e.key === 'ArrowDown' ? 1 : -1) + res.length) % res.length;
        lista.querySelectorAll('li').forEach((li, i) => li.classList.toggle('is-ativo', i === ativo));
        lista.querySelector('.is-ativo')?.scrollIntoView({ block: 'nearest' });
      }
      if (e.key === 'Enter') { e.preventDefault(); escolher(ativo); }
    });
    lista.addEventListener('mousedown', (e) => { const li = e.target.closest('li[data-i]'); if (li) { e.preventDefault(); escolher(Number(li.dataset.i)); } });

    const css = document.createElement('style');
    css.textContent = `.pr-pesquisa{margin:0 0 14px}
.pr-pesquisa-campo{display:flex;align-items:center;gap:8px;height:40px;padding:0 12px;border:1px solid #dfe4ea;border-radius:10px;background:#fff}
.pr-pesquisa-campo:focus-within{border-color:#123f86;box-shadow:0 0 0 3px #123f8618}
.pr-pesquisa-campo svg{width:17px;height:17px;color:#7c8795;flex:none}
html:root:is(#prq#prq#prq#prq#prq,html) #parametrosPagina .pr-pesquisa-campo input{border:0!important;border-radius:0!important;outline:0!important;box-shadow:none!important;background:transparent!important;flex:1;min-width:0;height:36px;min-height:0!important;padding:0!important;font:14px Inter,sans-serif}
.pr-pesquisa-lista{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:2px;max-height:calc(100vh - 220px);overflow:auto}
.pr-pesquisa-lista li{padding:8px 10px;border-radius:8px;cursor:pointer;display:grid;gap:2px}
.pr-pesquisa-lista li b{font-weight:500;font-size:13.5px;color:#1f2020}
.pr-pesquisa-lista li small{font-size:11.5px;color:#7c8795;line-height:1.35}
.pr-pesquisa-lista li.is-ativo,.pr-pesquisa-lista li[data-i]:hover{background:#eaf0fa}
.pr-pesquisa-vazio{color:#7c8795;font-size:13px;cursor:default!important}
@keyframes prAchado{0%,60%{box-shadow:0 0 0 3px #123f86,0 3px 14px #142c4010}100%{box-shadow:0 0 0 0 transparent,0 3px 14px #142c4010}}
.pr-achado{animation:prAchado 2.6s ease-out}`;
    document.head.append(css);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
