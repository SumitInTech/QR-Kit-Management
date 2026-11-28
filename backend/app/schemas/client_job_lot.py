from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime


class ClientBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    code: str = Field(..., min_length=1, max_length=50)
    description: Optional[str] = None


class ClientCreate(ClientBase):
    pass


class ClientUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None


class ClientResponse(ClientBase):
    id: str
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


# ── Job ──────────────────────────────────────────────────────────────────────

class JobBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    code: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = None


class JobCreate(JobBase):
    client_id: str


class JobResponse(JobBase):
    id: str
    client_id: str
    client_name: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Lot ──────────────────────────────────────────────────────────────────────

class LotBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    reference: Optional[str] = None
    description: Optional[str] = None


class LotCreate(LotBase):
    job_id: str


class LotResponse(LotBase):
    id: str
    job_id: str
    job_code: Optional[str] = None
    client_name: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}
