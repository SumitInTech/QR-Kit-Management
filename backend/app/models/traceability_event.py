from sqlalchemy import Column, String, Text, DateTime, ForeignKey, func
from app.database.db import Base
import uuid


class TraceabilityEvent(Base):
    __tablename__ = "traceability_events"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    qr_record_id = Column(String(36), ForeignKey("qr_records.id"), nullable=True)
    kit_id = Column(String(36), ForeignKey("kits.id"), nullable=True)
    master_box_id = Column(String(36), ForeignKey("master_boxes.id"), nullable=True)
    production_run_id = Column(String(36), ForeignKey("production_runs.id"), nullable=True)
    lot_id = Column(String(36), ForeignKey("lots.id"), nullable=True)
    event_type = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    def __repr__(self):
        return f"<TraceabilityEvent {self.event_type}>"
