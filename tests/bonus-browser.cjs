const { chromium } = require("playwright"),
  express = require("express"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const clone = (x) => structuredClone(x);
const cfg = {
  comissoes: {
    estofados: 1,
    pintura: 1,
    supervisao: 10,
    os: { Costura: 10, Solda: 8 },
  },
  metasRH: {
    atraso: 0,
    semUniforme: 0,
    semEpi: 0,
    usoCelular: 0,
    falta: 0,
    advertencia: 0,
    ausenciaJornada: 0,
  },
  almoxarifado: {
    metaContagem: 100,
    metaAssertividade: 95,
    percentualBonus: 5,
  },
  setores: ["Costura", "Solda"],
};
const calc = {
  totalGeral: 220,
  totalPagoFuncionarios: 200,
  eventosEstofados: 0,
  osEstofados: 400,
  eventosEstrutura: 0,
  osEstrutura: 0,
  nomeSupervisor: "Clara Souza · Demo",
  supervisorId: "sup",
  salarioSupervisor: 5000,
  tetoSupervisor: 1500,
  valorCalculadoSupervisor: 20,
  valorPagoSupervisor: 20,
  percentualSupervisor: 10,
  funcionariosEstofados: [
    {
      chave: "RH:ana",
      nome: "Ana Martins · Demo",
      setor: "Costura",
      salarioBruto: 2400,
      tetoBonus: 600,
      valorCalculadoFechado: 200,
      valorPagoFechado: 200,
      aptoBonus: true,
    },
    {
      chave: "RH:bia",
      nome: "Beatriz Lima · Demo",
      setor: "Costura",
      salarioBruto: 2200,
      tetoBonus: 550,
      valorCalculadoFechado: 200,
      valorPagoFechado: 0,
      aptoBonus: false,
      motivoBonus: "RH: atraso acima da meta",
    },
  ],
  funcionariosEstrutura: [],
};
const params = {
  percentual: { triagem: 0.3, carregamento: 0.3, montagem: 0.5 },
  scorePadrao: { triagem: 50, carregamento: 50, montagem: 50 },
  descontoPercentual: 5,
  tetoDescontoItem: 0,
  tetoSalario: 25,
  metasCarregamento: [{ nome: "Itens esquecidos", meta: 3 }],
  indicativos: {
    internos: [{ nome: "Itens danificados", meta: 5 }],
    externos: [{ nome: "Itens danificados", meta: 5 }],
  },
};
let closed = false,
  paid = null,
  prizes = [],
  readonly = false,
  error = false;
const calls = [];
function result(fn, args) {
  calls.push({ fn, args });
  if (error) throw Error("Falha controlada de conexão");
  const mes = args[0];
  switch (fn) {
    case "centralBonusContexto":
      return { podeEditar: !readonly, mesAtual: "2026-12", config: clone(cfg) };
    case "centralBonusPrevia":
      return {
        calculo: clone(calc),
        setores: [
          {
            setor: "Costura",
            producao: 6,
            metaProducao: 5,
            qualidade: 100,
            metaQualidade: 90,
            prazo: 100,
            metaPrazo: 90,
            tempo: 2,
            metaTempo: 0,
            gasto: 20,
            status: true,
          },
        ],
        ordens: [
          {
            os: "1",
            data: "06/12/2026",
            item: "Sofá · Demo",
            setor: "Costura",
            qtd: 4,
            reposicao: 4000,
            comissao: 10,
            total: 400,
          },
        ],
        eventos: [
          {
            pedidoId: "p1", numero: "12", data: "05/12/2026", cliente: "Kelly Demo", local: "Villa Demo",
            valorLocacao: 10000, score: 60, comissao: 2, valorComissao: 120, scorePintura: 40, comissaoPintura: 1, valorComissaoPintura: 40,
            matriz: {
              pesos: { 1: { sim: 18, nao: 6 }, 2: { sim: 14, nao: 5 }, 3: { sim: 14, nao: 5 }, 4: { sim: 24, nao: 8 }, 5: { sim: 7, nao: 2 }, 11: { sim: 18, nao: 6 } },
              respostas: { 1: { v: true, d: "2 sofás com forração" }, 2: { v: false, d: "" }, 3: { v: false, d: "" }, 4: { v: false, d: "" }, 5: { v: false, d: "" }, 11: { v: true, d: "pintura nas cadeiras" } },
              setores: { personalizacao: { status: "completo", score: 60 }, pintura: { status: "completo", score: 40 }, montagem: { status: "completo", score: 30 }, triagem: { status: "completo", score: 50 }, carregamento: { status: "pendente", score: null } },
            },
          },
        ],
        perguntas: [{ id: 1, titulo: "Sofás exigem personalização de estofamento?" }, { id: 2, titulo: "Cadeiras ou puffs exigem personalização?" }, { id: 3, titulo: "Bares exigem forração?" }, { id: 4, titulo: "Quantidade ultrapassa o limite?" }, { id: 5, titulo: "Cliente possui reclamação?" }, { id: 11, titulo: "Cadeiras exigem pintura?" }],
        setoresCx: [{ id: "personalizacao", perguntas: [1, 2, 3, 4] }, { id: "pintura", perguntas: [11] }],
        gerais: [5],
      };
    case "fechamentoCentralObter":
      return {
        fechado: closed || mes === "2026-10",
        ...(closed || mes === "2026-10" ? clone(calc) : {}),
        idFechamento: "FC-DEMO",
        dataFechamento: "16/12/2026",
      };
    case "pagamentosBonusCentralObter":
      return {
        meses: [
          {
            mes: "2026-10",
            idFechamento: "FC-DEMO",
            dataFechamento: "31/10/2026",
          },
          ...(closed
            ? [
                {
                  mes: "2026-12",
                  idFechamento: "FC-DEZ",
                  dataFechamento: "16/12/2026",
                },
              ]
            : []),
        ],
        pessoas: [
          {
            nome: "Ana Martins · Demo",
            setor: "Costura",
            chave: "RH:ana",
            valores: {
              "2026-10": { devido: 200, pago: 150, atualizadoEm: "31/10/2026" },
              ...(closed
                ? {
                    "2026-12": {
                      devido: 200,
                      pago: paid,
                      atualizadoEm: paid === null ? "" : "16/12/2026",
                    },
                  }
                : {}),
            },
          },
        ],
      };
    case "premiacoesObter":
      return {
        meses: [
          {
            mes: "2026-10",
            fechado: true,
            pessoas: [
              {
                nome: "Ana Martins · Demo",
                chave: "RH:ana",
                setor: "Costura",
                bonus: 200,
                saldoAnterior: 0,
                disponivel: 200,
                usado: prizes.reduce((t, x) => t + x.valor, 0),
                saldo: 200 - prizes.reduce((t, x) => t + x.valor, 0),
                itens: clone(prizes),
              },
            ],
          },
        ],
      };
    case "getMetasConfiguradas":
      return [
        { setor: "Costura", producao: 5, tempo: 0, qualidade: 90, prazo: 90 },
        { setor: "Solda", producao: 2, tempo: 0, qualidade: 90, prazo: 0 },
      ];
    case "operacaoCalcularMes":
      return {
        avisos: [],
        equipes: ["Triagem", "Carregamento", "Montagem"].map((nome) => ({
          nome,
          metaOk: true,
          bolo: 0,
          desconto: 0,
          totalPago: 0,
          naoPago: 0,
          membros: [],
          indicadores: [],
        })),
      };
    case "getMetasAlmoxarifadoCentral":
      return {
        atual: { metaContagem: 0, assertividade: 0 },
        divergencias: [],
        bonusAlmoxarifado: {
          mensagem: "Sem teto de gastos no mês.",
          percentualBonus: 5,
        },
      };
    case "operacaoObterParametros":
      return clone(params);
    case "centralConfigSalvar":
      Object.assign(cfg, args[0]);
      return { ok: true };
    case "salvarMetasEmLote":
      return { ok: true };
    case "operacaoSalvarParametros":
      Object.assign(params, args[0]);
      return { ok: true };
    case "fechamentoCentralSalvar":
      closed = true;
      return { fechado: true, ...calc };
    case "pagamentosBonusCentralSalvar":
      paid = args[0][0].valorPago;
      return { ok: true };
    case "premiacoesSalvarItem": {
      const p = args[0];
      const i = prizes.findIndex((x) => x.id === p.id);
      if (i >= 0) prizes[i] = p;
      else prizes.push({ ...p, id: "PR-1" });
      return { ok: true };
    }
    case "premiacoesExcluirItem":
      prizes = prizes.filter((x) => x.id !== args[0]);
      return { ok: true };
    default:
      throw Error("Função inesperada: " + fn);
  }
}
(async () => {
  const app = express();
  app.use(express.json());
  app.post("/test/bonus", (req, res) => {
    try {
      res.json({ resultado: result(req.body.fn, req.body.args) });
    } catch (e) {
      res.json({ error: e.message });
    }
  });
  app.use(express.static(process.cwd()));
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  let browser;
  try {
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const p = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
      }),
      errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("https://**/*", (r) =>
      r.fulfill({
        body: "",
        contentType: r.request().url().includes("css")
          ? "text/css"
          : "application/javascript",
      }),
    );
    for (const path of ["limpezaDados.js", "supabase.js", "context.js"])
      await p.route("**/js/core/" + path + "*", (r) =>
        r.fulfill({
          body:
            path === "context.js"
              ? "window.aguardarContexto=async()=>({empresa_id:'demo'});"
              : path === "supabase.js"
                ? `(function(){const PED={id:'p1',numero_pedido:'12',cliente_nome:'Kelly Demo',status_comercial:'aprovado',tipo_evento:'Casamento',local_nome:'Villa Demo',data_entrega:'2026-12-04',data_evento:'2026-12-05',data_coleta:'2026-12-06',valor_total:10500,observacoes:{valores:{locacao:10000,frete:200,montagem:300,total:10500},itens_comerciais:[{item_id:'i1',valor_locacao:500,valor_reposicao:3000}],parcelas_financeiras:[{numero:'1',tipo:'Pagamento',vencimento:'2026-12-01',valor:10500,componente:'pedido'}],projeto_comercial:{dados:{ambientes:[{id:'a1',nome:'Lounge',itens:[{item_id:'i1',quantidade:20,personalizacao_id:'pe1'}],renders:[]}]}}}};
                  const T={separacoes_pedidos:PED,separacoes_itens:[],itens:[{id:'i1',produto:'Inn',produto_base:'Sofá',descricao_total:'Sofá Inn Off White',foto_url:'',largura:2,altura:0.8,profundidade:0.9,valor_locacao:480,valor_reposicao:3000}],personalizacoes:[{id:'pe1',tipo:'Forração',vinculo_id:'i1'}],empresas:{nome:'Demo'},clientes_empresas:null,locais_empresas:null};
                  function q(t){const r=T[t];const um=Array.isArray(r)?r[0]:r;const o={select:()=>o,eq:()=>o,limit:()=>o,order:()=>o,in:()=>o,maybeSingle:()=>Promise.resolve({data:um}),single:()=>Promise.resolve({data:um}),then:(a,b)=>Promise.resolve({data:Array.isArray(r)?r:[r]}).then(a,b)};return o}
                  window.supabaseClient={from:q,rpc:async(fn)=>fn==='metas_contexto'?{data:window.__metasBonusFixture}:fn==='acervo_ordens'?{data:[{numero:1,item:'Sofá · Demo',foto_url:'',foto_dano:'https://x/dano1.jpg',fotos_dano:['https://x/dano1.jpg','https://x/dano2.jpg'],quantidade:4,fluxo:['Costura'],setor:'Costura',onde:'Retorno',pedido:'12',motivo:'Tecido rasgado no braço',data:'2026-12-03T10:00:00Z',data_conclusao:'2026-12-06',solicitante:'Ana Martins',historico:[{acao:'criada',em:'2026-12-03T10:00:00Z',setor:'Costura',motivo:'Tecido rasgado no braço'},{acao:'concluida',em:'2026-12-06T15:00:00Z',setor:'Costura',motivo:'Trocado o tecido do braço e costurado'}]}]}:{data:null},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:''}})})}};})();`
                : "",
          contentType: "application/javascript",
        }),
      );
    await p.route("**/central-dados.js*", (r) =>
      r.fulfill({
        body: "window.CentralDados={chamar:async(fn,args)=>{const r=await fetch('/test/bonus',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fn,args})});const d=await r.json();if(d.error)throw Error(d.error);return d.resultado}}",
        contentType: "application/javascript",
      }),
    );
    await p.addInitScript(() => (window.__moduleThemeReady = true));
    await p.addInitScript(() => {
      const base = { status: 'ativa', inicio: '2026-12-01', fim: '2026-12-31', indicador: 'pecas', peso: 1, regra: 'minimo', alvo: 10 };
      window.__metasBonusFixture = {
        hoje: '2026-12-18', atualizado_em: '2026-12-18T12:00:00Z', pode_editar: false, pessoas: [{id:'jose',nome:'José Sem Bônus · Demo',setor:'Comercial',ativo:true}], setores: ['Costura'],
        indicadores: [{ chave: 'pecas', nome: 'Peças concluídas', area: 'Manutenção', unidade: 'quantidade' }],
        metas: [
          { ...base, id: 'ana-meta', nome: 'Peças de Ana', escopo: 'pessoa', pessoa_id: 'ana', resultado: { valor: 10, atingimento: 100, atingida: true } },
          { ...base, id: 'bia-meta', nome: 'Peças de Bia', escopo: 'pessoa', pessoa_id: 'bia', fim: '2026-12-15', resultado: { valor: 5, atingimento: 50, atingida: false } },
          { ...base, id: 'costura-meta', nome: 'Peças da Costura', escopo: 'setor', setor: 'Costura', resultado: { valor: 10, atingimento: 100, atingida: true } },
        ],
      };
    });
    const wait = async () => {
      await p.locator('#bonusApp[aria-busy="false"]').waitFor();
      assert.equal(await p.locator("#bonusAviso").isVisible(), false);
    };
    const open = async () => {
      await p.goto(
        "http://localhost:" +
          server.address().port +
          "/Modulos/Chiavari/CentralMetas/bonus.html",
      );
      await wait();
    };
    const tab = async (t) => p.locator(`[data-btab="${t}"]`).click();
    await open();
    assert.equal(await p.locator("h1").innerText(), "Central de Metas");
    assert.equal(await p.locator("#bonusApp").isVisible(), true);
    assert.equal(await p.locator("#cmConteudo").isVisible(), false);
    assert.equal(await p.locator(".cm-footer").first().isVisible(), false, "sem o rodapé");
    await tab("distribuicao");
    await p.getByRole('columnheader', { name: 'Salário bruto', exact: true }).waitFor();
    await p.getByRole('columnheader', { name: 'Metas', exact: true }).waitFor();
    const ana = p.locator('tr').filter({ hasText: 'Ana Martins · Demo' });
    assert.match(await ana.innerText(), /2\.400,00/);
    assert.match(await ana.locator('.bn-metas-pessoa').innerText(), /Bateu/);
    assert.match(await ana.locator('.bn-metas-pessoa').innerText(), /2 de 2 atingidas/);
    assert.match(await p.locator('tr').filter({ hasText: 'Beatriz Lima · Demo' }).locator('.bn-metas-pessoa').innerText(), /Não bateu/);
    assert.match(await p.locator('tr').filter({ hasText: 'Clara Souza · Demo' }).innerText(), /5\.000,00/);
    assert.equal(await p.locator('[data-btab="fechamentos"]').count(), 0, 'fechamentos na mesma aba da distribuição');
    assert.equal(await p.getByRole('heading', { name: 'Distribuição e fechamento', exact: true }).count(), 0);
    await p.getByRole('columnheader', { name: 'Pagamento', exact: true }).waitFor();
    assert.equal(await p.getByRole("button", { name: "Ver cálculo" }).count(), 0);
    assert.equal(await ana.locator('.bn-pagamento-pessoa').innerText(), 'Em apuração');
    fs.mkdirSync("outputs", { recursive: true });
    await p.screenshot({ path: "outputs/bonus-distribuicao.png", fullPage: true });
    await tab("apuracao");
    await p.locator("tr[data-ev]").first().click();
    await p.locator(".bn-pdoc-folha .cpj-order-preview, .bn-pdoc-folha table").first().waitFor();
    const doc = await p.locator(".bn-pdoc-folha").innerText();
    assert.match(doc, /Sofá Inn/);
    assert.match(doc, /Personalização: Forração/);
    assert.match(doc, /500,00/);
    await p.locator(".bn-pdoc-btn").click();
    await p.locator("dialog.cpj-order-preview[open], dialog[open] .cpj-modal-body").first().waitFor();
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".bn-ev-det").count(), 0);
    await p.locator('[data-apu-aba="os"]').click();
    await p.locator(".bn-osd-linha li").nth(1).waitFor();
    const osd = await p.locator(".bn-osd").innerText();
    assert.match(osd, /Tecido rasgado no braço/);
    assert.match(osd, /Serviço concluído[\s\S]*Trocado o tecido do braço/);
    assert.equal(await p.locator(".bn-osd-foto").count(), 2);
    for (const w of [1280, 1440, 1920]) {
      await p.setViewportSize({ width: w, height: 1000 });
      const sobra = await p.locator(".bn-tab-os").evaluate((t) => t.parentElement.scrollWidth - t.parentElement.clientWidth);
      assert.ok(sobra <= 1, "O.S. sem barra horizontal em " + w + "px (sobra " + sobra + ")");
    }
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.screenshot({ path: "outputs/bonus-os.png" });
    await p.locator('[data-apu-aba="pedidos"]').click();
    await p.locator(".bn-pdoc-folha").waitFor();
    await p.screenshot({ path: "outputs/bonus-desktop.png", fullPage: true });
    assert.equal(await p.locator("[data-barea]").count(), 0, "sem as áreas Operação e Almoxarifado");
    assert.equal(await p.getByText("Critérios por setor").count(), 0, "sem os critérios antigos");
    assert.equal(await p.locator('[data-btab="regras"]').count(), 0, 'regras ficam em Parâmetros');
    assert.ok(!calls.some((c) => /salvarMetasEmLote|operacao|getMetas/.test(c.fn)), "não chama as metas antigas");
    await tab("apuracao");
    assert.equal(await p.getByRole("heading", { name: "Quanto vai para cada setor" }).count(), 0, "setores fora da Apuração");
    assert.equal(await p.getByRole("button", { name: "Revisar fechamento" }).count(), 0, "por pessoa fora da Apuração");
    await tab("distribuicao");
    await p.getByRole("heading", { name: "Quanto vai para cada setor" }).waitFor();
    await p.getByRole("button", { name: "Revisar fechamento" }).click();
    assert.equal(await p.locator("#bonusFechar").isDisabled(), true);
    await p.locator("#bonusConfirmarFechamento").check();
    await p.locator("#bonusFechar").click();
    await wait();
    assert.equal(closed, true);
    assert.equal(await ana.locator('.bn-pagamento-pessoa').innerText(), 'Não pago');
    paid = 200;
    await p.locator('#bonusAtualizar').click();
    await wait();
    assert.equal(await ana.locator('.bn-pagamento-pessoa').innerText(), 'Pago');
    assert.equal(await p.locator('[data-btab="pagamentos"]').count(), 0, 'aba Pagamentos removida');
    assert.equal(await p.locator("#bonusExportar").isVisible(), false, 'Exportar CSV removido');
    await tab("distribuicao");
    await p.locator('[data-open-month="2026-10"]').click();
    await wait();
    assert.equal(await p.locator("#bonusMes").inputValue(), "2026-10");
    assert.equal(await ana.locator('.bn-pagamento-pessoa').innerText(), 'Parcial');
    assert.equal(await p.locator('[data-btab="distribuicao"]').getAttribute('aria-current'), 'page', 'consulta histórica permanece na distribuição');
    await tab("premios");
    assert.equal(await p.locator('[data-premio-pessoa]').count(), 4);
    await p.locator('[data-premio-pessoa="RH:jose"]').click();
    assert.equal(await p.locator('[data-new-prize]').isDisabled(), true);
    await p.locator('[data-premio-pessoa]').filter({hasText:'Ana Martins'}).click();
    await p.locator('#bonusBuscaPremio').fill('jose');
    assert.equal(await p.locator('[data-premio-pessoa]:visible').count(), 1);
    await p.locator('#bonusBuscaPremio').fill('');
    await p.locator("[data-new-prize]").click();
    await p.locator('[name="descricao"]').fill("Vale-livros · Demo");
    await p.locator('[name="valor"]').fill("40");
    await p.locator("#bonusSalvarCompra").click();
    await wait();
    assert.equal(prizes[0].valor, 40);
    assert.equal(await p.locator('.bn-presente-imagem svg').count(), 1);
    assert.match(await p.locator('.bn-premios-extrato').innerText(), /Vale-livros/);
    await p.locator('[data-premio-imagem]').click();
    await p.locator('.bn-presente-ampliado svg').waitFor();
    await p.locator('#bonusDialog [data-close]').click();
    await p.locator("[data-edit-prize]").click();
    await p.locator('[name="valor"]').fill("50");
    await p.locator("#bonusSalvarCompra").click();
    await wait();
    assert.equal(prizes[0].valor, 50);
    prizes.push({ ...prizes[0], id: 'PR-2', descricao: 'DEMONSTRAÇÃO · Fone de ouvido', valor: 20 });
    await p.locator('#bonusAtualizar').click();
    await wait();
    assert.equal(await p.locator('[data-premio-preview]').count(), 2);
    await p.locator('[data-premio-preview="PR-2"]').click();
    assert.match(await p.locator('.bn-presente-preview').innerText(), /Fone de ouvido/);
    await p.locator('[data-premio-preview="PR-1"]').click();
    await p.screenshot({ path: 'outputs/bonus-premiacoes-desktop.png', fullPage: true });
    await p.setViewportSize({ width: 390, height: 844 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await p.screenshot({ path: 'outputs/bonus-premiacoes-mobile.png', fullPage: true });
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.locator("[data-delete-prize]").click();
    await p.locator("#bonusExcluirCompra").click();
    await wait();
    assert.equal(prizes.length, 1);
    await p.locator('[data-delete-prize]').click();
    await p.locator('#bonusExcluirCompra').click();
    await wait();
    assert.equal(prizes.length, 0);
    await p.setViewportSize({ width: 390, height: 844 });
    await tab("distribuicao");
    await p.screenshot({ path: "outputs/bonus-distribuicao-mobile.png", fullPage: true });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'distribuição e fechamentos cabem no celular');
    await tab("apuracao");
    await p.screenshot({ path: "outputs/bonus-mobile.png", fullPage: true });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "Sem rolagem horizontal na página",
    );
    readonly = true;
    await open();
    assert.equal(await p.locator('[data-btab="regras"]').count(), 0);
    assert.equal(await p.locator('[data-btab="pagamentos"]').count(), 0);
    error = true;
    await p.locator("#bonusAtualizar").click();
    await p.locator("#bonusAviso:not([hidden])").waitFor();
    assert.match(
      await p.locator("#bonusAviso").innerText(),
      /Falha controlada/,
    );
    error = false;
    await p.locator("#bonusAtualizar").click();
    await wait();
    assert.deepEqual(errors, []);
    console.log(
      "ok bônus: prévia, áreas, regras, fechamento, aba Pagamentos removida, CSV, premiação CRUD, acesso de leitura, falha/retentativa, desktop e celular",
    );
  } finally {
    if (browser) await browser.close();
    await new Promise((r) => server.close(r));
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
