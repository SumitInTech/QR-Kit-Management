from pydantic import BaseModel
from typing import Optional
from datetime import datetime


class ComponentCreate(BaseModel):
    component_name: str
    component_code: Optional[str] = None
    description: Optional[str] = None
    has_qr_data: bool = True
    requires_upi: bool = False


class ComponentUpdate(BaseModel):
    component_name: Optional[str] = None
    description: Optional[str] = None
    requires_upi: Optional[bool] = None
    is_active: Optional[bool] = None


class ComponentResponse(BaseModel):
    id: str
    component_code: str
    component_name: str
    description: Optional[str] = None
    has_qr_data: bool = True
    requires_upi: bool = False
    is_system_defined: bool
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}
