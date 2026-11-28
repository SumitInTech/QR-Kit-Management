"""Upload service: component-aware save, validate (transactional), register, replace, remove."""
import os, uuid, json
from datetime import datetime
from sqlalchemy.orm import Session
from fastapi import UploadFile, HTTPException
from app.models.upload import Upload, UploadStatus
from app.models.qr_record import QRRecord, QRStatus, ValidationStatus
from app.models.lot import Lot
from app.models.component import Component
from app.models.kit_type import ComponentType
from app.processors.file_processor import validate_file_type, get_file_metadata, get_sheet_preview, extract_all_rows, FileProcessorError
from app.validators.data_validator import validate_rows
from app.utils.audit import log_event

UPLOAD_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "uploads")
os.makedirs(UPLOAD_DIR, exist_ok=True)


def _comp(db, component_id):
    if not component_id:
        return None
    c = db.query(Component).filter_by(id=component_id, is_active=True).first()
    if not c:
        raise HTTPException(status_code=404, detail="Component slot not found or inactive.")
    return c


def save_upload_file(file: UploadFile, db: Session, lot_id: str, component_id: str = None) -> Upload:
    lot = db.query(Lot).filter_by(id=lot_id).first()
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found.")
    comp = _comp(db, component_id) if component_id else None
    content = file.file.read()
    try:
        ext, ftype = validate_file_type(file.filename, file.content_type or "", len(content))
    except FileProcessorError as e:
        raise HTTPException(status_code=422, detail=str(e))
    safe = f"{uuid.uuid4()}{ext}"
    with open(os.path.join(UPLOAD_DIR, safe), "wb") as f:
        f.write(content)
    try:
        meta = get_file_metadata(os.path.join(UPLOAD_DIR, safe), ext)
    except FileProcessorError as e:
        os.remove(os.path.join(UPLOAD_DIR, safe))
        raise HTTPException(status_code=422, detail=str(e))
    # NOTE: old datasets are archived only AFTER the new file validates
    # (see run_validation success path). A failed upload must never
    # destroy the previous good dataset.
    up = Upload(id=str(uuid.uuid4()), lot_id=lot_id, component_id=comp.id if comp else None,
                filename=safe, stored_filename=safe, original_filename=file.filename,
                file_size=len(content), file_type=ftype, sheet_count=meta["sheet_count"],
                total_rows=meta["total_rows"], record_count=meta["total_rows"],
                total_columns=meta["total_columns"], detected_headers=json.dumps(meta["detected_headers"]),
                status=UploadStatus.PENDING.value if hasattr(UploadStatus.PENDING, "value") else "PENDING")
    db.add(up)
    db.commit()
    db.refresh(up)
    log_event(db, "FILE_UPLOADED", f"File '{file.filename}' uploaded for {comp.component_name if comp else 'general'}",
              entity_type="Upload", entity_id=up.id, entity_reference=up.original_filename)
    db.commit()
    return up


def get_preview(upload, sheet_name, page, page_size):
    return get_sheet_preview(os.path.join(UPLOAD_DIR, upload.filename), f".{upload.file_type}", sheet_name, page, page_size)


def _resolve_ct(name, comp_map):
    if not name:
        return None
    key = name.upper().strip()
    if key in comp_map:
        return comp_map[key]
    import re
    base = re.sub(r"[\s_\-]*[12]$", "", key).strip()
    if base in comp_map:
        return comp_map[base]
    return None


def _persist_result(db, upload, result, comp):
    db.query(QRRecord).filter(QRRecord.upload_id == upload.id).delete()
    db.flush()
    comp_map = {c.name.upper(): c for c in db.query(ComponentType).all()}
    err_maps = []
    for err in result.errors:
        qv = err.get("qr_code") or f"EMPTY-ROW-{err.get('row_number', 0)}"
        cn = (err.get("component") or "").upper() or (comp.component_name.upper() if comp else None)
        ct = _resolve_ct(cn, comp_map) if cn else None
        vs = err["error_type"]
        st = QRStatus.DUPLICATE.value if vs in ("DUPLICATE", "DB_DUPLICATE", "CROSS_DUPLICATE") else QRStatus.INVALID.value
        err_maps.append({"id": str(uuid.uuid4()), "upload_id": upload.id, "lot_id": upload.lot_id,
                        "component_type_id": ct.id if ct else None,
                        "component_id": comp.id if comp else None,
                        "qr_code": qv, "qr_id": qv, "upi_id": err.get("upi_id"),
                        "batch_id": err.get("batch_id"), "row_number": err.get("row_number"),
                        "sheet_name": err.get("sheet_name"), "status": st, "validation_status": vs,
                        "validation_message": err["error_message"]})
    ok_maps = []
    for row in result.valid_rows:
        cn = (row.get("component") or "").upper() or (comp.component_name.upper() if comp else "")
        ct = _resolve_ct(cn, comp_map) if cn else None
        ok_maps.append({"id": str(uuid.uuid4()), "upload_id": upload.id, "lot_id": upload.lot_id,
                        "component_type_id": ct.id if ct else None,
                        "component_id": comp.id if comp else None,
                        "qr_code": row["qr_code"], "qr_id": row["qr_code"], "upi_id": row.get("upi_id"),
                        "string_value": row.get("string_value"), "batch_id": row.get("batch_id"),
                        "row_number": row["row_number"], "sheet_name": row["sheet_name"],
                        "status": QRStatus.AVAILABLE.value, "validation_status": ValidationStatus.VALID.value})
    # Bulk insert in chunks — 100k row-by-row ORM adds timed out; this is ~10x faster
    for chunk in [err_maps[i:i + 5000] for i in range(0, len(err_maps), 5000)] or [[]]:
        if chunk:
            db.bulk_insert_mappings(QRRecord, chunk)
    for chunk in [ok_maps[i:i + 5000] for i in range(0, len(ok_maps), 5000)] or [[]]:
        if chunk:
            db.bulk_insert_mappings(QRRecord, chunk)


def run_validation(upload: Upload, db: Session):
    # Production data is immutable: never touch status or rows of an upload
    # that already fed kits — just report it as-is.
    consumed = db.query(QRRecord).filter(QRRecord.upload_id == upload.id, QRRecord.status == "CONSUMED").count()
    if consumed:
        raise HTTPException(status_code=400, detail=f"Skipped: {consumed} records already consumed into kits. Production data is locked.")
    comp = db.query(Component).filter_by(id=upload.component_id).first() if upload.component_id else None
    upload.status = "VALIDATING"
    db.commit()
    rows = extract_all_rows(os.path.join(UPLOAD_DIR, upload.filename), f".{upload.file_type}")
    mapping = {"qr_column": upload.qr_column, "upi_column": upload.upi_column,
               "component_column": upload.component_column, "batch_column": upload.batch_column}
    result = validate_rows(rows, db, upload.lot_id, column_mapping=mapping,
                           component_id=upload.component_id,
                           requires_upi=bool(comp and comp.requires_upi),
                           exclude_upload_id=upload.id)
    try:
        _persist_result(db, upload, result, comp)
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Registration transaction failed, rolled back: {e}")
    upload.valid_count = result.valid_count
    upload.valid_records = result.valid_count
    upload.duplicate_count = result.duplicate_count + result.db_duplicate_count + result.cross_count
    upload.empty_count = result.empty_count
    upload.invalid_count = result.invalid_count
    upload.error_records = result.duplicate_count + result.db_duplicate_count + result.cross_count + result.invalid_count
    upload.cross_conflicts = result.cross_count
    upload.validated_at = datetime.utcnow()
    blocking = result.duplicate_count + result.db_duplicate_count + result.cross_count + result.invalid_count
    upload.status = "VALID" if blocking == 0 and result.valid_count > 0 else ("INVALID" if blocking else "VALID")
    if result.valid_count == 0 and blocking:
        upload.status = "INVALID"
    if upload.status == "VALID" and upload.component_id:
        # New dataset passed: archive older sibling uploads for same lot+component.
        # Old history rows stay in DB (auditability) but leave the active slot.
        for old in db.query(Upload).filter(
                Upload.lot_id == upload.lot_id,
                Upload.component_id == upload.component_id,
                Upload.id != upload.id,
                Upload.status.notin_(["ARCHIVED", "REPLACED"])).all():
            old.status = "REPLACED"
    db.commit()
    log_event(db, "VALIDATION_COMPLETED",
              f"Validation: {result.valid_count} valid, {blocking} errors, {result.cross_count} cross-conflicts",
              entity_type="Upload", entity_id=upload.id, entity_reference=upload.original_filename,
              status="SUCCESS" if blocking == 0 else "WARNING")
    db.commit()
    return upload


def register_upload(upload_id: str, db: Session):
    up = db.query(Upload).filter_by(id=upload_id).first()
    if not up:
        raise HTTPException(status_code=404, detail="Upload not found.")
    if up.status not in ("VALID", "VALIDATED", "IMPORTED"):
        # re-run validation authoritatively; block if errors
        up = run_validation(up, db)
    if up.status == "INVALID":
        raise HTTPException(status_code=422, detail="Cannot register: critical validation errors remain. Fix or replace the file.")
    up.status = "REGISTERED"
    db.commit()
    log_event(db, "UPLOAD_REGISTERED", f"Upload {up.original_filename} registered to inventory",
              entity_type="Upload", entity_id=up.id, entity_reference=up.original_filename)
    db.commit()
    return up


def remove_upload(upload_id: str, db: Session):
    up = db.query(Upload).filter_by(id=upload_id).first()
    if not up:
        raise HTTPException(status_code=404, detail="Upload not found.")
    consumed = db.query(QRRecord).filter(QRRecord.upload_id == up.id, QRRecord.status == "CONSUMED").count()
    if consumed:
        raise HTTPException(status_code=400, detail="Cannot remove this upload. Some records have already been consumed by production kits. Use archive instead.")
    try:
        db.query(QRRecord).filter(QRRecord.upload_id == up.id).delete()
        try:
            os.remove(os.path.join(UPLOAD_DIR, up.filename))
        except Exception:
            pass
        up.status = "ARCHIVED"
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Remove failed: {e}")
    return {"archived": True}


def workspace_summary(db: Session, lot_id: str = None):
    from app.models.component import Component
    comps = db.query(Component).filter_by(is_active=True).order_by(Component.component_name).all()
    q = db.query(Upload)
    if lot_id:
        q = q.filter_by(lot_id=lot_id)
    uploads = q.order_by(Upload.created_at.desc()).filter(Upload.status.notin_(["ARCHIVED", "REPLACED"])).all()
    # Newest first: slot shows the latest upload per component
    by_comp = {}
    for u in uploads:
        if u.component_id and u.component_id not in by_comp:
            by_comp[u.component_id] = u
    # Only component-linked uploads count toward the slot summary.
    # Legacy general uploads (component_id=None) are excluded to avoid inflated totals.
    scoped = [u for u in uploads if u.component_id]
    total_records = sum(int(u.record_count or u.total_rows or 0) for u in scoped)
    valid = sum(int(u.valid_count or 0) for u in scoped)
    errors = sum(int(u.invalid_count or 0) for u in scoped)
    dups = sum(int(u.duplicate_count or 0) for u in scoped)
    cross = sum(int(u.cross_conflicts or 0) for u in scoped)
    slots = []
    for c in comps:
        u = by_comp.get(c.id)
        slots.append({"component": {"id": c.id, "code": c.component_code, "name": c.component_name,
                                    "is_system": c.is_system_defined, "requires_upi": c.requires_upi,
                                    "has_qr": c.has_qr_data},
                      "upload": {"id": u.id, "filename": u.original_filename, "status": u.status,
                                 "records": int(u.record_count or u.total_rows or 0), "valid": int(u.valid_count or 0),
                                 "errors": int(u.invalid_count or 0), "duplicates": int(u.duplicate_count or 0),
                                 "cross": int(u.cross_conflicts or 0)} if u else None})
    files = len([s for s in slots if s["upload"]])
    overall = "VALID" if slots and files == len(slots) and errors == 0 and dups == 0 and cross == 0 else ("ACTION_REQUIRED" if files else "EMPTY")
    return {"components": len(slots), "files": files, "records": total_records, "valid": valid,
            "errors": errors, "duplicates": dups, "cross_conflicts": cross,
            "overall_status": overall, "slots": slots}


def get_validation_errors(upload_id, db, error_type, page, page_size, search=None):
    query = db.query(QRRecord).filter(QRRecord.upload_id == upload_id)
    f = (error_type or "ALL").upper()
    if f == "VALID":
        query = query.filter(QRRecord.validation_status == "VALID")
    elif f == "DUPLICATE":
        query = query.filter(QRRecord.validation_status.in_(["DUPLICATE", "DB_DUPLICATE", "CROSS_DUPLICATE"]))
    elif f != "ALL":
        query = query.filter(QRRecord.validation_status == f)
    if search:
        query = query.filter(QRRecord.qr_code.ilike(f"%{search}%"))
    total = query.count()
    total_pages = max(1, (total + page_size - 1) // page_size)
    items = query.offset((page - 1) * page_size).limit(page_size).all()
    rows = [{"row_number": r.row_number, "sheet_name": r.sheet_name, "qr_code": r.qr_code,
             "upi_id": r.upi_id, "error_type": r.validation_status,
             "error_message": r.validation_message or "",
             "component": r.component_type.name if r.component_type else None,
             "batch_id": r.batch_id} for r in items]
    return {"upload_id": upload_id, "total": total, "page": page, "page_size": page_size, "total_pages": total_pages, "items": rows}
