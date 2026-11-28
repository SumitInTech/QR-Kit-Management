"""
Scan service: core transactional QR consumption logic.
Validates → Consumes → Updates Kit → Checks MOQ → Creates Master Box if needed.
"""
import uuid
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from fastapi import HTTPException

from app.models.qr_record import QRRecord, QRStatus
from app.models.kit import Kit, KitComponent, KitStatus, KitQR
from app.models.kit_type import KitType, KitTypeComponent, ComponentType
from app.models.production_run import ProductionRun, ProductionRunStatus
from app.models.master_box import MasterBox, MasterBoxStatus, MasterQR
from app.models.traceability_event import TraceabilityEvent
from app.utils.audit import log_event
from app.utils.sequences import generate_kit_number, generate_box_number
from app.utils.qr_generator import (
    generate_master_qr_code, generate_kit_qr_code, generate_label_qr_image,
)


def refresh_master_qr_image(box: MasterBox, db: Session):
    """Ensure the Master QR image encodes the traceability deep link."""
    if box.master_qr and not box.master_qr.qr_image_base64:
        box.master_qr.qr_image_base64 = generate_label_qr_image(box.master_qr.qr_code)
        db.commit()


def get_or_create_kit_qr(kit: Kit, db: Session) -> KitQR:
    """Return the Kit's QR, generating it lazily for kits completed before this feature existed."""
    if kit.kit_qr:
        if not kit.kit_qr.qr_image_base64:
            kit.kit_qr.qr_image_base64 = generate_label_qr_image(kit.kit_qr.qr_code)
            db.commit()
        return kit.kit_qr
    qr_code = generate_kit_qr_code(kit.kit_number)
    existing = db.query(KitQR).filter_by(qr_code=qr_code).first()
    if existing:
        if not existing.qr_image_base64:
            existing.qr_image_base64 = generate_label_qr_image(qr_code)
            db.commit()
        return existing
    kit_qr = KitQR(
        id=str(uuid.uuid4()),
        kit_id=kit.id,
        qr_code=qr_code,
        qr_image_base64=None,  # filled below once the row exists for payload building
    )
    db.add(kit_qr)
    db.flush()
    kit_qr.qr_image_base64 = generate_label_qr_image(qr_code)
    db.commit()
    db.refresh(kit)
    return kit_qr


def _consumed_detail(qr_record: QRRecord, db: Session) -> dict:
    """Who consumed this QR and where is it now — shared by DUPLICATE and
    WRONG_COMPONENT(already-used) responses so operators get kit + box trace."""
    already_kit = None
    kc = None
    if qr_record.kit_component_id:
        kc = db.query(KitComponent).filter_by(id=qr_record.kit_component_id).first()
        if kc:
            already_kit = db.query(Kit).filter_by(id=kc.kit_id).first()
    comp_name = qr_record.component_type.name if qr_record.component_type else "Unknown"
    if comp_name == "Unknown":
        # Legacy row without binding: borrow the component name from its own
        # upload, else from the active sibling upload of the same file.
        try:
            import re as _re3
            from app.models.upload import Upload as _U2
            from app.models.component import Component as _C2
            up2 = db.query(_U2).filter_by(id=qr_record.upload_id).first() if qr_record.upload_id else None
            cn = None
            if up2 is not None:
                if up2.component_id:
                    cc = db.query(_C2).filter_by(id=up2.component_id).first()
                    cn = cc.component_name if cc else None
                if not cn:
                    sib = (
                        db.query(_C2.component_name)
                        .join(_U2, _U2.component_id == _C2.id)
                        .filter(_U2.lot_id == qr_record.lot_id,
                                _U2.original_filename == up2.original_filename,
                                _U2.id != up2.id)
                        .first()
                    )
                    cn = sib[0] if sib else None
            if cn:
                key = cn.upper().strip()
                ct = db.query(ComponentType).filter_by(name=key).first()
                if not ct:
                    base = _re3.sub(r"[\s_\-]*[12]$", "", key).strip()
                    ct = db.query(ComponentType).filter_by(name=base).first()
                comp_name = ct.name if ct else cn
        except Exception:
            pass
    scanned_at = kc.scanned_at if kc and kc.scanned_at else None
    from app.models.audit_log import AuditLog
    first_scan = (
        db.query(AuditLog)
        .filter(AuditLog.event_type == "QR_SCANNED", AuditLog.entity_reference == qr_record.qr_code)
        .order_by(AuditLog.created_at).first()
    )
    scanned_by = first_scan.actor if first_scan else None
    if first_scan and first_scan.created_at and not scanned_at:
        scanned_at = first_scan.created_at
    return {
        "kit_number": already_kit.kit_number if already_kit else None,
        "kit_status": str(already_kit.status) if already_kit else None,
        "run_number": already_kit.production_run.run_number if already_kit and already_kit.production_run else None,
        "component_name": comp_name,
        "scanned_at": scanned_at,
        "scanned_by": scanned_by,
        "master_box_number": already_kit.master_box.box_number if already_kit and already_kit.master_box else None,
        "kit_ref": already_kit.kit_number if already_kit else "unknown kit",
    }


def _normalize_scan_input(raw: str) -> tuple[str, str | None]:
    """Operators often scan a printed label line like
    'POCKET QR UPI ID: gpay-123@okaxis' instead of the raw value.
    Exact value always wins; label-prefix stripping is only a fallback."""
    cleaned = (raw or "").strip()
    if not cleaned:
        return cleaned, None
    if "://" not in cleaned and ":" in cleaned:
        candidate = cleaned.split(":")[-1].strip()
        if candidate and "/" not in candidate and " " not in candidate and candidate != cleaned:
            return candidate, cleaned
    return cleaned, None


def _extract_vpa_token(value: str) -> str | None:
    """Reduce any scan form to the bare VPA for substring fallback:
    full 'upi://pay?pa=X&...' -> X; 'UPI ID: X' -> X; bare 'X' -> X."""
    v = (value or "").strip()
    if not v:
        return None
    if "pa=" in v:
        try:
            for part in v.split("?")[-1].split("&"):
                if part.startswith("pa="):
                    token = part[3:].strip()
                    if token:
                        return token
        except Exception:
            pass
    if "://" in v:
        return None
    if ":" in v:
        tail = v.split(":")[-1].strip()
        if tail and "/" not in tail and " " not in tail:
            return tail
        return None
    return v if len(v) >= 6 else None


def _short_qr(v) -> str:
    """Human-friendly QR display: 'upi://pay?pa=X&...' -> 'UPI ID: X'.
    Exact value stays in the `qr_code` field; only messages are shortened."""
    import re as _re2
    s = str(v or "")
    m = _re2.search(r"[?&]pa=([^&]+)", s)
    if m:
        return f"UPI ID: {m.group(1)}"
    m2 = _re2.search(r"UPI ID:\s*(\S+)", s, _re2.IGNORECASE)
    if m2:
        return f"UPI ID: {m2.group(1)}"
    return s if len(s) <= 34 else s[:34] + "…"


def _fallback_vpa_matches(db: Session, lot_id: str, token: str):
    """Stored values wrap the VPA ('UPI ID: <vpa>', 'upi://pay?pa=<vpa>&...'),
    so a bare-VPA scan never exact-matches. Substring fallback, lot-scoped."""
    esc = token.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    like = f"%{esc}%"
    from sqlalchemy import or_ as _or
    return (
        db.query(QRRecord)
        .filter(
            QRRecord.lot_id == lot_id,
            _or(QRRecord.qr_code.like(like, escape="\\"),
                QRRecord.upi_id.like(like, escape="\\")),
        )
        .order_by(QRRecord.created_at)
        .limit(25)
        .all()
    )


def get_or_create_active_kit(production_run: ProductionRun, db: Session) -> Kit:
    """Get the current in-progress kit or create a new one."""
    kit = (
        db.query(Kit)
        .filter_by(production_run_id=production_run.id, status=KitStatus.IN_PROGRESS)
        .first()
    )
    if not kit:
        kit_type = db.query(KitType).filter_by(id=production_run.kit_type_id).first()
        kit_number = generate_kit_number(db)
        kit = Kit(
            id=str(uuid.uuid4()),
            kit_number=kit_number,
            production_run_id=production_run.id,
            status=KitStatus.IN_PROGRESS,
            total_required=kit_type.total_components,
            total_consumed=0,
        )
        db.add(kit)
        db.flush()

        log_event(db, "KIT_STARTED", f"Kit {kit_number} started",
                  entity_type="Kit", entity_id=kit.id, entity_reference=kit_number)

        db.add(TraceabilityEvent(
            id=str(uuid.uuid4()),
            kit_id=kit.id,
            production_run_id=production_run.id,
            lot_id=production_run.lot_id,
            event_type="KIT_STARTED",
            description=f"Kit {kit_number} assembly started.",
        ))
    return kit


def get_next_expected_component(kit: Kit, kit_type: KitType, db: Session):
    """Return the next component type that still needs to be scanned."""
    # Count already consumed components per type
    consumed = {}
    for kc in kit.components:
        ct_id = kc.component_type_id
        consumed[ct_id] = consumed.get(ct_id, 0) + 1

    # Find next unfulfilled slot in order of sequence
    ktcs = sorted(kit_type.components, key=lambda x: x.sequence)
    for ktc in ktcs:
        already = consumed.get(ktc.component_type_id, 0)
        if already < ktc.quantity:
            return ktc.component_type
    return None  # All done


def process_scan(qr_code: str, production_run_id: str, db: Session) -> dict:
    """
    Transactional scan: validate → consume → update kit → check MOQ.
    Returns a ScanResponse-compatible dict.
    """
    # Load production run
    production_run = db.query(ProductionRun).filter_by(id=production_run_id).first()
    if not production_run:
        raise HTTPException(status_code=404, detail="Production Run not found.")
    if production_run.status == ProductionRunStatus.COMPLETED:
        raise HTTPException(status_code=400, detail="Production Run is already completed.")
    if production_run.status == ProductionRunStatus.DRAFT:
        raise HTTPException(status_code=400, detail="Production Run has not been started yet.")

    # Start run if READY
    if production_run.status == ProductionRunStatus.READY:
        production_run.status = ProductionRunStatus.IN_PROGRESS
        production_run.started_at = datetime.now(timezone.utc)
        log_event(db, "PRODUCTION_STARTED", f"Production run {production_run.run_number} started",
                  entity_type="ProductionRun", entity_id=production_run.id,
                  entity_reference=production_run.run_number)
        db.flush()

    kit_type = db.query(KitType).filter_by(id=production_run.kit_type_id).first()
    lot_id = production_run.lot_id

    # Normalize label-style input ("POCKET QR UPI ID: gpay-1@okaxis" -> value)
    qr_code, normalized_from = _normalize_scan_input(qr_code)

    # Lookup QR — strict component binding (lot-scoped):
    #   in expected slot excel  -> ACCEPT (if valid)
    #   only in another excel   -> WRONG_COMPONENT (never consume)
    #   in no excel at all       -> NOT_FOUND
    # Fetch ALL matches: a QR duplicated across components must resolve
    # deterministically, never by arbitrary `.first()` row order.
    # Match either the QR column or the UPI column — operators often scan
    # the UPI value printed on the label (e.g. "POCKET QR UPI ID: x@upi").
    from sqlalchemy import or_ as _or
    matches = db.query(QRRecord).filter(
        QRRecord.lot_id == lot_id,
        _or(QRRecord.qr_code == qr_code, QRRecord.upi_id == qr_code),
    ).order_by(QRRecord.created_at).all()
    vpa_token = None
    if not matches:
        # Stored values wrap the VPA ("UPI ID: <vpa>", "upi://pay?pa=<vpa>&...")
        # so a bare-VPA scan/typing never exact-matches — try VPA substring.
        vpa_token = _extract_vpa_token(normalized_from or qr_code) or _extract_vpa_token(qr_code)
        if vpa_token:
            matches = _fallback_vpa_matches(db, lot_id, vpa_token)
    if not matches:
        # Resolve the currently expected component for a helpful message
        _kit = db.query(Kit).filter_by(production_run_id=production_run.id, status=KitStatus.IN_PROGRESS).first()
        _exp = get_next_expected_component(_kit, kit_type, db) if _kit else None
        hint = (
            f"This QR does not exist in any uploaded excel for this lot."
            + (f" Kit is currently waiting for '{_exp.name}'." if _exp else "")
            + (f" (Read as '{qr_code}' from label '{normalized_from}'.)" if normalized_from else "")
            + " Check the lot, or verify the value against the component excels."
        )
        log_event(db, "QR_SCAN_REJECTED", f"QR {qr_code} not found",
                  entity_type="QRRecord", entity_reference=qr_code, status="REJECTED")
        db.commit()
        return {
            "status": "NOT_FOUND",
            "qr_code": qr_code,
            "message": f"QR code '{_short_qr(qr_code)}' does not exist in any uploaded excel for this lot.",
            "rejected_reason": "QR not found in database.",
            "expected_component": _exp.name if _exp else None,
            "usage_hint": hint,
            "normalized_from": normalized_from,
            "searched_as": qr_code,
            "moq_complete": False,
        }

    # Active kit + expected component are needed to pick the right copy,
    # so resolve them before choosing which record to act on.
    kit = get_or_create_active_kit(production_run, db)
    expected_component = get_next_expected_component(kit, kit_type, db)

    if expected_component is None:
        # Should not happen — kit would have been completed
        db.rollback()
        return {
            "status": "REJECTED",
            "qr_code": qr_code,
            "message": "Kit is already complete. Unexpected scan.",
            "moq_complete": False,
        }

    def _pick():
        # One QR value = one physical sticker. If ANY copy is already consumed,
        # the value is spent — rescan must report DUPLICATE with trace, even if
        # a shadow duplicate copy still shows AVAILABLE (never double-consume).
        for m in matches:
            if m.status == QRStatus.CONSUMED:
                return m
        avail = [m for m in matches if m.status == QRStatus.AVAILABLE]
        if not avail:
            return matches[0]
        # Prefer the copy the kit can actually consume: bound to the expected
        # slot first, then any resolvable + active dataset copy, so a stale
        # legacy duplicate never shadows the real component row.
        from app.models.upload import Upload as _Up
        up_cache: dict = {}

        def _up(m):
            if m.upload_id not in up_cache:
                up_cache[m.upload_id] = db.query(_Up).filter_by(id=m.upload_id).first() if m.upload_id else None
            return up_cache[m.upload_id]

        def _rank(m):
            if m.component_type_id == expected_component.id:
                return (3, 1)
            up = _up(m)
            healable = 1 if (m.component_type_id is not None or (up is not None and up.component_id)) else 0
            active = 1 if (up is not None and str(up.status) in ("REGISTERED", "VALID", "VALIDATED")) else 0
            return (healable, active)

        return sorted(avail, key=_rank, reverse=True)[0]

    qr_record = _pick()

    # Already consumed?
    if qr_record.status == QRStatus.CONSUMED:
        detail = _consumed_detail(qr_record, db)
        kit_ref = detail["kit_ref"]
        comp_name = detail["component_name"]
        scanned_at = detail["scanned_at"]
        scanned_by = detail["scanned_by"]
        master_box_number = detail["master_box_number"]
        when_str = scanned_at.strftime("%Y-%m-%d %H:%M:%S") if scanned_at else "unknown time"
        by_str = f" by {scanned_by}" if scanned_by else ""
        box_str = f", now packed in {master_box_number}" if master_box_number else ""
        log_event(db, "QR_SCAN_REJECTED", f"Duplicate scan: {qr_code} already in {kit_ref}",
                  entity_type="QRRecord", entity_id=qr_record.id, entity_reference=qr_code, status="REJECTED")
        db.commit()
        return {
            "status": "DUPLICATE",
            "qr_code": qr_code,
            "component_name": qr_record.component_type.name if qr_record.component_type else None,
            "message": f"QR '{_short_qr(qr_code)}' was already used in {kit_ref} as {comp_name} on {when_str}{by_str}.",
            "rejected_reason": f"Already consumed in {kit_ref} ({comp_name}) on {when_str}{by_str}{box_str}.",
            "already_in_kit": kit_ref,
            "duplicate_detail": {
                "kit_number": detail["kit_number"],
                "kit_status": detail["kit_status"],
                "run_number": detail["run_number"],
                "component_name": comp_name,
                "scanned_at": scanned_at,
                "scanned_by": scanned_by,
                "master_box_number": master_box_number,
            },
            "owner_component": comp_name,
            "owner_status": "CONSUMED",
            "usage_hint": f"Already used in {kit_ref} as {comp_name} on {when_str}{by_str}{box_str}. It cannot be used again.",
            "moq_complete": False,
        }

    if qr_record.status == QRStatus.INVALID:
        log_event(db, "QR_SCAN_REJECTED", f"Invalid QR scanned: {qr_code}",
                  entity_type="QRRecord", entity_id=qr_record.id, entity_reference=qr_code, status="REJECTED")
        db.commit()
        return {
            "status": "REJECTED",
            "qr_code": qr_code,
            "message": f"QR '{_short_qr(qr_code)}' is marked as invalid and cannot be used.",
            "rejected_reason": "QR is invalid.",
            "moq_complete": False,
        }

    if str(qr_record.status) in ("DUPLICATE", "EMPTY"):
        why = qr_record.validation_message or "This record was superseded by the active dataset and cannot be used."
        log_event(db, "QR_SCAN_REJECTED", f"Superseded QR scanned: {qr_code}",
                  entity_type="QRRecord", entity_id=qr_record.id, entity_reference=qr_code, status="REJECTED")
        db.commit()
        return {
            "status": "REJECTED",
            "qr_code": qr_code,
            "component_name": scanned_name,
            "owner_component": scanned_name,
            "owner_status": str(qr_record.status),
            "expected_component": expected_component.name,
            "message": f"QR '{_short_qr(qr_code)}' cannot be used.",
            "rejected_reason": why,
            "usage_hint": f"{why} Kit is currently waiting for '{expected_component.name}'.",
            "normalized_from": normalized_from,
            "moq_complete": False,
        }

    # qr_record was already resolved against the expected component above.
    # Get active kit

    # Wrong component check — strict: a record with NO component binding
    # must never be accepted as any component (previous `if scanned_component
    # and ...` skipped the check for unmapped records, so an L Standee value
    # was consumable as Pocket QR).
    scanned_component = qr_record.component_type
    scanned_name = scanned_component.name if scanned_component else None
    if scanned_component is None:
        try:
            import re as _re
            from app.models.upload import Upload as _Upload
            from app.models.component import Component as _Component
            up = db.query(_Upload).filter_by(id=qr_record.upload_id).first() if qr_record.upload_id else None
            raw_name = None
            if up is not None and up.component_id:
                comp = db.query(_Component).filter_by(id=up.component_id).first()
                raw_name = comp.component_name if comp else None
            if not raw_name and up is not None:
                # Legacy upload saved without a component link: borrow it from
                # the active sibling upload of the same file in this lot.
                sib = (
                    db.query(_Component.component_name)
                    .join(_Upload, _Upload.component_id == _Component.id)
                    .filter(_Upload.lot_id == lot_id,
                            _Upload.original_filename == up.original_filename,
                            _Upload.id != up.id,
                            _Upload.status.in_(["REGISTERED", "VALID", "VALIDATED"]))
                    .first()
                )
                raw_name = sib[0] if sib else None
            if raw_name:
                key = raw_name.upper().strip()
                healed = db.query(ComponentType).filter_by(name=key).first()
                if not healed:
                    base = _re.sub(r"[\s_\-]*[12]$", "", key).strip()
                    healed = db.query(ComponentType).filter_by(name=base).first()
                if healed:
                    qr_record.component_type_id = healed.id
                    db.flush()
                    scanned_component = healed
                    scanned_name = healed.name
                else:
                    scanned_name = raw_name
        except Exception:
            pass
    if scanned_component is None or scanned_component.id != expected_component.id:
        owner_status = qr_record.status.value if hasattr(qr_record.status, "value") else str(qr_record.status)
        used = _consumed_detail(qr_record, db) if qr_record.status == QRStatus.CONSUMED else None
        if used:
            hint = (f"This QR belongs to '{scanned_name or 'unknown'}' but it is already used in "
                    f"{used['kit_ref']}. It cannot be used again in this kit.")
        elif owner_status == "INVALID":
            hint = (f"This QR belongs to '{scanned_name or 'unknown'}' but that record is marked invalid. "
                    f"Fix the upload data first.")
        else:
            hint = (f"This QR belongs to '{scanned_name or 'unknown'}' and is not used yet. "
                    f"It can be used later when the kit needs '{scanned_name or 'unknown'}' — right now the kit needs '{expected_component.name}'.")
        log_event(db, "QR_SCAN_REJECTED",
                  f"Wrong component: expected {expected_component.name}, got {scanned_name or 'unknown'}",
                  entity_type="QRRecord", entity_id=qr_record.id, entity_reference=qr_code, status="REJECTED")
        db.commit()
        return {
            "status": "WRONG_COMPONENT",
            "qr_code": qr_code,
            "component_name": scanned_name or "Unknown",
            "kit_id": kit.id,
            "kit_number": kit.kit_number,
            "message": f"Wrong component. Expected '{expected_component.name}' but scanned QR belongs to '{scanned_name or 'unknown'}'.",
            "rejected_reason": f"Expected: {expected_component.name}. Scanned: {scanned_name or 'unknown'}.",
            "expected_component": expected_component.name,
            "owner_component": scanned_name or "Unknown",
            "owner_status": owner_status,
            "usage_hint": hint,
            "used_in": {k: used[k] for k in ("kit_number", "kit_status", "run_number", "component_name", "scanned_at", "scanned_by", "master_box_number") if k in used} if used else None,
            "normalized_from": normalized_from,
            "moq_complete": False,
        }

    # ── CONSUME QR ──────────────────────────────────────────────────────────
    kit_component = KitComponent(
        id=str(uuid.uuid4()),
        kit_id=kit.id,
        component_type_id=expected_component.id,
        scanned_at=datetime.now(timezone.utc),
    )
    db.add(kit_component)
    db.flush()

    qr_record.status = QRStatus.CONSUMED
    qr_record.kit_component_id = kit_component.id
    kit.total_consumed += 1

    db.add(TraceabilityEvent(
        id=str(uuid.uuid4()),
        qr_record_id=qr_record.id,
        kit_id=kit.id,
        production_run_id=production_run.id,
        lot_id=lot_id,
        event_type="QR_CONSUMED",
        description=f"QR {qr_code} consumed as {expected_component.name} in {kit.kit_number}.",
    ))

    log_event(db, "QR_SCANNED",
              f"QR {qr_code} accepted as {expected_component.name} in {kit.kit_number}",
              entity_type="QRRecord", entity_id=qr_record.id, entity_reference=qr_code, status="SUCCESS")

    # Count consumed per component type for progress
    consumed_by_type = {}
    for kc in kit.components:
        consumed_by_type[kc.component_type_id] = consumed_by_type.get(kc.component_type_id, 0) + 1
    consumed_by_type[expected_component.id] = consumed_by_type.get(expected_component.id, 0) + 1

    # Find how many of this component are required
    ktc_for_expected = next(
        (k for k in kit_type.components if k.component_type_id == expected_component.id), None
    )
    comp_required = ktc_for_expected.quantity if ktc_for_expected else 1
    comp_consumed = consumed_by_type.get(expected_component.id, 0)

    # ── CHECK KIT COMPLETION ─────────────────────────────────────────────────
    kit_complete = (kit.total_consumed >= kit.total_required)
    moq_complete = False
    master_box_number = None
    master_box_id = None

    if kit_complete:
        kit.status = KitStatus.COMPLETED
        kit.completed_at = datetime.now(timezone.utc)
        production_run.completed_kits += 1

        # ── Generate Kit QR (printable label identity) ─────────────────────
        kit_qr_code = generate_kit_qr_code(kit.kit_number)
        db.add(KitQR(
            id=str(uuid.uuid4()),
            kit_id=kit.id,
            qr_code=kit_qr_code,
            qr_image_base64=None,  # filled below once the row exists
        ))
        db.flush()
        kit_qr_image = generate_label_qr_image(kit_qr_code)
        kit.kit_qr.qr_image_base64 = kit_qr_image

        db.add(TraceabilityEvent(
            id=str(uuid.uuid4()),
            kit_id=kit.id,
            production_run_id=production_run.id,
            lot_id=lot_id,
            event_type="KIT_COMPLETED",
            description=f"Kit {kit.kit_number} completed with {kit.total_consumed} components.",
        ))
        log_event(db, "KIT_COMPLETED", f"Kit {kit.kit_number} completed",
                  entity_type="Kit", entity_id=kit.id, entity_reference=kit.kit_number)

        # ── CHECK MOQ ────────────────────────────────────────────────────────
        if production_run.completed_kits >= production_run.moq:
            moq_complete = True
            # Create Master Box
            box_number = generate_box_number(db)
            master_box = MasterBox(
                id=str(uuid.uuid4()),
                box_number=box_number,
                production_run_id=production_run.id,
                kit_count=production_run.moq,
                moq=production_run.moq,
                status=MasterBoxStatus.READY,
            )
            db.add(master_box)
            db.flush()

            # Link completed kits to this box (last moq kits)
            completed_kits = (
                db.query(Kit)
                .filter_by(production_run_id=production_run.id, status=KitStatus.COMPLETED)
                .filter(Kit.master_box_id == None)  # noqa
                .order_by(Kit.completed_at)
                .limit(production_run.moq)
                .all()
            )
            for ck in completed_kits:
                ck.master_box_id = master_box.id

            # Generate Master QR (image encodes full box data for phone scanners)
            mqr_code = generate_master_qr_code(box_number)
            db.add(master_qr := MasterQR(
                id=str(uuid.uuid4()),
                master_box_id=master_box.id,
                qr_code=mqr_code,
                qr_image_base64=None,  # filled below once the row exists
            ))
            db.flush()
            mqr_image = generate_label_qr_image(mqr_code)
            master_qr.qr_image_base64 = mqr_image

            production_run.status = ProductionRunStatus.COMPLETED
            production_run.completed_at = datetime.now(timezone.utc)

            db.add(TraceabilityEvent(
                id=str(uuid.uuid4()),
                master_box_id=master_box.id,
                production_run_id=production_run.id,
                lot_id=lot_id,
                event_type="MASTER_BOX_CREATED",
                description=f"Master Box {box_number} created with {production_run.moq} kits.",
            ))
            log_event(db, "MASTER_BOX_CREATED", f"Master Box {box_number} created",
                      entity_type="MasterBox", entity_id=master_box.id, entity_reference=box_number)

            master_box_number = box_number
            master_box_id = master_box.id

    db.commit()

    # Build response
    next_comp = None
    if not kit_complete:
        refreshed_kit = db.query(Kit).filter_by(id=kit.id).first()
        next_comp_type = get_next_expected_component(refreshed_kit, kit_type, db)
        if next_comp_type:
            next_comp = next_comp_type.name

    return {
        "scan_id": kit_component.id,
        "status": "ACCEPTED",
        "qr_code": qr_code,
        "component_name": expected_component.name,
        "kit_id": kit.id,
        "kit_number": kit.kit_number,
        "kit_status": KitStatus.COMPLETED if kit_complete else KitStatus.IN_PROGRESS,
        "kit_qr_code": kit.kit_qr.qr_code if kit_complete and kit.kit_qr else None,
        "kit_qr_image": kit.kit_qr.qr_image_base64 if kit_complete and kit.kit_qr else None,
        "component_progress": {
            "component_name": expected_component.name,
            "required": comp_required,
            "consumed": comp_consumed,
        },
        "production_progress": {
            "completed_kits": production_run.completed_kits,
            "moq": production_run.moq,
            "remaining": max(0, production_run.moq - production_run.completed_kits),
        },
        "next_component": next_comp,
        "message": f"QR '{_short_qr(qr_code)}' accepted as {expected_component.name}.",
        "moq_complete": moq_complete,
        "master_box_id": master_box_id,
        "master_box_number": master_box_number,
    }
