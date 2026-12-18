// Modelo 3D do item pelo Meshy (API v2, image-to-3d).
// Ações (POST, JSON):
//   criar      {empresa_id, item_id, image_base64, mime_type}  -> pede o modelo ao Meshy e guarda a tarefa
//   consultar  {empresa_id, tarefa_id}                          -> andamento; pronto, copia o GLB para o Storage
//   ultima     {empresa_id, item_id}                            -> última tarefa do item (retomar)
// A chave do Meshy fica só no servidor (segredo MESHY_API_KEY).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { segundaEtapaPendente, MENSAGEM_2FA } from "../_shared/dois-fatores.ts";
import { comUsoIA, registrarUsoIA } from "../_shared/ia-uso.ts";

const MESHY = "https://api.meshy.ai/openapi/v2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (dados: unknown, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { ...cors, "Content-Type": "application/json" } });

const uuidOk = (v: unknown) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

async function acesso(req: Request, empresaId: string, chave: string) {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return { erro: "Entre no sistema para usar esta tela.", status: 401 };
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: { user } } = await anon.auth.getUser();
  if (!user) return { erro: "Sessão expirada. Entre de novo no sistema.", status: 401 };
  if (await segundaEtapaPendente(auth)) return { erro: MENSAGEM_2FA, status: 403 };
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: pode } = await admin.rpc("funcionario_pode", { p_empresa: empresaId, p_usuario: user.id, p_chave: chave });
  if (!pode) return { erro: "Sem permissão para criar o modelo 3D deste item.", status: 403 };
  return { user, admin };
}

function chaveMeshy() {
  const k = Deno.env.get("MESHY_API_KEY") || "";
  if (!k) throw new Error("A chave do Meshy ainda não foi cadastrada no servidor.");
  return k;
}

async function meshy(caminho: string, init: RequestInit = {}) {
  const resp = await fetch(`${MESHY}${caminho}`, {
    ...init,
    headers: { Authorization: `Bearer ${chaveMeshy()}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const corpo = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg = String(corpo?.message || corpo?.error || corpo?.task_error?.message || "");
    if (resp.status === 401) throw new Error("A chave do Meshy foi recusada. Confira a chave cadastrada no servidor.");
    if (resp.status === 402) throw new Error("A conta do Meshy está sem créditos (ou o plano não permite usar a API).");
    if (resp.status === 429) throw new Error("O Meshy está com muitos pedidos agora. Tente de novo em alguns minutos.");
    if (resp.status === 403) throw new Error("O Meshy recusou a foto. Tente outra foto do móvel.");
    throw new Error(`O Meshy respondeu com erro (${resp.status})${msg ? `: ${msg}` : ""}.`);
  }
  return corpo;
}

function linha(t: any) {
  return {
    id: t.id, item_id: t.item_id, status: t.status, progresso: t.progresso,
    glb_url: t.glb_url, thumbnail_url: t.thumbnail_url, erro: t.erro, criado_em: t.criado_em,
  };
}

async function criar(req: Request, b: any) {
  if (!uuidOk(b.item_id)) return json({ erro: "Item inválido." }, 400);
  const a = await acesso(req, b.empresa_id, "estoque.itens.editar");
  if ("erro" in a) return json({ erro: a.erro }, a.status);
  const { data: item } = await a.admin.from("itens").select("id,tipo").eq("id", b.item_id).eq("empresa_id", b.empresa_id).maybeSingle();
  if (!item) return json({ erro: "Item não encontrado nesta empresa." }, 404);
  // Modelo 3D só para Item e Kit: componente nunca (seria gastar créditos do Meshy à toa).
  if (!["item", "kit"].includes(String(item.tipo || "").trim().toLowerCase())) {
    return json({ erro: "Modelo 3D só é gerado para Item e Kit, nunca para Componente." }, 400);
  }

  const mime = ["image/jpeg", "image/png", "image/webp"].includes(b.mime_type) ? b.mime_type : "image/png";
  const base64 = String(b.image_base64 || "").replace(/^data:[^,]+,/, "");
  if (base64.length < 200) return json({ erro: "Envie a foto do móvel." }, 400);
  if (base64.length > 20 * 1024 * 1024 * 1.37) return json({ erro: "A foto deve ter no máximo 20 MB." }, 400);

  // Já existe uma geração em andamento para o item: continua nela (não gasta créditos de novo).
  const { data: aberta } = await a.admin.from("itens_modelos_3d_ia").select("*")
    .eq("item_id", b.item_id).in("status", ["PENDING", "IN_PROGRESS"])
    .gte("criado_em", new Date(Date.now() - 2 * 3600e3).toISOString())
    .order("criado_em", { ascending: false }).limit(1).maybeSingle();
  if (aberta) return json({ tarefa: linha(aberta), ja_existia: true });

  const tarefa = await meshy("/image-to-3d", {
    method: "POST",
    body: JSON.stringify({
      image_url: `data:${mime};base64,${base64}`,
      ai_model: "latest",
      should_texture: true,
      texture_model: "meshy-7",
      texture_resolution: "2k",
      enable_pbr: false,
      should_remesh: true,
      topology: "triangle",
      target_polycount: 50000, // leve o bastante para o catálogo e o 3D Livre
      target_formats: ["glb"],
      image_enhancement: true,
      remove_lighting: true,
      moderation: false,
    }),
  });
  const taskId = String(tarefa?.id || tarefa?.result || "");
  if (!taskId) throw new Error("O Meshy não devolveu o número do pedido.");

  const { data: salvo, error } = await a.admin.from("itens_modelos_3d_ia").insert({
    empresa_id: b.empresa_id, item_id: b.item_id, meshy_task_id: taskId,
    status: tarefa?.status || "PENDING", progresso: Number(tarefa?.progress) || 0, criado_por: a.user.id,
  }).select("*").single();
  if (error) throw error;
  return json({ tarefa: linha(salvo) });
}

async function consultar(req: Request, b: any) {
  if (!uuidOk(b.tarefa_id)) return json({ erro: "Geração inválida." }, 400);
  const a = await acesso(req, b.empresa_id, "estoque.itens.visualizar");
  if ("erro" in a) return json({ erro: a.erro }, a.status);
  const { data: t } = await a.admin.from("itens_modelos_3d_ia").select("*")
    .eq("id", b.tarefa_id).eq("empresa_id", b.empresa_id).maybeSingle();
  if (!t) return json({ erro: "Geração não encontrada." }, 404);
  if (["SUCCEEDED", "FAILED", "CANCELED"].includes(t.status) && (t.status !== "SUCCEEDED" || t.glb_url)) {
    return json({ tarefa: linha(t) });
  }

  const m = await meshy(`/tasks/${encodeURIComponent(t.meshy_task_id)}`);
  const status = String(m?.status || t.status);
  const muda: Record<string, unknown> = {
    status, progresso: Math.max(0, Math.min(100, Number(m?.progress) || 0)), atualizado_em: new Date().toISOString(),
  };
  if (m?.consumed_credits != null) muda.creditos_meshy = Number(m.consumed_credits) || 0;
  if (status === "FAILED" || status === "CANCELED") {
    muda.erro = String(m?.task_error?.message || "O Meshy não conseguiu gerar o modelo com esta foto.");
  }
  if (status === "SUCCEEDED") {
    const glb = m?.output?.model_urls?.glb || m?.model_urls?.glb;
    if (!glb) throw new Error("O Meshy terminou, mas não devolveu o arquivo GLB.");
    const arq = await fetch(glb);
    if (!arq.ok) throw new Error("Não foi possível baixar o modelo pronto do Meshy.");
    const bytes = new Uint8Array(await arq.arrayBuffer());
    const path = `${t.empresa_id}/${t.item_id}/modelo-3d/meshy-${t.id}.glb`;
    const { error: up } = await a.admin.storage.from("itens").upload(path, bytes, { contentType: "model/gltf-binary", upsert: true });
    if (up) throw up;
    const { data: pub } = a.admin.storage.from("itens").getPublicUrl(path);
    muda.glb_path = path;
    muda.glb_url = pub?.publicUrl || null;
    muda.thumbnail_url = m?.output?.thumbnail_url || m?.thumbnail_url || null;
    muda.progresso = 100;
    if (!t.uso_registrado) {
      registrarUsoIA({ modelo: "meshy", endpoint: "meshy", acao: "modelo3d", caracteres: Number(m?.consumed_credits) || 30 } as any);
      muda.uso_registrado = true;
    }
  }
  const { data: nova, error } = await a.admin.from("itens_modelos_3d_ia").update(muda).eq("id", t.id).select("*").single();
  if (error) throw error;
  return json({ tarefa: linha(nova) });
}

async function ultima(req: Request, b: any) {
  if (!uuidOk(b.item_id)) return json({ erro: "Item inválido." }, 400);
  const a = await acesso(req, b.empresa_id, "estoque.itens.visualizar");
  if ("erro" in a) return json({ erro: a.erro }, a.status);
  const { data: t } = await a.admin.from("itens_modelos_3d_ia").select("*")
    .eq("item_id", b.item_id).eq("empresa_id", b.empresa_id)
    .order("criado_em", { ascending: false }).limit(1).maybeSingle();
  return json({ tarefa: t ? linha(t) : null, configurado: Boolean(Deno.env.get("MESHY_API_KEY")) });
}

Deno.serve(comUsoIA("modelo3d", async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    if (!uuidOk(b?.empresa_id)) return json({ erro: "Empresa inválida." }, 400);
    if (b.acao === "criar") return await criar(req, b);
    if (b.acao === "consultar") return await consultar(req, b);
    if (b.acao === "ultima") return await ultima(req, b);
    return json({ erro: "Ação desconhecida." }, 400);
  } catch (e) {
    console.error("[meshy-3d]", e);
    return json({ erro: e instanceof Error ? e.message : "Erro ao falar com o Meshy." }, 500);
  }
}));
