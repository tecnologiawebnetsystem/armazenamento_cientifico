from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class DatabricksQueryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    sql: str = Field(min_length=1, max_length=4000)
    ritm: str | None = Field(default=None, max_length=128)


class DatabricksRecordsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ok: bool = True
    columns: list[str] = Field(default_factory=list)
    rows: list[list[Any]] = Field(default_factory=list)
    sql: str = ""
