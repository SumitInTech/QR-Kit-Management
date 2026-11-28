from sqlalchemy import Column, String, Text, Integer, DateTime, ForeignKey, func, UniqueConstraint
from sqlalchemy.orm import relationship
from app.database.db import Base
import uuid
import enum


class KitStatus(str, enum.Enum):
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"


class Kit(Base):
    __tablename__ = "kits"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    kit_number = Column(String(20), nullable=False, unique=True)
    production_run_id = Column(String(36), ForeignKey("production_runs.id"), nullable=False)
    master_box_id = Column(String(36), ForeignKey("master_boxes.id"), nullable=True)
    status = Column(String(20), nullable=False, default=KitStatus.IN_PROGRESS)
    total_required = Column(Integer, nullable=False, default=0)
    total_consumed = Column(Integer, nullable=False, default=0)
    completed_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    production_run = relationship("ProductionRun", back_populates="kits")
    master_box = relationship("MasterBox", back_populates="kits")
    components = relationship("KitComponent", back_populates="kit", cascade="all, delete-orphan")
    kit_qr = relationship("KitQR", back_populates="kit", uselist=False, cascade="all, delete-orphan")

    def __repr__(self):
        return f"<Kit {self.kit_number} [{self.status}]>"


class KitComponent(Base):
    __tablename__ = "kit_components"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    kit_id = Column(String(36), ForeignKey("kits.id"), nullable=False)
    component_type_id = Column(String(36), ForeignKey("component_types.id"), nullable=False)
    scanned_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    kit = relationship("Kit", back_populates="components")
    component_type = relationship("ComponentType")
    qr_record = relationship("QRRecord", back_populates="kit_component", foreign_keys="QRRecord.kit_component_id")

    __table_args__ = (
        UniqueConstraint("id", name="uq_kit_component_id"),
    )

    def __repr__(self):
        return f"<KitComponent kit={self.kit_id} type={self.component_type_id}>"


class KitQR(Base):
    __tablename__ = "kit_qrs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    kit_id = Column(String(36), ForeignKey("kits.id"), nullable=False, unique=True)
    qr_code = Column(String(500), nullable=False, unique=True)
    qr_image_base64 = Column(Text, nullable=True)  # base64 encoded PNG
    created_at = Column(DateTime, server_default=func.now())

    kit = relationship("Kit", back_populates="kit_qr")

    def __repr__(self):
        return f"<KitQR {self.qr_code}>"
