from sqlalchemy import Column, String, Text, DateTime, func
from app.database.db import Base
import uuid


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    event_type = Column(String(100), nullable=False)
    entity_type = Column(String(100), nullable=True)
    entity_id = Column(String(36), nullable=True)
    entity_reference = Column(String(200), nullable=True)
    description = Column(Text, nullable=True)
    status = Column(String(20), nullable=True, default="SUCCESS")
    actor = Column(String(100), nullable=False, default="System")
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    def __repr__(self):
        return f"<AuditLog {self.event_type} [{self.entity_reference}]>"
