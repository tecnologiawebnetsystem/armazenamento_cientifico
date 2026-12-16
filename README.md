# SIGAC — Sistema de Gestão de Acesso ao Armazenamento Científico

O SIGAC é uma aplicação corporativa para organizar áreas de rede científicas, consultar pastas e permissões, acompanhar projetos e fornecer rastreabilidade das operações. A solução é composta por um frontend Next.js e uma API FastAPI, com autorização e regras de negócio aplicadas no backend.

> O acesso às páginas e aos dados depende da sessão, do perfil e das permissões atribuídas ao usuário. Os menus são carregados do contexto da plataforma; nem todos os usuários verão as mesmas opções.

## Índice

- [Funcionalidades](#funcionalidades)
- [Páginas e rotas](#páginas-e-rotas)
- [Acesso, autorização e dados](#acesso-autorização-e-dados)
- [Integrações e limitações atuais](#integrações-e-limitações-atuais)
- [Arquitetura e tecnologias](#arquitetura-e-tecnologias)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Executar localmente](#executar-localmente)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [API](#api)
- [Testes e validações](#testes-e-validações)
- [Build e implantação](#build-e-implantação)

## Funcionalidades

- **Áreas de rede e projetos:** consulta, pesquisa, cadastro e edição de informações de projetos, conforme a permissão do usuário.
- **Pastas:** navegação e pesquisa na estrutura de pastas vinculada a uma área; sincronização dos metadados disponíveis na origem autorizada.
- **Governança de acesso:** consulta de grupos, roles, membros e níveis de acesso associados às áreas de rede.
- **Dashboard:** indicadores do portfólio autorizado, projetos, membros, mapas, inconsistências e atividade recente.
- **Relatórios:** consultas de áreas, inconsistências, grupos/roles e membros, com filtros, paginação e exportação.
- **Auditoria:** consulta de eventos por ação, entidade, usuário, resultado, área e período; detalhes e exportação dos registros.
- **Configuração:** manutenção de menus, módulos, perfis, permissões, estados de projetos, áreas responsáveis, configurações de relatórios e cards do dashboard.
- **Atendimento ServiceNow:** fila de RITMs, pesquisa manual, validação da solicitação e histórico de consultas e atividades.
- **SIGAC-AIDA:** consulta somente leitura de registros autorizados na origem Databricks, com filtros e exportação dos resultados.

## Páginas e rotas

| Rota | Página | O que permite fazer |
|---|---|---|
| `/` | Entrada | Redireciona para o dashboard se houver sessão; caso contrário, para o login. |
| `/login` | Acesso | Inicia o login corporativo CAV4. Mostra erros de autenticação e de perfil sem permissão. |
| `/forbidden` | Acesso negado | Informa que o usuário autenticado não tem acesso à rota solicitada. |
| `/dashboard` | Dashboard | Exibe indicadores e atividade recente do universo autorizado. A criação de área aparece somente quando permitida. |
| `/projetos` | Áreas de Rede | Pesquisa e consulta as áreas disponíveis para o usuário; oferece o fluxo de criação quando há permissão. |
| `/projetos/novo` | Nova área de rede | Cadastra a área, define sua área responsável, gestor e pasta principal e inicia a sincronização relacionada. Requer a permissão `projeto.criar`. |
| `/projetos/[id]` | Detalhe da área | Reúne as abas **Pastas**, **Mapa de acessos** e **Informações**. A edição dos dados depende das permissões concedidas. |
| `/pesquisas` | Mapa de Acessos | Pesquisa por área de rede; consulta pastas, grupos, membros e permissões; permite selecionar campos e exportar a consulta. |
| `/relatorios` | Consultas e relatórios | Abas **Áreas de rede**, **Inconsistências**, **Grupos / Papéis** e **Membros**; filtros por área, status, responsável, tipo e nível de acesso; exportação CSV/TXT/PDF conforme a consulta. |
| `/logs` | Logs de auditoria | Filtra eventos por texto, ação, entidade, resultado, área e período; permite abrir detalhes e exportar CSV/TXT/PDF. |
| `/configuracoes` | Configurações | Mantém as tabelas operacionais e de segurança autorizadas ao perfil. A seleção de tabela usa `?tabela=<recurso>`. |
| `/integracoes/servicenow` | Atendimento ServiceNow | Consulta e filtra a fila de RITMs, permite pesquisa manual, mostra checklist de validação, operações por grupo, fluxo e histórico/auditoria exportável. Acesso restrito por perfil/permissão. |
| `/sigac-aida` | SIGAC-AIDA | Explorador autorizado para `admin` e `analista`; consulta SQL somente leitura de registros de chamados, com filtros/ordenação de colunas e exportação CSV/XLSX. |
| `/teste-databricks` | Compatibilidade | Rota legada que redireciona para `/sigac-aida`, preservando o parâmetro `ritm` quando informado. |

O título padrão das páginas é **SIGAC | Petrobras**. A página `/sigac-aida` mantém o título próprio **SIGAC-AIDA | Explorador de chamados**.

### Seções de Configurações

As tabelas da página `/configuracoes` são selecionadas pelo parâmetro `tabela`:

| Grupo | Recursos |
|---|---|
| Estrutura do sistema | Módulos e menus. |
| Acesso e segurança | Perfis, permissões, permissões por perfil, módulos por perfil e permissões de menu. |
| Operação | Status de projetos, áreas responsáveis e parâmetros do ambiente. |
| Relatórios e dashboard | Tipos de relatório, campos de relatório e cards do dashboard. |

O painel **Parâmetros** é somente leitura. O valor de `AUDIT_FOLDER`, quando disponível, é alterado na configuração do ambiente, não pela interface do SIGAC.

### Fluxos principais

1. **Cadastrar uma área:** em `/projetos/novo`, selecione a área responsável — o código é preenchido a partir desse cadastro — e informe gestor, pasta principal e dados descritivos. Após o cadastro, o sistema inicia a sincronização das informações disponíveis para a área.
2. **Consultar uma área:** em `/projetos`, abra o detalhe para pesquisar pastas, consultar grupos e membros autorizados e visualizar ou editar os dados da área conforme a permissão do usuário.
3. **Analisar acessos e portfólio:** use `/pesquisas` para consultar o mapa de uma área ou `/relatorios` para comparar áreas, inconsistências, grupos/roles e membros. Os filtros e exportações refletem o conjunto autorizado ao usuário.
4. **Atender um RITM:** em `/integracoes/servicenow`, selecione um RITM da fila ou faça uma pesquisa manual, revise os dados e validações e consulte o histórico. O provisionamento de grupos e o fechamento externo do chamado dependem do executor ServiceNow, atualmente indisponível no backend.
5. **Rastrear atividades:** em `/logs`, localize eventos por período, ação, entidade, resultado ou área e exporte os registros conforme o acesso concedido.

## Acesso, autorização e dados

- O login corporativo utiliza o fluxo CAV4/OIDC. O backend valida o retorno, localiza o usuário e cria uma sessão protegida por cookie `HttpOnly`.
- A API fornece o contexto da plataforma — menus, perfil e permissões — que orienta a navegação e o controle de acesso da interface.
- A autorização definitiva é feita pelo backend em cada operação protegida. Ocultar um botão ou uma rota no frontend não substitui essa validação.
- Rotas protegidas redirecionam para `/login` quando não há sessão. Usuários sem a permissão necessária recebem acesso negado ou são encaminhados para uma rota permitida.
- O frontend não acessa o banco diretamente: as chamadas são feitas à API FastAPI pelo cliente centralizado em `lib/api-client.ts`.
- A consulta de pastas não altera arquivos nem permissões físicas no armazenamento. A sincronização atualiza os registros de metadados que a aplicação utiliza.
- O banco guarda dados da plataforma, como usuários e sessões, perfis e permissões, áreas/projetos, vínculos e grupos, metadados de pastas, configurações, relatórios e auditoria. Alterações de schema são versionadas com Alembic.

### Entidades persistidas

As entidades SQLAlchemy atualmente mapeadas estão agrupadas abaixo. O schema físico é controlado pelas migrations em `back-end/alembic/versions/`.

| Domínio | Tabelas |
|---|---|
| Identidade e autorização | `users`, `profiles`, `sessions`, `modules`, `menus`, `permissions`, `menu_permissions`, `profile_modules`, `profile_permissions` |
| Projetos e acessos | `projects`, `project_members`, `project_groups`, `project_access_groups`, `project_folder_access_snapshots`, `project_folder_access_members` |
| Pastas e operação | `folders`, `responsible_areas`, `project_statuses` |
| Dashboard e relatórios | `dashboard_cards`, `report_types`, `report_fields` |
| Auditoria e integrações | `activity_logs`, `servicenow_query_logs` |

## Integrações e limitações atuais

| Integração | Uso no SIGAC |
|---|---|
| CAV4 / OIDC | Autenticação corporativa e criação da sessão SIGAC. |
| PostgreSQL / Aurora PostgreSQL | Persistência da aplicação e das sessões. |
| Databricks AIDA | Consulta de registros autorizados pela página SIGAC-AIDA. As credenciais são usadas somente no servidor. |
| ServiceNow | Consulta de fila/RITMs, histórico e auditoria do atendimento. |
| Microsoft Graph | Consulta opcional de foto de perfil, conforme configuração do backend. |

### Limitações conhecidas

- O frontend contém uma opção de login manual por e-mail controlada por `NEXT_PUBLIC_EMAIL_LOGIN_ENABLED`; o backend atual não publica `POST /api/auth/login`. Mantenha essa opção desabilitada até existir um endpoint compatível no ambiente.
- O backend ServiceNow responde **HTTP 503** para o processamento de operações de grupos e para a atualização do status do RITM enquanto o executor e seu contrato de integração não estiverem disponíveis. A validação e o fluxo da interface não significam que o provisionamento externo foi executado.
- SQLite pode ser usado em alguns testes e cenários locais, mas não cobre todas as consultas do backend. Use PostgreSQL para validar o fluxo completo e para ambientes compartilhados ou de produção.
- As páginas do SIGAC-AIDA e do ServiceNow dependem da configuração e disponibilidade de suas fontes externas. A indisponibilidade dessas integrações não deve ser contornada com dados fictícios em produção.

## Arquitetura e tecnologias

| Camada | Tecnologias e responsabilidades |
|---|---|
| Frontend | Next.js 16 App Router, React 19, TypeScript e Tailwind CSS 4. Apresenta as páginas, estado de carregamento/erro e navegação responsiva. |
| Dados no cliente | SWR para consultas e revalidação; `lib/api-client.ts` centraliza chamadas HTTP. |
| Backend | Python 3.11+, FastAPI, Pydantic 2 e SQLAlchemy assíncrono. Aplica validação, autorização, regras de negócio e auditoria. |
| Banco | PostgreSQL, acessado por `asyncpg`; Alembic controla migrations. |
| Interface | Componentes acessíveis em `components/ui/`, baseados em shadcn/ui e Base UI. |

Fluxo típico: página ou componente → hook/cliente de API → rota FastAPI → validação e autorização → serviço/repositório → banco ou integração externa → resposta à interface.

## Estrutura do repositório

```text
.
├── app/                     # Rotas e layouts Next.js
│   ├── (app)/               # Páginas protegidas do sistema
│   ├── sigac-aida/          # Explorador Databricks
│   └── login/               # Autenticação
├── components/              # Componentes de domínio, layout e interface
├── hooks/                   # Sessão, permissões e consultas
├── lib/                     # Cliente HTTP, tipos, sessão e integrações
├── public/                  # Imagens e outros arquivos estáticos
├── tests/e2e/               # Smoke test do frontend
├── back-end/                # API FastAPI
│   ├── app/modules/         # Domínios da API
│   ├── alembic/versions/    # Migrations do banco
│   └── tests/               # Testes do backend
├── Dockerfile               # Imagem do frontend
├── docker-compose.yml       # Serviços web, API e PostgreSQL
├── next.config.ts           # Proxy da API e headers do frontend
├── package.json             # Scripts e dependências do frontend
└── README.md
```

## Executar localmente

Pré-requisitos: Node.js compatível com o Next.js, pnpm, Python 3.11+ e `uv`. Para testar o fluxo completo, disponibilize um PostgreSQL e configure as credenciais corporativas/integrações necessárias.

### 1. Configurar o backend

Em um terminal:

```bash
cd back-end
cp .env.example .env
uv sync --dev
```

Configure no `back-end/.env` a conexão PostgreSQL, `DB_SCHEMA` e os parâmetros de sessão/CAV4 necessários ao ambiente. Aplique as migrations e inicie a API:

```bash
uv run alembic upgrade head
uv run uvicorn app.main:app --host 0.0.0.0 --port 8080 --reload
```

### 2. Configurar e iniciar o frontend

Em outro terminal, na raiz do repositório:

```bash
cp .env.example .env.local
pnpm install
pnpm dev
```

Em desenvolvimento, mantenha `NEXT_PUBLIC_API_BASE_URL` vazio e use `BACKEND_INTERNAL_URL=http://localhost:8080`; o Next.js encaminha `/api/*` para a API local. A aplicação fica em `http://localhost:3000`.

Se os catálogos de um banco de desenvolvimento estiverem vazios, consulte as instruções de seed em `back-end/app/db/seed.py` e use somente o modo apropriado ao ambiente. Não carregue usuários ou projetos de teste em ambientes compartilhados.

### URLs locais

| Serviço | Endereço |
|---|---|
| Aplicação | `http://localhost:3000` |
| Login | `http://localhost:3000/login` |
| API FastAPI | `http://localhost:8080` |
| Health check | `http://localhost:8080/health` |
| OpenAPI/Swagger | `http://localhost:8080/docs` (quando habilitado) |
| ReDoc | `http://localhost:8080/redoc` (quando habilitado) |

## Variáveis de ambiente

Use os arquivos de exemplo como referência e não versione valores reais:

- Frontend: `.env.example` → `.env.local`.
- Backend: `back-end/.env.example` → `back-end/.env`.

Variáveis de frontend mais relevantes:

| Variável | Finalidade |
|---|---|
| `BACKEND_INTERNAL_URL` | Endereço do backend usado pelo proxy do Next.js em produção/Docker; localmente, normalmente `http://localhost:8080`. |
| `NEXT_PUBLIC_API_BASE_URL` | URL pública da API quando a implantação usa uma origem separada. Deixe vazia para o proxy de mesmo domínio. |
| `NEXT_PUBLIC_APP_ENV` | Rótulo de ambiente exibido na interface; não é controle de segurança. |
| `NEXT_PUBLIC_EMAIL_LOGIN_ENABLED` | Exibe o formulário manual de e-mail; mantenha `false` enquanto o endpoint de login por e-mail não estiver disponível. |
| `DATABRICKS_*_AIDA` | Parâmetros necessários à conexão server-side com Databricks. Não exponha client secrets com prefixo `NEXT_PUBLIC_`. |

O backend também recebe variáveis para banco, sessão, CAV4/OIDC, Databricks, ServiceNow e parâmetros operacionais como `AUDIT_FOLDER`. Consulte `back-end/.env.example`. Senhas, client secrets, tokens e URLs privadas devem permanecer em variáveis server-side ou no gerenciador de segredos do ambiente.

## API

A API é definida pelos módulos em `back-end/app/modules/` e pelas rotas transversais em `back-end/app/api/routes/`.

| Domínio | Rotas principais | Responsabilidade |
|---|---|---|
| Saúde | `/health`, `/api/health`, `/health/database`, `/api/health/database`, `/api/health/database/config` | Disponibilidade da API e diagnóstico da conexão com o banco. |
| Autenticação | `/api/auth/cav4/start`, `/api/auth/cav4/callback`, `/api/auth/session`, `/api/auth/logout` | Fluxo corporativo, sessão atual e encerramento da sessão. |
| Contexto e dashboard | `/api/platform/context`, `/api/dashboard/summary` | Menus, permissões e dados do dashboard. |
| Projetos | `/api/projects/*` | Áreas, cadastro/edição, responsáveis, membros, grupos e mapa de acesso por projeto. |
| Pastas | `/api/folders`, `/api/folders/sync` | Consulta e sincronização dos metadados de pastas autorizadas. |
| Catálogos e configuração | `/api/catalogos`, `/api/configurations/*`, `/api/configuration-parameters/audit-folder` | Listagem e manutenção dos recursos de configuração permitidos ao perfil. |
| Mapa de acessos | `/api/access-map`, `/api/access-map/export` | Consulta e exportação de dados de acesso. |
| Relatórios | `/api/reports`, `/api/reports/groups`, `/api/reports/members`, `/api/reports/inconsistencies`, `/api/reports/export`, `/api/report-fields` | Consultas, filtros e exportação de relatórios. |
| Auditoria | `/api/audit/events`, `/api/audit/logs` | Registro e consulta de eventos de auditoria. |
| Diretório | `/api/users` | Consulta de usuários disponível à plataforma. |
| Databricks | `/api/databricks/records`, `/api/databricks/query` | Consulta de registros e execução do fluxo de consulta AIDA. |
| ServiceNow | `/api/servicenow/ritms/*`, `/api/servicenow/query-history` | Consulta de RITMs, fila, histórico e operações do atendimento. |

A documentação OpenAPI fica em `/docs`, `/redoc` e `/openapi.json` quando `EXPOSE_API_DOCS` está habilitado no backend. O frontend também configura rewrites de `/api/docs`, `/api/redoc` e `/api/openapi.json` para esses recursos.

## Testes e validações

### Frontend (raiz do repositório)

```bash
pnpm exec tsc --noEmit
pnpm exec oxlint .
pnpm test:e2e
pnpm build
```

`pnpm test:e2e` executa o smoke test definido em `tests/e2e/smoke.mjs`; defina `BASE_URL` se o frontend estiver publicado em outro endereço. O script `pnpm lint` executa Oxlint com correção automática (`--fix`), portanto pode alterar arquivos.

### Backend

```bash
cd back-end
uv run ruff check app alembic scripts tests
uv run pytest -q
uv run alembic check
```

Os testes marcados como integração podem exigir PostgreSQL configurado. `alembic check` deve ser executado com a configuração de banco correspondente ao ambiente.

## Build e implantação

Frontend e backend podem ser implantados como serviços separados ou pelos containers definidos em `docker-compose.yml`. O Compose inclui web, API e PostgreSQL local e exige os parâmetros de imagem/registry definidos no arquivo. Configure explicitamente as variáveis do ambiente antes de executar ou publicar os containers.

- Use PostgreSQL em homologação e produção; aplique migrations como etapa controlada de release.
- Em produção, use HTTPS, cookie `Secure`, CORS limitado às origens conhecidas e segredos server-side.
- Para o frontend, configure `BACKEND_INTERNAL_URL` para a origem de rede interna da API. Configure `NEXT_PUBLIC_API_BASE_URL` somente quando o navegador precisar chamar uma origem pública separada.
- Configure credenciais CAV4/OIDC e integrações externas no backend; nunca as coloque no bundle do frontend.
- Não habilite seed de desenvolvimento ou registros fictícios em ambientes compartilhados.
- Confirme o health check, login, permissões efetivas, consultas e logs após a implantação.
