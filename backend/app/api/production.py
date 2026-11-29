import uuid
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from datetime import datetime, timezone
from app.database.db import get_db
from app.models.production_run import ProductionRun, ProductionRunStatus
from app.models.lot import Lot
from app.models.kit_type import KitType
from app.models.kit import Kit, KitStatus
from app.schemas.production import ProductionRunCreate, ProductionRunResponse, ScanRequest, ScanResponse
from app.services.scan_service import process_scan, get_or_create_kit_qr
from app.utils.audit import log_event
from app.utils.sequences import generate_run_number

router = APIRouter()


@router.get("/production-runs", response_model=list[ProductionRunResponse])
def list_production_runs(status: str = None, db: Session = Depends(get_db)):
    q = db.query(ProductionRun)
    if status:
        q = q.filter_by(status=status.upper())
    runs = q.order_by(ProductionRun.created_at.desc()).all()
    result = []
    for r in runs:
        resp = ProductionRunResponse.model_validate(r)
        if r.lot:
            resp.lot_name = r.lot.name
            if r.lot.job:
                resp.job_code = r.lot.job.code
                if r.lot.job.client:
                    resp.client_name = r.lot.job.client.name
        if r.kit_type:
            resp.kit_type_code = r.kit_type.code
        result.append(resp)
    return result


@router.post("/production-runs", response_model=ProductionRunResponse, status_code=201)
def create_production_run(data: ProductionRunCreate, db: Session = Depends(get_db)):
    lot = db.query(Lot).filter_by(id=data.lot_id).first()
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found.")
    kit_type = db.query(KitType).filter_by(id=data.kit_type_id).first()
    if not kit_type:
        raise HTTPException(status_code=404, detail="Kit Type not found.")

    run_number = generate_run_number(db)
    run = ProductionRun(
        id=str(uuid.uuid4()),
        run_number=run_number,
        lot_id=data.lot_id,
        kit_type_id=data.kit_type_id,
        moq=data.moq,
        status=ProductionRunStatus.READY,
        notes=data.notes,
    )
    db.add(run)
    log_event(db, "PRODUCTION_RUN_CREATED", f"Production run {run_number} created (MOQ={data.moq})",
              entity_type="ProductionRun", entity_id=run.id, entity_reference=run_number)
    db.commit()
    db.refresh(run)

    resp = ProductionRunResponse.model_validate(run)
    resp.lot_name = lot.name
    if lot.job:
        resp.job_code = lot.job.code
        if lot.job.client:
            resp.client_name = lot.job.client.name
    resp.kit_type_code = kit_type.code
    return resp


@router.get("/production-runs/{run_id}", response_model=ProductionRunResponse)
def get_production_run(run_id: str, db: Session = Depends(get_db)):
    run = db.query(ProductionRun).filter_by(id=run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Production Run not found.")
    resp = ProductionRunResponse.model_validate(run)
    if run.lot:
        resp.lot_name = run.lot.name
        if run.lot.job:
            resp.job_code = run.lot.job.code
            if run.lot.job.client:
                resp.client_name = run.lot.job.client.name
    if run.kit_type:
        resp.kit_type_code = run.kit_type.code
    return resp


@router.post("/production-runs/{run_id}/start", response_model=ProductionRunResponse)
def start_production_run(run_id: str, db: Session = Depends(get_db)):
    run = db.query(ProductionRun).filter_by(id=run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Production Run not found.")
    if run.status not in (ProductionRunStatus.DRAFT, ProductionRunStatus.READY):
        raise HTTPException(status_code=400, detail=f"Cannot start a run with status '{run.status}'.")
    run.status = ProductionRunStatus.IN_PROGRESS
    run.started_at = datetime.now(timezone.utc)
    log_event(db, "PRODUCTION_STARTED", f"Production run {run.run_number} started",
              entity_type="ProductionRun", entity_id=run.id, entity_reference=run.run_number)
    db.commit()
    db.refresh(run)
    resp = ProductionRunResponse.model_validate(run)
    if run.lot:
        resp.lot_name = run.lot.name
        if run.lot.job:
            resp.job_code = run.lot.job.code
            if run.lot.job.client:
                resp.client_name = run.lot.job.client.name
    if run.kit_type:
        resp.kit_type_code = run.kit_type.code
    return resp


# ── Scans ─────────────────────────────────────────────────────────────────────

@router.post("/scans", response_model=ScanResponse)
def scan_qr(data: ScanRequest, db: Session = Depends(get_db)):
    try:
        result = process_scan(data.qr_code.strip(), data.production_run_id, db)
        return ScanResponse(**result)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Scan processing failed: {str(e)}")


# ── Kits ──────────────────────────────────────────────────────────────────────

@router.get("/kits")
def list_kits(production_run_id: str = None, status: str = None,
              page: int = Query(1, ge=1), page_size: int = Query(20, ge=1, le=100),
              db: Session = Depends(get_db)):
    q = db.query(Kit)
    if production_run_id:
        q = q.filter_by(production_run_id=production_run_id)
    if status:
        q = q.filter_by(status=status.upper())
    total = q.count()
    kits = q.order_by(Kit.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    items = []
    for k in kits:
        items.append({
            "id": k.id, "kit_number": k.kit_number,
            "production_run_id": k.production_run_id,
            "run_number": k.production_run.run_number if k.production_run else None,
            "master_box_id": k.master_box_id,
            "master_box_number": k.master_box.box_number if k.master_box else None,
            "status": k.status, "total_required": k.total_required,
            "total_consumed": k.total_consumed,
            "kit_qr_code": k.kit_qr.qr_code if k.kit_qr else None,
            "completed_at": k.completed_at.isoformat() if k.completed_at else None,
            "created_at": k.created_at.isoformat() if k.created_at else None,
        })
    return {"total": total, "page": page, "page_size": page_size,
            "total_pages": max(1, (total + page_size - 1) // page_size), "items": items}


@router.get("/kits/{kit_id}")
def get_kit(kit_id: str, db: Session = Depends(get_db)):
    kit = db.query(Kit).filter_by(id=kit_id).first()
    if not kit:
        raise HTTPException(status_code=404, detail="Kit not found.")
    # Ensure completed kits always have a printable Kit QR (backfill legacy kits)
    kit_qr = None
    if str(kit.status) == "COMPLETED":
        kit_qr = get_or_create_kit_qr(kit, db)
    elif kit.kit_qr:
        kit_qr = kit.kit_qr
    components = []
    for kc in kit.components:
        qr_code = None
        if kc.qr_record:
            qr_code = kc.qr_record[0].qr_code if kc.qr_record else None
        components.append({
            "id": kc.id,
            "component_type_name": kc.component_type.name if kc.component_type else None,
            "qr_code": qr_code,
            "scanned_at": kc.scanned_at.isoformat() if kc.scanned_at else None,
        })
    return {
        "id": kit.id, "kit_number": kit.kit_number,
        "production_run_id": kit.production_run_id,
        "run_number": kit.production_run.run_number if kit.production_run else None,
        "master_box_id": kit.master_box_id,
        "master_box_number": kit.master_box.box_number if kit.master_box else None,
        "status": kit.status, "total_required": kit.total_required,
        "total_consumed": kit.total_consumed, "components": components,
        "kit_qr_code": kit_qr.qr_code if kit_qr else None,
        "kit_qr_image": kit_qr.qr_image_base64 if kit_qr else None,
        "completed_at": kit.completed_at.isoformat() if kit.completed_at else None,
        "created_at": kit.created_at.isoformat() if kit.created_at else None,
    }
