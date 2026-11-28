from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime


class ComponentTypeResponse(BaseModel):
    id: str
    name: str
    description: Optional[str] = None

    model_config = {"from_attributes": True}


class KitTypeComponentResponse(BaseModel):
    id: str
    component_type: ComponentTypeResponse
    quantity: int
    sequence: int

    model_config = {"from_attributes": True}


class KitTypeResponse(BaseModel):
    id: str
    name: str
    code: str
    description: Optional[str] = None
    total_components: int
    components: List[KitTypeComponentResponse] = []
    created_at: datetime

    model_config = {"from_attributes": True}


class KitTypeListResponse(BaseModel):
    id: str
    name: str
    code: str
    total_components: int
    description: Optional[str] = None

    model_config = {"from_attributes": True}
