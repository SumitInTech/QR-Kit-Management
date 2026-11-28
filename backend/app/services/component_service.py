"""Component service: CRUD + delete protection."""
import re
from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.models.component import Component
from app.models.upload import Upload
from app.models.qr_record import QRRecord, QRStatus

CODE_RE = re.compile(r"^[A-Z0-9_]{2,50}$")


def normalize_code(raw: str) -> str:
    code = (raw or "").strip().upper().replace(" ", "_").replace("-", "_")
    code = re.sub(r"[^A-Z0-9_]", "", code)
    return code


def create_component(db: Session, name: str, code: str, description=None,
                     has_qr_data=True, requires_upi=False) -> Component:
    name = (name or "").strip()
    if not name or len(name) < 2 or len(name) > 100:
        raise HTTPException(status_code=422, detail="Component name must be 2-100 characters.")
    code = normalize_code(code or name)
    if not CODE_RE.match(code):
        raise HTTPException(status_code=422, detail="Component code must be A-Z, 0-9, underscore (2-50 chars).")
    exists = db.query(Component).filter(
        (Component.component_code == code) | (Component.component_name.ilike(name))
    ).filter(Component.is_active == True).first()  # noqa: E712
    if exists:
        raise HTTPException(status_code=409, detail="Component already exists. Please use another component name/code.")
    comp = Component(component_code=code, component_name=name, description=description,
                     has_qr_data=has_qr_data, requires_upi=requires_upi if has_qr_data else False,
                     is_system_defined=False, is_active=True)
    db.add(comp)
    db.commit()
    db.refresh(comp)
    # keep legacy ComponentType in sync for scanning/kit logic
    try:
        from app.models.kit_type import ComponentType
        if not db.query(ComponentType).filter_by(name=name.upper()).first():
            import uuid
            db.add(ComponentType(id=str(uuid.uuid4()), name=name.upper(),
                                 description=description or "Custom component"))
            db.commit()
    except Exception:
        db.rollback()
    return comp


def delete_component(db: Session, comp_id: str) -> dict:
    comp = db.query(Component).filter_by(id=comp_id).first()
    if not comp:
        raise HTTPException(status_code=404, detail="Component not found.")
    if comp.is_system_defined:
        raise HTTPException(status_code=400, detail="System components cannot be permanently deleted. Deactivate instead.")
    uploads = db.query(Upload).filter_by(component_id=comp.id).count()
    records = db.query(QRRecord).filter_by(component_id=comp.id).count()
    consumed = db.query(QRRecord).filter_by(component_id=comp.id, status=QRStatus.CONSUMED.value if hasattr(QRStatus.CONSUMED, "value") else "CONSUMED").count()
    kit_refs = 0
    try:
        from app.models.kit_type import KitTypeComponent, ComponentType
        ct = db.query(ComponentType).filter_by(name=comp.component_name.upper()).first()
        if ct:
            kit_refs = db.query(KitTypeComponent).filter_by(component_type_id=ct.id).count()
    except Exception:
        pass
    if uploads > 0 or records > 0 or consumed > 0 or kit_refs > 0:
        comp.is_active = False
        db.commit()
        raise HTTPException(status_code=409, detail="Cannot permanently delete. Component is referenced by existing configuration/data. Deactivated instead.")
    db.delete(comp)
    db.commit()
    return {"deleted": True}
