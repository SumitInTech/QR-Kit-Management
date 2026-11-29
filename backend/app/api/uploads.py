import json
from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, Query, BackgroundTasks
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from app.database.db import get_db
from app.models.upload import Upload
from app.services import upload_service
from app.schemas.upload import UploadResponse, FilePreviewResponse, ValidationErrorsResponse, ColumnMappingRequest
import io, csv

router = APIRouter()


@router.post("/uploads", response_model=UploadResponse, status_code=201)
async def upload_file(lot_id: str = Form(...), component_id: str = Form(None), file: UploadFile = File(...), db: Session = Depends(get_db)):
    return upload_service.save_upload_file(file, db, lot_id, component_id)


@router.get("/uploads", response_model=list[UploadResponse])
def list_uploads(lot_id: str = None, db: Session = Depends(get_db)):
    q = db.query(Upload)
    if lot_id:
        q = q.filter_by(lot_id=lot_id)
    return q.order_by(Upload.created_at.desc()).all()


@router.get("/uploads/workspace-summary")
def workspace_summary(lot_id: str = None, db: Session = Depends(get_db)):
    return upload_service.workspace_summary(db, lot_id)


@router.post("/uploads/validate-all")
def validate_all(lot_id: str = Query(...), background: BackgroundTasks = None, db: Session = Depends(get_db)):
    from app.models.qr_record import QRRecord
    ups = db.query(Upload).filter_by(lot_id=lot_id).filter(Upload.status.notin_(["ARCHIVED", "REPLACED", "REGISTERED"])).all()
    # Locked production data is never re-validated or demoted.
    consumed_ids = {r[0] for r in db.query(QRRecord.upload_id).filter(
        QRRecord.upload_id.in_([u.id for u in ups]), QRRecord.status == "CONSUMED").distinct().all()}
    todo = [u for u in ups if u.id not in consumed_ids]
    skipped = len(ups) - len(todo)
    ids = [u.id for u in todo]
    for u in todo:
        u.status = "VALIDATING"
    db.commit()
    if background is not None:
        for uid in ids:
            background.add_task(_run_validation_bg, uid)
    return {"queued": len(ids), "skipped": skipped, "summary": upload_service.workspace_summary(db, lot_id)}


@router.get("/uploads/{upload_id}", response_model=UploadResponse)
def get_upload(upload_id: str, db: Session = Depends(get_db)):
    u = db.query(Upload).filter_by(id=upload_id).first()
    if not u:
        raise HTTPException(status_code=404, detail="Upload not found.")
    return u


@router.get("/uploads/{upload_id}/file-info", response_model=FilePreviewResponse)
def get_file_info(upload_id: str, db: Session = Depends(get_db)):
    upload = db.query(Upload).filter_by(id=upload_id).first()
    if not upload:
        raise HTTPException(status_code=404, detail="Upload not found.")
    headers = json.loads(upload.detected_headers) if upload.detected_headers else []
    from app.processors.file_processor import get_sheet_names
    import os
    filepath = os.path.join(upload_service.UPLOAD_DIR, upload.filename)
    try:
        sheets = get_sheet_names(filepath, f".{upload.file_type}")
    except Exception:
        sheets = ["Sheet1"]
    from app.validators.data_validator import detect_qr_column, detect_component_column, detect_batch_column, detect_upi_column
    return FilePreviewResponse(upload_id=upload_id, filename=upload.original_filename,
        file_size=upload.file_size or 0, file_type=upload.file_type or "", sheet_count=upload.sheet_count or 1,
        sheets=sheets, total_rows=upload.total_rows or 0, total_columns=upload.total_columns or 0,
        detected_headers=headers,
        suggested_mapping={"qr_column": upload.qr_column or detect_qr_column(headers),
            "component_column": upload.component_column or detect_component_column(headers),
            "batch_column": upload.batch_column or detect_batch_column(headers),
            "upi_column": upload.upi_column or detect_upi_column(headers)})


@router.put("/uploads/{upload_id}/columns", response_model=UploadResponse)
def save_column_mapping(upload_id: str, mapping: ColumnMappingRequest, db: Session = Depends(get_db)):
    from app.models.qr_record import QRRecord, QRStatus
    upload = db.query(Upload).filter_by(id=upload_id).first()
    if not upload:
        raise HTTPException(status_code=404, detail="Upload not found.")
    headers = json.loads(upload.detected_headers) if upload.detected_headers else []
    hset = {h.upper().strip() for h in headers}
    def _check(name, label):
        if name and name.upper().strip() not in hset:
            raise HTTPException(status_code=422, detail=f"{label} column '{name}' not found. Available: {', '.join(headers)}")
        return name
    if db.query(QRRecord).filter(QRRecord.upload_id == upload.id, QRRecord.status == "CONSUMED").count():
        raise HTTPException(status_code=400, detail="Upload already in production; columns cannot be remapped.")
    upload.qr_column = _check(mapping.qr_column, "QR")
    upload.component_column = _check(mapping.component_column, "Component")
    upload.batch_column = _check(mapping.batch_column, "Batch")
    upload.upi_column = _check(getattr(mapping, "upi_column", None), "UPI")
    db.query(QRRecord).filter(QRRecord.upload_id == upload.id).delete()
    upload.status = "PENDING"
    upload.valid_count = 0
    upload.duplicate_count = 0
    upload.empty_count = 0
    upload.invalid_count = 0
    db.commit()
    db.refresh(upload)
    return upload


@router.get("/uploads/{upload_id}/preview")
def preview_sheet(upload_id: str, sheet: str = Query("Sheet1"), page: int = Query(1, ge=1),
                  page_size: int = Query(50, ge=1, le=200), db: Session = Depends(get_db)):
    upload = db.query(Upload).filter_by(id=upload_id).first()
    if not upload:
        raise HTTPException(status_code=404, detail="Upload not found.")
    import os
    if not os.path.exists(os.path.join(upload_service.UPLOAD_DIR, upload.filename)):
        raise HTTPException(status_code=404, detail="Upload file not found on disk.")
    try:
        return upload_service.get_preview(upload, sheet, page, page_size)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Could not read sheet: {e}")


@router.post("/uploads/{upload_id}/validate", response_model=UploadResponse)
def validate_upload(upload_id: str, background: BackgroundTasks, db: Session = Depends(get_db)):
    upload = db.query(Upload).filter_by(id=upload_id).first()
    if not upload:
        raise HTTPException(status_code=404, detail="Upload not found.")
    # Fast return: mark VALIDATING and process in background so the
    # Next.js proxy never hangs on 100k-row files (socket hang up fix).
    if upload.status == "VALIDATING":
        return upload
    from app.models.qr_record import QRRecord as _QR
    if db.query(_QR).filter(_QR.upload_id == upload.id, _QR.status == "CONSUMED").count():
        raise HTTPException(status_code=400, detail="Skipped: records already consumed into kits. Production data is locked.")
    upload.status = "VALIDATING"
    db.commit()
    db.refresh(upload)
    background.add_task(_run_validation_bg, upload_id)
    return upload


def _run_validation_bg(upload_id: str):
    from app.database.db import SessionLocal
    gdb = SessionLocal()
    try:
        up = gdb.query(Upload).filter_by(id=upload_id).first()
        if not up:
            return
        upload_service.run_validation(up, gdb)
    except Exception as e:
        # Locked production data must never be stamped INVALID by a skipped run.
        if "already consumed" in str(e):
            try:
                up = gdb.query(Upload).filter_by(id=upload_id).first()
                if up and up.status == "VALIDATING":
                    up.status = "REGISTERED"
                    gdb.commit()
            except Exception:
                pass
            return
        try:
            up = gdb.query(Upload).filter_by(id=upload_id).first()
            if up:
                up.status = "INVALID"
                up.error_message = f"Background validation failed: {e}"
                gdb.commit()
        except Exception:
            pass
    finally:
        gdb.close()


@router.post("/uploads/{upload_id}/register", response_model=UploadResponse)
def register_upload(upload_id: str, db: Session = Depends(get_db)):
    return upload_service.register_upload(upload_id, db)


@router.post("/uploads/{upload_id}/replace", response_model=UploadResponse)
async def replace_upload(upload_id: str, background: BackgroundTasks, file: UploadFile = File(...), db: Session = Depends(get_db)):
    old = db.query(Upload).filter_by(id=upload_id).first()
    if not old:
        raise HTTPException(status_code=404, detail="Upload not found.")
    new = upload_service.save_upload_file(file, db, old.lot_id, old.component_id)
    new.status = "VALIDATING"
    db.commit()
    db.refresh(new)
    background.add_task(_run_validation_bg, new.id)
    return new


@router.delete("/uploads/{upload_id}")
def delete_upload(upload_id: str, db: Session = Depends(get_db)):
    return upload_service.remove_upload(upload_id, db)


@router.get("/uploads/{upload_id}/errors")
def get_errors(upload_id: str, filter: str = Query("ALL"), page: int = Query(1, ge=1),
               page_size: int = Query(50, ge=1, le=200), search: str = Query(None), db: Session = Depends(get_db)):
    return upload_service.get_validation_errors(upload_id, db, filter, page, page_size, search)


@router.get("/uploads/{upload_id}/errors/export")
def export_errors(upload_id: str, db: Session = Depends(get_db)):
    result = upload_service.get_validation_errors(upload_id, db, "ALL", 1, 100000)
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=["row_number", "sheet_name", "qr_code", "error_type", "error_message", "component", "batch_id"])
    writer.writeheader()
    for item in result["items"]:
        writer.writerow({k: item.get(k) for k in ["row_number", "sheet_name", "qr_code", "error_type", "error_message", "component", "batch_id"]})
    output.seek(0)
    return StreamingResponse(io.BytesIO(output.getvalue().encode()), media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=validation_errors_{upload_id}.csv"})
