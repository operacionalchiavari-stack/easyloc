import '../core/imagens.js';
const fotoLeve = (url, width = 192) => globalThis.AcervoImagens.exibicao(url, width);
export const CONTRATO_MODELO_INICIAL = `Contrato de Locação

Cláusula 1 - Objeto:
O presente contrato tem como objeto a locação dos materiais descritos no pedido nº {{pedido_numero}}, para utilização no evento do cliente {{cliente_nome}}.

Cláusula 2 - Local do Evento:
O evento será realizado em {{local_nome}}, localizado em {{local_endereco}}, {{local_cidade}} - {{local_estado}}.

Cláusula 3 - Período:
A entrega está prevista para {{data_entrega}} às {{hora_entrega}}, e a recolha está prevista para {{data_recolha}} às {{hora_recolha}}.

Cláusula 4 - Valores:
O valor da locação é de {{valor_locacao}}, o valor dos serviços é de {{valor_servicos}}, totalizando {{valor_total}}.

Cláusula 5 - Responsabilidade:
O contratante se responsabiliza pela guarda, conservação e devolução dos materiais locados nas mesmas condições em que foram entregues.

Cláusula 6 - Itens Locados:
{{itens_locados}}

Cláusula 7 - Pagamento:
O pagamento será realizado conforme as condições acordadas no pedido.`;

export const CONTRATO_TAG_GROUPS = [
  {
    titulo: "Pedido",
    tags: [
      ["{{pedido_numero}}", "Número do pedido"],
      ["{{data_evento}}", "Data do evento"],
      ["{{data_entrega}}", "Data de entrega"],
      ["{{hora_entrega}}", "Hora de entrega"],
      ["{{data_recolha}}", "Data de recolha"],
      ["{{hora_recolha}}", "Hora de recolha"],
    ],
  },
  {
    titulo: "Cliente",
    tags: [
      ["{{cliente_nome}}", "Nome"],
      ["{{cliente_documento}}", "Documento"],
      ["{{cliente_telefone}}", "Telefone"],
      ["{{cliente_email}}", "E-mail"],
      ["{{cliente_rg}}", "RG / Inscrição estadual"],
      ["{{cliente_endereco}}", "Endereço"],
      ["{{contratantes}}", "Todos os contratantes (qualificação)"],
    ],
  },
  {
    titulo: "Decorador",
    tags: [
      ["{{decorador_nome}}", "Nome"],
      ["{{decorador_documento}}", "Documento"],
      ["{{decorador_telefone}}", "Telefone"],
    ],
  },
  {
    titulo: "Local",
    tags: [
      ["{{local_nome}}", "Nome do local"],
      ["{{local_endereco}}", "Endereço"],
      ["{{local_cidade}}", "Cidade"],
      ["{{local_estado}}", "Estado"],
    ],
  },
  {
    titulo: "Valores",
    tags: [
      ["{{valor_locacao}}", "Valor de locação"],
      ["{{valor_servicos}}", "Valor de serviços"],
      ["{{valor_total}}", "Valor total"],
      ["{{valor_desconto}}", "Desconto"],
      ["{{valor_final}}", "Valor final"],
      ["{{forma_pagamento}}", "Forma de pagamento"],
    ],
  },
  {
    titulo: "Empresa",
    tags: [
      ["{{empresa_nome}}", "Nome"],
      ["{{empresa_cnpj}}", "CNPJ"],
      ["{{empresa_endereco}}", "Endereço"],
      ["{{empresa_telefone}}", "Telefone"],
      ["{{empresa_email}}", "E-mail"],
    ],
  },
  {
    titulo: "Itens",
    tags: [
      ["{{itens_locados}}", "Itens locados"],
    ],
  },
];

const NAO_INFORMADO = "Não informado";

export function escapeHtml(value = ""){
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

const CORES_FORMATACAO_CONTRATO = new Set([
  "#1d4ed8",
  "#15803d",
  "#b91c1c",
  "#374151",
]);

function renderizarTextoContrato(value = "", { highlightTags = false } = {}){
  const escaped = escapeHtml(value).replace(/\n/g, "<br>");
  if(!highlightTags) return escaped;
  return escaped.replace(/\{\{[^{}]+\}\}/g, (tag) => `<span class="tag-contrato">${tag}</span>`);
}

function extrairCorPermitida(node){
  const style = node?.getAttribute?.("style") || "";
  const hexMatch = style.match(/color\s*:\s*(#[0-9a-f]{6})/i);
  if(hexMatch?.[1]){
    const color = hexMatch[1].toLowerCase();
    return CORES_FORMATACAO_CONTRATO.has(color) ? color : "";
  }

  const rgbMatch = style.match(/color\s*:\s*rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)/i);
  const color = rgbMatch
    ? `#${rgbMatch.slice(1, 4).map((part) => Math.max(0, Math.min(255, Number(part))).toString(16).padStart(2, "0")).join("")}`
    : "";
  return CORES_FORMATACAO_CONTRATO.has(color) ? color : "";
}

function renderizarNoPermitido(node, options){
  if(node.nodeType === Node.TEXT_NODE){
    return renderizarTextoContrato(node.nodeValue || "", options);
  }

  if(node.nodeType !== Node.ELEMENT_NODE) return "";

  const tag = node.tagName.toLowerCase();
  const content = Array.from(node.childNodes)
    .map((child) => renderizarNoPermitido(child, options))
    .join("");

  if(tag === "br") return "<br>";
  if(tag === "img"){
    const src = node.getAttribute("src") || "";
    return /^(https?:\/\/|data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$)/i.test(src) ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(node.getAttribute('alt') || '')}" loading="eager">` : "";
  }
  if(["table", "thead", "tbody", "tr", "th", "td"].includes(tag)){
    return `<${tag}${tag === 'table' ? ` class="${node.classList.contains('contrato-assinaturas') ? 'contrato-assinaturas' : 'contrato-itens'}"` : ''}>${content}</${tag}>`;
  }
  if(tag === "strong" || tag === "b") return `<strong>${content}</strong>`;
  if(tag === "em" || tag === "i") return `<em>${content}</em>`;

  if(tag === "span"){
    const color = extrairCorPermitida(node);
    return color ? `<span style="color:${color}">${content}</span>` : content;
  }

  if(tag === "div" || tag === "p"){
    return content ? `${content}<br>` : "<br>";
  }

  return content;
}

export function contratoMarkupParaHtml(value = "", options = {}){
  const raw = String(value ?? "");
  if(!/<\/?(strong|b|em|i|span|br|div|p|table|thead|tbody|tr|th|td|img)\b/i.test(raw)){
    return renderizarTextoContrato(raw, options);
  }

  const template = document.createElement("template");
  template.innerHTML = raw.replace(/\n/g, "<br>");
  return Array.from(template.content.childNodes)
    .map((node) => renderizarNoPermitido(node, options))
    .join("") || " ";
}

export function textoParaHtml(value = ""){
  return contratoMarkupParaHtml(value);
}

export function formatarMoeda(value){
  const number = Number(value || 0);
  return number.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatarData(value){
  if(!value) return NAO_INFORMADO;
  if(/^\d{2}\/\d{2}\/\d{4}$/.test(String(value))) return value;
  const date = /^\d{4}-\d{2}-\d{2}/.test(String(value))
    ? new Date(`${String(value).slice(0, 10)}T00:00:00`)
    : new Date(value);
  if(Number.isNaN(date.getTime())) return NAO_INFORMADO;
  return date.toLocaleDateString("pt-BR");
}

function valor(value, fallback = NAO_INFORMADO){
  const normalizado = value === undefined || value === null ? "" : String(value).trim();
  return normalizado || fallback;
}

function listaItens(itens = []){
  const linhas = (Array.isArray(itens) ? itens : [])
    .map((item) => {
      const quantidade = Number(item.quantidade || item.quantidade_solicitada || item.qtd || 0) || 1;
      const nome = valor(item.nome || item.item_nome || item.produto || item.descricao_total, "Item");
      return `- ${quantidade}x ${nome}`;
    });
  return linhas.length ? linhas.join("\n") : NAO_INFORMADO;
}

export const CONTRATO_ESTILOS = `.contrato-itens{width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;line-height:1.5}.contrato-itens th,.contrato-itens td{padding:12px;border:1px solid #dce1e8;text-align:left;vertical-align:middle}.contrato-itens th{background:#f5f6f8}.contrato-itens img{display:block;width:80px;height:80px;object-fit:contain}.contrato-itens tr{break-inside:avoid}.contrato-itens thead{display:table-header-group}.contrato-itens td:nth-last-child(-n+2){white-space:nowrap}.contrato-assinaturas{width:100%;margin-top:48px;border-collapse:collapse;break-inside:avoid}.contrato-assinaturas td{width:50%;text-align:center;border:0;padding:8px;vertical-align:bottom}.contrato-assinaturas img{display:block;margin:0 auto;max-width:220px;max-height:90px;object-fit:contain}.contrato-assinaturas tr:first-child{height:100px}`;

export function blocoAssinaturasContrato(dados = {}){
  const assinatura = dados.assinatura_empresa || {};
  const imagem = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(assinatura.imagem || '') ? '<img src="'+escapeHtml(assinatura.imagem)+'" alt="Assinatura da empresa">' : '';
  return '<table class="contrato-assinaturas"><tbody><tr><td>'+imagem+'</td><td></td></tr><tr><td>________________________________<br><strong>'+escapeHtml(assinatura.nome_signatario || dados.empresa?.nome || 'Empresa')+'</strong><br>Assinatura da empresa</td><td>________________________________<br><strong>'+escapeHtml(dados.cliente?.nome || 'Cliente')+'</strong><br>Assinatura do cliente</td></tr></tbody></table>';
}

function tabelaItens(itens = []){
  if(!Array.isArray(itens) || !itens.length) return NAO_INFORMADO;
  return '<table class="contrato-itens"><thead><tr><th>Foto</th><th>Item</th><th>Qtd.</th><th>Valor unitário</th><th>Total</th></tr></thead><tbody>' + itens.map(item => {
    const foto = /^https?:\/\//i.test(item.foto_url || '') ? `<img src="${escapeHtml(fotoLeve(item.foto_url, 320))}" alt="${escapeHtml(item.nome || 'Item')}">` : 'Sem foto';
    return `<tr><td>${foto}</td><td><strong>${escapeHtml(item.nome || 'Item')}</strong></td><td><strong>${Number(item.quantidade) || 1}</strong></td><td>${escapeHtml(item.valor_unitario || '—')}</td><td><strong>${escapeHtml(item.valor_total || '—')}</strong></td></tr>`;
  }).join('') + '</tbody></table>';
}

// "Ana Souza, CPF 123..., RG ..., residente em ..., telefone ...; e Bruno ..." (18/11/2026)
function qualificacao(lista){
  if(!Array.isArray(lista) || !lista.length) return "";
  const doc = (v) => { const d = String(v || "").replace(/\D/g, ""); return d.length === 11 ? "CPF " + d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : d.length === 14 ? "CNPJ " + d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : (v || ""); };
  const partes = lista.filter((p) => p?.nome).map((p) => [p.nome, p.documento && doc(p.documento), p.rg && "RG " + p.rg, p.ie && "inscrição estadual " + p.ie, p.endereco && "residente em " + p.endereco, p.telefone && "telefone " + p.telefone, p.email && "e-mail " + p.email].filter(Boolean).join(", "));
  return partes.length > 1 ? partes.slice(0, -1).join("; ") + "; e " + partes.at(-1) : (partes[0] || "");
}
export function renderizarContrato(conteudoModelo = "", dadosPedido = {}, { formatado = false } = {}){
  const dados = {
    pedido_numero: valor(dadosPedido.pedido?.numero || dadosPedido.pedido_numero),
    cliente_nome: valor(dadosPedido.cliente?.nome || dadosPedido.cliente_nome),
    cliente_documento: valor(dadosPedido.cliente?.documento || dadosPedido.cliente_documento),
    cliente_telefone: valor(dadosPedido.cliente?.telefone || dadosPedido.cliente_telefone),
    cliente_email: valor(dadosPedido.cliente?.email || dadosPedido.cliente_email),
    cliente_rg: valor(dadosPedido.cliente?.rg || dadosPedido.cliente_rg),
    cliente_endereco: valor(dadosPedido.cliente?.endereco || dadosPedido.cliente_endereco),
    contratantes: valor(qualificacao(dadosPedido.contratantes)),
    decorador_nome: valor(dadosPedido.decorador?.nome || dadosPedido.decorador_nome),
    decorador_documento: valor(dadosPedido.decorador?.documento || dadosPedido.decorador_documento),
    decorador_telefone: valor(dadosPedido.decorador?.telefone || dadosPedido.decorador_telefone),
    local_nome: valor(dadosPedido.local?.nome || dadosPedido.local_nome),
    local_endereco: valor(dadosPedido.local?.endereco || dadosPedido.local_endereco),
    local_cidade: valor(dadosPedido.local?.cidade || dadosPedido.local_cidade),
    local_estado: valor(dadosPedido.local?.estado || dadosPedido.local_estado),
    data_evento: formatarData(dadosPedido.pedido?.data_evento || dadosPedido.data_evento),
    data_entrega: formatarData(dadosPedido.pedido?.data_entrega || dadosPedido.data_entrega),
    hora_entrega: valor(dadosPedido.pedido?.hora_entrega || dadosPedido.hora_entrega),
    data_recolha: formatarData(dadosPedido.pedido?.data_recolha || dadosPedido.pedido?.data_coleta || dadosPedido.data_recolha || dadosPedido.data_coleta),
    hora_recolha: valor(dadosPedido.pedido?.hora_recolha || dadosPedido.pedido?.hora_coleta || dadosPedido.hora_recolha || dadosPedido.hora_coleta),
    valor_locacao: formatarMoeda(dadosPedido.valores?.locacao ?? dadosPedido.valor_locacao),
    valor_servicos: formatarMoeda(dadosPedido.valores?.servicos ?? dadosPedido.valor_servicos),
    valor_total: formatarMoeda(dadosPedido.valores?.total ?? dadosPedido.valor_total),
    valor_desconto: formatarMoeda(dadosPedido.valores?.desconto ?? dadosPedido.valor_desconto),
    valor_final: formatarMoeda(dadosPedido.valores?.final ?? dadosPedido.valor_final ?? dadosPedido.valores?.total ?? dadosPedido.valor_total),
    forma_pagamento: valor(dadosPedido.financeiro?.forma_pagamento || dadosPedido.forma_pagamento),
    empresa_nome: valor(dadosPedido.empresa?.nome || dadosPedido.empresa_nome),
    empresa_cnpj: valor(dadosPedido.empresa?.cnpj || dadosPedido.empresa_cnpj),
    empresa_endereco: valor(dadosPedido.empresa?.endereco || dadosPedido.empresa_endereco),
    empresa_telefone: valor(dadosPedido.empresa?.telefone || dadosPedido.empresa_telefone),
    empresa_email: valor(dadosPedido.empresa?.email || dadosPedido.empresa_email),
    itens_locados: listaItens(dadosPedido.itens || dadosPedido.itens_locados),
  };

  return String(conteudoModelo || "").replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key) => (
    Object.prototype.hasOwnProperty.call(dados, key)
      ? formatado ? key === 'itens_locados' ? tabelaItens(dadosPedido.itens || dadosPedido.itens_locados) : `<strong>${escapeHtml(dados[key])}</strong>` : dados[key]
      : NAO_INFORMADO
  ));
}

if(typeof window !== 'undefined') window.EasyLocContratos = {
  CONTRATO_MODELO_INICIAL,
  CONTRATO_TAG_GROUPS,
  escapeHtml,
  contratoMarkupParaHtml,
  textoParaHtml,
  formatarMoeda,
  formatarData,
  renderizarContrato,
};
