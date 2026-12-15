from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class DatabricksRecordsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ok: bool = True
    columns: list[str] = Field(default_factory=list)
    rows: list[list[Any]] = Field(default_factory=list)
