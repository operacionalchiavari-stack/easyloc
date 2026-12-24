// Ferramentas da conferência geral (dez/2026): entrar como qualquer pessoa da empresa de demonstração por link
// mágico (chave de serviço; nenhuma senha é trocada) e abrir as telas do computador num navegador logado.
const C = require("../../Scripts/demo-acervo/comum.cjs");
const { abrirNavegador } = require("../../Scripts/demo-acervo/navegador.cjs");
async function sessaoMagica(email) {
  const { data, error } = await C.admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw Error("link: " + error.message);
  const cli = C.anon();
  const r = await cli.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: "magiclink" });
  if (r.error) throw Error("entrar: " + r.error.message);
  return { client: cli, sessao: r.data.session, user: r.data.user };
}
// navegador logado + registro de erros de tela e consultas que falharam (4xx/5xx no Supabase)
async function navegadorDe(email, nome, opts = {}) {
  const { sessao, client } = await sessaoMagica(email);
  const n = await abrirNavegador(sessao, nome || email, opts);
  n.falhas = [];
  n.ctx.on("response", (r) => {
    const u = r.url();
    if (r.status() >= 400 && /supabase\.co/.test(u)) n.falhas.push(r.status() + " " + u.replace(/^https:\/\/[^/]+/, "").slice(0, 160));
  });
  n.client = client;
  return n;
}
module.exports = { C, sessaoMagica, navegadorDe };
