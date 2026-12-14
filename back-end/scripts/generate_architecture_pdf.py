from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "docs/SIGAC-arquitetura.html"
LOGO = ROOT / "public/images/petrobras-full-logo.png"


def _esc(text: str) -> str:
    return str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _logo_data_uri() -> str:
    if LOGO.exists():
        import base64
        import imghdr
        mime = "image/" + {"png": "png", "jpg": "jpeg", "jpeg": "jpeg"}.get(imghdr.what(LOGO), "png")
        return f"data:{mime};base64,{base64.b64encode(LOGO.read_bytes()).decode()}"
    return ""


def _diagram(title: str, nodes: list[tuple[str, str, str]], arrows: list[tuple[int, int]]) -> str:
    nodes_html = ""
    for label, detail, tone in nodes:
        cls = {"blue": "node-blue", "green": "node-green", "yellow": "node-yellow"}.get(tone, "node-blue")
        nodes_html += "<div class=\"arch-node " + cls + "\"><strong>" + _esc(label) + "</strong><span>" + _esc(detail).replace("\\n", "<br>") + "</span></div>"
    arrow_texts = []
    for s, t in arrows:
        if s < len(nodes) and t < len(nodes):
            arrow_texts.append(f"{_esc(nodes[s][0])} &rarr; {_esc(nodes[t][0])}")
    arrow_html = " &nbsp;|&nbsp; ".join(arrow_texts)
    return f'<div class="arch-diagram"><h3>{_esc(title)}</h3><div class="arch-grid">{nodes_html}</div><div class="arrows">{arrow_html}</div></div>'


def _table(headers: list[str], rows: list[list[str]]) -> str:
    th = "".join(f"<th>{_esc(h)}</th>" for h in headers)
    trs = ""
    for row in rows:
        trs += "<tr>" + "".join(f"<td>{_esc(c)}</td>" for c in row) + "</tr>"
    return f"<table><thead><tr>{th}</tr></thead><tbody>{trs}</tbody></table>"


def main():
    logo_img = f'<img src="{_logo_data_uri()}" alt="Petrobras" style="height:8mm;position:absolute;top:2mm;left:0;">' if LOGO.exists() else ""

    # Dados dos diagramas (definidos fora do f-string para compatibilidade com Python < 3.12)
    diag_visao = _diagram("Visão executiva", [("Usuário", "Navegador\\nNext.js", "blue"), ("SIGAC", "FastAPI\\nregras e autorização", "green"), ("CAV4", "OIDC\\nidentidade corporativa", "yellow"), ("Aurora", "PostgreSQL\\npersistência", "blue")], [(0, 1), (1, 2), (1, 3)])
    diag_separacao = _diagram("Separação de responsabilidades", [("Frontend", "páginas\\ncomponentes\\nhooks", "blue"), ("Controllers", "HTTP\\nDTOs\\nguards", "green"), ("Services", "casos de uso\\nregras", "green"), ("Repositories", "persistência\\nqueries", "blue"), ("Infraestrutura", "CAV4\\nAurora\\nlogs", "yellow")], [(0, 1), (1, 2), (2, 3), (3, 4)])
    diag_auth = _diagram("Fluxo de autenticação", [("Usuário", "acessa /login", "blue"), ("SIGAC", "gera state\\nredireciona", "green"), ("CAV4", "login corporativo\\ncode", "yellow"), ("Callback", "troca code\\nvalida JWT", "green"), ("Sessão", "cookie seguro\\ndashboard", "blue")], [(0, 1), (1, 2), (2, 3), (3, 4)])
    diag_cav4 = _diagram("CAV4 como autoridade", [("CAV4", "autenticação\\nsubject e e-mail", "yellow"), ("SIGAC", "localiza usuário\\ncarrega perfil", "green"), ("Banco", "permissions\\nperfil local", "green"), ("Frontend", "menu e ações\\nexperiência", "blue"), ("API", "guards por endpoint\\nnega no servidor", "blue")], [(0, 1), (1, 2), (2, 3), (2, 4)])
    diag_modelo = _diagram("Modelo lógico resumido", [("users", "identidade local\\nperfil", "blue"), ("profiles", "papel e alçada", "green"), ("projects", "projetos\\nstatus\\nárea", "blue"), ("members", "usuário × projeto", "green"), ("folders", "pastas listadas", "yellow"), ("audit", "trilha de eventos", "yellow")], [(0, 1), (0, 3), (2, 3), (2, 4), (0, 5), (2, 5)])
    diag_topologia = _diagram("Topologia operacional", [("Browser", "usuário corporativo", "blue"), ("Frontend", "Next.js\\nVercel/host", "green"), ("Backend", "FastAPI\\ncontainer", "green"), ("Rede", "VPN/VPC\\nSecurity Group", "yellow"), ("Aurora", "PostgreSQL\\nschema public/sigac", "blue")], [(0, 1), (1, 2), (2, 3), (3, 4)])

    html = f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>SIGAC — Arquitetura da Solução</title><style>
    @page {{ size: A4; margin: 24mm 16mm 18mm 16mm; @bottom-right {{ content: "Página " counter(page); font-family: Arial, sans-serif; font-size: 7pt; color: #58707a; }} }}
    @page cover {{ @bottom-right {{ content: none; }} }}
    body {{ font-family: Arial, sans-serif; color: #172b36; margin: 0; padding: 0; }}
    .page-header {{ position: fixed; top: 0; left: 16mm; right: 16mm; height: 16mm; border-bottom: 1.1pt solid #007f3e; }}
    .page-header .title {{ position: absolute; top: 3.5mm; left: 33mm; font-size: 8.5pt; font-weight: bold; color: #063f58; }}
    .page-footer {{ position: fixed; bottom: 1mm; left: 16mm; right: 16mm; font-size: 7pt; color: #58707a; }}
    .cover-page {{ page: cover; }}
    h1 {{ font-size: 16pt; font-weight: bold; color: #063f58; margin: 14pt 0 6pt; }}
    h2 {{ font-size: 11.5pt; font-weight: bold; color: #007f3e; margin: 10pt 0 4pt; }}
    p, li {{ font-size: 9.2pt; line-height: 1.45; color: #172b36; margin: 0 0 5pt; }}
    .subtitle {{ font-size: 11pt; color: #58707a; margin: 0 0 8pt; }}
    .callout {{ font-size: 9pt; line-height: 1.45; color: #172b36; background: #f2f7f5; border-left: 3pt solid #007f3e; padding: 6pt 10pt; margin: 8pt 0; }}
    .small {{ font-size: 7.5pt; color: #58707a; }}
    table {{ width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; font-size: 8pt; }}
    th {{ background: #063f58; color: #fff; font-weight: bold; text-align: left; padding: 5pt; }}
    td {{ padding: 5pt; border: 0.35pt solid #c9d8de; vertical-align: top; }}
    tr:nth-child(even) td {{ background: #eaf2f6; }}
    .arch-diagram {{ border: 1pt solid #c9d8de; border-radius: 6pt; padding: 14pt 16pt 10pt; margin: 8pt 0 12pt; }}
    .arch-diagram h3 {{ color: #172b36; font-size: 10pt; font-weight: bold; margin: 0 0 8pt; }}
    .arch-grid {{ display: flex; flex-wrap: wrap; gap: 8mm; justify-content: center; }}
    .arch-node {{ border: 0.8pt solid #c9d8de; border-radius: 3mm; padding: 10pt 14pt; text-align: center; min-width: 34mm; }}
    .arch-node strong {{ display: block; font-size: 8.5pt; margin: 0 0 3pt; }}
    .arch-node span {{ display: block; font-size: 7pt; color: #58707a; line-height: 1.35; }}
    .node-blue {{ background: #eaf2f6; }} .node-blue strong {{ color: #063f58; }}
    .node-green {{ background: #eaf5ee; }} .node-green strong {{ color: #007f3e; }}
    .node-yellow {{ background: #fff8d9; }} .node-yellow strong {{ color: #172b36; }}
    .arrows {{ text-align: center; font-size: 10pt; color: #007f3e; margin: 6pt 0 0; font-weight: bold; }}
    .page-break {{ page-break-before: always; }}
    .toc-item {{ font-size: 10pt; color: #172b36; margin: 2pt 0; }}
    .spacer {{ height: 7mm; }}
    .print-btn {{ position: fixed; top: 10px; right: 10px; z-index: 999; background: #007f3e; color: #fff; border: none; border-radius: 4px; padding: 8px 16px; font-size: 13px; cursor: pointer; }}
    @@media print {{ .print-btn {{ display: none; }} }}
</style></head><body>
<div class="print-btn" onclick="window.print()">Imprimir / Salvar como PDF</div>
<div class="page-header">{logo_img}<div class="title">SIGAC — Arquitetura da Solução</div></div><div class="page-footer">Documento técnico para validação do gestor · versão 2.2 · 2026</div>

<div class="cover-page" style="padding-top:30mm;">
  <div class="small">ARQUITETURA CORPORATIVA</div>
  <h1 style="font-size:23pt;margin-top:2pt;">SIGAC — Arquitetura da Solução</h1>
  <div class="subtitle">Sistema de Gestão de Acesso ao Armazenamento Científico</div>
  <div class="subtitle">Baseline técnico para decisão, construção, operação e governança</div>
  <div class="spacer"></div>
  {_table(["Controle do documento", "Valor"], [
    ["Versão", "2.2"], ["Status", "Para validação do gestor e arquitetura"],
    ["Escopo", "Primeira fase do SIGAC"], ["Autoridade de identidade", "CAV4 — grupos, papéis e permissões"],
    ["Persistência", "Aurora PostgreSQL"], ["Stack", "Next.js · FastAPI · SQLAlchemy · Alembic"],
  ])}
  <div class="spacer"></div>
  {diag_visao}
  <div class="callout"><b>Resumo executivo.</b> O SIGAC é uma aplicação web corporativa com frontend Next.js e backend FastAPI organizado em módulos e camadas. O CAV4 é a autoridade de autenticação e identidade; o Aurora PostgreSQL é a fonte persistente do sistema; o acesso às pastas é consultivo na primeira fase, sem upload ou manipulação de arquivos.</div>
</div>

<div class="page-break">
  <h1>Índice</h1>
  <div class="toc-item">1. Objetivo e escopo</div>
  <div class="toc-item" style="padding-left:14pt;">1.1. Princípios que governam a solução</div>
  <div class="toc-item" style="padding-left:14pt;">1.2. Leitura recomendada</div>
  <div class="toc-item">2. Estilo arquitetural</div>
  <div class="toc-item">3. Arquitetura do frontend</div>
  <div class="toc-item">4. Arquitetura do backend</div>
  <div class="toc-item">5. Integração e autenticação CAV4</div>
  <div class="toc-item">6. Autorização e perfis</div>
  <div class="toc-item" style="padding-left:14pt;">6.1. Cadeia de decisão de acesso</div>
  <div class="toc-item">7. Modelagem e persistência</div>
  <div class="toc-item">8. Pastas e permissões na primeira fase</div>
  <div class="toc-item">9. Segurança, auditoria e observabilidade</div>
  <div class="toc-item">10. Deploy e operação</div>
  <div class="toc-item">11. Decisões, riscos e melhorias</div>
  <div class="toc-item">12. Critérios de aceite arquitetural</div>
</div>

<div class="page-break">
  <h1>1. Objetivo e escopo</h1>
  <p>Este documento descreve a arquitetura implementada e as decisões técnicas do SIGAC, servindo como base para validação do gestor, evolução do produto e comunicação com infraestrutura, segurança e desenvolvimento.</p>
  <h2>1.1. Princípios que governam a solução</h2>
  <ul>
    <li>CAV4 é a autoridade de identidade: o SIGAC não inventa, ele interpreta os claims corporativos aprovados.</li>
    <li>Negação por padrão: usuário sem papel reconhecido não recebe acesso por fallback.</li>
    <li>Backend é a autoridade de autorização: o frontend pode ocultar ações, mas nunca concede permissão.</li>
    <li>Contratos estáveis: rotas, endpoints e regras de negócio são preservados durante a evolução visual.</li>
    <li>Observabilidade sem exposição: rastrear operações sem registrar credenciais, tokens ou dados sensíveis.</li>
    <li>Evolução incremental: separar o que está implementado do que depende de CAV4, DBA, infraestrutura ou decisão do gestor.</li>
  </ul>
  <h2>1.2. Leitura recomendada</h2>
  <p>Gestores podem concentrar-se nas seções 1, 5, 6, 10, 11 e 12. Arquitetura e desenvolvimento devem validar as seções 2, 3, 4 e 7. Segurança e infraestrutura devem validar as seções 5, 9 e 10. O documento não substitui os contratos oficiais do CAV4 nem a aprovação de acesso ao Aurora.</p>
  <h2>Escopo vigente da primeira fase</h2>
  <ul>
    <li>Autenticação corporativa pelo CAV4/OIDC.</li>
    <li>Consulta de grupos, roles, valores de informação e dados administrativos do usuário no CAV4.</li>
    <li>Cadastro e gestão de projetos, participantes, status, áreas responsáveis e relatórios conforme endpoints disponíveis.</li>
    <li>Listagem de pastas existentes no servidor corporativo e exibição de permissões de leitura/escrita.</li>
    <li>Auditoria de operações relevantes e observabilidade do backend.</li>
  </ul>
  <div class="callout"><b>Fora do escopo da primeira fase:</b> criação, exclusão ou renomeação de pastas; upload, download, edição ou exclusão de arquivos; alteração física de permissões no servidor de armazenamento.</div>
</div>

<div class="page-break">
  <h1>2. Estilo arquitetural</h1>
  <p>O sistema utiliza uma <b>arquitetura em camadas com organização modular por domínio</b> (Layered/Modular Architecture). A separação evita que transporte HTTP, regras de negócio, persistência e integrações externas fiquem misturados.</p>
  {_table(["Camada", "Responsabilidade", "Tecnologia/implementação"], [
    ["Apresentação", "Rotas HTTP, validação de entrada e resposta", "FastAPI routers; Next.js App Router"],
    ["Aplicação", "Casos de uso e orquestração", "Services por módulo"],
    ["Domínio", "Entidades, perfis, regras e autorização", "Modelos, schemas e guards"],
    ["Persistência", "Consultas e transações", "Repositories; SQLAlchemy async"],
    ["Infraestrutura", "CAV4, Aurora, logs, configuração", "httpx, PostgreSQL/asyncpg, Alembic"],
  ])}
  <div class="spacer"></div>
  {diag_separacao}
</div>

<div class="page-break">
  <h1>3. Arquitetura do frontend</h1>
  <p>O frontend utiliza Next.js com App Router, componentes React reutilizáveis e uma camada de cliente HTTP centralizada. O layout autenticado protege as páginas da aplicação e compõe sidebar, topbar, conteúdo e rodapé.</p>
  {_table(["Elemento", "Função"], [
    ["app/(app)/layout.tsx", "Layout autenticado, sessão e composição visual"],
    ["app/(app)/dashboard", "Visão executiva e indicadores"],
    ["app/(app)/projetos", "Lista, cadastro, detalhe, membros e explorador de pastas"],
    ["app/(app)/relatorios", "Consulta e exportação de relatórios"],
    ["app/(app)/logs", "Consulta da trilha de auditoria"],
    ["components/", "Componentes visuais, guards, formulários e navegação"],
    ["lib/api-client.ts", "Contrato HTTP único com o backend"],
    ["lib/types.ts", "Tipos de domínio consumidos pelo frontend"],
  ])}
  <div class="callout">Princípio adotado: o frontend controla apresentação, experiência e visibilidade inicial dos menus, mas a autorização efetiva deve sempre ser aplicada no backend. Ocultar um menu não substitui uma verificação de permissão na API.</div>
</div>

<div class="page-break">
  <h1>4. Arquitetura do backend</h1>
  <p>O backend é uma aplicação FastAPI modular. Cada domínio possui controllers, services, repositories, schemas e modelos quando necessário. O acesso ao banco deve ficar encapsulado nos repositories; services não devem depender de detalhes de HTTP.</p>
  {_table(["Módulo", "Responsabilidade principal"], [
    ["api/routes", "Autenticação CAV4, diretório CAV4, health e composição das rotas"],
    ["modules/users", "Usuários, perfis e identidade local"],
    ["modules/projects", "Projetos, participantes, estados e acesso"],
    ["modules/files", "Pastas e metadados consultivos"],
    ["modules/catalogs", "Áreas, perfis, módulos, permissões e catálogos"],
    ["modules/audit", "Registro e consulta da auditoria"],
    ["core", "Configuração, autorização, logs, CAV4 e sessões"],
    ["db", "Engine, modelos SQLAlchemy, seed e base declarativa"],
  ])}
</div>

<div class="page-break">
  <h1>5. Integração e autenticação CAV4</h1>
  <p>O fluxo segue Authorization Code/OIDC: primeiro o backend valida se já existe uma sessão CAV4 válida; nesse caso, resolve o perfil e redireciona diretamente para /dashboard. Sem sessão válida, o SIGAC inicia o login, o CAV4 autentica o usuário, o callback troca o código por tokens, valida o JWT e consulta os endpoints corporativos quando necessário. O backend então cria a sessão e redireciona o navegador para o frontend.</p>
  {diag_auth}
  <p>Endpoints consultivos implementados: grupos do usuário, information-values, dados administrativos, enterprise-groups e roles. Tokens não devem ser gravados em logs. O modo temporário em memória existe para contingência, mas perde sessões ao reiniciar e não é adequado para múltiplas instâncias.</p>
</div>

<div class="page-break">
  <h1>6. Autorização e perfis</h1>
  {_table(["Perfil", "Responsabilidade e acesso esperado"], [
    ["Administrador", "Acesso total ao SIGAC: projetos, perfis, menus, permissões locais, relatórios e auditoria; não altera permissões físicas de pastas"],
    ["Gerente", "Gestão operacional dos projetos sob sua responsabilidade e consulta de pastas/permissões; não inclui nem revoga usuários físicos"],
    ["Patrocinador", "Acompanhamento executivo e consulta dos projetos, mapas e relatórios autorizados"],
    ["Auditor", "Consulta de projetos, pastas, permissões e trilha de auditoria; sem alteração operacional"],
    ["Solicitante", "Não possui acesso ao SIGAC; utiliza somente a pasta física do servidor conforme autorização"],
  ])}
  <div class="callout">O CAV4 autentica e fornece a identidade corporativa. O perfil funcional é carregado do cadastro local no PostgreSQL Aurora pelo e-mail autenticado; grupos e claims do CAV4 não substituem o perfil local. Usuários fixos no seed são apenas bootstrap técnico.</div>
  <h2>6.1. Cadeia de decisão de acesso</h2>
  {diag_cav4}
  <p>Nesta fase, o CAV4 autentica e fornece a identidade validada. O e-mail localiza o usuário pré-cadastrado no banco SIGAC; o perfil e as permissões são carregados de users, profiles e profile_permissions. Papéis e grupos presentes nos claims CAV4 são informativos e não bloqueiam o login. A autorização real ocorre novamente em cada endpoint; portanto, alterações no menu não ampliam acesso.</p>
</div>

<div class="page-break">
  <h1>7. Modelagem e persistência</h1>
  <p>O modelo relacional utiliza PostgreSQL Aurora, chaves técnicas UUID, relacionamentos por chaves estrangeiras, índices para consultas frequentes e migrations versionadas pelo Alembic. O ORM SQLAlchemy representa a persistência; schemas Pydantic representam contratos de entrada e saída.</p>
  {diag_modelo}
  <p>Entidades principais: users, profiles, modules, permissions, profile_permissions, profile_modules, projects, project_members, folders, access_requests, activity_logs e catálogos. A tabela permission_matrix foi removida; a autorização permanece normalizada nas relações de perfil, módulo e permissão.</p>
</div>

<div class="page-break">
  <h1>8. Pastas e permissões na primeira fase</h1>
  <p>As pastas são listadas do servidor corporativo por integração. O SIGAC apresenta nome, caminho/identificador, projeto, grupos, usuários e nível de acesso quando fornecidos. Leitura e escrita são exibidas como informação de autorização; nenhuma operação física de escrita é executada pelo SIGAC nesta fase.</p>
</div>

<div class="page-break">
  <h1>9. Segurança, auditoria e observabilidade</h1>
  <ul>
    <li>CORS restrito às origens aprovadas; cookies e sessão com atributos seguros.</li>
    <li>Queries parametrizadas e validação de entrada.</li>
    <li>Logs estruturados/legíveis com request_id, método, rota, status e duração.</li>
    <li>Nunca registrar senha, client secret, access token ou conteúdo sensível do CAV4.</li>
    <li>Auditar login, logout, alterações de projeto, membros, solicitações, permissões e consultas administrativas.</li>
    <li>Health check deve diferenciar aplicação disponível de dependência de banco indisponível.</li>
  </ul>
</div>

<div class="page-break">
  <h1>10. Deploy e operação</h1>
  {diag_topologia}
  <p>Migrations devem ser executadas com alembic upgrade head por uma identidade com privilégio controlado. O startup da aplicação não deve criar schema automaticamente. Variáveis de ambiente devem ser injetadas pelo ambiente de execução; segredos não devem ser versionados.</p>
</div>

<div class="page-break">
  <h1>11. Decisões, riscos e melhorias</h1>
  {_table(["Tema", "Estado atual", "Próximo passo recomendado"], [
    ["Sessão temporária", "Contingência em memória", "Persistir sessão/token de forma segura e remover o modo temporário"],
    ["CAV4", "OIDC e consultas de diretório", "Formalizar mapeamento de claims/roles para perfis SIGAC"],
    ["Pastas", "Consulta/listagem", "Definir contrato oficial do servidor e cache somente se aprovado"],
    ["ORM", "SQLAlchemy + migrations", "Testar metadata contra schema PostgreSQL em CI"],
    ["Permissões", "Matriz por perfil e guards", "Centralizar policy engine e testes por endpoint"],
    ["Observabilidade", "Logs com request_id", "Centralizar logs, métricas e alertas operacionais"],
  ])}
</div>

<div class="page-break">
  <h1>12. Critérios de aceite arquitetural</h1>
  <ul>
    <li>O gestor aprova o escopo da primeira fase e confirma que não haverá operações de arquivos/pastas.</li>
    <li>Infraestrutura confirma conectividade VPN/VPC, Security Group, DNS e porta 5432.</li>
    <li>DBA aprova schema, grants e execução das migrations.</li>
    <li>Segurança aprova fluxo CAV4, cookies, CORS, logs e retenção de auditoria.</li>
    <li>Produto aprova matriz de perfis, menus e permissões.</li>
    <li>QA valida contratos frontend/backend, autenticação, autorização e principais fluxos.</li>
  </ul>
  <div class="spacer"></div>
  <hr style="border:none;border-top:1pt solid #007f3e;">
  <div class="spacer" style="height:4mm;"></div>
  <div class="small">Documento preparado a partir da implementação atual do frontend, backend, migrations, modelos, componentes e regras de negócio do SIGAC. Deve ser validado pelo gestor antes de ser considerado baseline oficial.</div>
</div>
</body></html>"""

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(html, encoding="utf-8")
    print(f"Generated {OUTPUT}")
    print("Abra o arquivo no navegador e pressione 'Imprimir / Salvar como PDF' ou Ctrl+P.")


if __name__ == "__main__":
    main()
