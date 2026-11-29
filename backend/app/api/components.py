from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database.db import get_db
from app.models.component import Component
from app.schemas.component import ComponentCreate, ComponentUpdate, ComponentResponse
from app.services import component_service

router = APIRouter()


@router.get("/components", response_model=list[ComponentResponse])
def list_components(active_only: bool = True, db: Session = Depends(get_db)):
    q = db.query(Component)
    if active_only:
        q = q.filter_by(is_active=True)
    return q.order_by(Component.is_system_defined.desc(), Component.component_name).all()


@router.post("/components", response_model=ComponentResponse, status_code=201)
def create_component(payload: ComponentCreate, db: Session = Depends(get_db)):
    return component_service.create_component(db, name=payload.component_name, code=payload.component_code or payload.component_name,
                                              description=payload.description, has_qr_data=payload.has_qr_data,
                                              requires_upi=payload.requires_upi)


@router.patch("/components/{comp_id}", response_model=ComponentResponse)
def update_component(comp_id: str, payload: ComponentUpdate, db: Session = Depends(get_db)):
    c = db.query(Component).filter_by(id=comp_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Component not found.")
    if payload.component_name:
        c.component_name = payload.component_name.strip()
    if payload.description is not None:
        c.description = payload.description
    if payload.requires_upi is not None:
        c.requires_upi = payload.requires_upi
    if payload.is_active is not None:
        c.is_active = payload.is_active
    db.commit()
    db.refresh(c)
    return c


@router.delete("/components/{comp_id}")
def delete_component(comp_id: str, db: Session = Depends(get_db)):
    return component_service.delete_component(db, comp_id)
