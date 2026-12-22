# CartSchedule — Contexto para Agentes

Sistema web para organizar o uso de carrinhos de trabalho ao longo do mês.
Na interface o sistema se chama **"Escala TPL"** — "CartSchedule" é só o
nome interno (repo, namespaces, pastas); não renomear o código.
Publicadores (com conta: usuário + senha) solicitam `(carrinho, dia da semana, turno)` em que querem
trabalhar; todo pedido aceito já entra na escala (vaga cheia é recusada ao
publicador) e um administrador ajusta/exclui os excedentes (meta de 2
pessoas por combinação, ou 3 com uma criança/idoso).

**Leia sempre, nesta ordem, antes de implementar algo:**
1. [`PLANNING.md`](../docs/PLANNING.md) — regras de negócio (fonte da verdade).
2. [`TECHNICAL_SPEC.md`](../docs/TECHNICAL_SPEC.md) — arquitetura e decisões técnicas.
3. A **issue do GitHub** da tarefa (fluxo na seção "Fluxo de issues").

Se houver qualquer conflito entre este arquivo e os dois primeiros acima,
eles vencem — este arquivo é um resumo operacional, não a fonte da
verdade.

## Stack

- **Backend**: .NET 10, Minimal API, **Vertical Slices** (uma pasta por
  caso de uso em `Features/`, sem Controllers/Services/Repositories
  genéricos). EF Core + Npgsql. Sem MediatR — `IEndpointRouteBuilder` +
  extension methods bastam.
- **Frontend**: React + TypeScript + Vite + React Router. Sem
  Redux/gerenciador de estado pesado — `useState`/`useEffect` (+ React
  Query opcional).
- **Banco**: PostgreSQL, migrations via EF Core, aplicadas automaticamente
  na subida do container.
- **Execução**: 3 containers via `docker-compose` (`db`, `api`, `web`).

## Estrutura de pastas

```
backend/src/CartSchedule.Api/
  Domain/                 # entidades + Enums/
  Infrastructure/          # AppDbContext, Migrations, Auth
  Shared/                  # JanelaDeEnvio.cs, EscalaHelpers.cs, LotacaoDaVaga.cs, HorarioOcupado.cs, DataEspecial.cs, Credenciais.cs (usuário normalizado, senha: formato, fraco, gerar), Sessao.cs (token + papel de login/renovação/troca de senha), PropriaConta.cs (409 PROPRIA_CONTA: o que o admin não faz na própria conta)
  Features/
    Autenticacao/          # Login/ (POST /api/login, login único), RenovarSessao/ (POST /api/sessao/renovar)
    Publicadores/<Slice>/  # Endpoint.cs, Request.cs, Response.cs, Validator.cs
    Administradores/<Slice>/
  Program.cs

frontend/src/
  api/                     # client.ts + wrappers por área
  routes/publicador/       # InicioPublicador (histórico + botões), SolicitarEscala, wizard/, JanelaFechada
  routes/Login.tsx         # login único (/login, a única rota pública): usuário + senha; /admin/login redireciona
  routes/admin/            # GestaoCarrinhos, Publicadores (contas: criar, editar, redefinir senha — mostrada uma vez, também o bloqueio temporário —, excluir com prévia — apaga a conta e todos os pedidos, ADR 0002), EscalaFinal (gestão da escala, dia → turno → carrinho: mover/adicionar/excluir; filtro por publicador e lista de quem está sem pedidos), EscalaCompartilhar (imagem só leitura do mês, dia → turno → carrinho, + uma por data especial)
  api/sessao.ts            # token + papel no localStorage; 401 da API encerra a sessão
  components/ExigeLogin.tsx # guarda de todas as rotas (admin → /admin/*); renova o token ao abrir o app
  components/TrocarPin.tsx  # diálogo "Trocar senha" do menu "Olá" (Layout.tsx)
  hooks/                   # useSessao, useJanela
  constants/                # turnos.ts, diasSemana.ts (espelham enums do backend)
```

## Regras de negócio que NÃO podem ser quebradas

Estas são as decisões mais fáceis de errar por instinto de "boa prática" —
todas são intencionais, confirmadas no `PLANNING.md`:

1. **Dias fixos**: só Segunda a Sexta. Nunca adicionar Sábado/Domingo em
   enum, validação, UI ou seed. A escolha de dia é **recorrente** (vale
   para todas as ocorrências daquele dia no mês), não uma data específica —
   exceto o **carrinho de data especial** (`Carrinho.DataEspecial`, regra 4a).
2. **Turnos fixos do sistema**: sempre estes 6, nunca cadastráveis pelo
   admin: `06:00–08:00, 08:00–10:00, 10:00–12:00, 14:00–16:00, 16:00–18:00,
   18:00–20:00`. O admin só escolhe, por carrinho **e por dia da semana**,
   **quais** desses 6 ficam disponíveis (`CarrinhoTurno` com chave
   `(carrinho, dia_semana, turno)` — ex: 08–10 só na Segunda). Não criar endpoint de CRUD de `Turno`.
3. **Limite por trinca `(carrinho, dia, turno)` bloqueia só o
   PUBLICADOR**: meta de 2 pessoas, ou 3 se ao menos uma for criança/idoso
   (`Publicador.CriancaOuIdoso`, marcado só pelo admin).
   - **Publicador**: vaga com 2 pessoas = cheia (`LotacaoDaVaga`) →
     `POST /api/solicitacoes` recusa com 409 e `codigo: "VAGA_CHEIA"`
     (contagem + insert na mesma transação, com lock por escala). O
     `GET /api/carrinhos` traz `ocupacao`/`cheia`/`nomes` (só o primeiro nome, nunca na
     vaga cheia) por vaga; o wizard (dia → turno → carrinho) mostra "Com: Maria" e desabilita o cheio com "Cheio" (vaga
     vazia sem texto — nada de "Vago"); dia/turno sem vaga livre ficam desabilitados; turno em que ele já tem pedido fica
     desabilitado com "Você já tem pedido neste horário" (regra 4). Contagem
     calculada a cada request: excluir/mover alguém libera a vaga. Quem já
     tinha pedido numa vaga que encheu depois mantém o pedido.
   - **Admin nunca é bloqueado por lotação** (adicionar, mover, completar o
     3º criança/idoso, exceder): na tela da Escala o sistema só **sinaliza
     pela cor, sem texto** (`estadoVaga` em `gradeEscala.ts`): vazia sem cor,
     1 pessoa (incompleta) e excesso em vermelho, completa em verde. Nunca
     estender o bloqueio de vaga cheia às ações do admin.
4. **Bloqueios automáticos são só três**: a **duplicidade** — um mesmo
   publicador não pode ter duas solicitações para a mesma
   `(escala, carrinho, dia_semana, turno)`, vale para envio normal, adição
   manual e mover do admin (único bloqueio que vale também para o admin) —;
   o **horário ocupado no envio do publicador** — ele não pede um
   `(dia, turno)` em que já tem pedido, em qualquer carrinho (409
   `codigo: "HORARIO_OCUPADO"`; sem índice no banco; o admin só é **avisado**
   nos modais de mover/adicionar) — e a **vaga cheia no envio do publicador**
   (regra 3). Tudo mais é sinalização, não bloqueio.
4a. **Carrinho de data especial** (escala de um dia só, PLANNING.md regra 10a):
   `Carrinho.DataEspecial` (Seg–Sex) — turnos só no dia da semana da data, aparece só
   na escala do mês da data, "Somente em dd/mm" na UI. Para o horário ocupado, normais
   e cada data especial são grupos separados (`HorarioOcupado.NoHorario`, pelo
   `Solicitacao.DataEspecial` gravado no pedido): pedir o especial não ocupa o horário da
   escala semanal, nem o contrário. O publicador só pede até a própria data (admin sem limite).
5. **Todo o site atrás do login (ADR 0001).** Cada publicador tem conta
   criada pelo admin (usuário único sem maiúsculas/acentos + senha de 4 dígitos)
   e entra em `/login`; a guarda `ExigeLogin` cobre todas as outras rotas
   (sem login → `/login`, voltando à página pedida). Token em `localStorage`,
   enviado como `Authorization: Bearer`; publicador fica logado **180 dias**,
   renovados ao abrir o app (`POST /api/sessao/renovar`). As rotas do publicador
   (`/api/janela`, `/api/carrinhos`, `/api/solicitacoes`, `/api/eu`) exigem a política
   `Politicas.Publicador` (sem token → 401) e tiram o publicador do token. **Não
   existem** token anônimo, `X-Publicador-Token`, `/nome` nem `PUT /api/publicador` — não
   reintroduzir. O nome é o da conta: o pedido não leva nome e **só o admin edita**
   (`PUT /api/admin/publicadores/{id}`); "Olá, {primeiro nome}" (`GET /api/eu`) é um menu com
   "Trocar senha" (`PUT /api/eu/pin`: senha atual + nova, `PIN_FRACO` para óbvios, devolve token
   novo e desconecta os outros aparelhos) e "Sair", sem edição de nome. Nomes repetidos são permitidos.
   Na interface e nas mensagens da API o termo é sempre **senha** (nunca "PIN"); `Pin`/`pin`
   fica só nos identificadores de código, rotas, JSON e códigos de erro (`PIN_FRACO`).
6. **Janela de envio: abre sozinha no dia 15, só o admin fecha**, sem
   job/cron: calculada a cada request (`JanelaDeEnvio`). Escala-alvo = a
   aberta no último dia 15 (dia ≥ 15 → mês seguinte; dia 1–14 → mês
   corrente); aberta enquanto `Escala.EnvioFechado` for false. O admin
   fecha/reabre na tela da Escala (`PUT /api/admin/escalas/{mes}/envio`,
   só para a escala-alvo). **Nunca reintroduzir fechamento automático por
   data.** Fora da janela, o **histórico do publicador continua sempre
   acessível** (não é afetado pela janela).
7. **Administrador não é limitado pela janela** — pode ver/excluir/
   adicionar em qualquer escala (passada, atual, futura) a qualquer momento.
7a. **Sem aprovação nem status**: toda `Solicitacao` existente já conta na
    escala (não há Pendente/Aprovada/Rejeitada). Tirar alguém = **excluir**
    o registro, definitivamente — nunca reintroduzir um status.
8. **Exclusão pelo publicador** (não existe "cancelar"): só pode excluir
   uma solicitação sua **com a janela aberta e se ela for da escala do mês-alvo** — validado
   também no backend (`DELETE /api/solicitacoes/{id}`, apaga o registro).
   Fora da janela, a tela inicial mostra um aviso no lugar do botão
   "Solicitar Nova Escala" e a lista fica só leitura. O admin exclui
   qualquer solicitação a qualquer momento (`DELETE /api/admin/solicitacoes/{id}`,
   com modal de confirmação na tela).
   Recusas por janela fechada vêm com `codigo: "JANELA_FECHADA"` no
   ProblemDetails — o frontend decide por esse código, nunca por "qualquer 400".
9. **Adição manual do admin**: entra na escala como qualquer outra. O "+" escolhe
   um publicador **existente** (busca por nome/usuário; a API recebe
   `publicadorId`, inexistente → 400) — nome livre não cria ninguém, e a
   Escala não cria contas: só a tela Publicadores cria.
9a. **Carrinho** tem `Nome`, `Descricao` (opcional, exibida ao publicador
    abaixo do nome no wizard) e `Ativo`; o admin pode editar nome e
    descrição a qualquer momento.
9b. **Mover (admin)** é a ação principal da gestão: `PATCH /api/admin/solicitacoes/{id}`
    muda a vaga `(carrinho, dia, turno)` dentro da mesma escala, mantendo o registro.
    Destino precisa estar configurado; destino com excesso ou origem com 1 pessoa só
    avisam (também se a pessoa já está em outro carrinho no mesmo horário); duplicidade → 409.
    Toda a gestão (mover, adicionar pelo "+", editar pessoa — nome e criança/idoso —, excluir — discreto,
    último recurso) fica na tela da Escala (`/admin/escalas/:mes`), feita para
    toque em celular/tablet; não há mais telas Revisão/Adicionar.
10. **Remover turno de um carrinho (em qualquer dia) / desativar carrinho**: nunca altera ou
    remove `Solicitacao` já existentes — só afeta novas gravações a partir dali, do
    publicador **e do admin** (pedir, adicionar ou mover para carrinho inativo é recusado).
11. **Administradores** são publicadores marcados como administrador (vários,
    todos com os mesmos poderes), entrando por `POST /api/login` com usuário + senha
    (JWT de 2 h) e vendo o link "Administração" no cabeçalho; também pedem vagas.
    As credenciais das variáveis de ambiente ficam só como **administrador de
    recuperação** (ADR 0001): só a área administrativa, nunca pede vagas (403). O
    publicador comum recebe 403 nas rotas admin. Sem bloqueio de conta: só o rate
    limit `login` por IP.
11a. **Excluir publicador** (ADR 0002): `DELETE /api/admin/publicadores/{id}` apaga a conta
    e **todos os pedidos dela, de todas as escalas**, sem desfazer; a tela mostra antes a
    prévia (`GET .../{id}/exclusao`: pedidos e escalas). Nunca na própria conta
    (409 `PROPRIA_CONTA`); outro administrador pode. Nunca trocar por "pessoa excluída"/soft delete
    nem reintroduzir a marca ativo do publicador (Desativar/Reativar, `incluirInativos`,
    `PUBLICADOR_INATIVO`): bloqueio temporário é Redefinir senha.
12. **Sem notificações** (e-mail/push) de nenhum tipo.
13. **Contagem de apoio ao desempate**: ao selecionar uma pessoa na tela da
    Escala, mostrar quantas solicitações (todas as trincas) ela já tem na
    mesma escala — é só informação de apoio, o sistema **nunca** decide ou
    sugere quem mover ou excluir.

## Convenções de execução paralela (múltiplos agentes)

- Cada slice de backend (`Features/<Área>/<Slice>/`) e cada tela de
  frontend (`routes/<área>/<Tela>.tsx`) é autocontido — trabalhe só dentro
  da própria pasta/arquivo sempre que a tarefa permitir.
- `Program.cs` e `App.tsx` são pontos de fusão compartilhados por várias
  tarefas: adicione **apenas a linha da própria tarefa** (o registro do
  próprio grupo de rotas / da própria rota React), evite tocar em outras
  linhas desses arquivos que não sejam suas.
- Nunca crie um slice de CRUD de `Turno` (turnos são fixos/seed, não
  gerenciáveis) nem endpoints/rotas para Sábado/Domingo.
- Tarefas novas são issues do GitHub; o PR referencia a issue (`Closes #N`).
  Dependências entre issues usam o "blocked by" nativo do GitHub
  (`docs/agents/issue-tracker.md`).

## Comandos

```bash
# Tudo via Docker (web :3000, api :5000, db :5432)
cp .env.example .env && docker compose up --build

# Produção (servidor único, HTTPS via Caddy; guia em deploy/README.md)
# Deploy automático a cada merge na main (.github/workflows/deploy.yml):
# testes → imagens no ghcr.io (tag = SHA) → SSH → deploy/atualizar.sh <sha>
bash deploy/atualizar.sh latest   # no servidor, à mão (ou <sha> para rollback)

# Backend (precisa de PostgreSQL acessível; config via appsettings/user-secrets/env)
cd backend/src/CartSchedule.Api && dotnet run     # migrations + seed dos turnos no startup; GET /health
dotnet build backend/CartSchedule.Api.slnx
dotnet ef migrations add <Nome> -o Infrastructure/Migrations   # rodar dentro de CartSchedule.Api

# Frontend
cd frontend && npm install
VITE_API_URL=http://localhost:5000 npm run dev -- --port 3000   # 3000 = origem CORS padrão da API
npm run build   # tsc -b && vite build
npm run lint    # oxlint
npm test        # vitest (componentes, jsdom)

# Testes do backend (precisam de Docker: Testcontainers sobe um PostgreSQL)
dotnet test --solution backend/CartSchedule.Api.slnx
```

## Testes

**Toda mudança de regra ou de tela vem com testes automatizados** — não
depender de teste manual no navegador/curl a cada alteração.

- **Backend** (`backend/tests/CartSchedule.Api.Tests`, xUnit v3): testes de
  integração que sobem a API real (`WebApplicationFactory`) contra um
  PostgreSQL em container, com as migrations do startup. Herde de
  `ApiTestBase` (banco limpo a cada teste, atalhos de login/carrinho/turnos)
  e use o contrato JSON em camelCase, como o frontend. A data é controlada
  por `Fixture.Relogio.Agora` — o código nunca lê `DateTime.UtcNow` para
  regra de negócio; injete `TimeProvider`. `backend/global.json` liga o
  runner Microsoft.Testing.Platform (exigido pelo `dotnet test` do .NET 10).
- **Frontend** (Vitest + Testing Library, `*.test.tsx` ao lado da tela):
  mocke só `apiFetch` (`vi.mock` do `api/client`, mantendo `ApiError`) e
  interaja como o usuário (`getByRole`, `userEvent`). `src/test/setup.ts`
  tem os polyfills que o Radix Select precisa no jsdom.
- Sem .NET 10/Node na máquina? Rode nos containers oficiais:
  `docker run --rm -u "$(id -u):$(id -g)" --group-add "$(stat -c %g /var/run/docker.sock)" -e HOME=/tmp -v /var/run/docker.sock:/var/run/docker.sock -v "$PWD/backend":/src -w /src mcr.microsoft.com/dotnet/sdk:10.0 dotnet test --solution CartSchedule.Api.slnx`
  e `docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD/frontend":/app -w /app node:22-alpine npm test`.

## Armadilhas

- CORS da API libera só `Cors__FrontendOrigin` (padrão `http://localhost:3000`);
  o Vite serve em 5173 por padrão — use `--port 3000` ou ajuste a variável.
- `VITE_API_URL` e `VITE_WHATSAPP_GRUPO_URL` (vinda de `WHATSAPP_GRUPO_URL` no
  `.env`, link do botão "Voltar ao WhatsApp") são embutidas no bundle **em build time**;
  mudar exige rebuild.
- `ADMIN_SENHA_HASH` (hash do `PasswordHasher` do ASP.NET) contém `$`: no
  `.env` do compose, escape cada `$` como `$$`.
- Rate limiting por IP (`Infrastructure/RateLimiting/`) usa o `X-Forwarded-For`
  com `ForwardLimit = 2` (Caddy → nginx → API): mudou a cadeia de proxies,
  revise. Os testes rodam com limites altos (`ApiFixture`); para testar o
  limite, suba um host com `RateLimit:*` baixo (ver `RateLimitingTests`).
- No container da API as variáveis viram `ConnectionStrings__Default`,
  `Admin__Usuario`, `Admin__SenhaHash`, `Jwt__ChaveSecreta`.

## Variáveis de ambiente sensíveis

`POSTGRES_PASSWORD`, `ADMIN_USUARIO`, `ADMIN_SENHA_HASH`,
`JWT_CHAVE_SECRETA` — sempre via `.env` (nunca commitado; ver
`.env.example`), nunca hardcoded em código ou `docker-compose.yml`.

## Fluxo de issues (skills do Matt Pocock)

Tudo numa sessão local do Claude Code (sem GitHub Action):

1. **`/triage`**: classifica a issue com os labels de triagem
   (`docs/agents/triage-labels.md`), pergunta o que falta e, quando a issue está
   pronta, escreve o brief para o agente (`ready-for-agent`).
2. **`/grill-with-docs`** (opcional): aperta o plano contra o `docs/PLANNING.md`.
3. **`/to-spec`** e **`/to-tickets`**: viram spec e tickets na issue tracker.
4. **`/implement`** (ou `/tdd`): implementa com testes (seção Testes) numa branch.
5. **`/code-review`** antes do PR; o PR referencia a issue (`Closes #N`).
6. **`/qa-issue [N]`** (opcional; sem número, usa a issue da branch atual): QA de aceitação no navegador (Playwright MCP),
   num ambiente local descartável (`.claude/skills/qa-issue/`).

Se o pedido conflitar com o `docs/PLANNING.md`, pergunte em vez de implementar.

## Git

A `main` vai a produção a cada merge (`deploy.yml`) e é protegida por um ruleset no
GitHub (só via PR, sem force push). Nunca faça commit na `main`: crie uma branch.

## Agent skills

### Issue tracker

Issues live in GitHub Issues (`devsuperman/CartSchedule`, via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default names (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the root, read alongside `docs/PLANNING.md` / `docs/TECHNICAL_SPEC.md` (the source of truth). See `docs/agents/domain.md`.
