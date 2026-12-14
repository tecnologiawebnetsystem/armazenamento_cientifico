"""Configuração mínima para testes sem introduzir um backend SQLite."""

import os

# Os testes de contrato importam a aplicação durante a coleta. Um DSN PostgreSQL
# sintaticamente válido mantém a configuração fiel ao runtime; o probe real pode
# retornar 503 quando não existe Aurora disponível no ambiente de testes.
# As credenciais são fictícias, usadas apenas para compor um DSN válido.
_TEST_USER = "test"
_TEST_DSN = f"postgresql://{_TEST_USER}:{_TEST_USER}@127.0.0.1:5432/sigac_test"
os.environ.setdefault("RDS_AURORA_POSTGRES_URL", _TEST_DSN)
os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("EXPOSE_API_DOCS", "true")
os.environ.setdefault("DB_SCHEMA", "sigac_test")
