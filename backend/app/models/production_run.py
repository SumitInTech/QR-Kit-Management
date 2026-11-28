from sqlalchemy import Column, String, Text, Integer, DateTime, ForeignKey, func
from sqlalchemy.orm import relationship
from app.database.db import Base
import uuid
import enum


class ProductionRunStatus(str, enum.Enum):
    DRAFT = "DRAFT"
    READY = "READY"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    BLOCKED = "BLOCKED"


class ProductionRun(Base):
    __tablename__ = "production_runs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    run_number = Column(String(20), nullable=False, unique=True)
    lot_id = Column(String(36), ForeignKey("lots.id"), nullable=False)
    kit_type_id = Column(String(36), ForeignKey("kit_types.id"), nullable=False)
    moq = Column(Integer, nullable=False)
    status = Column(String(20), nullable=False, default=ProductionRunStatus.DRAFT)
    completed_kits = Column(Integer, nullable=False, default=0)
    notes = Column(Text, nullable=True)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    lot = relationship("Lot", back_populates="production_runs")
    kit_type = relationship("KitType", back_populates="production_runs")
    kits = relationship("Kit", back_populates="production_run", cascade="all, delete-orphan")
    master_boxes = relationship("MasterBox", back_populates="production_run")

    def __repr__(self):
        return f"<ProductionRun {self.run_number} [{self.status}]>"
