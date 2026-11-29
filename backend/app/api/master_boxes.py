from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.database.db import get_db
from app.models.master_box import MasterBox
from app.models.kit import Kit
from app.services.scan_service import refresh_master_qr_image

router = APIRouter()


@router.get("/master-boxes")
def list_master_boxes(page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                       db: Session = Depends(get_db)):
    q = db.query(MasterBox).order_by(MasterBox.created_at.desc())
    total = q.count()
    boxes = q.offset((page - 1) * page_size).limit(page_size).all()
    items = []
    for b in boxes:
        run = b.production_run
        lot = run.lot if run else None
        job = lot.job if lot else None
        client = job.client if job else None
        mqr = b.master_qr
        items.append({
            "id": b.id, "box_number": b.box_number,
            "production_run_id": b.production_run_id,
            "run_number": run.run_number if run else None,
            "kit_type_code": run.kit_type.code if run and run.kit_type else None,
            "client_name": client.name if client else None,
            "job_code": job.code if job else None,
            "lot_name": lot.name if lot else None,
            "kit_count": b.kit_count, "moq": b.moq, "status": b.status,
            "master_qr_code": mqr.qr_code if mqr else None,
            "master_qr_image": mqr.qr_image_base64 if mqr else None,
            "created_at": b.created_at.isoformat() if b.created_at else None,
        })
    return {"total": total, "page": page, "page_size": page_size,
            "total_pages": max(1, (total + page_size - 1) // page_size), "items": items}


@router.get("/master-boxes/{box_id}")
def get_master_box(box_id: str, db: Session = Depends(get_db)):
    box = db.query(MasterBox).filter_by(id=box_id).first()
    if not box:
        raise HTTPException(status_code=404, detail="Master Box not found.")
    refresh_master_qr_image(box, db)
    run = box.production_run
    lot = run.lot if run else None
    job = lot.job if lot else None
    client = job.client if job else None
    mqr = box.master_qr
    return {
        "id": box.id, "box_number": box.box_number,
        "production_run_id": box.production_run_id,
        "run_number": run.run_number if run else None,
        "kit_type_code": run.kit_type.code if run and run.kit_type else None,
        "client_name": client.name if client else None,
        "job_code": job.code if job else None,
        "lot_name": lot.name if lot else None,
        "kit_count": box.kit_count, "moq": box.moq, "status": box.status,
        "master_qr_code": mqr.qr_code if mqr else None,
        "master_qr_image": mqr.qr_image_base64 if mqr else None,
        "created_at": box.created_at.isoformat() if box.created_at else None,
    }


@router.get("/master-boxes/{box_id}/kits")
def get_master_box_kits(box_id: str, page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
                         db: Session = Depends(get_db)):
    box = db.query(MasterBox).filter_by(id=box_id).first()
    if not box:
        raise HTTPException(status_code=404, detail="Master Box not found.")
    q = db.query(Kit).filter_by(master_box_id=box_id).order_by(Kit.completed_at)
    total = q.count()
    kits = q.offset((page - 1) * page_size).limit(page_size).all()
    items = [{"id": k.id, "kit_number": k.kit_number, "status": k.status,
               "total_consumed": k.total_consumed, "total_required": k.total_required,
               "kit_qr_code": k.kit_qr.qr_code if k.kit_qr else None,
               "completed_at": k.completed_at.isoformat() if k.completed_at else None} for k in kits]
    return {"box_number": box.box_number, "kit_count": box.kit_count, "total": total,
            "page": page, "page_size": page_size,
            "total_pages": max(1, (total + page_size - 1) // page_size), "kits": items}
