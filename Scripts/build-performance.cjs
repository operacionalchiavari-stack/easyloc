const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '..'), out = path.join(root, 'dist');
const excluded = new Set(['.git', '.github', '.vercel', '.vscode', '.agents', '.claude', '.tmp', '.backups', '.codex-payroll', 'node_modules', 'dist', 'build', 'out', 'outputs', 'tests', 'Scripts', 'server', 'supabase', 'docs', 'android', 'api']);
const files = [];
function walk(dir, prefix = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!prefix && (excluded.has(entry.name) || entry.name.startsWith('.env') || entry.name.startsWith('tmp-'))) continue;
    if (entry.isSymbolicLink()) continue;
    const name = prefix + entry.name;
    if (entry.isDirectory()) walk(path.join(dir, entry.name), name + '/');
    else if (!/\.(md|log|sql|toml)$/.test(name) && !/^(package(-lock)?\.json|deno.lock|vercel.json|CLAUDE.md|\.vercelignore|\.gitignore)$/.test(name)) files.push(name);
  }
}
walk(root); files.sort();
const textExt = /\.(html|css|m?js|json|webmanifest|svg)$/;
const content = new Map(files.map(name => [name, textExt.test(name) ? fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n') : fs.readFileSync(path.join(root, name))]));
function resolveLocal(ref, file) {
  if (/^(?:[a-z]+:|\/\/|#)/i.test(ref)) return null;
  try { return decodeURIComponent(ref.startsWith('/') ? ref.slice(1).split(/[?#]/)[0] : path.posix.normalize(path.posix.join(path.posix.dirname(file), ref.split(/[?#]/)[0]))); } catch { return null; }
}
function flattenCSS(file, destination, seen = new Set(), imports = new Set()) {
  if (seen.has(file)) return ''; seen.add(file);
  let css = content.get(file) || ''; const nested = [];
  css = css.replace(/@import\s+url\(\s*["']([^"']+)["']\s*\)\s*;/g, (whole, ref) => {
    const resolved = resolveLocal(ref, file);
    if (resolved && content.has(resolved)) { const marker = '/*__CSS_IMPORT_' + nested.length + '__*/'; nested.push(flattenCSS(resolved, destination, seen, imports)); return marker; }
    imports.add(whole); return '';
  });
  css = css.replace(/url\(\s*(["']?)([^)"']+)\1\s*\)/g, (whole, quote, ref) => {
    const resolved = resolveLocal(ref.trim(), file);
    if (!resolved || !content.has(resolved)) return whole;
    return 'url("' + path.posix.relative(path.posix.dirname(destination), resolved) + '")';
  });
  return css.replace(/\/\*__CSS_IMPORT_(\d+)__\*\//g, (_, i) => nested[Number(i)]);
}
// One ordered stylesheet per page avoids repeated CSS import round trips.
for (const file of [...files].filter(name => name.endsWith('.html'))) {
  let html = content.get(file), links = [];
  html.replace(/<link\b[^>]*>/gi, tag => {
    if (!/rel=["']stylesheet["']/i.test(tag) || /\b(?:id|media|disabled|data-[\w-]+)=/i.test(tag)) return tag;
    const ref = tag.match(/href=["']([^"']+)["']/i)?.[1], resolved = ref && resolveLocal(ref, file);
    if (resolved && content.has(resolved) && resolved.endsWith('.css')) links.push({ tag, file: resolved });
    return tag;
  });
  if (links.length < 3) continue;
  const bundle = file.replace(/\.html$/, '.bundle.css'), imports = new Set(), seen = new Set();
  const body = links.map(link => flattenCSS(link.file, bundle, seen, imports)).join('\n');
  const ref = path.posix.basename(bundle);
  html = html.replace(links[0].tag, '<link rel="stylesheet" href="' + ref + '">');
  for (const link of links.slice(1)) html = html.replace(link.tag, '');
  content.set(file, html); content.set(bundle, [...imports].join('\n') + '\n' + body); files.push(bundle);
}
files.sort();
const hash = crypto.createHash('sha256');
const buildSource = fs.readFileSync(__filename, 'utf8').replace(/\r\n/g, '\n');
hash.update(buildSource);
for (const name of files) hash.update(name).update(content.get(name));
const release = hash.digest('hex').slice(0, 16);
const stableWorker = /(^|\/)(?:sw-[^/]*|[^/]*-sw)\.js$/;
const assetNames = new Set(files.filter(name => /\.(css|m?js|woff2?)$/.test(name) && !stableWorker.test(name)));
const literalURL = /(["'`(])([^"'`\s<>)]*?\.(?:m?js|css|woff2?))(\?[^"'`\s<>)]*)?(?=["'`)\s>])/g;
const dependencies = new Map(), sourceHashes = new Map();
for (const name of assetNames) {
  const value = content.get(name), refs = new Set();
  sourceHashes.set(name, crypto.createHash('sha256').update(value).digest('hex'));
  if (typeof value === 'string') value.replace(literalURL, (_whole, _delimiter, ref) => {
    let resolved = resolveLocal(ref, name);
    if (!assetNames.has(resolved) && assetNames.has(ref)) resolved = ref;
    if (assetNames.has(resolved)) refs.add(resolved);
    return _whole;
  });
  dependencies.set(name, refs);
}
const assets = new Map(), assetHashes = new Map();
for (const name of assetNames) {
  const reachable = new Set();
  function visit(ref) { if (reachable.has(ref)) return; reachable.add(ref); for (const dep of dependencies.get(ref) || []) visit(dep); }
  visit(name);
  const digest = crypto.createHash('sha256').update(buildSource);
  for (const ref of [...reachable].sort()) digest.update(ref).update(sourceHashes.get(ref));
  const version = digest.digest('hex').slice(0, 16);
  assetHashes.set(name, version); assets.set(name, name.replace(/(\.[^.]+)$/, '.' + version + '$1'));
}
function rewrite(source, file) {
  source = source.replaceAll('__ACERVO_RELEASE__', release);
  // Rewrite complete literal URLs only; dynamic strings keep their compatible original route.
  return source.replace(literalURL, (whole, delimiter, ref, query) => {
    if (/^(?:[a-z]+:|\/\/|#)/i.test(ref) || ref.includes('${')) return whole;
    let resolved;
    try { resolved = decodeURIComponent(path.posix.normalize(path.posix.join(path.posix.dirname(file), ref))); } catch { return whole; }
    if (ref.startsWith('/')) resolved = ref.slice(1);
    if (!assets.has(resolved) && assets.has(ref)) resolved = ref;
    if (!assets.has(resolved)) return whole;
    return delimiter + ref.replace(/(\.[^.\/]+)$/, '.' + assetHashes.get(resolved) + '$1');
  });
}
// Only the verified build output may be replaced; never touch source or working data.
if (path.dirname(out) !== root || path.basename(out) !== 'dist' || fs.existsSync(out) && fs.lstatSync(out).isSymbolicLink()) throw Error('Diretório de saída inválido');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const file of files) {
  let data = content.get(file);
  if (typeof data === 'string' && /\.(html|css|m?js|json|webmanifest)$/.test(file)) {
    data = rewrite(data, file);
    if (file.endsWith('.html') && /<head(?:\s[^>]*)?>/i.test(data) && !/src=["'][^"']*core\/performance\./.test(data)) {
      const relative = path.posix.relative(path.posix.dirname(file), assets.get('js/core/performance.js'));
      data = data.replace(/(<head(?:\s[^>]*)?>)/i, '$1\n<script src="' + relative + '"></script>');
    }
    if (file.endsWith('.html') && /<head(?:\s[^>]*)?>/i.test(data) && !/src=["'][^"']*core\/imagens\./.test(data)) {
      const relative = path.posix.relative(path.posix.dirname(file), assets.get('js/core/imagens.js'));
      data = data.replace(/(<head(?:\s[^>]*)?>)/i, '$1\n<script src="' + relative + '"></script>');
    }
  }
  const target = path.join(out, file); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, data);
  if (assets.has(file)) fs.writeFileSync(path.join(out, assets.get(file)), data);
}
fs.writeFileSync(path.join(out, 'release.json'), JSON.stringify({ release, assets: assets.size }));
console.log(`Publicação ${release}: ${files.length} arquivos, ${assets.size} recursos versionados.`);
module.exports = { release, assets, rewrite };
