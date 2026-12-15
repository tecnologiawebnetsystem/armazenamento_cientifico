import json
import logging

from app.core.logging import JsonFormatter


def test_json_formatter_emits_request_diagnostics():
    record = logging.LogRecord(
        name="app.modules.projects.controller",
        level=logging.ERROR,
        pathname="/app/modules/projects/controller.py",
        lineno=42,
        msg="request_failed",
        args=(),
        exc_info=None,
    )
    record.request_id = "request-123"
    record.method = "POST"
    record.path = "/api/projects"
    record.status_code = 500
    record.duration_ms = 17.25
    record.error_type = "RuntimeError"
    record.funcName = "handle_project_request"

    payload = json.loads(JsonFormatter().format(record))

    assert payload["request_id"] == "request-123"
    assert payload["method"] == "POST"
    assert payload["path"] == "/api/projects"
    assert payload["status_code"] == 500
    assert payload["duration_ms"] == 17.25
    assert payload["error_type"] == "RuntimeError"
    assert payload["source"] == "/app/modules/projects/controller.py"
    assert payload["line"] == 42
    assert payload["function"] == "handle_project_request"
