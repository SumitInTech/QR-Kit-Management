"""
Database seeder — populates demo data for GPay QR Kit Management System.
Seeds: Client (GPay), Job, Lot, Kit Types (KIT-1/2/3), Component Types,
       and 150 sample QR records for immediate demo use.
"""
import uuid
from datetime import datetime
from sqlalchemy.orm import Session
from app.models.client import Client
from app.models.component import Component
from app.models.job import Job
from app.models.lot import Lot
from app.models.kit_type import KitType, KitTypeComponent, ComponentType
from app.models.qr_record import QRRecord, QRStatus, ValidationStatus
from app.models.upload import Upload, UploadStatus


COMPONENT_TYPES = [
    {"name": "L STANDEE",      "description": "Large standee component"},
    {"name": "POCKET QR",      "description": "Pocket-sized QR card"},
    {"name": "QR STICKER",     "description": "QR code sticker"},
    {"name": "REVIEW STICKER", "description": "Review sticker"},
    {"name": "FLAP",           "description": "Flap component"},
    {"name": "STANDEE",        "description": "Standard standee"},
    {"name": "STAR STANDEE",   "description": "Star standee component"},
]

KIT_TYPES = [
    {
        "name": "KIT-1", "code": "KIT-1",
        "description": "Standard GPay Kit - 6 components",
        "total_components": 6,
        "components": [
            {"name": "L STANDEE",      "qty": 1, "seq": 1},
            {"name": "POCKET QR",      "qty": 1, "seq": 2},
            {"name": "QR STICKER",     "qty": 2, "seq": 3},
            {"name": "REVIEW STICKER", "qty": 2, "seq": 4},
        ]
    },
    {
        "name": "KIT-2", "code": "KIT-2",
        "description": "Compact GPay Kit - 3 components",
        "total_components": 3,
        "components": [
            {"name": "FLAP",           "qty": 1, "seq": 1},
            {"name": "REVIEW STICKER", "qty": 2, "seq": 2},
        ]
    },
    {
        "name": "KIT-3", "code": "KIT-3",
        "description": "Full GPay Kit - 7 components",
        "total_components": 7,
        "components": [
            {"name": "STANDEE",        "qty": 1, "seq": 1},
            {"name": "POCKET QR",      "qty": 1, "seq": 2},
            {"name": "STAR STANDEE",   "qty": 1, "seq": 3},
            {"name": "QR STICKER",     "qty": 2, "seq": 4},
            {"name": "REVIEW STICKER", "qty": 2, "seq": 5},
        ]
    },
]


def run_seed(db: Session):
    """Run seeding only if data does not already exist."""
    from app.models.component import Component as _Comp
    _sys = [
        ("L_STANDEE", "L Standee"), ("POCKET_QR", "Pocket QR"),
        ("QR_STICKER_1", "QR Sticker 1"), ("QR_STICKER_2", "QR Sticker 2"),
        ("REVIEW_STICKER_1", "Review Sticker 1"), ("REVIEW_STICKER_2", "Review Sticker 2"),
    ]
    try:
        for _code, _name in _sys:
            if not db.query(_Comp).filter_by(component_code=_code).first():
                db.add(_Comp(id=str(uuid.uuid4()), component_code=_code, component_name=_name,
                             has_qr_data=True, is_system_defined=True, is_active=True))
        db.commit()
    except Exception:
        db.rollback()
    if db.query(Client).filter_by(code="GPAY").first():
        print("[seed] Seed data already present - skipping.")
        return

    print("[seed] Seeding demo data...")

    # ── Components (dynamic engine, 6 system slots) ────────────────────────
    SYSTEM_COMPONENTS = [
        ("L_STANDEE", "L Standee", "Large standee QR component"),
        ("POCKET_QR", "Pocket QR", "Pocket QR component"),
        ("QR_STICKER_1", "QR Sticker 1", "QR sticker variant 1"),
        ("QR_STICKER_2", "QR Sticker 2", "QR sticker variant 2"),
        ("REVIEW_STICKER_1", "Review Sticker 1", "Review sticker variant 1"),
        ("REVIEW_STICKER_2", "Review Sticker 2", "Review sticker variant 2"),
    ]
    for code, name, desc in SYSTEM_COMPONENTS:
        if not db.query(Component).filter_by(component_code=code).first():
            db.add(Component(id=str(uuid.uuid4()), component_code=code, component_name=name,
                             description=desc, has_qr_data=True, requires_upi=False,
                             is_system_defined=True, is_active=True))
    db.flush()

    # ── Component Types ──────────────────────────────────────────────────────
    comp_map = {}
    for ct_data in COMPONENT_TYPES:
        ct = ComponentType(id=str(uuid.uuid4()), **ct_data)
        db.add(ct)
        comp_map[ct_data["name"]] = ct

    # ── Kit Types ────────────────────────────────────────────────────────────
    kit_type_map = {}
    for kt_data in KIT_TYPES:
        kt = KitType(
            id=str(uuid.uuid4()),
            name=kt_data["name"],
            code=kt_data["code"],
            description=kt_data["description"],
            total_components=kt_data["total_components"],
        )
        db.add(kt)
        for comp in kt_data["components"]:
            ktc = KitTypeComponent(
                id=str(uuid.uuid4()),
                kit_type=kt,
                component_type=comp_map[comp["name"]],
                quantity=comp["qty"],
                sequence=comp["seq"],
            )
            db.add(ktc)
        kit_type_map[kt_data["code"]] = kt

    # ── Client ───────────────────────────────────────────────────────────────
    client = Client(
        id=str(uuid.uuid4()),
        name="GPay",
        code="GPAY",
        description="Google Pay - Demo Client",
    )
    db.add(client)

    # ── Job ──────────────────────────────────────────────────────────────────
    job = Job(
        id=str(uuid.uuid4()),
        client=client,
        name="Demo Production Job 2026",
        code="JOB-DEMO-001",
        description="Seeded demo job for prototype demonstration",
    )
    db.add(job)

    # ── Lot ──────────────────────────────────────────────────────────────────
    lot = Lot(
        id=str(uuid.uuid4()),
        job=job,
        name="LOT-DEMO-001",
        reference="DEMO-REF-001",
        description="Seeded demo lot — use for scanner demonstration",
    )
    db.add(lot)

    # ── Flush so we get IDs ──────────────────────────────────────────────────
    db.flush()

    # ── Demo Upload record ───────────────────────────────────────────────────
    demo_upload = Upload(
        id=str(uuid.uuid4()),
        lot_id=lot.id,
        filename="demo_seed_data.xlsx",
        original_filename="demo_seed_data.xlsx",
        file_size=0,
        file_type="xlsx",
        sheet_count=1,
        total_rows=150,
        total_columns=4,
        detected_headers='["QR_CODE","BATCH_ID","COMPONENT","LOT"]',
        status=UploadStatus.IMPORTED,
        valid_count=150,
        duplicate_count=0,
        empty_count=0,
        invalid_count=0,
    )
    db.add(demo_upload)
    db.flush()

    # ── Demo QR Records (150 total, 6 per kit type combination) ─────────────
    # KIT-1 components: L STANDEE×1, POCKET QR×1, QR STICKER×2, REVIEW STICKER×2
    # Generate enough QRs for 10 full KIT-1 kits (60 QRs) + extra stock
    kit1_composition = [
        ("L STANDEE", 1), ("POCKET QR", 1), ("QR STICKER", 2), ("REVIEW STICKER", 2)
    ]
    counter = 1

    # 25 complete sets for KIT-1 (150 components)
    for kit_num in range(1, 26):
        for comp_name, qty in kit1_composition:
            ct = comp_map[comp_name]
            for q in range(qty):
                qr = QRRecord(
                    id=str(uuid.uuid4()),
                    upload_id=demo_upload.id,
                    lot_id=lot.id,
                    component_type_id=ct.id,
                    qr_code=f"DEMO-QR-{counter:05d}",
                    batch_id="BATCH-DEMO-001",
                    row_number=counter,
                    sheet_name="Sheet1",
                    status=QRStatus.AVAILABLE,
                    validation_status=ValidationStatus.VALID,
                )
                db.add(qr)
                counter += 1

    db.commit()
    print(f"[seed] Seed complete: GPay client, JOB-DEMO-001, LOT-DEMO-001, 3 Kit Types, {counter-1} demo QR records.")
