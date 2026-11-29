from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.database.db import get_db
from app.models.kit_type import KitType
from app.schemas.kit_type import KitTypeResponse, KitTypeListResponse
from fastapi import HTTPException

router = APIRouter()


@router.get("/kit-types", response_model=list[KitTypeListResponse])
def list_kit_types(db: Session = Depends(get_db)):
    return db.query(KitType).order_by(KitType.code).all()


@router.get("/kit-types/{kit_type_id}", response_model=KitTypeResponse)
def get_kit_type(kit_type_id: str, db: Session = Depends(get_db)):
    kt = db.query(KitType).filter_by(id=kit_type_id).first()
    if not kt:
        raise HTTPException(status_code=404, detail="Kit Type not found.")
    return kt
