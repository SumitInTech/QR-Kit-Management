from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.database.db import get_db
from app.models.qr_record import QRRecord
from app.models.kit import Kit, KitComponent, KitQR
from app.models.master_box import MasterBox, MasterQR
from app.models.production_run import ProductionRun
from app.models.traceability_event import TraceabilityEvent

router = APIRouter()


def _kit_component_summary(kit: Kit) -> str:
    """Compact 'QR STICKER x2, REVIEW STICKER x2' summary for a kit."""
    counts = {}
    for kc in kit.components:
        name = kc.component_type.name if kc.component_type else "Unknown"
        counts[name] = counts.get(name, 0) + 1
    return ", ".join(f"{name} x{qty}" for name, qty in sorted(counts.items()))


@router.get("/traceability")
def search_traceability(q: str = Query(..., min_length=1), db: Session = Depends(get_db)):
    q = q.strip()
    result = None

    # Try QR record
    qr_record = db.query(QRRecord).filter(QRRecord.qr_code == q).first()
    if qr_record:
        kit = None
        if qr_record.kit_component_id:
            kc = db.query(KitComponent).filter_by(id=qr_record.kit_component_id).first()
            if kc:
                kit = db.query(Kit).filter_by(id=kc.kit_id).first()
        result = _build_from_qr(qr_record, kit, db)

    # Try Kit number
    if not result:
        kit = db.query(Kit).filter(Kit.kit_number == q).first()
        if kit:
            result = _build_from_kit(kit, db)

    # Try Master Box number
    if not result:
        box = db.query(MasterBox).filter(MasterBox.box_number == q).first()
        if box:
            result = _build_from_box(box, db)

    # Try Master QR code (scan the printed Master QR label)
    if not result:
        mqr = db.query(MasterQR).filter(MasterQR.qr_code == q).first()
        if mqr and mqr.master_box:
            result = _build_from_box(mqr.master_box, db)

    # Try Kit QR code (scan the printed Kit label)
    if not result:
        kqr = db.query(KitQR).filter(KitQR.qr_code == q).first()
        if kqr and kqr.kit:
            result = _build_from_kit(kqr.kit, db)

    # Try Production Run
    if not result:
        run = db.query(ProductionRun).filter(ProductionRun.run_number == q).first()
        if run:
            result = _build_from_run(run, db)

    if not result:
        return {"query": q, "found": False, "message": f"No record found for '{q}'."}

    # Get timeline events
    from sqlalchemy import or_ as _or
    events_query = db.query(TraceabilityEvent)
    if result.get("qr_id"):
        events_query = events_query.filter(TraceabilityEvent.qr_record_id == result["qr_id"])
    elif result.get("kit_id"):
        events_query = events_query.filter(TraceabilityEvent.kit_id == result["kit_id"])
    elif result.get("box_id"):
        box_id = result["box_id"]
        # Resolve kit ids for full kit history inside this box
        kit_rows = db.query(Kit).filter(Kit.master_box_id == box_id).all() if box_id else []
        kit_id_list = [k.id for k in kit_rows]
        if kit_id_list:
            events_query = events_query.filter(
                _or(
                    TraceabilityEvent.master_box_id == box_id,
                    TraceabilityEvent.kit_id.in_(kit_id_list),
                )
            )
        else:
            events_query = events_query.filter(TraceabilityEvent.master_box_id == box_id)

    events = events_query.order_by(TraceabilityEvent.created_at).all()
    timeline = [{"event_type": e.event_type, "description": e.description,
                 "timestamp": e.created_at.isoformat() if e.created_at else None} for e in events]

    # Synthesize KIT_ADDED_TO_BOX entries so box timeline shows each kit joining
    if result.get("box_id") and result.get("kits"):
        for k in result["kits"]:
            ts = k.get("completed_at")
            if ts:
                timeline.append({
                    "event_type": "KIT_ADDED_TO_BOX",
                    "description": f"Kit {k.get('kit_number')} added to box {result.get('master_box_number')} ({k.get('component_summary') or ''}).".strip(),
                    "timestamp": ts,
                })

    # Also include upload/validation events from audit log
    from app.models.audit_log import AuditLog
    if result.get("qr_code"):
        audit_events = db.query(AuditLog).filter(
            AuditLog.entity_reference == result["qr_code"]
        ).order_by(AuditLog.created_at).all()
        for ae in audit_events:
            timeline.append({"event_type": ae.event_type, "description": ae.description,
                              "timestamp": ae.created_at.isoformat() if ae.created_at else None})
    timeline = [t for t in timeline if t.get("timestamp")]
    timeline.sort(key=lambda x: x["timestamp"])

    result["timeline"] = timeline
    result["found"] = True
    result["query"] = q
    return result


def _build_from_qr(qr_record, kit, db):
    box = kit.master_box if kit else None
    run = kit.production_run if kit else None
    lot = run.lot if run else None
    job = lot.job if lot else None
    client = job.client if job else None
    return {
        "qr_id": qr_record.id,
        "query_type": "QR",
        "qr_code": qr_record.qr_code,
        "component_name": qr_record.component_type.name if qr_record.component_type else None,
        "qr_status": qr_record.status,
        "kit_id": kit.id if kit else None,
        "kit_number": kit.kit_number if kit else None,
        "kit_status": kit.status if kit else None,
        "kit_qr_code": kit.kit_qr.qr_code if kit and kit.kit_qr else None,
        "master_box_id": box.id if box else None,
        "master_box_number": box.box_number if box else None,
        "master_qr_code": box.master_qr.qr_code if box and box.master_qr else None,
        "run_number": run.run_number if run else None,
        "client_name": client.name if client else None,
        "job_code": job.code if job else None,
        "lot_name": lot.name if lot else None,
    }


def _build_from_kit(kit, db):
    box = kit.master_box
    run = kit.production_run
    lot = run.lot if run else None
    job = lot.job if lot else None
    client = job.client if job else None
    # Backfill printable Kit QR for kits completed before this feature existed
    if str(kit.status) == "COMPLETED" and not kit.kit_qr:
        from app.services.scan_service import get_or_create_kit_qr
        get_or_create_kit_qr(kit, db)
    components = []
    for kc in kit.components:
        qr_code = None
        if kc.qr_record:
            qr_code = kc.qr_record[0].qr_code if kc.qr_record else None
        components.append({
            "component_type_name": kc.component_type.name if kc.component_type else None,
            "qr_code": qr_code,
            "scanned_at": kc.scanned_at.isoformat() if kc.scanned_at else None,
        })
    return {
        "kit_id": kit.id,
        "query_type": "KIT",
        "kit_number": kit.kit_number,
        "kit_status": kit.status,
        "kit_qr_code": kit.kit_qr.qr_code if kit.kit_qr else None,
        "kit_qr_image": kit.kit_qr.qr_image_base64 if kit.kit_qr else None,
        "components": components,
        "component_summary": _kit_component_summary(kit),
        "master_box_id": box.id if box else None,
        "master_box_number": box.box_number if box else None,
        "master_qr_code": box.master_qr.qr_code if box and box.master_qr else None,
        "run_number": run.run_number if run else None,
        "client_name": client.name if client else None,
        "job_code": job.code if job else None,
        "lot_name": lot.name if lot else None,
    }


def _build_from_box(box, db):
    run = box.production_run
    lot = run.lot if run else None
    job = lot.job if lot else None
    client = job.client if job else None
    kits = (
        db.query(Kit)
        .filter(Kit.master_box_id == box.id)
        .order_by(Kit.completed_at)
        .all()
    )
    # Ensure the Master QR image carries the trace-URL payload for phone scanners
    from app.services.scan_service import refresh_master_qr_image
    refresh_master_qr_image(box, db)
    kit_list = []
    component_totals = {}
    for k in kits:
        if str(k.status) == "COMPLETED" and not k.kit_qr:
            from app.services.scan_service import get_or_create_kit_qr
            get_or_create_kit_qr(k, db)
        summary = _kit_component_summary(k)
        for kc in k.components:
            name = kc.component_type.name if kc.component_type else "Unknown"
            component_totals[name] = component_totals.get(name, 0) + 1
        kit_list.append({
            "kit_number": k.kit_number,
            "kit_status": k.status,
            "kit_qr_code": k.kit_qr.qr_code if k.kit_qr else None,
            "total_consumed": k.total_consumed,
            "total_required": k.total_required,
            "component_summary": summary,
            "completed_at": k.completed_at.isoformat() if k.completed_at else None,
        })
    return {
        "box_id": box.id,
        "query_type": "BOX",
        "master_box_number": box.box_number,
        "master_qr_code": box.master_qr.qr_code if box.master_qr else None,
        "master_qr_image": box.master_qr.qr_image_base64 if box.master_qr else None,
        "kit_count": box.kit_count,
        "kits": kit_list,
        "component_totals": component_totals,
        "run_number": run.run_number if run else None,
        "client_name": client.name if client else None,
        "job_code": job.code if job else None,
        "lot_name": lot.name if lot else None,
    }


def _build_from_run(run, db):
    lot = run.lot
    job = lot.job if lot else None
    client = job.client if job else None
    return {
        "query_type": "RUN",
        "run_number": run.run_number,
        "run_status": run.status,
        "client_name": client.name if client else None,
        "job_code": job.code if job else None,
        "lot_name": lot.name if lot else None,
    }
