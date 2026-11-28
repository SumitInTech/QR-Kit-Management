from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base
import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATABASE_URL = os.getenv("DATABASE_URL") or f"sqlite:///{os.path.join(BASE_DIR, 'qr_kit.db')}"

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    echo=False
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    from app.models import all_models  # noqa: F401 - ensures all models imported
    Base.metadata.create_all(bind=engine)
    _migrate_upload_mapping_columns()
    _migrate_component_engine()


def _migrate_component_engine():
    with engine.begin() as conn:
        tables = {r[0] for r in conn.exec_driver_sql("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        if "components" not in tables:
            return
        def cols(t):
            try:
                return {r[1] for r in conn.exec_driver_sql(f"PRAGMA table_info({t})").fetchall()}
            except Exception:
                return set()
        ucols = cols("uploads")
        for col, typ in {
            "component_id": "VARCHAR(36)",
            "stored_filename": "VARCHAR(500)",
            "record_count": "INTEGER",
            "valid_records": "INTEGER",
            "error_records": "INTEGER",
            "cross_conflicts": "INTEGER",
            "upi_column": "VARCHAR(200)",
            "validated_at": "DATETIME",
        }.items():
            if col not in ucols:
                conn.exec_driver_sql(f"ALTER TABLE uploads ADD COLUMN {col} {typ}")
        qcols = cols("qr_records")
        for col, typ in {
            "component_id": "VARCHAR(36)",
            "qr_id": "VARCHAR(500)",
            "upi_id": "VARCHAR(500)",
            "string_value": "TEXT",
        }.items():
            if col not in qcols:
                conn.exec_driver_sql(f"ALTER TABLE qr_records ADD COLUMN {col} {typ}")
        for stmt in (
            "CREATE INDEX IF NOT EXISTS ix_qr_records_lot_qr ON qr_records(lot_id, qr_code)",
            "CREATE INDEX IF NOT EXISTS ix_qr_records_lot_upi ON qr_records(lot_id, upi_id)",
            "CREATE INDEX IF NOT EXISTS ix_qr_records_lot_status ON qr_records(lot_id, status)",
            "CREATE INDEX IF NOT EXISTS ix_qr_records_validation_status ON qr_records(validation_status)",
            "CREATE INDEX IF NOT EXISTS ix_qr_records_upi ON qr_records(upi_id)",
            "CREATE INDEX IF NOT EXISTS ix_kit_status_run ON kits(production_run_id, status)",
            "CREATE INDEX IF NOT EXISTS ix_kit_comp_kit ON kit_components(kit_id)",
        ):
            try:
                conn.exec_driver_sql(stmt)
            except Exception:
                pass


def _migrate_upload_mapping_columns():
    """Lightweight SQLite migration: add column-mapping fields to uploads if missing.
    create_all() never adds columns to existing tables, so patch them manually."""
    needed = {
        "qr_column": "VARCHAR(200)",
        "component_column": "VARCHAR(200)",
        "batch_column": "VARCHAR(200)",
    }
    with engine.begin() as conn:
        existing = {row[1] for row in conn.exec_driver_sql("PRAGMA table_info(uploads)").fetchall()}
        for col, coltype in needed.items():
            if col not in existing:
                conn.exec_driver_sql(f"ALTER TABLE uploads ADD COLUMN {col} {coltype}")
