from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.core.authorization import (
    canonical_role,
    ensure_role,
    has_capability,
    require_administrator,
    require_capability,
)


def test_responsible_is_allowed_to_manage():
    user = SimpleNamespace(role="responsavel")
    assert ensure_role(user, "analista", "responsavel") is user


def test_read_only_role_is_denied_from_management():
    with pytest.raises(HTTPException) as error:
        ensure_role(SimpleNamespace(role="auditor"), "analista", "responsavel")
    assert error.value.status_code == 403


def test_only_analyst_passes_analyst_check():
    with pytest.raises(HTTPException) as error:
        ensure_role(SimpleNamespace(role="responsavel"), "analista")
    assert error.value.status_code == 403


@pytest.mark.parametrize(
    ("legacy", "current"),
    [("adm", "admin"), ("Responsável", "responsavel"), ("ANL", "analista")],
)
def test_legacy_roles_map_to_current_profiles(legacy, current):
    assert canonical_role(legacy) == current


def test_sponsor_can_read_but_cannot_audit():
    user = {"role": "patrocinador", "permissions": ["projeto.visualizar"]}
    assert has_capability(user, "read") is True
    assert has_capability(user, "audit") is False
    with pytest.raises(HTTPException) as error:
        require_capability(user, "audit")
    assert error.value.status_code == 403


def test_auditor_can_audit_but_cannot_manage_projects():
    user = {"role": "auditor", "permissions": ["projeto.visualizar", "auditoria.visualizar"]}
    assert has_capability(user, "audit") is True
    assert has_capability(user, "create") is False


def test_missing_capability_returns_403():
    with pytest.raises(HTTPException) as error:
        require_capability({"role": "solicitante", "permissions": []}, "reports")
    assert error.value.status_code == 403


def test_administrator_can_manage_configuration_by_profile_id():
    user = {"profile_id": "ADM", "profile_name": "Administrador", "role": "admin"}
    assert require_administrator(user) is user


def test_only_administrator_can_manage_configuration():
    with pytest.raises(HTTPException) as error:
        require_administrator({"profile_id": "ANL", "profile_name": "Analista", "role": "analista"})
    assert error.value.status_code == 403
    assert error.value.detail == "Apenas administradores podem alterar a Administração."


def test_administrator_capabilities_come_from_admin_permissions():
    admin = {"role": "admin", "permissions": ["administracao.modulos", "administracao.parametros"]}
    assert has_capability(admin, "configure_modules") and has_capability(admin, "configure_parameters")
    assert not has_capability(admin, "read") and not has_capability(admin, "all_projects")
    analyst = {"role": "analista", "permissions": ["projeto.visualizar"]}
    assert not has_capability(analyst, "configure_modules") and has_capability(analyst, "all_projects")
