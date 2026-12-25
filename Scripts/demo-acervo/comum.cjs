// Abastecimento da empresa de demonstração "Acervo Demonstração" (18/12/2026).
// Mesmas ideias do roteiro da demonstração para a diretoria (Scripts/demo-diretoria), apontando para a empresa demo.
// Tudo é feito por usuários de teste logados, pelas mesmas funções que as telas usam.
// Para apagar e recomeçar: node Scripts/demo-acervo/0-limpar.cjs --aplicar
require("dotenv").config({ quiet: true });
const base = require("../demo-diretoria/comum.cjs");
const fs = require("fs"), path = require("path");

const EMPRESA = "1844507d-b5d7-4693-bfef-f27df2a3c0f4";
const CHIAVARI = "bb1260f0-99cd-4d17-ab9b-23c299b4c50b";
const LOTE = "DEMO-ACERVO-20261218";
const arqEstado = path.join(base.raiz, ".tmp", "demo-acervo.json");
const dormir = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function lerEstado() { if (!fs.existsSync(arqEstado)) return {}; for (let i = 0; ; i++) { try { return JSON.parse(fs.readFileSync(arqEstado, "utf8")); } catch (e) { if (i > 20) throw e; dormir(50); } } }
// gravação com trava e troca de arquivo: vários roteiros podem rodar ao mesmo tempo
function gravarEstado(e) {
  fs.mkdirSync(path.dirname(arqEstado), { recursive: true });
  const trava = arqEstado + ".trava";
  for (let i = 0; ; i++) { try { fs.mkdirSync(trava); break; } catch { if (i > 200) { try { fs.rmdirSync(trava); } catch {} i = 0; } dormir(25); } }
  try {
    const atual = lerEstado();
    for (const [k, v] of Object.entries(e)) atual[k] = v && typeof v === "object" && !Array.isArray(v) && atual[k] && typeof atual[k] === "object" ? { ...atual[k], ...v } : v;
    const tmp = arqEstado + "." + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(atual, null, 1));
    for (let i = 0; ; i++) { try { fs.renameSync(tmp, arqEstado); break; } catch (er) { if (i > 40) throw er; dormir(50); } }
  } finally { try { fs.rmdirSync(trava); } catch {} }
}
// data relativa a hoje, ou data fixa somando dias
const dia = (n, de) => { const d = de ? new Date(de + "T12:00:00") : new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }); };
const sql = (texto, tentativa = 1) => {   // nova tentativa quando a ferramenta do banco falha sem ser erro de SQL
  try { return sql1(texto); } catch (e) { if (tentativa < 4 && !/^SQL: (?!.*(login role|timeout|connection|ECONN|unexpected EOF|failed to connect))/i.test(e.message)) { require("child_process").execSync(process.platform === "win32" ? "ping -n 6 127.0.0.1 >nul" : "sleep 5"); return sql(texto, tentativa + 1); } throw e; }
};
const sql1 = (texto) => {   // roda SQL como dono do banco (npx supabase db query) e devolve as linhas
  const { execFileSync } = require("child_process");
  const os = require("os");
  const f = path.join(os.tmpdir(), "demo-acervo-" + process.pid + "-" + Date.now() + ".sql");
  fs.writeFileSync(f, texto);
  try {
    const out = execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["supabase", "db", "query", "--linked", "-f", f, "-o", "json"], { cwd: base.raiz, encoding: "utf8", maxBuffer: 1 << 28, shell: true, stdio: ["ignore", "pipe", "pipe"] });
    const i = out.indexOf("{");
    return i >= 0 ? JSON.parse(out.slice(i)).rows : [];
  } catch (e) { const m = String(e.stderr || e.message).match(/ERROR:\s*(.+?)(?:\\n|"\})/); throw Error("SQL: " + (m ? m[1] : String(e.stderr || e.message).slice(0, 400))); } finally { fs.unlinkSync(f); }
};
module.exports = { ...base, EMPRESA, CHIAVARI, LOTE, lerEstado, gravarEstado, dia, sql };
// cofre (mesmo formato de supabase/functions/_shared/cofre.ts); chave lida do arquivo guardado fora do OneDrive
const _cr = require("crypto");
function _chave() { const t = fs.readFileSync(path.join(require("os").homedir(), "acervo-cofre-chave.txt"), "utf8"); return Buffer.from(t.match(/[A-Za-z0-9+/]{43}=/)[0], "base64"); }
function cifrar(valor, contexto) { const iv = _cr.randomBytes(12); const c = _cr.createCipheriv("aes-256-gcm", _chave(), iv); c.setAAD(Buffer.from(contexto));
  const enc = Buffer.concat([c.update(String(valor), "utf8"), c.final(), c.getAuthTag()]); return "cofre:v1:" + iv.toString("base64") + ":" + enc.toString("base64"); }
function indice(valor, tipo) { return _cr.createHmac("sha256", _chave()).update(`indice:${tipo}:${valor}`).digest("hex"); }
function mascara(campo, valor) { const t = String(valor ?? "").trim(); if (!t) return ""; const d = t.replace(/\D/g, "");
  if (campo === "cpf" || (campo === "cpf_cnpj" && d.length === 11)) return `•••.•••.•••-${d.slice(-2)}`;
  if (campo === "cpf_cnpj" && d.length === 14) return `••.•••.•••/••••-${d.slice(-2)}`;
  if (campo === "pix" && t.includes("@")) return `${t[0]}•••@${t.split("@")[1]}`; return `••••${(d || t).slice(-2)}`; }
Object.assign(module.exports, { cifrar, indice, mascara });
