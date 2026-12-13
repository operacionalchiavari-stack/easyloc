/* Site: Entrar / Criar conta (13/12/2026). Mesma conta do catálogo (catalogo_acessos); o cadastro pelo site cria o
   cliente no nosso Cadastro de Clientes com a etiqueta "Origem: Site" e o perfil (decorador ou cliente final). */
import { rpc, SESSAO } from "./site.js?v=20261213-pesquisa";

const q = new URLSearchParams(location.search);
const volta = (() => { const v = q.get("volta") || "index.html"; return /^[\w.\-]+\.html([?#].*)?$/.test(v) && !v.startsWith("entrar.html") ? v : "index.html"; })();
const fE = document.getElementById("fEntrar"), fC = document.getElementById("fCriar"), aE = document.getElementById("abaEntrar"), aC = document.getElementById("abaCriar");
const aba = (criar) => { fE.hidden = criar; fC.hidden = !criar; aE.setAttribute("aria-selected", !criar); aC.setAttribute("aria-selected", criar); (criar ? fC : fE).querySelector("input:not([type=radio])").focus(); };
aE.onclick = () => aba(false); aC.onclick = () => aba(true);
document.addEventListener("click", (e) => { const a = e.target.closest("[data-ir]"); if (a) { e.preventDefault(); aba(a.dataset.ir === "criar"); } });
aba(q.get("criar") === "1");

const guardar = (token, nome) => { localStorage.setItem(SESSAO, JSON.stringify({ token, nome, expira: Date.now() + 11.5 * 3600e3 })); sessionStorage.setItem("catalogo_token", token); location.href = volta; };
const API = "https://awemuohtvwvrdzfxwrmd.supabase.co", CHAVE = "sb_publishable_tlm-v5vvX9jgChODJmDCtw_JqMxLtpZ";
const chamar = (nome, corpo) => fetch(API + "/rest/v1/rpc/" + nome, { method: "POST", headers: { apikey: CHAVE, "content-type": "application/json" }, body: JSON.stringify(corpo) })
  .then(async (r) => { const j = await r.json().catch(() => null); if (r.ok) return j; throw new Error(j?.message || "Não foi possível falar com o servidor."); });

async function enviar(form, fazer) {
  const msg = form.querySelector(".msg"), bt = form.querySelector("button[type=submit]");
  msg.textContent = ""; bt.disabled = true;
  try { await fazer(Object.fromEntries(new FormData(form))); } catch (e) { msg.textContent = e.message; } finally { bt.disabled = false; }
}
fE.addEventListener("submit", (e) => { e.preventDefault(); enviar(fE, async (d) => {
  if (!d.email || !d.senha) throw new Error("Informe o e-mail e a senha.");
  const s = await chamar("catalogo_login", { p_email: d.email, p_senha: d.senha });
  if (!s?.token) throw new Error("E-mail ou senha inválidos.");
  const quem = await chamar("site_quem", { p_token: s.token }).catch(() => null);
  guardar(s.token, quem?.nome || d.email);
}); });
fC.addEventListener("submit", (e) => { e.preventDefault(); enviar(fC, async (d) => {
  const s = await rpc("site_cadastrar", { p_perfil: d.perfil, p_nome: d.nome, p_email: d.email, p_telefone: d.telefone, p_senha: d.senha });
  guardar(s.token, s.nome);
}); });
