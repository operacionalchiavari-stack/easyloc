/* Site: Entrar / Criar conta (13/12/2026). Mesma conta do catálogo (catalogo_acessos); o cadastro pelo site cria o
   cliente no nosso Cadastro de Clientes com a etiqueta "Origem: Site" e o perfil (decorador ou cliente final). */
import { rpc, SESSAO, EMPRESA } from "./site.js?v=20261214-sem-inspire";
import { iniciarVitrineLogin } from "../Modulos/Comercial/Catalogo/catalogo-login-vitrine.mjs?v=20261213-site";

// Os móveis do acervo surgindo atrás do formulário, como no login do catálogo.
iniciarVitrineLogin({ rpc: (fn, args) => chamarVitrine(fn, args) }, { empresaId: EMPRESA });
function chamarVitrine(fn, args) {
  return fetch("https://awemuohtvwvrdzfxwrmd.supabase.co/rest/v1/rpc/" + fn, { method: "POST", headers: { apikey: "sb_publishable_tlm-v5vvX9jgChODJmDCtw_JqMxLtpZ", "content-type": "application/json" }, body: JSON.stringify(args || {}) })
    .then(async (r) => { const j = await r.json().catch(() => null); return r.ok ? { data: j, error: null } : { data: null, error: j || new Error("Falha") }; });
}

const q = new URLSearchParams(location.search);
const volta = (() => { const v = q.get("volta") || "index.html"; return /^[\w.\-]+\.html([?#].*)?$/.test(v) && !v.startsWith("entrar.html") ? v : "index.html"; })();
const fE = document.getElementById("fEntrar"), fC = document.getElementById("fCriar"), titulo = document.getElementById("tituloEntrar");
const aba = (criar) => { fE.hidden = criar; fC.hidden = !criar; titulo.textContent = criar ? "Criar conta" : "Bem vindo"; document.title = (criar ? "Criar conta" : "Entrar") + " · Chiavari Móveis para Eventos"; (criar ? fC : fE).querySelector("input:not([type=radio]):not([type=file])").focus(); };
document.addEventListener("click", (e) => { const a = e.target.closest("[data-ir]"); if (a) { e.preventDefault(); aba(a.dataset.ir === "criar"); } });
aba(q.get("criar") === "1");

// Criar conta: CPF ou CNPJ pelo tipo de cadastro, máscaras, endereço do Google e foto opcional.
const digitos = (v) => String(v || "").replace(/\D/g, "");
const pj = () => fC.tipo_pessoa.value === "PJ";
const mascaraDoc = (v) => { const d = digitos(v).slice(0, pj() ? 14 : 11); return pj()
  ? d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2")
  : d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2"); };
const mascaraFone = (v) => { const d = digitos(v).slice(0, 11); return d.length > 10 ? d.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3") : d.replace(/(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3").replace(/-$/, ""); };
function cpfValido(v) { if (!/^\d{11}$/.test(v) || /^(\d)\1+$/.test(v)) return false; for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += +v[i] * (n + 1 - i); if ((s * 10 % 11) % 10 !== +v[n]) return false; } return true; }
function cnpjValido(v) { if (!/^\d{14}$/.test(v) || /^(\d)\1+$/.test(v)) return false; const c = (n) => { const p = n === 12 ? [5,4,3,2,9,8,7,6,5,4,3,2] : [6,5,4,3,2,9,8,7,6,5,4,3,2]; let s = 0; for (let i = 0; i < n; i++) s += +v[i] * p[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; }; return c(12) === +v[12] && c(13) === +v[13]; }
function trocarTipo() {
  document.querySelector("[data-rotulo-doc]").textContent = pj() ? "CNPJ" : "CPF";
  document.querySelector("[data-rotulo-nome]").textContent = pj() ? "Razão social" : "Nome completo";
  fC.documento.placeholder = pj() ? "00.000.000/0000-00" : "000.000.000-00";
  document.querySelector("[data-so-pj]").hidden = !pj();
  fC.documento.value = mascaraDoc(fC.documento.value);
}
fC.querySelectorAll("input[name=tipo_pessoa]").forEach((r) => r.addEventListener("change", trocarTipo)); trocarTipo();
fC.documento.addEventListener("input", () => { fC.documento.value = mascaraDoc(fC.documento.value); });
fC.telefone.addEventListener("input", () => { fC.telefone.value = mascaraFone(fC.telefone.value); });

let endereco = null;
const endOk = document.getElementById("crEndOk");
window.BrindesEndereco?.ligar(document.getElementById("crEndereco"), {
  aoEscolher: (d) => { endereco = d; endOk.textContent = "✓ " + d.descricao; endOk.hidden = false; fC.complemento.focus(); },
  aoDigitar: () => { endereco = null; endOk.hidden = true; },
});

let foto = null;
const fotoImg = document.getElementById("crFotoImg"), fotoTirar = document.getElementById("crFotoTirar"), fotoIcone = fotoImg.innerHTML;
fC.foto_arquivo.addEventListener("change", async () => {
  const arq = fC.foto_arquivo.files[0]; if (!arq) return;
  const msg = fC.querySelector(".msg"); msg.textContent = "";
  if (!/^image\/(jpeg|png|webp)$/.test(arq.type)) { msg.textContent = "A foto precisa ser JPG, PNG ou WebP."; return; }
  try { foto = await reduzir(arq); fotoImg.innerHTML = `<img src="${foto}" alt="">`; fotoTirar.hidden = false; } catch { msg.textContent = "Não foi possível ler essa foto. Tente outra."; }
});
fotoTirar.addEventListener("click", () => { foto = null; fC.foto_arquivo.value = ""; fotoImg.innerHTML = fotoIcone; fotoTirar.hidden = true; });
function reduzir(arq) {
  return new Promise((ok, erro) => { const img = new Image(); img.onload = () => { const lado = 800, k = Math.min(1, lado / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src); ok(c.toDataURL("image/jpeg", .86)); }; img.onerror = erro; img.src = URL.createObjectURL(arq); });
}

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
  const campo = (nome) => fC.querySelector(`[name=${nome}]`) || document.getElementById("crEndereco");
  const falha = (texto, nome) => { campo(nome)?.focus(); throw new Error(texto); };
  const nome = String(d.nome || "").trim().replace(/\s+/g, " ");
  if (nome.split(" ").length < 2) falha(pj() ? "Informe a razão social completa." : "Escreva o seu nome completo.", "nome");
  const doc = digitos(d.documento);
  if (pj() ? !cnpjValido(doc) : !cpfValido(doc)) falha(pj() ? "CNPJ inválido. Confira os números." : "CPF inválido. Confira os números.", "documento");
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(String(d.email || "").trim())) falha("Informe um e-mail válido.", "email");
  if (digitos(d.telefone).length < 10) falha("Informe o telefone com DDD.", "telefone");
  if (!endereco) falha("Comece a digitar o endereço e escolha uma opção da lista.", "endereco");
  if (String(d.senha || "").length < 6) falha("A senha precisa ter pelo menos 6 caracteres.", "senha");
  if (d.senha !== d.senha2) falha("As duas senhas não são iguais.", "senha2");
  const r = await fetch(API + "/functions/v1/site-cadastro", { method: "POST", headers: { apikey: CHAVE, "content-type": "application/json" }, body: JSON.stringify({
    empresa_id: EMPRESA, perfil: d.perfil, tipo_pessoa: pj() ? "PJ" : "PF", nome, documento: doc, inscricao_estadual: d.inscricao_estadual,
    email: String(d.email).trim().toLowerCase(), telefone: digitos(d.telefone), endereco: endereco.descricao, numero: endereco.numero || "",
    complemento: d.complemento, senha: d.senha, foto }) });
  const s = await r.json().catch(() => null);
  if (!r.ok || !s?.token) throw new Error(s?.erro || "Não foi possível criar a conta agora. Tente de novo.");
  guardar(s.token, s.nome);
}); });
