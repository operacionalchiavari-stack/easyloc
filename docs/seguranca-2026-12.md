# Revisão de segurança — dezembro/2026

Pedido do usuário (26/12/2026): "quero o sistema totalmente seguro, olha o banco de dados, verifique se não tem nenhuma
porta aberta pra um hacker". Plano feito antes de mexer em qualquer coisa; cada item é conferido e anotado aqui.

## Plano (o que é conferido)

**A. Banco de dados (Supabase / Postgres)**
1. Tabelas do schema `public` sem RLS ligado.
2. Políticas que liberam demais: `using (true)`, `with check (true)`, para `anon`/`public`, ou sem empresa.
3. Tabelas sem a política restritiva `seguranca_2fa`.
4. Permissões (GRANT) de `anon` em tabelas, views e sequências.
5. Views sem `security_invoker` (rodam com o dono e furam o RLS).
6. Funções `SECURITY DEFINER` executáveis por `anon`/`authenticated`: cada uma precisa conferir quem chama
   (empresa, permissão, token) ou ser pública de propósito (site, link do cliente, apps de campo).
7. Funções sem `search_path` fixo (sequestro por objetos com o mesmo nome).
8. Outros schemas expostos pela API (`arquivo_google` etc.) e extensões.
9. Avisos de segurança do próprio Supabase (advisors).

**B. Arquivos (Storage)**
10. Buckets públicos: o que há dentro e se deveria ser público.
11. Políticas de `storage.objects`: quem envia, apaga e lista.

**C. Servidor**
12. Edge Functions com `verify_jwt=false`: cada uma confere login/segredo no código.
13. Funções da Vercel (`api/`).
14. Segredos: chaves no código, no repositório público, no site publicado.

**D. Login e contas**
15. Cadastro público, política de senha, senhas vazadas, sessão.

**E. Telas públicas**
16. Páginas sem login (site, link do pedido, rota de brindes, endereço, parceiro, apps): dados expostos, XSS
    (conteúdo do banco em `innerHTML`), redirecionamento aberto.
17. Arquivos publicados no GitHub Pages e na Vercel que não deveriam estar lá.

## Resultado (26/12/2026)

| # | Conferido | Achado | O que foi feito |
|---|---|---|---|
| 1 | Tabelas sem RLS | Nenhuma | — |
| 2 | Políticas abertas | Todas as de tabela exigem login; só arquivos (abaixo) eram largos | — |
| 3 | 2 etapas | Política `seguranca_2fa` em todas as tabelas; a view `rh_funcionarios_lista` não exigia | View passou a exigir `seguranca_2fa_ok()` |
| 4 | Permissões do visitante | Visitante (anon) tinha permissão de gravar em 290 tabelas (o RLS barrava) | Tirada a permissão de gravar de todas as tabelas, e das futuras |
| 5 | Views que furam o RLS | 4 views de funcionários rodam como dono, mas filtram pela empresa de quem chama | Mantidas (é o objetivo delas); fechadas para o visitante |
| 6 | Funções privilegiadas | 401 executáveis sem login; algumas sem conferência nenhuma (ex.: `brindes_ev` gravava eventos falsos, `almox_avaliar_material`) | Visitante só executa 165 (as das páginas públicas e das regras de acesso); 101 internas fechadas também para quem está logado; funções novas não nascem liberadas ao visitante |
| 6b | Login do decorador (`catalogo_login`) | Sem limite de tentativas | 5 erros por e-mail a cada 15 min |
| 6c | `mont_login` (CPF + PIN, sem limite) | Sem uso pelas telas | Fechada |
| 6d | Cadastro público dos apps (freteiro, motorista) | Sem limite | 20 cadastros por hora |
| 7 | `search_path` | 73 funções sem | Fixado em todas |
| 8 | Schemas expostos | Cópias das planilhas do Google ainda na API | Movidas para `arquivo_google` (fora da API) |
| 9 | Avisos do Supabase | Itens acima + senhas vazadas | Resolvidos; ficam `pg_net`/`vector` no schema public (o pg_net não pode ser movido) |
| 10–11 | Arquivos | Qualquer pessoa listava todos os arquivos de `operacao-fotos`, `caminhoes-fotos`, `locais-midia`, `rh-fotos`, `insumos`; qualquer conta logada listava `empresas-logos` de todas as empresas | Listar só a pasta da própria empresa; os links das fotos continuam funcionando |
| 12 | Edge Functions sem token | 20 funções; todas conferem login, token do app, código do link ou segredo | — |
| 13 | Vercel `api/` | Confere login, empresa, permissão e 2 etapas | — |
| 14 | Segredos | Nenhuma chave secreta no repositório nem no histórico; certificado Android só a parte pública | — |
| 14b | Chave do Google Maps dos apps (`AIzaSyBR…`) | Funciona de qualquer lugar (sem restrição): alguém pode usar e a conta paga | **Pendente do usuário**: restringir no Google Cloud |
| 15 | Login | Senha mínima 6, sem exigência de letras e números, sem bloqueio de senhas vazadas, endereço dos e-mails apontando para o computador local | Mínimo 8 com letras e números, senhas vazadas bloqueadas, endereço = sistema-chiavari.vercel.app |
| 16 | XSS | Nome do cliente sem tratamento no Painel de Complexidade; textos vindos de fora (site, decorador, Brindes, apps, parceiro, Helena) chegam às telas da equipe | Tela corrigida; o banco troca `<` e `>` por `‹` e `›` nesses textos ao gravar |
| 17 | Arquivos publicados | Nada interno no ar (Pages remove; Vercel cai na página inicial) | — |

**Regras daqui em diante**
- Função nova que o visitante sem login precisa chamar: `grant execute on function ... to anon` na migration (o padrão agora é fechado).
- Tabela nova que recebe texto de fora do sistema: incluir o gatilho `zz_texto_seguro`.
- Bucket público novo: não criar política de SELECT para o bucket inteiro (isso permite listar); só a pasta da empresa.
