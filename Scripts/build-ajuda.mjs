// Gera Modulos/Geral/Ajuda/ajuda-manual.js (Central de Ajuda) a partir de docs/ajuda/NN-<id>.md.
// Cada arquivo começa com:  ---\ngrupo: Comercial\nrotulo: Pedido\n---  e depois a apostila em Markdown.
// Imagens: ![](img/<pasta>/<arquivo>.jpg)  (ficam em Modulos/Geral/Ajuda/img, geradas por Scripts/ajuda-prints/*.cjs).
// Rodar depois de mudar qualquer apostila:  node Scripts/build-ajuda.mjs
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "docs", "ajuda");
const pagina = join(root, "Modulos", "Geral", "Ajuda");
const arquivos = readdirSync(dir).filter((f) => /^\d{2}[a-z]?-.*\.md$/.test(f)).sort();
const faltando = [];
const modulos = arquivos.map((f) => {
  const txt = readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n");
  const m = /^---\n([\s\S]*?)\n---\n/.exec(txt);
  const meta = {};
  (m ? m[1] : "").split("\n").forEach((l) => { const i = l.indexOf(":"); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
  const md = (m ? txt.slice(m[0].length) : txt).trim();
  for (const [, src] of md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) if (!existsSync(join(pagina, src))) faltando.push(`${f}: ${src}`);
  return { id: f.replace(/^\d{2}[a-z]?-|\.md$/g, ""), group: meta.grupo || "Outros", label: meta.rotulo || f, tela: meta.tela || "", md };
});
writeFileSync(join(pagina, "ajuda-manual.js"), `// GERADO por Scripts/build-ajuda.mjs a partir de docs/ajuda/*.md — não editar à mão.\nwindow.ACERVO_AJUDA = ${JSON.stringify(modulos)};\n`);
console.log(`Central de Ajuda: ${modulos.length} apostilas.`);
if (faltando.length) { console.log(`Imagens que não existem (${faltando.length}):\n  ` + faltando.join("\n  ")); process.exitCode = 1; }
