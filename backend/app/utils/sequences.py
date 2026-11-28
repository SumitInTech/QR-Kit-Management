from sqlalchemy.orm import Session
from app.models.production_run import ProductionRun
from app.models.kit import Kit
from app.models.master_box import MasterBox


def generate_run_number(db: Session) -> str:
    count = db.query(ProductionRun).count()
    return f"PR-{(count + 1):06d}"


def generate_kit_number(db: Session) -> str:
    count = db.query(Kit).count()
    return f"KIT-{(count + 1):06d}"


def generate_box_number(db: Session) -> str:
    count = db.query(MasterBox).count()
    return f"BOX-{(count + 1):06d}"
