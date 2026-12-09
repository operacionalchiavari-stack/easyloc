const { test } = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
test('publicacao gera recursos versionados e CSS consolidado sem publicar banco, testes ou segredos', () => {
  const { assets, release, rewrite } = require('../Scripts/build-performance.cjs');
  assert.match(release, /^[a-f0-9]{16}$/);
  for (const file of assets.values()) assert.ok(fs.existsSync(path.join('dist', file)), file);
  const html = fs.readFileSync('dist/dashboard.html', 'utf8');
  assert.match(html, /dashboard\.bundle\.[a-f0-9]{16}\.css/);
  assert.match(html, /performance\.[a-f0-9]{16}\.js/);
  assert.doesNotMatch(html, /core\/preload\.js|sortablejs/);
  for (const name of ['.env', 'node_modules', 'server', 'supabase', 'tests', 'Scripts', '.tmp', 'docs', 'api']) assert.equal(fs.existsSync(path.join('dist', name)), false, name);
  assert.ok(rewrite('import("./context.js?v=antiga")', 'js/core/test.js').includes(path.basename(assets.get('js/core/context.js'))));
  const css = fs.readFileSync('dist/dashboard.bundle.css', 'utf8');
  assert.doesNotMatch(css, /@import\s+url\(["']\.\//);
  assert.ok(fs.readFileSync('dist/sw-cache.js', 'utf8').includes(release));
});
