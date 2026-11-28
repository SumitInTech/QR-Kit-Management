import json
from sqlalchemy.orm import Session
from app.models.audit_log import AuditLog


def log_event(
    db: Session,
    event_type: str,
    description: str = None,
    entity_type: str = None,
    entity_id: str = None,
    entity_reference: str = None,
    status: str = "SUCCESS",
    actor: str = "Prototype Operator",
    metadata: dict = None,
):
    """Create an audit log entry."""
    entry = AuditLog(
        event_type=event_type,
        entity_type=entity_type,
        entity_id=entity_id,
        entity_reference=entity_reference,
        description=description,
        status=status,
        actor=actor,
        metadata_json=json.dumps(metadata) if metadata else None,
    )
    db.add(entry)
    # Note: caller is responsible for commit
