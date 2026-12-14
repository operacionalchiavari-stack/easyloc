// Criar conta pelo site da Chiavari (13/12/2026). Pública (o visitante ainda não tem conta): confere os dados, cifra o
// CPF/CNPJ pelo cofre (mesmo contexto do Cadastro de Clientes, "cliente:<empresa>:cpf_cnpj", e o mesmo índice "doc"),
// cria o cliente + o acesso por site_cadastrar_completo (só service_role) e grava a foto, se veio, no bucket catalogo-clientes.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.93.3";
import { cifrar, contextoDoc, indice, mascara } from "../_shared/cofre.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const resposta = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

function cpfValido(v: string) {
  if (!/^\d{11}$/.test(v) || /^(\d)\1+$/.test(v)) return false;
  for (const n of [9, 10]) {
    let s = 0; for (let i = 0; i < n; i++) s += Number(v[i]) * (n + 1 - i);
    if ((s * 10 % 11) % 10 !== Number(v[n])) return false;
  }
  return true;
}
function cnpjValido(v: string) {
  if (!/^\d{14}$/.test(v) || /^(\d)\1+$/.test(v)) return false;
  const conta = (n: number) => { const pesos = n === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; let s = 0; for (let i = 0; i < n; i++) s += Number(v[i]) * pesos[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return conta(12) === Number(v[12]) && conta(13) === Number(v[13]);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return resposta({ erro: "Método não permitido" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    const pj = b.tipo_pessoa === "PJ";
    const doc = digitos(b.documento);
    if (pj ? !cnpjValido(doc) : !cpfValido(doc)) return resposta({ erro: pj ? "CNPJ inválido. Confira os números." : "CPF inválido. Confira os números." });
    const { data: empresa, error: e1 } = await admin.rpc("catalogo_empresa_publica", { p_empresa_id: b.empresa_id || null });
    if (e1 || !empresa) return resposta({ erro: "Site indisponível no momento." });
    let foto: { bytes: Uint8Array; tipo: string } | null = null;
    if (b.foto) {
      const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(b.foto));
      if (!m) return resposta({ erro: "A foto precisa ser JPG, PNG ou WebP." });
      const bytes = Uint8Array.from(atob(m[3]), (c) => c.charCodeAt(0));
      if (bytes.length > 4 * 1024 * 1024) return resposta({ erro: "A foto está muito grande (máximo 4 MB)." });
      foto = { bytes, tipo: m[1] };
    }
    const dados = {
      empresa_id: empresa, perfil: b.perfil, tipo_pessoa: pj ? "PJ" : "PF", nome: b.nome, email: b.email, telefone: b.telefone, senha: b.senha,
      cpf_cnpj: await cifrar(doc, contextoDoc("cliente", empresa)), cpf_cnpj_hash: await indice(doc, "doc"), mascara: mascara("cpf_cnpj", doc),
      inscricao_estadual: b.inscricao_estadual, endereco: b.endereco, numero: b.numero, complemento: b.complemento, ponto_referencia: b.ponto_referencia,
    };
    const { data, error } = await admin.rpc("site_cadastrar_completo", { p_dados: dados });
    if (error) return resposta({ erro: error.message });
    if (foto && data?.cliente_id) {
      const ext = foto.tipo.split("/")[1].replace("jpeg", "jpg");
      const path = `${empresa}/${data.cliente_id}/logo-${Date.now()}.${ext}`;
      const up = await admin.storage.from("catalogo-clientes").upload(path, foto.bytes, { contentType: foto.tipo, cacheControl: "31536000" });
      if (!up.error) {
        const url = admin.storage.from("catalogo-clientes").getPublicUrl(path).data.publicUrl;
        await admin.from("clientes_empresas").update({ catalogo_logo_url: url }).eq("id", data.cliente_id);
      }
    }
    return resposta(data);
  } catch (e) {
    return resposta({ erro: (e as Error).message || "Não foi possível criar a conta." });
  }
});
