from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, case
from sqlalchemy.orm import Session
from app.database.db import get_db
from app.models.audit_log import AuditLog
from app.models.qr_record import QRRecord, QRStatus
from app.models.kit import Kit, KitStatus
from app.models.master_box import MasterBox
from app.models.production_run import ProductionRun, ProductionRunStatus
from app.models.upload import Upload
from app.models.client import Client

router = APIRouter()


@router.get("/dashboard/stats")
def get_dashboard_stats(db: Session = Depends(get_db)):
    total_qr = db.query(QRRecord).filter(QRRecord.validation_status == "VALID").count()
    used_qr = db.query(QRRecord).filter(QRRecord.status == QRStatus.CONSUMED).count()
    completed_kits = db.query(Kit).filter(Kit.status == KitStatus.COMPLETED).count()
    master_boxes = db.query(MasterBox).count()
    active_runs = db.query(ProductionRun).filter(
        ProductionRun.status == ProductionRunStatus.IN_PROGRESS
    ).count()
    total_uploads = db.query(Upload).count()
    total_clients = db.query(Client).count()
    return {
        "total_qr": total_qr,
        "valid_qr": total_qr - used_qr,
        "used_qr": used_qr,
        "completed_kits": completed_kits,
        "master_boxes": master_boxes,
        "active_production_runs": active_runs,
        "total_uploads": total_uploads,
        "total_clients": total_clients,
    }


@router.get("/audit-logs")
def get_audit_logs(
    event_type: str = None,
    search: str = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    q = db.query(AuditLog)
    if event_type and event_type != "ALL":
        q = q.filter(AuditLog.event_type == event_type.upper())
    if search:
        q = q.filter(
            AuditLog.entity_reference.ilike(f"%{search}%") |
            AuditLog.description.ilike(f"%{search}%")
        )
    total = q.count()
    logs = q.order_by(AuditLog.created_at.desc()).offset((page - 1) * page_size).limit(page_size).all()
    items = [{
        "id": l.id, "event_type": l.event_type, "entity_type": l.entity_type,
        "entity_reference": l.entity_reference, "description": l.description,
        "status": l.status, "actor": l.actor,
        "created_at": l.created_at.isoformat() if l.created_at else None,
    } for l in logs]
    return {"total": total, "page": page, "page_size": page_size,
            "total_pages": max(1, (total + page_size - 1) // page_size), "items": items}


@router.get("/reports/qr-summary")
def qr_summary(db: Session = Depends(get_db)):
    return {
        "total_qr": db.query(QRRecord).count(),
        "available_qr": db.query(QRRecord).filter_by(status=QRStatus.AVAILABLE).count(),
        "consumed_qr": db.query(QRRecord).filter_by(status=QRStatus.CONSUMED).count(),
        "invalid_qr": db.query(QRRecord).filter_by(status=QRStatus.INVALID).count(),
        "duplicate_qr": db.query(QRRecord).filter_by(status=QRStatus.DUPLICATE).count(),
    }


@router.get("/reports/validation-summary")
def validation_summary(db: Session = Depends(get_db)):
    uploads = db.query(Upload).all()
    return {
        "total_uploads": len(uploads),
        "total_records": sum(u.total_rows or 0 for u in uploads),
        "valid_records": sum(u.valid_count or 0 for u in uploads),
        "duplicate_records": sum(u.duplicate_count or 0 for u in uploads),
        "empty_records": sum(u.empty_count or 0 for u in uploads),
        "invalid_records": sum(u.invalid_count or 0 for u in uploads),
    }


@router.get("/reports/production-summary")
def production_summary(db: Session = Depends(get_db)):
    runs = db.query(ProductionRun).all()
    return {
        "total_runs": len(runs),
        "active_runs": sum(1 for r in runs if r.status == ProductionRunStatus.IN_PROGRESS),
        "completed_runs": sum(1 for r in runs if r.status == ProductionRunStatus.COMPLETED),
        "total_kits": db.query(Kit).count(),
        "completed_kits": db.query(Kit).filter_by(status=KitStatus.COMPLETED).count(),
        "total_master_boxes": db.query(MasterBox).count(),
    }


@router.get("/reports/daily-throughput")
def daily_throughput(days: int = Query(14, ge=1, le=90), db: Session = Depends(get_db)):
    """Return daily kit and master-box production counts for chart visualization."""
    kit_rows = (
        db.query(
            func.date(Kit.created_at).label("day"),
            func.count(Kit.id).label("kits_created"),
            func.sum(case((Kit.status == KitStatus.COMPLETED, 1), else_=0)).label("kits_completed"),
        )
        .filter(Kit.created_at.isnot(None))
        .group_by(func.date(Kit.created_at))
        .order_by(func.date(Kit.created_at).desc())
        .limit(days)
        .all()
    )
    box_rows = (
        db.query(
            func.date(MasterBox.created_at).label("day"),
            func.count(MasterBox.id).label("master_boxes"),
        )
        .filter(MasterBox.created_at.isnot(None))
        .group_by(func.date(MasterBox.created_at))
        .all()
    )
    box_by_day = {str(r.day): int(r.master_boxes or 0) for r in box_rows if r.day}

    items = [
        {
            "date": str(r.day),
            "kits_created": int(r.kits_created or 0),
            "kits_completed": int(r.kits_completed or 0),
            "master_boxes": box_by_day.get(str(r.day), 0),
        }
        for r in reversed(kit_rows)
        if r.day
    ]
    return {"days": days, "items": items}


@router.post("/demo/reset")
def reset_demo(db: Session = Depends(get_db)):
    """Dev-only: reset all operational data, preserve seed config."""
    from app.models.traceability_event import TraceabilityEvent
    from app.models.kit import KitComponent
    from app.models.master_box import MasterQR
    db.query(TraceabilityEvent).delete()
    db.query(AuditLog).delete()
    db.query(QRRecord).filter(QRRecord.upload_id != None).delete()  # noqa
    db.query(KitComponent).delete()
    db.query(Kit).delete()
    db.query(MasterQR).delete()
    db.query(MasterBox).delete()
    db.query(ProductionRun).delete()
    db.query(Upload).delete()
    # Re-seed demo QRs
    db.commit()
    from app.database.seed import run_seed
    # Reset client guard so re-seed runs
    from app.models.client import Client
    # Only clear operational tables, not config
    # Re-seed QRs for the existing demo lot
    from app.models.lot import Lot
    from app.models.kit_type import ComponentType
    import uuid
    lot = db.query(Lot).filter_by(name="LOT-DEMO-001").first()
    if lot:
        comp_map = {c.name.upper(): c for c in db.query(ComponentType).all()}
        kit1_composition = [("L STANDEE", 1), ("POCKET QR", 1), ("QR STICKER", 2), ("REVIEW STICKER", 2)]
        counter = 1
        from app.models.upload import UploadStatus
        demo_upload = Upload(
            id=str(uuid.uuid4()), lot_id=lot.id, filename="demo_seed_data.xlsx",
            original_filename="demo_seed_data.xlsx", file_size=0, file_type="xlsx",
            sheet_count=1, total_rows=150, total_columns=4,
            detected_headers='["QR_CODE","BATCH_ID","COMPONENT","LOT"]',
            status=UploadStatus.IMPORTED, valid_count=150,
        )
        db.add(demo_upload)
        db.flush()
        from app.models.qr_record import QRStatus, ValidationStatus
        for kit_num in range(1, 26):
            for comp_name, qty in kit1_composition:
                ct = comp_map.get(comp_name.upper())
                if not ct:
                    continue
                for _ in range(qty):
                    qr = QRRecord(
                        id=str(uuid.uuid4()), upload_id=demo_upload.id, lot_id=lot.id,
                        component_type_id=ct.id, qr_code=f"DEMO-QR-{counter:05d}",
                        batch_id="BATCH-DEMO-001", row_number=counter, sheet_name="Sheet1",
                        status=QRStatus.AVAILABLE, validation_status=ValidationStatus.VALID,
                    )
                    db.add(qr)
                    counter += 1
        db.commit()
    return {"message": "Demo data reset successfully.", "demo_qr_count": 150}
