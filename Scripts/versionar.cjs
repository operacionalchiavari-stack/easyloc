// Sobe o "?v=" dos arquivos alterados em todas as telas que os carregam (HTML, JS, MJS, CSS), para o navegador não usar
// a cópia antiga. Uso: node Scripts/versionar.cjs <versao> <arquivo1> [arquivo2 ...]   (caminhos a partir da raiz)
// Só troca referências ao MESMO arquivo: confere a pasta de cada referência (relativa ao arquivo que a contém).
const fs = require("fs"), path = require("path");
const raiz = path.resolve(__dirname, "..");
const [versao, ...arquivos] = process.argv.slice(2);
if (!versao || !arquivos.length) { console.error("uso: node Scripts/versionar.cjs <versao> <arquivos...>"); process.exit(1); }
const alvos = new Set(arquivos.map((a) => path.resolve(raiz, a).toLowerCase()));
const ignorar = new Set(["node_modules", ".git", "outputs", ".tmp", "tests", "supabase", "android", "docs", "Scripts"]);
const todos = [];
(function andar(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (ignorar.has(e.name)) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) andar(p); else if (/\.(html|js|mjs|css)$/.test(e.name)) todos.push(p);
  }
})(raiz);
let total = 0;
const re = /(["'(`])([^"'()`\s]*?([\w.-]+\.(?:js|mjs|css)))\?v=[\w.-]+/g;
for (const arq of todos) {
  const txt = fs.readFileSync(arq, "utf8");
  let n = 0;
  const novo = txt.replace(re, (m, aspas, ref, base) => {
    if (/^https?:/.test(ref)) return m;
    const destino = path.resolve(path.dirname(arq), ref.startsWith("/") ? path.join(raiz, ref) : ref).toLowerCase();
    // referência absoluta à raiz (módulos antigos carregados pelo dashboard usam caminho a partir da raiz)
    const daRaiz = path.resolve(raiz, ref.replace(/^\.?\//, "")).toLowerCase();
    if (!alvos.has(destino) && !alvos.has(daRaiz)) return m;
    n++; return aspas + ref + "?v=" + versao;
  });
  if (n) { fs.writeFileSync(arq, novo); total += n; console.log(path.relative(raiz, arq) + ": " + n); }
}
console.log("referências trocadas: " + total);
