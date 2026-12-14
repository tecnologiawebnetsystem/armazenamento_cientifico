from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = ROOT / "back-end/database/postgresql-schema.sql"
OUTPUT = ROOT / "docs/SIGAC-modelo-dados.html"
LOGO = ROOT / "public/images/petrobras-full-logo.png"

TABLE_USAGE = {
    "profiles": ("Perfis dos usuários e autorização", "app/login/page.tsx; app/(app)/layout.tsx; hooks/use-permissions.ts", "GET /api/auth/session; GET/PUT /api/permissions"),
    "users": ("Login, diretório, vínculos e auditoria", "app/login/page.tsx; app/(app)/projetos/; app/(app)/logs/page.tsx", "POST /api/auth/login; GET /api/auth/session; GET /api/users; GET /api/projects/{id}/members; GET /api/activity-logs"),
    "modules": ("Módulos e navegação", "app/(app)/layout.tsx; components/layout/app-sidebar.tsx; lib/nav-config.ts", "GET /api/auth/session; GET /api/permissions"),
    "permissions": ("Capacidades por módulo", "hooks/use-permissions.ts; componentes de administração", "GET/PUT /api/permissions"),
    "profile_permissions": ("Relação entre perfis e permissões", "hooks/use-permissions.ts", "GET/PUT /api/permissions"),
    "profile_modules": ("Módulos visíveis por perfil", "app/(app)/layout.tsx; components/layout/app-sidebar.tsx", "GET /api/auth/session; GET /api/permissions"),
    "project_statuses": ("Catálogo de status", "components/projects/new-project-form.tsx; app/(app)/relatorios/page.tsx", "GET /api/catalogos; GET /api/reports"),
    "project_types": ("Catálogo de tipos de projeto", "components/project-form.tsx; hooks/use-catalogs.ts", "GET /api/catalogos"),
    "responsible_areas": ("Áreas e geração de códigos", "components/projects/new-project-form.tsx; components/project-form.tsx", "GET /api/projects/areas; POST /api/projects"),
    "system_settings": ("Configurações da plataforma", "hooks/use-settings.ts", "GET /api/settings; PATCH /api/settings"),
    "report_types": ("Tipos de relatório", "app/(app)/relatorios/page.tsx", "GET /api/reports; GET /api/report-fields"),
    "report_fields": ("Campos configuráveis de relatórios", "app/(app)/relatorios/page.tsx; components/export-fields-dialog.tsx", "GET /api/report-fields"),
    "menus": ("Itens de menu e rotas", "components/layout/app-sidebar.tsx; lib/nav-config.ts", "GET /api/auth/session; GET /api/permissions"),
    "projects": ("Cadastro, gestão e relatórios", "app/(app)/projetos/page.tsx; app/(app)/projetos/novo/page.tsx; app/(app)/projetos/[id]/page.tsx", "GET/POST /api/projects; GET/PATCH/DELETE /api/projects/{id}; GET /api/reports; GET /api/dashboard/summary"),
    "project_members": ("Usuários vinculados aos projetos", "components/projects/project-members-tab.tsx; app/(app)/projetos/[id]/page.tsx", "GET /api/projects/{id}/members; GET /api/projects/{id}/access-map"),
    "folders": ("Pastas do projeto, somente leitura", "components/projects/project-file-explorer.tsx; app/(app)/projetos/[id]/page.tsx", "GET /api/folders?projectId={id}"),
    "access_requests": ("Solicitações de acesso", "components/administracao/access-requests-queue.tsx; app/(app)/projetos/[id]/page.tsx", "GET/POST /api/access-requests; PATCH /api/access-requests/{id}"),
    "activity_logs": ("Auditoria das operações", "app/(app)/logs/page.tsx; hooks/use-activity-logs.ts", "GET /api/activity-logs"),
}


def parse_schema(text: str) -> list[dict]:
    tables = []
    for match in re.finditer(r"CREATE TABLE(?: IF NOT EXISTS)?\s+([\w]+)\s*\((.*?)\);", text, re.IGNORECASE | re.DOTALL):
        name, body = match.groups()
        columns, pks, fks = [], [], []
        for raw in re.split(r",(?=\s*[A-Za-z_][\w]*\s)", body):
            line = raw.strip().rstrip(",")
            if not line:
                continue
            fk = re.search(r"FOREIGN KEY\s*\(([^)]+)\)\s*REFERENCES\s+([\w]+)\s*\(([^)]+)\)", line, re.IGNORECASE)
            pk = re.search(r"PRIMARY KEY\s*\(([^)]+)\)", line, re.IGNORECASE)
            if pk:
                pks.extend(column.strip() for column in pk.group(1).split(","))
            if line.upper().startswith(("CONSTRAINT", "PRIMARY KEY", "FOREIGN KEY", "UNIQUE", "CHECK")):
                if fk:
                    local_columns = [column.strip() for column in fk.group(1).split(",")]
                    target_columns = [column.strip() for column in fk.group(3).split(",")]
                    fks.extend(zip(local_columns, [fk.group(2)] * len(local_columns), target_columns))
                continue
            bits = line.split()
            if len(bits) < 2:
                continue
            col, typ = bits[0], bits[1]
            columns.append((col, typ, "NOT NULL" in line.upper()))
            if "PRIMARY KEY" in line.upper():
                pks.append(col)
            if fk:
                fks.append((col, fk.group(1), fk.group(2).strip()))
        tables.append({"name": name, "columns": columns, "pks": pks, "fks": fks})
    return tables


def _esc(text: str) -> str:
    return str(text).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _logo_data_uri() -> str:
    if LOGO.exists():
        import base64
        import imghdr
        mime = "image/" + {"png": "png", "jpg": "jpeg", "jpeg": "jpeg"}.get(imghdr.what(LOGO), "png")
        return f"data:{mime};base64,{base64.b64encode(LOGO.read_bytes()).decode()}"
    return ""


def _render_er_grid(tables: list[dict], title: str) -> str:
    html = f'<div class="er-grid"><h2>{_esc(title)}</h2>'
    for t in tables:
        visible = min(len(t["columns"]), 14)
        cols = ""
        for col, typ, required in t["columns"][:visible]:
            is_pk = col in t["pks"]
            label = f"PK {col} : {typ}" if is_pk else f"{col} : {typ}"
            if required and not is_pk:
                label += " *"
            cls = "pk" if is_pk else "col"
            cols += f'<div class="{cls}">{_esc(label)}</div>'
        note = f'<div class="er-box-note">+ {len(t["columns"]) - visible} campos</div>' if len(t["columns"]) > visible else ""
        html += f'<div class="er-box"><div class="er-box-header">{_esc(t["name"].upper())}</div><div class="er-box-rows">{cols}</div>{note}</div>'
    html += "</div>"
    return html


def _render_inventory(tables: list[dict]) -> str:
    html = ""
    for table in tables:
        fk_map = {col: (target, tcol) for col, target, tcol in table["fks"]}
        fields = []
        for col, typ, required in table["columns"]:
            markers = []
            if col in table["pks"]:
                markers.append("PK")
            if col in fk_map:
                target, tcol = fk_map[col]
                markers.append(f"FK &rarr; {target}.{tcol}")
            if required:
                markers.append("NOT NULL")
            suffix = f" ({'; '.join(markers)})" if markers else ""
            fields.append(f"<b>{_esc(col)}</b> &middot; {_esc(typ)}{_esc(suffix)}")
        purpose, fe, ep = TABLE_USAGE.get(table["name"], ("Uso não identificado no código atual", "&mdash;", "&mdash;"))
        html += (
            f'<div class="inv-table"><h2>{_esc(table["name"])}</h2>'
            f'<div class="inv-fields">{"<br>".join(fields)}</div>'
            f'<div class="inv-usage"><b>Finalidade:</b> {_esc(purpose)}<br>'
            f'<b>Frontend:</b> {_esc(fe)}<br><b>Endpoints:</b> {_esc(ep)}</div></div>'
        )
    return html


def main():
    tables = parse_schema(SCHEMA.read_text(encoding="utf-8"))
    if not tables:
        raise RuntimeError("Schema vazio: nenhum CREATE TABLE foi encontrado")

    logo_img = f'<img src="{_logo_data_uri()}" alt="Petrobras" style="height:7mm;position:absolute;top:2mm;left:0;">' if LOGO.exists() else ""

    er_pages = ""
    for i in range(0, len(tables), 3):
        group = tables[i : i + 3]
        title = f"Diagrama ER visual &middot; tabelas {i + 1}&ndash;{i + len(group)} de {len(tables)}"
        er_pages += (
            '<div class="page-break">'
            + _render_er_grid(group, title)
            + "</div>"
        )

    html = f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>SIGAC — Modelo de dados</title><style>
    @page {{ size: A4 landscape; margin: 18mm 16mm 14mm 16mm; @bottom-right {{ content: "Página " counter(page) " de " counter(pages); font-family: Arial, sans-serif; font-size: 7pt; color: #557064; }} }}
    body {{ font-family: Arial, sans-serif; color: #0b253e; margin: 0; padding: 0; }}
    .cover {{ padding-top: 40mm; }}
    .cover h1 {{ color: #0b253e; font-size: 22pt; margin: 0 0 4pt; }}
    .cover p {{ color: #5c6f7d; font-size: 10pt; margin: 0 0 14pt; }}
    .cover .info {{ color: #0b253e; font-size: 14pt; font-weight: bold; }}
    .cover .legend {{ color: #557064; font-size: 9pt; margin: 6pt 0 14pt; }}
    .er-grid h2 {{ color: #0b253e; font-size: 11pt; margin: 4pt 0; }}
    .er-grid {{ display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; margin: 8pt 0 20pt; }}
    .er-box {{ border: 0.6pt solid #0b253e; border-radius: 2pt; background: #fff; overflow: hidden; }}
    .er-box-header {{ background: #e8f1ec; padding: 4pt 5pt; font-weight: bold; font-size: 7.5pt; color: #0b253e; text-align: center; text-transform: uppercase; }}
    .er-box-rows {{ padding: 2pt 5pt 3pt; font-size: 6pt; line-height: 1.5; }}
    .er-box-rows .pk {{ font-weight: bold; }}
    .er-box-rows .col {{ color: #30443a; }}
    .er-box-note {{ font-size: 5.5pt; color: #557064; font-style: italic; padding: 1pt 5pt 2pt; }}
    .inv-table h2 {{ color: #0b253e; font-size: 11pt; margin: 12pt 0 2pt; }}
    .inv-fields {{ font-size: 8pt; color: #30443a; margin: 0 0 2pt; line-height: 1.55; }}
    .inv-fields b {{ color: #0b253e; }}
    .inv-usage {{ font-size: 7pt; color: #557064; margin: 0 0 10pt; line-height: 1.4; }}
    .inv-usage b {{ color: #0b253e; }}
    .page-break {{ page-break-before: always; }}
    .page-header {{ position: fixed; top: 0; left: 16mm; right: 16mm; height: 14mm; border-bottom: 1pt solid #007f3e; }}
    .page-header .title {{ position: absolute; top: 3.5mm; left: 33mm; font-size: 9pt; font-weight: bold; color: #0b253e; }}
    .print-btn {{ position: fixed; top: 10px; right: 10px; z-index: 999; background: #007f3e; color: #fff; border: none; border-radius: 4px; padding: 8px 16px; font-size: 13px; cursor: pointer; }}
    @@media print {{ .print-btn {{ display: none; }} }}
</style></head><body>
<div class="print-btn" onclick="window.print()">Imprimir / Salvar como PDF</div>
<div class="page-header">{logo_img}<div class="title">SIGAC — Sistema de Gestão de Acesso ao Armazenamento Científico</div></div>
<div class="cover">
  <h1>SIGAC — Tabelas e campos</h1>
  <p>Inventário das tabelas utilizadas pelo SIGAC, com campos físicos, chaves primárias, chaves estrangeiras, finalidade, páginas do frontend, arquivos e endpoints do backend.</p>
  <div class="info">Tabelas: {len(tables)}</div>
  <div class="legend">Legenda: PK = chave primária; * = campo obrigatório.</div>
</div>
<div class="page-break">{er_pages}</div>
<div class="page-break">
  <div class="inv-table"><h2>Inventário de tabelas e campos</h2></div>
  <div style="color:#557064;font-size:9pt;margin:0 0 14pt;">Campos físicos, PKs e FKs das tabelas utilizadas pelo SiGAC.</div>
  {_render_inventory(tables)}
</div>
</body></html>"""

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(html, encoding="utf-8")
    print(f"Generated {OUTPUT} with {len(tables)} tables")
    print("Abra o arquivo no navegador e pressione 'Imprimir / Salvar como PDF' ou Ctrl+P.")
