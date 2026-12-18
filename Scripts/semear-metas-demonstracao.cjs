// Exemplos persistidos SOMENTE na empresa Acervo Demonstração. Sem --aplicar, apenas inspeciona.
const fs = require("node:fs"),
  crypto = require("node:crypto"),
  { execFileSync } = require("node:child_process"),
  { Client } = require("pg"),
  { createClient } = require("@supabase/supabase-js");
require("dotenv").config({ quiet: true });
require("dotenv").config({ path: ".env.local", quiet: true });
const EMP = "1844507d-b5d7-4693-bfef-f27df2a3c0f4",
  TAG = "demo-central-metas-v1";
const id = (k) => {
  const h = crypto
    .createHash("sha256")
    .update(TAG + ":" + k)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const mes = today.slice(0, 7),
  ano = Number(mes.slice(0, 4)),
  month = Number(mes.slice(5));
const anterior = (() => {
  let date = new Date(`${mes}-15T12:00:00Z`);
  do {
    date.setUTCMonth(date.getUTCMonth() - 1);
  } while (![1, 2, 5, 6, 9, 10].includes(date.getUTCMonth() + 1));
  return date.toISOString().slice(0, 7);
})();
const fim = new Date(Date.UTC(ano, month, 0)).toISOString().slice(0, 10);
async function connection() {
  const raw = execFileSync(
      process.execPath,
      [
        "node_modules/supabase/dist/supabase.js",
        "db",
        "dump",
        "--linked",
        "--dry-run",
      ],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        timeout: 45000,
      },
    ),
    cfg = {};
  for (const m of raw.matchAll(/^export (PG\w+)="([^"\r\n]*)"/gm))
    cfg[m[1]] = m[2];
  const db = new Client({
    host: cfg.PGHOST,
    port: Number(cfg.PGPORT),
    user: cfg.PGUSER,
    password: cfg.PGPASSWORD,
    database: cfg.PGDATABASE,
    ssl: {
      rejectUnauthorized: true,
      ca: fs.readFileSync("Scripts/supabase-root.crt", "utf8"),
    },
  });
  await db.connect();
  await db.query("set role postgres");
  return db;
}
function encrypt(value) {
  let key = process.env.ACERVO_COFRE_CHAVE;
  if (!key) {
    const s = fs.readFileSync("C:/Users/jonat/acervo-cofre-chave.txt", "utf8");
    key = s.match(/ACERVO_COFRE_CHAVE=(\S+)/)?.[1];
  }
  if (!key) throw Error("Chave do cofre indisponível.");
  const iv = crypto.randomBytes(12),
    c = crypto.createCipheriv("aes-256-gcm", Buffer.from(key, "base64"), iv);
  c.setAAD(Buffer.from(`rh:${EMP}:salario`));
  const body = Buffer.concat([
    c.update(String(value), "utf8"),
    c.final(),
    c.getAuthTag(),
  ]);
  return `cofre:v1:${iv.toString("base64")}:${body.toString("base64")}`;
}
async function main() {
  const db = await connection();
  let transaction = false;
  try {
    const empresa = (
      await db.query("select nome from empresas where id=$1", [EMP])
    ).rows[0];
    if (empresa?.nome !== "Acervo Demonstração")
      throw Error("Empresa de demonstração não corresponde ao destino fixo.");
    if (!process.argv.includes("--aplicar")) {
      console.log(
        JSON.stringify({
          destino: empresa.nome,
          mes,
          fechamentoExemplo: anterior,
          modo: "Somente inspeção; use --aplicar para gravar.",
        }),
      );
      return;
    }
    await db.query("begin");
    transaction = true;
    await db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
      TAG,
    ]);
    const actor = (
      await db.query(
        "select user_id from usuarios_empresas where empresa_id=$1 order by (role='admin') desc limit 1",
        [EMP],
      )
    ).rows[0]?.user_id;
    if (!actor) throw Error("Empresa de demonstração sem membro responsável.");
    const insert = async (table, row, conflict = "id") => {
      const keys = Object.keys(row),
        vals = Object.values(row).map((v) =>
          v && typeof v === "object" ? JSON.stringify(v) : v,
        );
      return db.query(
        `insert into public.${table} (${keys.join(",")}) values (${keys.map((_, i) => "$" + (i + 1)).join(",")}) on conflict (${conflict}) do nothing`,
        vals,
      );
    };
    const sectors = [
      ["Costura", "estofados"],
      ["Solda", "estrutura"],
      ["Acabamento e Pintura", "estrutura"],
      ["Almoxarifado", null],
    ];
    for (const [nome, grupo] of sectors) {
      const exists = await db.query(
        "select id from rh_cadastro_opcoes where empresa_id=$1 and tipo='setor' and lower(nome)=lower($2)",
        [EMP, nome],
      );
      if (!exists.rowCount)
        await insert("rh_cadastro_opcoes", {
          id: id("setor-" + nome),
          empresa_id: EMP,
          tipo: "setor",
          nome,
          ativo: true,
          grupo_comissao: grupo,
          os_manutencao: !!grupo,
          ordem: 50 + sectors.findIndex((s) => s[0] === nome),
        });
    }
    const people = [
      ["ana", "Ana Martins · Demo", "Costura", "Costureira", 2400],
      ["beatriz", "Beatriz Lima · Demo", "Costura", "Costureira", 2200],
      ["lucas", "Lucas Santos · Demo", "Solda", "Soldador", 2800],
      ["rafael", "Rafael Costa · Demo", "Acabamento e Pintura", "Pintor", 2600],
      [
        "clara",
        "Clara Souza · Demo",
        "Diretoria",
        "Supervisor Departamento de Manutenção",
        5000,
      ],
      [
        "marina",
        "Marina Alves · Demo",
        "Comercial",
        "Consultora Comercial",
        2500,
      ],
    ];
    for (const [key, nome, setor, cargo, salary] of people)
      await insert("funcionarios_acesso", {
        id: id(key),
        empresa_id: EMP,
        nome,
        setor,
        cargo,
        salario_cifrado: encrypt(salary),
        acesso_sistema: false,
        nivel_acesso: "Visualizador",
        ativo: true,
        dados_rh: {
          observacoes:
            "DEMONSTRAÇÃO: pessoa e remuneração fictícias para explorar a Central de Metas.",
        },
      });
    const itemData = [
      ["sofa", "Sofá de demonstração", 1800],
      ["cadeira", "Cadeira de demonstração", 600],
      ["mesa", "Mesa de demonstração", 1200],
    ];
    for (const [key, nome, reposicao] of itemData)
      await insert("itens", {
        id: id("item-" + key),
        empresa_id: EMP,
        tipo: "Item",
        codigo: "DEMO-META-" + key.toUpperCase(),
        produto: nome,
        descricao_total: nome + " · Exemplo da Central de Metas",
        categoria: "Demonstração",
        valor_reposicao: reposicao,
      });
    const config = {
      demonstracao: TAG,
      comissoes: {
        estofados: 1,
        pintura: 1,
        supervisao: 10,
        os: { Costura: 10, Solda: 8, "Acabamento e Pintura": 7 },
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
    };
    await insert("central_config", { empresa_id: EMP, config }, "empresa_id");
    for (const period of [mes, anterior]) {
      const specs = [
        ["costura1", "sofa", "Costura", "ana", 4, true],
        ["costura2", "cadeira", "Costura", "beatriz", 2, true],
        ["solda", "cadeira", "Solda", "lucas", 2, false],
        ["pintura", "mesa", "Acabamento e Pintura", "rafael", 3, true],
        ["pendente", "mesa", "Solda", "lucas", 1, false],
      ];
      let next =
        Number(
          (
            await db.query(
              "select coalesce(max(numero),0) n from acervo_os where empresa_id=$1",
              [EMP],
            )
          ).rows[0].n,
        ) + 1;
      for (const [key, item, setor, pessoa, qtd, onTime] of specs) {
        const k = period + "-" + key,
          open = key === "pendente";
        const created = period + "-02T12:00:00-03:00",
          done = period + (onTime ? "-06" : "-10") + "T15:00:00-03:00";
        await insert("acervo_retornos", {
          id: id("ret-" + k),
          empresa_id: EMP,
          chave: TAG + "-" + k,
          item_id: id("item-" + item),
          tipo: "avaria",
          quantidade: qtd,
          estado: open ? "reparo" : "liberado",
          origem: "avulsa",
          motivo:
            "DEMONSTRAÇÃO: " +
            (open
              ? "reparo pendente para acompanhar o prazo"
              : "reparo fictício para demonstrar metas e bônus"),
          criado_em: created,
        });
        await insert("acervo_os", {
          id: id("os-" + k),
          empresa_id: EMP,
          numero: next++,
          retorno_id: id("ret-" + k),
          item_id: id("item-" + item),
          quantidade: qtd,
          setor,
          fluxo: [setor],
          status: open ? "aberta" : "concluida",
          prazo: period + "-08",
          solicitante_nome: "Demonstração",
          criado_por: actor,
          criado_em: created,
          concluido_em: open ? null : done,
          concluido_por: open ? null : id(pessoa),
          historico: [
            {
              acao: "criada",
              motivo: "DEMONSTRAÇÃO · exemplo fictício da Central",
              em: created,
            },
          ],
        });
      }
      await insert("controle_rh_ocorrencias", {
        id: id("atraso-" + period),
        empresa_id: EMP,
        data_ocorrencia: period + "-05",
        funcionario_id: id("lucas"),
        funcionario_nome: "Lucas Santos · Demo",
        setor: "Solda",
        tipo: "Atraso",
        observacao: "DEMONSTRAÇÃO · exemplo de critério de elegibilidade.",
      });
      for (const [setor] of sectors.filter((s) => s[1]))
        await insert(
          "central_metas",
          {
            empresa_id: EMP,
            mes: Number(period.slice(5)),
            setor,
            producao: setor === "Costura" ? 5 : setor === "Solda" ? 2 : 3,
            tempo: 0,
            qualidade: 90,
            prazo: setor === "Solda" ? 0 : 90,
          },
          "empresa_id,mes,setor",
        );
    }
    const goals = [
      [
        "volume",
        "pecas_os",
        "Concluir 15 peças em manutenção",
        "empresa",
        15,
        "minimo",
        null,
      ],
      [
        "prazo",
        "os_no_prazo",
        "Costura: entregar 90% das O.S. no prazo",
        "setor",
        90,
        "minimo",
        "Costura",
      ],
      [
        "individual",
        "pecas_os",
        "Rafael: concluir 3 peças",
        "pessoa",
        3,
        "minimo",
        "rafael",
      ],
      [
        "rh",
        "atrasos_rh",
        "Lucas: manter o mês sem atrasos",
        "pessoa",
        0,
        "maximo",
        "lucas",
      ],
      [
        "avarias",
        "avarias_acervo",
        "Limitar avarias a 10 peças",
        "empresa",
        10,
        "maximo",
        null,
      ],
      [
        "qualidade",
        "inspecoes",
        "Registrar 10 inspeções de qualidade",
        "empresa",
        10,
        "minimo",
        null,
      ],
      [
        "rascunho",
        "pedidos_criados",
        "Planejar o volume de pedidos do comercial",
        "empresa",
        20,
        "minimo",
        null,
      ],
      [
        "historico",
        "os_concluidas",
        "Concluir 4 O.S. no ciclo anterior",
        "empresa",
        4,
        "minimo",
        null,
      ],
    ];
    for (const [key, indicador, nome, escopo, alvo, regra, target] of goals) {
      const historic = key === "historico";
      const p = {
        id: id("meta-" + key),
        empresa_id: EMP,
        requisicao: id("req-" + key),
        indicador,
        nome: nome + " · Demo",
        escopo,
        pessoa_id: escopo === "pessoa" ? id(target) : null,
        setor: escopo === "setor" ? target : null,
        inicio: (historic ? anterior : mes) + "-01",
        fim: historic
          ? new Date(
              Date.UTC(
                Number(anterior.slice(0, 4)),
                Number(anterior.slice(5)),
                0,
              ),
            )
              .toISOString()
              .slice(0, 10)
          : fim,
        regra,
        alvo,
        limite: null,
        peso: 1,
        amostra_minima: 1,
        observacao:
          "DEMONSTRAÇÃO: dados fictícios para explorar os resultados. Metas personalizadas não geram bônus automaticamente.",
        status: key === "rascunho" ? "rascunho" : "ativa",
        criado_por: actor,
        atualizado_por: actor,
      };
      const result = await insert("metas_planos", p);
      if (result.rowCount) {
        await insert("metas_auditoria", {
          empresa_id: EMP,
          plano_id: p.id,
          acao: "criada",
          autor: actor,
          definicao: p,
        });
      }
    }
    await db.query("commit");
    transaction = false;
    // O fechamento de exemplo passa pelo mesmo cálculo servidor usado na interface.
    const admin = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    let user;
    const ok = (r) => {
      if (r.error) throw Error(r.error.message);
      return r.data;
    };
    try {
      const password = "Demo-" + crypto.randomUUID() + "!",
        email = "demo-central-" + crypto.randomUUID() + "@example.invalid";
      user = ok(
        await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
        }),
      ).user;
      ok(
        await admin
          .from("usuarios")
          .insert({
            id: user.id,
            empresa_id: EMP,
            nome: "Demonstração · dados fictícios",
          }),
      );
      ok(
        await admin
          .from("usuarios_empresas")
          .insert({ user_id: user.id, empresa_id: EMP, role: "admin" }),
      );
      const cli = createClient(
        process.env.SUPABASE_URL,
        process.env.SUPABASE_ANON_KEY ||
          "sb_publishable_tlm-v5vvX9jgChODJmDCtw_JqMxLtpZ",
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      ok(await cli.auth.signInWithPassword({ email, password }));
      const invoke = async (fn, ...args) => {
        const r = await cli.functions.invoke("central-metas", {
          body: { fn, args, empresa_id: EMP },
        });
        if (r.error) {
          const e = await r.error.context?.json().catch(() => null);
          throw Error(e?.error || r.error.message);
        }
        if (r.data.error) throw Error(r.data.error);
        return r.data.resultado;
      };
      const historico = (
        await db.query("select status,revisao from metas_planos where id=$1", [
          id("meta-historico"),
        ])
      ).rows[0];
      if (historico.status !== "encerrada")
        ok(
          await cli.rpc("metas_alterar_status", {
            p_empresa: EMP,
            p_id: id("meta-historico"),
            p_status: "encerrada",
            p_revisao: historico.revisao,
          }),
        );
      let closed = await invoke("fechamentoCentralObter", anterior);
      if (!closed.fechado)
        closed = await invoke("fechamentoCentralSalvar", anterior);
      // Um pagamento parcial e uma compra ilustram as diferenças entre devido, pago e saldo.
      await insert(
        "central_pagamentos",
        {
          empresa_id: EMP,
          mes: anterior,
          chave: "RH:" + id("ana"),
          valor_pago: 150,
        },
        "empresa_id,mes,chave",
      );
      await insert("central_premiacoes", {
        id: "PR-DEMO-CENTRAL-V1",
        empresa_id: EMP,
        mes: anterior,
        chave: "RH:" + id("ana"),
        nome: "Ana Martins · Demo",
        descricao: "DEMONSTRAÇÃO · vale-livros fictício",
        valor: 80,
        data_compra: anterior + "-15",
      });
      const preview = await invoke("centralBonusPrevia", mes);
      console.log(
        JSON.stringify({
          destino: empresa.nome,
          mes,
          metas: goals.length,
          colaboradores: people.length,
          ordens: 10,
          fechamentoExemplo: anterior,
          totalPrevia: preview.calculo.totalGeral,
          totalFechado: closed.totalGeral,
          exemplos: "Todos identificados como demonstração.",
        }),
      );
    } finally {
      if (user) {
        await admin.from("usuarios_empresas").delete().eq("user_id", user.id);
        await admin.from("usuarios").delete().eq("id", user.id);
        const r = await admin.auth.admin.deleteUser(user.id);
        if (r.error)
          throw Error(
            "Não foi possível remover o usuário temporário: " + r.error.message,
          );
      }
    }
  } catch (e) {
    if (transaction) await db.query("rollback");
    throw e;
  } finally {
    await db.end();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
