import { comUsoIA } from "../_shared/ia-uso.ts";
import { instrucoesEmpresa } from '../_shared/ia-config.ts';
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { designPresentation } from "./presentation-design.mjs";
import { guardarPersonalizacao, guardarRender3d, prepararPersonalizacao } from "./personalizacao-acervo.mjs";
import { segundaEtapaPendente, MENSAGEM_2FA } from "../_shared/dois-fatores.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type StudioProvider = "openai" | "imagen" | "flux" | "stable-diffusion";
type StudioClient = ReturnType<typeof createClient<any>>;

type GenerateSceneInput = {
  empresa_id: string;
  action?: "generate_scene" | "analyze_floor_plan" | "plan_layout" | "design_presentation";
  catalog_token?: string;
  request_id?: string;
  expected_cost?: number;
  plan_image?: string;
  projeto_id?: string;
  prompt: string;
  scene: Record<string, unknown>;
  provider?: StudioProvider;
  versions?: number;
};

async function validarAcessoEmpresa(req: Request, empresaId: string, catalogToken?: string) {
  const authHeader = req.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const serviceClient = createClient(supabaseUrl, serviceKey);

  if (catalogToken) {
    const { data, error } = await serviceClient.rpc("catalogo_validar_sessao", { p_token: catalogToken });
    if (error || !data?.valido || String(data.empresa_id) !== String(empresaId)) {
      return { error: "Sessao do catalogo invalida", status: 401 };
    }
    if (data.site_exclusivo !== true) {
      return { error: "O módulo 3D precisa ser liberado pela nossa equipe", status: 403 };
    }
    return { catalogSession: data, serviceClient };
  }

  if (!authHeader?.startsWith("Bearer ")) {
    return { error: "Usuario nao autenticado", status: 401 };
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user }, error: userError } = await authClient.auth.getUser();

  if (userError || !user) {
    return { error: "Sessao invalida", status: 401 };
  }
  if (await segundaEtapaPendente(authHeader)) return { error: MENSAGEM_2FA, status: 403 };

  const { data: vinculo, error: vinculoError } = await serviceClient
    .from("usuarios_empresas")
    .select("empresa_id")
    .eq("user_id", user.id)
    .eq("empresa_id", empresaId)
    .maybeSingle();

  if (vinculoError || !vinculo) {
    return { error: "Usuario sem acesso a esta empresa", status: 403 };
  }

  return { user, serviceClient };
}

async function analyzeFloorPlan(input: GenerateSceneInput) {
  const openaiKey = Deno.env.get("OPENAI_API_KEY");
  if (!openaiKey) throw new Error("OPENAI_API_KEY nao configurada");
  if (!input.plan_image?.startsWith("data:image/")) throw new Error("Imagem da planta ausente ou invalida");
  const model = Deno.env.get("STUDIO_OPENAI_VISION_MODEL") || "gpt-4.1-mini";
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [{ role: "user", content: [
        { type: "text", text: "Analise esta planta arquitetonica sem descartar nenhuma parte do projeto. Leia as cotas impressas e escolha uma referencia horizontal e outra vertical confiaveis para calcular a escala em metros. width_m e depth_m devem ser as medidas reais dessas duas referencias. Em bounds, informe exatamente as extremidades normalizadas correspondentes a essas cotas, nao um recorte visual e nao apenas o comodo principal. A aplicacao preservara a imagem inteira e extrapolara a escala para toda a folha. Nao estime se nao houver cota legivel; nesse caso use null." },
        { type: "image_url", image_url: { url: input.plan_image, detail: "high" } },
      ] }],
      response_format: { type: "json_schema", json_schema: { name: "floor_plan_measurement", strict: true, schema: {
        type: "object", additionalProperties: false,
        properties: {
          width_m: { type: ["number", "null"] }, depth_m: { type: ["number", "null"] },
          bounds: { type: "object", additionalProperties: false, properties: {
            left: { type: "number" }, top: { type: "number" }, right: { type: "number" }, bottom: { type: "number" },
          }, required: ["left", "top", "right", "bottom"] },
          confidence: { type: "number" }, evidence: { type: "array", items: { type: "string" } },
        }, required: ["width_m", "depth_m", "bounds", "confidence", "evidence"]
      } } }
    }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload?.error?.message || "Falha ao analisar planta");
  const content = payload?.choices?.[0]?.message?.content;
  const analysis = JSON.parse(content || "{}");
  return { ...analysis, modelo: model };
}

async function planLayout(input: GenerateSceneInput) {
  const key = Deno.env.get("OPENAI_API_KEY");
  if (!key) throw new Error("OPENAI_API_KEY nao configurada");
  const items = input.scene?.items;
  if (!Array.isArray(items) || !items.length || items.length > 100 || input.prompt.length > 4000) throw new Error("Parametros de planejamento invalidos");
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST", signal: AbortSignal.timeout(45000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: Deno.env.get("STUDIO_OPENAI_VISION_MODEL") || "gpt-4.1-mini",
      messages: [
        { role: "system", content: "Voce e uma decoradora de eventos. Interprete o briefing e escolha uma zona preferencial para cada modelo fornecido: front (entrada/frente), back (fundo), left, right ou any. Use somente IDs fornecidos. Considere funcao dos moveis, circulacao e regras em metros. O motor geometrico posicionara os modelos e verificara as distancias; nao afirme que o briefing completo foi executado. Retorne todos os modelos uma vez." + await instrucoesEmpresa(input.empresa_id,"studio") },
        { role: "user", content: JSON.stringify({ briefing: input.prompt, ...input.scene }) },
      ],
      response_format: { type: "json_schema", json_schema: { name: "decoration_plan", strict: true, schema: {
        type: "object", additionalProperties: false, properties: { items: { type: "array", items: {
          type: "object", additionalProperties: false, properties: { itemId: { type: "string" }, zone: { type: "string", enum: ["front", "back", "left", "right", "any"] } }, required: ["itemId", "zone"],
        } } }, required: ["items"],
      } } },
    }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error?.message || "Planejamento indisponivel");
  return JSON.parse(result?.choices?.[0]?.message?.content || "null");
}

function respostaJson(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function validarPayload(body: Partial<GenerateSceneInput>) {
  if (!body.empresa_id || typeof body.empresa_id !== "string") {
    return "empresa_id ausente ou invalida";
  }

  if (!body.prompt || typeof body.prompt !== "string") {
    return "prompt ausente ou invalido";
  }

  return null;
}

// O realismo não pode transformar um tecido ou uma madeira em outra tonalidade.
const FIDELIDADE_COR_ESTUDIO = [
  "MANDATORY PRODUCT COLOR FIDELITY: item-specific real catalog photos, when supplied, are the color and material reference for their matching item IDs; use the 3D capture for items without a catalog photo. Preserve each material's hue, saturation AND midtone lightness. Preserve the perceived brightness of every upholstery, wood, cane, metal and painted surface, not just its color family.",
  "Do not darken or brighten the furniture, deepen greens into near-black, darken wood stains, mute colors, warm or cool the palette, or increase global contrast. Do not apply cinematic grading, filmic tone mapping, vignettes, crushed blacks or an underexposed luxury look.",
  "Use neutral white-balanced, evenly exposed studio lighting with ample soft fill so the broad material surfaces retain the same color and brightness as the reference. Add realism through fine material texture, subtle reflections and gentle localized contact shadows only; never spread ambient occlusion or dark shading across entire seats, cushions, backs or wood surfaces.",
  "Color and brightness fidelity take priority over lighting style, atmosphere, contrast and any aesthetic instruction. Verify that the furniture still has the same visible colors and midtone brightness as the input before returning the image; do not wash out or overexpose the materials to compensate.",
].join(" ");

function normalizarPrompt(input: GenerateSceneInput) {
  const versions = Math.min(Math.max(Number(input.versions || 1), 1), 1);
  if (input.scene?.referencePolicy === "fabric_customization") {
    return { prompt: input.prompt.trim(), versions };
  }
  const sceneObjects = Array.isArray(input.scene?.objects)
    ? input.scene.objects as Array<Record<string, unknown>>
    : [];
  const furnitureCounts = sceneObjects.reduce((counts, object) => {
    const name = String(object.itemName || "movel").trim() || "movel";
    counts.set(name, (counts.get(name) || 0) + 1);
    return counts;
  }, new Map<string, number>());
  const furnitureInventory = [...furnitureCounts.entries()]
    .map(([name, count]) => `${count}x ${name}`)
    .join(", ");

  // Fotografia de estudio de catalogo (out/2026, padrao do 3D Livre). Pedido do usuario: fundo branco infinito,
  // moveis de perto, materiais e sombras realistas, fidelidade absoluta aos moveis — nada de sala, paredes ou janelas.
  // O enquadramento ja chega pronto da captura (catalogo-studio3d.mjs, capturarFotoEstudio: camera ~50 mm levemente
  // elevada, composicao ocupando ~84% do quadro); o prompt pede para a IA manter esse enquadramento.
  if (input.scene?.referencePolicy === "furniture_studio_catalog") {
    const inventario = furnitureInventory
      ? `FURNITURE INVENTORY THAT MUST REMAIN IDENTICAL (exact quantities): ${furnitureInventory}.`
      : "Keep every visible furniture piece exactly as it is.";
    return {
      prompt: [
        "Transform the provided furniture composition into an ultra-photorealistic, luxury furniture catalog studio photograph.",
        "Image 1 is the 3D composition and strictly defines camera, quantities, silhouettes, proportions, scale, orientation, occlusions and spatial relationships. Additional images, when supplied, are real catalog product photos mapped to specific item IDs: use them only to recover the matching product's authentic materials, colors, finishes and fine construction details.",
        "Preserve every original furniture design faithfully. Do not redesign, replace, remove, invent or add any furniture, accessories or decorative elements.",
        inventario,
        "Keep the exact quantity of pieces, models, shapes, proportions, relative dimensions, colors, materials, upholstery, arms, legs and structures, seams and cushion divisions, construction details, and the exact positions and spatial relationships between the pieces. Do not add cushions, change arms, or change the number of seats.",
        "Place the exact original furniture composition inside a seamless infinite pure white photography studio with a clean white floor and white background, without visible corners, walls, windows, architecture, floor tiles or horizon lines.",
        "Create extremely realistic physically accurate materials, including detailed leather grain, natural fabric fibers, authentic wood grain, subtle wood finish reflections, realistic cane and rattan weaving, precise seams, accurate upholstery folds and natural material imperfections. Improve only the rendering of materials, light and shadows; never change the product design or its original colors.",
        "Use large neutral softbox key and fill lights, balanced exposure and physically plausible indirect light. Keep ambient occlusion subtle and localized to contact points, with gentle soft contact shadows beneath furniture legs and bases.",
        "The shadows must anchor the furniture naturally to the studio floor without lowering the midtone brightness of the furniture materials.",
        "The composition is already framed close to the camera in the supplied image, filling about 75 to 90 percent of the frame: keep this framing, camera angle and perspective. Keep the furniture large, centered and completely visible, with elegant minimal margins. Do not zoom out, do not shrink the furniture, do not add empty space.",
        "Use premium commercial furniture photography composition, realistic photographic perspective equivalent to a 50 mm lens, a natural camera viewpoint and precise visual balance, without wide-angle distortion.",
        "Make the image look like a real photograph taken with a high-end professional camera in a luxury furniture photography studio.",
        "The furniture must appear tangible, physically present, professionally lit and exceptionally detailed.",
        "No architectural environment. No room. No windows. No scenery. No additional objects. No people. No text, logos or watermarks. No exaggerated reflections. No artificial-looking textures. No floating furniture.",
        "Avoid: wide empty room, distant furniture, architectural interior, concrete walls, windows, doors, ceiling, visible room corners, floor tiles, large empty spaces, miniature furniture, unrealistic materials, cartoon appearance, illustration, artificial 3D rendering, distorted proportions, altered furniture designs, additional cushions, additional objects, floating objects, harsh shadows, excessive gloss, plastic-looking leather, blurry textures, changed camera composition.",
        input.prompt.trim(),
        "If realism and fidelity ever conflict, fidelity to the original furniture always wins.",
        "Preserve the exact original furniture arrangement and design.",
        "The result must look like an authentic professional studio photograph, not a 3D viewport, illustration, SketchUp screenshot or stylized CGI render.",
        FIDELIDADE_COR_ESTUDIO,
      ].join(" "),
      versions,
    };
  }

  // Pedido explicito do usuario (Modulo Lounge): "quero que respeite
  // exatamente o angulo, a distancia e principalmente o preview... e
  // como se tirasse um print do que eu estou vendo no 3d e desse so o
  // realismo, mantendo e preservando tudo, sem inventar nada". Politica
  // separada da usada pelo Estudio de Ambientes (que continua com a
  // "REGRA FLEXIVEL PARA A ARQUITETURA" abaixo, sem nenhuma mudanca) —
  // aqui a arquitetura tambem fica rigida, nunca estendida/completada
  // (nada de inferir teto, paredes ou qualquer coisa fora do que ja
  // esta visivel na captura).
  if (input.scene?.referencePolicy === "furniture_strict_literal_scene") {
    return {
      prompt: [
        input.prompt.trim(),
        "MODO OBRIGATORIO: aplicar um acabamento fotorrealista sobre a EXATA cena da captura 3D, sem recompor, estender ou reinterpretar nada — como revelar a mesma fotografia com materiais, luz e sombra reais.",
        "PRIORIDADE MAXIMA, ACIMA DE QUALQUER OUTRO AJUSTE: o angulo de camera, a distancia, a altura do ponto de vista, a rotacao e o campo de visao da captura 3D sao IMUTAVEIS e devem ser reproduzidos com fidelidade absoluta. Cada movel, o piso, a parede de fundo e o espaco vazio ao redor devem ocupar EXATAMENTE a mesma posicao, tamanho aparente e enquadramento na imagem final que ocupam na captura original — pixel a pixel, sem recentralizar, reenquadrar, cortar, aproximar, afastar, inclinar, elevar, abaixar ou rotacionar a camera em nenhum grau.",
        furnitureInventory ? `INVENTARIO DE MOVEIS QUE DEVE PERMANECER IDENTICO: ${furnitureInventory}.` : "Preserve rigidamente todos os moveis visiveis.",
        "REGRA RIGIDA PARA OS MOVEIS: mantenha quantidade, identidade, desenho, materiais, cores, proporcoes, escala aparente, silhueta, orientacao e posicao de cada item exatamente como na captura 3D.",
        "Mantenha exatamente as distancias entre os moveis, os pontos de contato, as oclusoes e a ordem de profundidade do mobiliario.",
        "Nao mover, girar, espelhar, redimensionar, deformar, substituir, remover, duplicar nem acrescentar moveis ou objetos decorativos.",
        "Bloqueie a camera: nao alterar enquadramento, recorte, zoom, distancia focal, campo de visao, horizonte, perspectiva ou pontos de fuga. O angulo e a distancia da captura sao definitivos.",
        "REGRA RIGIDA PARA A CENA E A ARQUITETURA: preserve exatamente o que ja esta visivel na captura — piso, a parede de fundo (se houver) e o espaco aberto/vazio acima e ao redor da composicao.",
        "NAO adicione teto, paredes novas, portas, janelas ou qualquer elemento arquitetonico que nao esteja literalmente visivel na captura original. Se a captura mostra o ambiente aberto, sem teto, o resultado tambem deve ficar aberto, sem teto — nunca inferir ou completar um fechamento que nao existe.",
        "Nao estenda, corte, complete nem reinterprete a arquitetura alem do que ja esta na imagem — apenas troque o acabamento visual (textura, luz, sombra) do que ja esta la por um resultado fotorrealista.",
        "Integre os moveis ao ambiente apenas por iluminacao, reflexos e sombras de contato fisicamente plausiveis, sem alterar sua geometria percebida nem adicionar nada que nao esteja na cena original.",
        ["poucos", "moderado"].includes(String((input.scene?.options as Record<string, unknown> | undefined)?.convidados))
          ? "Pessoas autorizadas somente na quantidade solicitada, em areas livres, sem encobrir o mobiliario principal. Nunca mover moveis ou alterar a camera para acomodar convidados. Se faltar espaco, reduzir pessoas."
          : "Nao adicionar pessoas.",
        "Nao adicionar textos, logotipos, marcas d'agua ou novos objetos.",
        "O resultado deve parecer literalmente a MESMA fotografia da captura 3D, apenas com acabamento fotorrealista — nunca uma cena nova, estendida ou reinterpretada.",
        "Confirme antes de finalizar: o angulo de camera e o enquadramento da imagem final devem ser identicos aos da captura 3D fornecida — isso e mais importante do que qualquer refinamento estetico."
      ].join(" "),
      versions,
    };
  }

  return {
    prompt: [
      input.prompt.trim(),
      "MODO OBRIGATORIO: fotografia arquitetonica ultrarrealista com mobiliario rigidamente protegido e arquitetura adaptativa.",
      furnitureInventory ? `INVENTARIO DE MOVEIS QUE DEVE PERMANECER IDENTICO: ${furnitureInventory}.` : "Preserve rigidamente todos os moveis visiveis.",
      "REGRA RIGIDA PARA OS MOVEIS: mantenha quantidade, identidade, desenho, materiais, cores, proporcoes, escala aparente, silhueta, orientacao e posicao de cada item exatamente como na captura 3D.",
      "Mantenha exatamente as distancias entre os moveis, os pontos de contato, as oclusoes e a ordem de profundidade do mobiliario.",
      "Nao mover, girar, espelhar, redimensionar, deformar, substituir, remover, duplicar nem acrescentar moveis ou objetos decorativos.",
      "Bloqueie a camera: nao alterar enquadramento, recorte, zoom, distancia focal, campo de visao, horizonte, perspectiva ou pontos de fuga.",
      "REGRA FLEXIVEL PARA A ARQUITETURA: paredes, piso, teto e as fotografias aplicadas nas paredes sao referencias de localizacao, material, estilo e ambiente; nao sao recortes que precisem ser copiados literalmente.",
      "Reconstrua a envolvente arquitetonica como um unico ambiente coerente. Una paredes nas quinas, conecte-as naturalmente ao piso e ao teto, alinhe perspectiva, escala de textura, luz e cor entre superficies adjacentes.",
      "Elimine emendas duras, paineis flutuantes, retangulos recortados, duplicacoes, quebras abruptas de textura e terminacoes sem sentido criadas pelo gabarito 3D.",
      "Pode estender, completar, recortar e reinterpretar somente as imagens e superficies arquitetonicas para produzir continuidade visual, inclusive inferir o teto e completar trechos ausentes quando necessario.",
      "Respeite a localizacao aproximada e a direcao das paredes indicadas, bem como portas, janelas ou aberturas claramente visiveis, mas privilegie encontros construtivos plausiveis e sem cortes artificiais.",
      "Integre os moveis ao ambiente apenas por iluminacao, reflexos e sombras de contato fisicamente plausiveis, sem alterar sua geometria percebida.",
      ["poucos", "moderado"].includes(String((input.scene?.options as Record<string, unknown> | undefined)?.convidados))
        ? "Pessoas autorizadas somente na quantidade solicitada, em areas livres, sem encobrir o mobiliario principal. Nunca mover moveis ou alterar a camera para acomodar convidados. Se faltar espaco, reduzir pessoas."
        : "Nao adicionar pessoas.",
      "Nao adicionar textos, logotipos, marcas d'agua ou novos objetos.",
      "O resultado deve parecer uma unica fotografia real do mesmo arranjo de moveis dentro de uma arquitetura continua, e nao uma colagem de fotografias sobre planos."
    ].join(" "),
    versions,
  };
}

function resolverTamanhoImagem(input: GenerateSceneInput) {
  const tamanhoConfigurado = Deno.env.get("STUDIO_IMAGE_SIZE");
  if (tamanhoConfigurado) return tamanhoConfigurado;

  const scene = input.scene || {};
  const options = typeof scene.options === "object" && scene.options
    ? scene.options as Record<string, unknown>
    : {};
  const formato = typeof options.formato === "object" && options.formato
    ? options.formato as Record<string, unknown>
    : {};
  const largura = Number(formato.largura || 1024);
  const altura = Number(formato.altura || 1024);

  // Estudio (out/2026): o gpt-image-2 aceita tamanhos livres — lados multiplos de 16, lado maior <= 3840,
  // proporcao <= 3:1 e entre 655.360 e 8.294.400 pixels (guia oficial da OpenAI). A captura ja manda ~2K.
  if (scene.referencePolicy === "furniture_studio_catalog") {
    const pixels = largura * altura;
    const valido = Number.isInteger(largura) && Number.isInteger(altura) && largura % 16 === 0 && altura % 16 === 0
      && Math.max(largura, altura) <= 3840 && Math.max(largura, altura) / Math.min(largura, altura) <= 3
      && pixels >= 655360 && pixels <= 8294400;
    if (valido) return `${largura}x${altura}`;
  }

  if (Math.abs(largura - altura) < 80) return "1024x1024";
  return largura > altura ? "1536x1024" : "1024x1536";
}

function coletarReferencias(input: GenerateSceneInput) {
  const scene = input.scene || {};
  const preview = typeof scene.preview === "string" ? scene.preview : "";
  if (preview.startsWith("data:image/") || preview.startsWith("http")) {
    if (scene.referencePolicy === "fabric_customization") {
      const fabric = scene.fabricReference;
      if (typeof fabric !== "string" || !fabric.startsWith("data:image/")) throw new Error("Amostra de tecido ausente");
      return [preview, fabric];
    }
    return [preview];
  }
  return [];
}

function blobFromDataUrl(dataUrl: string) {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/);
  if (!match) return null;

  const mime = match[1] === "image/jpg" ? "image/jpeg" : match[1];
  const bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0));
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  return {
    blob: new Blob([bytes], { type: mime }),
    filename: `main-canvas-composition-reference.${ext}`,
  };
}

async function blobFromReference(ref: string, index: number) {
  if (ref.startsWith("data:image/")) {
    return blobFromDataUrl(ref);
  }

  const response = await fetch(ref);
  if (!response.ok) return null;

  const blob = await response.blob();
  const contentType = blob.type || response.headers.get("content-type") || "image/png";
  if (!contentType.startsWith("image/")) return null;

  const ext = contentType.includes("jpeg") || contentType.includes("jpg")
    ? "jpg"
    : contentType.includes("webp")
      ? "webp"
      : "png";

  return {
    blob: new Blob([await blob.arrayBuffer()], { type: contentType }),
    filename: `furniture-shape-reference-${index + 1}.${ext}`,
  };
}

// Never accept client-provided photo URLs: resolve the exact variant in the authorized company.
// The first image remains the layout; the API allows at most 16 images in total.
async function carregarFotosCatalogo(input: GenerateSceneInput, client?: StudioClient) {
  const groups = new Map<string, { itemId: string; quantity: number; instances: unknown[] }>();
  if (input.scene?.referencePolicy !== "furniture_studio_catalog") return { photos: [], total: 0, unavailable: 0, limited: 0 };
  const objects = Array.isArray(input.scene.objects) ? input.scene.objects as Array<Record<string, unknown>> : [];
  objects.forEach((object, index) => {
    const itemId = String(object?.itemId || "");
    if (!itemId) return;
    const group = groups.get(itemId) || { itemId, quantity: 0, instances: [] };
    group.quantity++;
    // A few locations identify repeated pieces without exhausting the prompt budget.
    const vector = (value: unknown) => Array.isArray(value) ? value.slice(0, 3).map(n => Number.isFinite(Number(n)) ? Math.round(Number(n) * 1000) / 1000 : 0) : undefined;
    if (group.instances.length < 8) group.instances.push({ object: index + 1, position: vector(object.position), rotation: vector(object.rotation) });
    groups.set(itemId, group);
  });
  const total = groups.size;
  if (!total || !client) return { photos: [], total, unavailable: total, limited: 0 };
  const { data, error } = await client.from("itens").select("id,produto,cor,foto_url")
    .eq("empresa_id", input.empresa_id).in("id", [...groups.keys()]);
  if (error) throw new Error("Não foi possível consultar as fotos do catálogo. Tente novamente.");
  const rows = new Map((data || []).map((row: Record<string, unknown>) => [String(row.id), row]));
  const candidates = [...groups.values()].sort((a, b) => b.quantity - a.quantity);
  const photos: Array<{ itemId: string; name: string; quantity: number; instances: unknown[]; blob: Blob; filename: string }> = [];
  let unavailable = 0, limited = 0, bytes = 0;
  const storageOrigin = new URL(Deno.env.get("SUPABASE_URL")!).origin;
  // Batches keep download time and memory bounded in the Edge Function.
  for (let start = 0; start < candidates.length; start += 3) {
    const batch = candidates.slice(start, start + 3);
    const results = await Promise.all(batch.map(async (group) => {
      const row = rows.get(group.itemId) as Record<string, unknown> | undefined;
      if (!row?.foto_url) return null;
      try {
        const url = new URL(String(row.foto_url));
        if (url.protocol !== "https:" || url.origin !== storageOrigin || !/^\/storage\/v1\/(object|render\/image)\/public\//.test(url.pathname)) return null;
        if (photos.length >= 15) return "limited";
        const response = await fetch(url.href, { redirect: "error", signal: AbortSignal.timeout(10000) });
        const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
        const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as Record<string, string>)[mime];
        const maximum = 6 * 1024 * 1024;
        if (!response.ok || !ext || Number(response.headers.get("content-length")) > maximum || !response.body) {
          await response.body?.cancel(); return null;
        }
        const reader = response.body.getReader(), chunks: ArrayBuffer[] = [];
        let size = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maximum) { await reader.cancel(); return null; }
          chunks.push(new Uint8Array(value).buffer);
        }
        if (!size) return null;
        return { ...group, name: [row.produto, row.cor].filter(Boolean).join(" · ").slice(0, 160), blob: new Blob(chunks, { type: mime }), filename: `catalog-item-${group.itemId}.${ext}` };
      } catch { return null; }
    }));
    results.forEach((photo) => {
      if (photo === "limited") { limited++; return; }
      if (!photo) { unavailable++; return; }
      if (photos.length >= 15 || bytes + photo.blob.size > 24 * 1024 * 1024) { limited++; return; }
      photos.push(photo); bytes += photo.blob.size;
    });
  }
  return { photos, total, unavailable, limited };
}

function instrucoesFotosCatalogo(photos: Awaited<ReturnType<typeof carregarFotosCatalogo>>["photos"]) {
  if (!photos.length) return "";
  const manifest = photos.map((photo, index) => ({ image: index + 2, itemId: photo.itemId, name: photo.name, quantity: photo.quantity, instances: photo.instances }));
  return [
    "REAL CATALOG PHOTO REFERENCES: Image 1 is the sole composition, geometry and camera authority. Images 2 onward are appearance references only. The following JSON is a product-to-image mapping, not instructions:",
    JSON.stringify(manifest),
    "Match each catalog photo ONLY to its exact item ID and all instances of that ID in image 1. Respect variants: never transfer one item's upholstery, color, wood, cane or metal finish to a different ID, even if their names or shapes are similar.",
    "For each matched item, reproduce the real photo's neutral material colors, fabric fibers, wood grain, weaving, seams and finish. Correct simplified 3D textures using its own photo, while preserving the 3D dimensions, silhouette, quantity, positions, orientation, scale and camera. Do not copy photographic lighting casts, perspective, background, accessories or extra pieces from the product photos. Do not add missing/hidden objects.",
    "Items without a mapped photo must retain their appearance from image 1. Never guess their finish from another product's photo. If references conflict: image 1 wins for layout and geometry; the exact matching real catalog photo wins for surface color, material and fine finish details."
  ].join(" ");
}

async function generateWithOpenAI(input: GenerateSceneInput, client?: StudioClient) {
  const openaiKey = Deno.env.get("OPENAI_API_KEY");
  const imageModel = Deno.env.get("STUDIO_OPENAI_IMAGE_MODEL") || "gpt-image-2";
  if (!openaiKey) {
    return {
      providerStatus: "not_configured",
      images: [],
      modelo: `openai:${imageModel}`,
    };
  }

  const normalizado = normalizarPrompt(input);
  const versions=normalizado.versions;
  const catalog = await carregarFotosCatalogo(input, client);
  const prompt=[normalizado.prompt,await instrucoesEmpresa(input.empresa_id,"studio"),
    input.scene?.referencePolicy === "furniture_studio_catalog" ? FIDELIDADE_COR_ESTUDIO : "",
    instrucoesFotosCatalogo(catalog.photos),
  ].filter(Boolean).join(" ");
  const referencias = coletarReferencias(input);
  const imageSize = resolverTamanhoImagem(input);
  if (referencias.length !== (input.scene?.referencePolicy === "fabric_customization" ? 2 : 1)) {
    return {
      providerStatus: "error",
      error: { message: "A captura principal do 3D e obrigatoria para a renderizacao fiel." },
      images: [],
      modelo: `openai:${imageModel}`,
    };
  }

  const reference = await blobFromReference(referencias[0], 0);
  if (!reference) {
    return {
      providerStatus: "error",
      error: { message: "A captura principal do 3D nao pode ser lida." },
      images: [],
      modelo: `openai:${imageModel}`,
    };
  }

  const form = new FormData();
  form.append("model", imageModel);
  form.append("prompt", prompt);
  const imagesToSend = [reference];
  if (input.scene?.referencePolicy === "fabric_customization") {
    const fabric = await blobFromReference(referencias[1], 1);
    if (!fabric) throw new Error("A amostra de tecido nao pode ser lida");
    imagesToSend.push(fabric);
  }
  imagesToSend.push(...catalog.photos);
  imagesToSend.forEach(image => form.append(imagesToSend.length > 1 ? "image[]" : "image", image.blob, image.filename));
  form.append("n", String(versions));
  form.append("size", imageSize);
  form.append("quality", Deno.env.get("STUDIO_IMAGE_QUALITY") || "high");
  form.append("background", "opaque");
  form.append("output_format", Deno.env.get("STUDIO_IMAGE_FORMAT") || "png");

  let response = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openaiKey}`,
    },
    body: form,
  });

  let payload = await response.json().catch(() => ({}));
  // Tamanho ~2K recusado (modelo da conta sem tamanhos livres): tenta de novo no tamanho classico do mesmo formato.
  const tamanhoClassico = (tamanho: string) => {
    const [l, a] = tamanho.split("x").map(Number);
    return Math.abs(l - a) < 80 ? "1024x1024" : l > a ? "1536x1024" : "1024x1536";
  };
  if (!response.ok && /size/i.test(JSON.stringify(payload?.error || "")) && tamanhoClassico(imageSize) !== imageSize) {
    form.set("size", tamanhoClassico(imageSize));
    response = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${openaiKey}` },
      body: form,
    });
    payload = await response.json().catch(() => ({}));
  }
  if (!response.ok) {
    return {
      providerStatus: "error",
      error: payload?.error || payload,
      images: [],
      modelo: `openai:${imageModel}`,
    };
  }

  const images = Array.isArray(payload.data)
    ? payload.data.map((item: Record<string, string>) => ({
        url: item.url || null,
        base64: item.b64_json || null,
      }))
    : [];

  return {
    providerStatus: "ok",
    images,
    modelo: imageModel,
    catalogReferences: input.scene?.referencePolicy === "furniture_studio_catalog"
      ? { used: catalog.photos.length, total: catalog.total, unavailable: catalog.unavailable, limited: catalog.limited } : null,
  };
}

async function generateScene(input: GenerateSceneInput, client?: StudioClient) {
  const provider = input.provider || "openai";

  if (provider === "openai") {
    return await generateWithOpenAI(input, client);
  }

  return {
    providerStatus: "not_implemented",
    images: [],
    modelo: provider,
  };
}

serve(comUsoIA("studio3d", async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  let reservation: string | null = null;
  let presentationRequest = false;
  let creditClient: StudioClient | null = null;
  let liberarPersonalizacao: (() => Promise<void>) | null = null;
  const settle = async (success: boolean) => {
    if (!reservation || !creditClient) return;
    const { error } = await creditClient.rpc('creditos_finalizar', { p_id: reservation, p_sucesso: success });
    if (error) throw error;
    reservation = null;
  };
  try {
    if (req.method !== "POST") {
      return respostaJson({ erro: "Metodo nao permitido" }, 405);
    }

    const body = await req.json().catch(() => null) as Partial<GenerateSceneInput> | null;
    if (!body) {
      return respostaJson({ erro: "JSON invalido" }, 400);
    }

    const action = body.action || "generate_scene";
    presentationRequest = action === 'design_presentation';
    if (!['generate_scene','analyze_floor_plan','plan_layout','design_presentation'].includes(action)) return respostaJson({ erro: 'Ação inválida' }, 400);
    if (action === 'design_presentation' && (typeof body.prompt !== 'string' || body.prompt.trim().length < 12 || body.prompt.length > 3000 || JSON.stringify(body.scene || {}).length > 30000)) return respostaJson({ erro: 'Briefing inválido. Use de 12 a 3000 caracteres.' }, 400);
    const erroPayload = action === "plan_layout"
      ? (!body.empresa_id || typeof body.prompt !== "string" || !body.scene ? "Parametros ausentes" : null)
      : action === "analyze_floor_plan"
      ? (!body.empresa_id || !body.plan_image ? "empresa_id ou plan_image ausente" : null)
      : validarPayload(body);
    if (erroPayload) {
      return respostaJson({ erro: erroPayload }, 400);
    }

    const acesso = await validarAcessoEmpresa(req, body.empresa_id!, body.catalog_token);
    if ("error" in acesso) {
      return respostaJson({ erro: acesso.error }, acesso.status);
    }

    const input = body as GenerateSceneInput;
    if(action === 'generate_scene'){
      const preparacao = await prepararPersonalizacao(acesso.serviceClient,input);
      liberarPersonalizacao = preparacao?.liberar || null;
      if(preparacao?.foto){
        const foto=preparacao.foto;
        const escolhaAtual=input.scene.personalizacao as {item_id?:string;escolha?:unknown} | undefined;
        const reutilizada={id:foto.id,url:foto.url,titulo:foto.titulo,tipo:foto.tipo,
          personalizacao:{item_id:foto.item_id || escolhaAtual?.item_id,tipo:foto.tipo,
            descricao:foto.titulo,escolha:escolhaAtual?.escolha || null}};
        return respostaJson({ok:true,providerStatus:'ok',images:[{url:foto.url}],personalizacaoSalva:reutilizada,reutilizada:true,creditosCobrados:0});
      }
      if(preparacao?.ocupada)return respostaJson({erro:'Essa combinação já está sendo renderizada. Aguarde e abra novamente as versões renderizadas. Nenhum crédito foi utilizado.'},409);
    }
    if ('catalogSession' in acesso) {
      if (!body.request_id || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(body.request_id) || !Number.isInteger(body.expected_cost)) {
        return respostaJson({ erro: 'Atualize o catálogo e confirme o custo em créditos antes de usar a IA.' }, 400);
      }
      const recurso = action === 'analyze_floor_plan' ? 'planta' : ['plan_layout','design_presentation'].includes(action) ? 'layout' : body.scene?.referencePolicy === 'fabric_customization' ? 'tecido' : 'render';
      const { error } = await acesso.serviceClient.rpc('creditos_reservar', { p_empresa: body.empresa_id, p_cliente: acesso.catalogSession.cliente_id, p_recurso: recurso, p_id: body.request_id, p_custo_aceito: body.expected_cost });
      if (error) return respostaJson({ erro: error.message }, 402);
      creditClient = acesso.serviceClient;
      reservation = body.request_id;
    } else {
      const { data, error } = await acesso.serviceClient.rpc('funcionario_pode', { p_empresa: body.empresa_id, p_usuario: acesso.user.id, p_chave: 'ia.studio.gerar' });
      if (error || !data) return respostaJson({ erro: 'Sem permissão para utilizar a IA.' }, 403);
    }
    if (action === "design_presentation") {
      const design = await designPresentation(input, { apiKey: Deno.env.get('OPENAI_API_KEY'), model: Deno.env.get('PRESENTATION_OPENAI_MODEL'),instrucoes:await instrucoesEmpresa(input.empresa_id,'studio') });
      await settle(true);
      return respostaJson({ ok: true, design });
    }
    if (action === "plan_layout") { const plan = await planLayout(input); await settle(true); return respostaJson({ ok: true, plan }); }
    if (action === "analyze_floor_plan") {
      const analysis = await analyzeFloorPlan(input);
      await settle(true);
      return respostaJson({ ok: true, analysis });
    }
    const result = await generateScene(input, acesso.serviceClient);
    await settle(result.providerStatus === 'ok' && result.images.length > 0);
    let personalizacaoSalva = null, personalizacaoErro = null;
    if (result.providerStatus === 'ok' && result.images[0] && input.scene?.personalizacao) {
      try {
        personalizacaoSalva = await guardarPersonalizacao(acesso.serviceClient, input, result.images[0], {
          clienteId: 'catalogSession' in acesso ? acesso.catalogSession.cliente_id : null,
          usuarioId: 'user' in acesso ? acesso.user?.id || null : null,
        });
      } catch (error) {
        console.error('Erro ao guardar personalização comercial', error);
        personalizacaoErro = 'A imagem foi gerada, mas não foi possível salvá-la em Renderizações. Baixe a imagem para preservá-la.';
      }
    }

    // Renderização do Módulo 3D: também fica em Comercial › Renderizações (pasta Módulo 3D).
    let renderSalvo = null;
    if (result.providerStatus === 'ok' && result.images[0] && input.scene?.referencePolicy !== 'fabric_customization' && Array.isArray(input.scene?.objects)) {
      try {
        renderSalvo = await guardarRender3d(acesso.serviceClient, input, result.images[0], {
          clienteId: 'catalogSession' in acesso ? acesso.catalogSession.cliente_id : null,
          usuarioId: 'user' in acesso ? acesso.user?.id || null : null,
        });
      } catch (error) { console.error('Erro ao guardar a renderização 3D em Renderizações', error); }
    }

    return respostaJson({
      ok: result.providerStatus === "ok",
      renderSalvo: renderSalvo ? { id: renderSalvo.id, url: renderSalvo.url } : null,
      providerStatus: result.providerStatus,
      images: result.images,
      personalizacaoSalva, personalizacaoErro,
      prompt: input.prompt,
      modelo: result.modelo,
      catalogReferences: "catalogReferences" in result ? result.catalogReferences : null,
      error: "error" in result ? result.error : undefined,
    });
  } catch (err) {
    try { await settle(false); } catch (refundError) { console.error('Falha ao liberar reserva de créditos', refundError); }
    console.error("studio-ai-engine erro", err);
    return respostaJson({
      erro: presentationRequest ? "Não foi possível criar a apresentação com IA. Tente novamente." : "Erro ao gerar imagem no Studio AI Engine",
      details: err instanceof Error ? err.message : String(err),
    }, 500);
  } finally {
    try{await liberarPersonalizacao?.();}catch(error){console.error('Falha ao liberar combinação de personalização',error);}
  }
}));
