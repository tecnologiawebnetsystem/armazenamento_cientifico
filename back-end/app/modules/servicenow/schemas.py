from datetime import datetime
from typing import Literal

from pydantic import UUID4, BaseModel, ConfigDict, Field


class RitmStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["Concluído"]


class RitmStatusUpdateResponse(BaseModel):
    status: Literal["Concluído"]
    updatedAt: str = Field(min_length=1)
    message: str = Field(min_length=1)


class RitmQueryLogOut(BaseModel):
    id: str
    ritmNumber: str
    timestamp: datetime
    status: Literal["Sucesso", "Não encontrado", "Falha de integração"]
    durationMs: int
    actor: str
    message: str
    correlationId: str


class RitmQueryLogPage(BaseModel):
    items: list[RitmQueryLogOut]
    page: int
    limit: int
    total: int
    totalPages: int


class RitmPresenceHeartbeatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_id: UUID4


class RitmPresenceAnalyst(BaseModel):
    key: str
    name: str


class RitmPresenceResponse(BaseModel):
    analysts: list[RitmPresenceAnalyst]
