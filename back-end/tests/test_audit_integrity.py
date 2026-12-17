from app.core.audit import mask_sensitive
from app.modules.audit.repository import GENESIS_HASH, _calculate_event_hash


def test_audit_hash_is_deterministic_and_bound_to_previous_hash():
    event = {"action": "project_read", "user_id": "USR-1", "result": "sucesso"}

    first = _calculate_event_hash(event, GENESIS_HASH)

    assert first == _calculate_event_hash(event, GENESIS_HASH)
    assert first != _calculate_event_hash(event, "f" * 64)
    assert first != _calculate_event_hash({**event, "result": "erro"}, GENESIS_HASH)


def test_sensitive_audit_values_are_redacted_recursively():
    details = {
        "email": "person@example.test",
        "dados": {"phone": "+55 11 99999-9999", "action": "read"},
        "token": "secret-token",
    }

    redacted = mask_sensitive(details)

    assert redacted == {
        "email": "[REDACTED]",
        "dados": {"phone": "[REDACTED]", "action": "read"},
        "token": "[REDACTED]",
    }
