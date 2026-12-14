from collections.abc import Mapping
from typing import Any, Final

from fastapi import HTTPException

# Perfis (profiles.id → profiles.role), alinhados ao CAV4 e a V00.00.02__INSERT_REFERENCE_DATA.sql:
# ADM → admin, ANL → analista, RES → responsavel, PAT → patrocinador, AUD → auditor, SOL → solicitante.
OFFICIAL_ROLES: Final = {"admin", "analista", "responsavel", "patrocinador", "auditor", "solicitante"}
LEGACY_ROLE_MAP: Final = {
    "administrador": "admin",
    "adm": "admin",
    "anl": "analista",
    "analyst": "analista",
    "res": "responsavel",
    "responsável": "responsavel",
    "pat": "patrocinador",
    "aud": "auditor",
    "sol": "solicitante",
}

# Capacidades que não dependem de permissão no banco (escopo de visualização).
ROLE_CAPABILITIES: Final[dict[str, frozenset[str]]] = {
    "admin": frozenset(),
    "analista": frozenset({"manage_members", "approve_access", "revoke_access", "all_projects", "all_folders"}),
    "responsavel": frozenset({"approve_access", "revoke_access", "all_projects", "all_folders", "project_scope", "folder_scope"}),
    "patrocinador": frozenset({"project_scope", "all_projects"}),
    "auditor": frozenset(),
    "solicitante": frozenset({"project_scope", "folder_scope"}),
}

# Perfis que enxergam todas as áreas de rede, independentemente de vínculo como gestor/membro.
GLOBAL_PROJECT_VIEW_ROLES: Final = frozenset({"analista", "patrocinador", "auditor", "responsavel"})

CAPABILITY_PERMISSION_MAP: Final[dict[str, str]] = {
    "read": "projeto.visualizar",
    "create": "projeto.criar",
    "update": "projeto.editar",
    "manage_users": "usuario.editar",
    "reports": "relatorio.exportar",
    "audit": "auditoria.visualizar",
    "access_map": "pesquisa.visualizar",
    "configure_modules": "administracao.modulos",
    "configure_parameters": "administracao.parametros",
    "servicenow_update": "integracao-servicenow",
    "delete": "projeto.excluir",
}


def has_capability(user: Any, capability: str) -> bool:
    permissions = user.get("permissions") if isinstance(user, Mapping) else getattr(user, "permissions", None)
    raw_role = user.get("role") if isinstance(user, Mapping) else getattr(user, "role", None)
    normalized_role = canonical_role(raw_role)
    role_capabilities = ROLE_CAPABILITIES.get(normalized_role)
    if capability in CAPABILITY_PERMISSION_MAP:
        if permissions is not None:
            required_permission = CAPABILITY_PERMISSION_MAP[capability]
            return required_permission in {str(permission) for permission in permissions}
        return False
    return capability in (role_capabilities or frozenset())


def require_capability(user: Any, capability: str) -> Any:
    if not has_capability(user, capability):
        raise HTTPException(status_code=403, detail="Usuário sem permissão para esta operação")
    return user


# TODO(verificar com a equipe de devs): sem referências no repositório (varredura de 2026-10-14);
# comentado em vez de excluído. Excluir depois da confirmação da equipe.
# def resolve_cav4_role(roles: list[str] | tuple[str, ...] | None) -> str | None:
#     """Converte os papéis do CAV4 no único perfil efetivo do SIGAC.
#
#     A ordem evita que a ordem dos claims do provedor altere a autorização.
#     Papéis desconhecidos não recebem acesso por fallback.
#     """
#     priority = ("admin", "analista", "responsavel", "patrocinador", "auditor", "solicitante")
#     canonical = {canonical_role(role) for role in (roles or [])}
#     return next((role for role in priority if role in canonical), None)


def role_capabilities(role: str | None) -> frozenset[str]:
    return ROLE_CAPABILITIES.get(canonical_role(role), frozenset())


# TODO(verificar com a equipe de devs): sem referências no repositório (varredura de 2026-10-14);
# comentado em vez de excluído. Excluir depois da confirmação da equipe.
# def is_official_role(role: str | None) -> bool:
#     return canonical_role(role) in OFFICIAL_ROLES
#
#
# def can_crud(user: Any) -> bool:
#     return has_capability(user, "create") or has_capability(user, "update") or has_capability(user, "delete")


def can_view_project(user: Any, project_user_ids: set[str] | None = None) -> bool:
    if has_capability(user, "all_projects"):
        return True
    user_id = str(user.get("id")) if isinstance(user, Mapping) else str(getattr(user, "id", ""))
    return user_id in (project_user_ids or set())


# TODO(verificar com a equipe de devs): sem referências no repositório (varredura de 2026-10-14);
# comentado em vez de excluído. Excluir depois da confirmação da equipe.
# def can_view_folder(user: Any, allowed_user_ids: set[str] | None = None) -> bool:
#     if has_capability(user, "all_folders"):
#         return True
#     user_id = str(user.get("id")) if isinstance(user, Mapping) else str(getattr(user, "id", ""))
#     return user_id in (allowed_user_ids or set())
#
#
# class AuthorizationError(HTTPException):
#     def __init__(self) -> None:
#         super().__init__(status_code=403, detail="Usuário sem permissão para esta operação")


def canonical_role(role: str | None) -> str:
    return LEGACY_ROLE_MAP.get((role or "").lower(), (role or "").lower())


def ensure_role(user: Any, *allowed_roles: str) -> Any:
    if isinstance(user, Mapping):
        raw_role = user.get("role")
    elif hasattr(user, "keys"):
        raw_role = user.get("role", None)
    else:
        raw_role = getattr(user, "role", None)
    role = canonical_role(raw_role)
    allowed = {canonical_role(item) for item in allowed_roles}
    if role not in allowed:
        raise HTTPException(status_code=403, detail="Usuário sem permissão para esta operação")
    return user


# TODO(verificar com a equipe de devs): sem referências no repositório (varredura de 2026-10-14);
# comentado em vez de excluído. Excluir depois da confirmação da equipe.
# def require_read(user: Any) -> Any:
#     return user


def is_administrator_user(user: Any) -> bool:
    if isinstance(user, Mapping):
        profile_id = user.get("profile_id") or user.get("perfilId")
        profile_name = user.get("profile_name") or user.get("perfilNome")
        role = user.get("role")
    else:
        profile_id = getattr(user, "profile_id", None) or getattr(user, "perfilId", None)
        profile_name = getattr(user, "profile_name", None) or getattr(user, "perfilNome", None)
        role = getattr(user, "role", None)

    if profile_id:
        return str(profile_id).strip().upper() == "ADM"
    return canonical_role(role or profile_name) == "admin"


def require_administrator(user: Any) -> Any:
    if not is_administrator_user(user):
        raise HTTPException(status_code=403, detail="Apenas administradores podem alterar a Administração.")
    return user


# TODO(verificar com a equipe de devs): sem referências no repositório (varredura de 2026-10-14);
# comentado em vez de excluído. Excluir depois da confirmação da equipe.
# def require_manage(user: Any) -> Any:
#     return ensure_role(user, "analista", "responsavel")
#
#
# def require_admin(user: Any) -> Any:
#     return ensure_role(user, "admin")
