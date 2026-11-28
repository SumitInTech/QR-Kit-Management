"""
Validation service: file/structure/row/record + cross-component duplicate detection.
"""
from typing import List, Dict, Any, Set
from sqlalchemy.orm import Session
from app.models.qr_record import QRRecord

QR_CANDIDATES = ["QR ID", "QR_ID", "QR CODE ID", "QR_CODE", "QR CODE", "QRCODE",
                 "QR", "QRID", "STRINGS", "STRING", "STRING_VALUE"]
UPI_CANDIDATES = ["UPI ID", "UPI_ID", "UPI", "UPIID", "VPA"]
BATCH_CANDIDATES = ["BATCH", "BATCH ID", "BATCH_ID", "BATCHID", "BATCH NUMBER", "BATCH_NUMBER"]
COMP_CANDIDATES = ["COMPONENT", "COMPONENT_TYPE", "TYPE", "ITEM"]


def _norm(v):
    return (v or "").strip()


def detect_qr_column(headers):
    up = {h.upper().strip(): h for h in headers}
    for c in QR_CANDIDATES:
        if c in up:
            return up[c]
    return None


def detect_upi_column(headers):
    up = {h.upper().strip(): h for h in headers}
    for c in UPI_CANDIDATES:
        if c in up:
            return up[c]
    return None


def detect_component_column(headers):
    up = {h.upper().strip(): h for h in headers}
    for c in COMP_CANDIDATES:
        if c in up:
            return up[c]
    return None


def detect_batch_column(headers):
    up = {h.upper().strip(): h for h in headers}
    for c in BATCH_CANDIDATES:
        if c in up:
            return up[c]
    return None


class ValidationResult:
    def __init__(self):
        self.errors: List[Dict[str, Any]] = []
        self.valid_rows: List[Dict[str, Any]] = []
        self.valid_count = 0
        self.duplicate_count = 0
        self.db_duplicate_count = 0
        self.cross_count = 0
        self.empty_count = 0
        self.invalid_count = 0
        self.upi_duplicate_count = 0

    @property
    def total(self):
        return self.valid_count + self.duplicate_count + self.db_duplicate_count + self.cross_count + self.empty_count + self.invalid_count


def _norm_qr(v: str) -> str:
    return (v or "").strip().upper()


def _strip_label_prefix(v: str) -> str:
    """Excel cells sometimes contain the printed label line ('UPI ID: x@upi')
    instead of the raw value. Strip a 'Label:' prefix so stored data and
    duplicate detection use the bare value. Full QR payloads ('upi://...')
    are left untouched."""
    if not v or "://" in v:
        return v
    if ":" in v:
        tail = v.split(":")[-1].strip()
        if tail and "/" not in tail and " " not in tail and tail != v:
            return tail
    return v


def validate_rows(rows, db: Session, lot_id: str, column_mapping: Dict[str, Any] = None,
                  component_id: str = None, requires_upi: bool = False,
                  exclude_upload_id: str = None) -> ValidationResult:
    result = ValidationResult()
    if not rows:
        return result
    sample_headers = [str(h) for h in rows[0]["data"].keys()]
    header_set = {h.upper().strip() for h in sample_headers}
    if len(header_set) != len(sample_headers):
        result.errors.append({"row_number": None, "sheet_name": None, "qr_code": None,
                              "error_type": "STRUCTURAL",
                              "error_message": "Duplicate headers detected in file.",
                              "component": None, "batch_id": None})
    column_mapping = column_mapping or {}

    def _resolve(mapped, detector):
        if mapped:
            m = next((h for h in sample_headers if h.upper().strip() == str(mapped).upper().strip()), None)
            if m:
                return m
        return detector(sample_headers)

    qr_col = _resolve(column_mapping.get("qr_column"), detect_qr_column)
    upi_col = _resolve(column_mapping.get("upi_column"), detect_upi_column)
    comp_col = _resolve(column_mapping.get("component_column"), detect_component_column)
    batch_col = _resolve(column_mapping.get("batch_column"), detect_batch_column)

    if not qr_col:
        result.errors.append({"row_number": None, "sheet_name": None, "qr_code": None,
                              "error_type": "STRUCTURAL",
                              "error_message": f"Required column missing: QR ID. Found: {', '.join(sample_headers)}. Use column mapping.",
                              "component": None, "batch_id": None})
        result.invalid_count = len(rows)
        return result

    q = db.query(QRRecord.qr_code, QRRecord.upload_id).filter(QRRecord.lot_id == lot_id)
    if exclude_upload_id:
        q = q.filter(QRRecord.upload_id != exclude_upload_id)
    # Stream in chunks — .all() on 500k+ rows blew memory and hung the socket
    existing: Dict[str, str] = {}
    try:
        for code, uid in q.yield_per(20000):
            if code and not code.startswith("EMPTY-ROW"):
                key = _norm_qr(code)
                if key not in existing:
                    existing[key] = uid
    except Exception:
        pass
    # cross-component lookup: qr -> component name AND upi -> component name,
    # single streamed pass (lot-scoped). A UPI ID used in one component's
    # excel must never be reusable in another component's excel.
    cross_map: Dict[str, str] = {}
    cross_upi_map: Dict[str, str] = {}
    try:
        from app.models.upload import Upload
        from app.models.component import Component
        cq = db.query(QRRecord.qr_code, QRRecord.upi_id, Component.component_name).join(
            Upload, Upload.id == QRRecord.upload_id, isouter=True).join(
            Component, Component.id == Upload.component_id, isouter=True).filter(
            QRRecord.lot_id == lot_id)
        if exclude_upload_id:
            cq = cq.filter((QRRecord.upload_id != exclude_upload_id) | (QRRecord.upload_id.is_(None)))
        for code, db_upi, cname in cq.yield_per(20000):
            if code and not code.startswith("EMPTY-ROW"):
                key = _norm_qr(code)
                if key not in cross_map:
                    cross_map[key] = cname or "another component"
            if db_upi and str(db_upi).strip():
                ukey = str(db_upi).strip().upper()
                if ukey not in cross_upi_map:
                    cross_upi_map[ukey] = cname or "another component"
    except Exception:
        pass

    seen: Dict[str, int] = {}
    seen_upi: Dict[str, int] = {}
    for row_info in rows:
        rn, sheet, data = row_info["row_number"], row_info["sheet_name"], row_info["data"]
        raw_qr = data.get(qr_col, "")
        raw_upi = data.get(upi_col, "") if upi_col else ""
        comp_v = _norm(data.get(comp_col, "")) if comp_col else ""
        batch_v = _norm(data.get(batch_col, "")) if batch_col else ""
        qr = _strip_label_prefix(_norm(raw_qr))
        upi = _strip_label_prefix(_norm(raw_upi))

        non_empty = [v for v in data.values() if _norm(v)]
        if not non_empty:
            result.empty_count += 1
            result.errors.append({"row_number": rn, "sheet_name": sheet, "qr_code": None,
                                  "error_type": "EMPTY", "error_message": "Empty record: row contains no usable component data.",
                                  "component": None, "batch_id": None, "upi_id": None})
            continue
        if not qr or qr.isspace():
            result.invalid_count += 1
            result.errors.append({"row_number": rn, "sheet_name": sheet, "qr_code": raw_qr or None,
                                  "error_type": "INVALID", "error_message": "Missing QR ID: required field is empty or whitespace-only.",
                                  "component": comp_v or None, "batch_id": batch_v or None, "upi_id": upi or None})
            continue
        if requires_upi and not upi:
            result.invalid_count += 1
            result.errors.append({"row_number": rn, "sheet_name": sheet, "qr_code": qr,
                                  "error_type": "INVALID", "error_message": "Missing UPI ID: required for this component.",
                                  "component": comp_v or None, "batch_id": batch_v or None, "upi_id": None})
            continue
        key = _norm_qr(qr)
        if key in seen:
            result.duplicate_count += 1
            result.errors.append({"row_number": rn, "sheet_name": sheet, "qr_code": qr,
                                  "error_type": "DUPLICATE",
                                  "error_message": f"Duplicate QR ID: {qr} appears multiple times in this file (rows {seen[key]}, {rn}).",
                                  "component": comp_v or None, "batch_id": batch_v or None, "upi_id": upi or None})
            continue
        seen[key] = rn
        if upi and upi.upper() in seen_upi:
            result.upi_duplicate_count += 1
            result.errors.append({"row_number": rn, "sheet_name": sheet, "qr_code": qr,
                                  "error_type": "DUPLICATE",
                                  "error_message": f"Duplicate UPI ID: {upi} already used at row {seen_upi[upi.upper()]}.",
                                  "component": comp_v or None, "batch_id": batch_v or None, "upi_id": upi})
            continue
        if upi:
            seen_upi[upi.upper()] = rn
            other_upi_cname = cross_upi_map.get(upi.upper())
            if other_upi_cname:
                result.cross_count += 1
                result.db_duplicate_count += 1
                result.errors.append({"row_number": rn, "sheet_name": sheet, "qr_code": qr,
                                      "error_type": "CROSS_DUPLICATE",
                                      "error_message": f"Cross-component duplicate: UPI ID {upi} already exists in {other_upi_cname}. Same UPI cannot belong to multiple components.",
                                      "component": comp_v or None, "batch_id": batch_v or None, "upi_id": upi})
                continue
        if key in existing:
            # distinguish same-upload revalidation (already excluded) vs cross-component
            other_cname = cross_map.get(key, "another component")
            result.cross_count += 1
            result.db_duplicate_count += 1
            result.errors.append({"row_number": rn, "sheet_name": sheet, "qr_code": qr,
                                  "error_type": "CROSS_DUPLICATE",
                                  "error_message": f"Cross-component duplicate: QR {qr} already exists in {other_cname}. Same QR cannot belong to multiple components.",
                                  "component": comp_v or None, "batch_id": batch_v or None, "upi_id": upi or None})
            continue
        result.valid_count += 1
        result.valid_rows.append({"row_number": rn, "sheet_name": sheet, "qr_code": qr,
                                  "upi_id": upi or None, "component": comp_v,
                                  "batch_id": batch_v, "string_value": raw_qr})
    return result
