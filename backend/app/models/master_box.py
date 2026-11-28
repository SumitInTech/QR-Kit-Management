from sqlalchemy import Column, String, Text, Integer, DateTime, ForeignKey, func
from sqlalchemy.orm import relationship
from app.database.db import Base
import uuid
import enum


class MasterBoxStatus(str, enum.Enum):
    CREATED = "CREATED"
    READY = "READY"


class MasterBox(Base):
    __tablename__ = "master_boxes"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    box_number = Column(String(20), nullable=False, unique=True)
    production_run_id = Column(String(36), ForeignKey("production_runs.id"), nullable=False)
    kit_count = Column(Integer, nullable=False, default=0)
    moq = Column(Integer, nullable=False, default=0)
    status = Column(String(20), nullable=False, default=MasterBoxStatus.CREATED)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    production_run = relationship("ProductionRun", back_populates="master_boxes")
    kits = relationship("Kit", back_populates="master_box")
    master_qr = relationship("MasterQR", back_populates="master_box", uselist=False, cascade="all, delete-orphan")

    def __repr__(self):
        return f"<MasterBox {self.box_number}>"


class MasterQR(Base):
    __tablename__ = "master_qrs"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    master_box_id = Column(String(36), ForeignKey("master_boxes.id"), nullable=False, unique=True)
    qr_code = Column(String(500), nullable=False, unique=True)
    qr_image_base64 = Column(Text, nullable=True)  # base64 encoded PNG
    created_at = Column(DateTime, server_default=func.now())

    master_box = relationship("MasterBox", back_populates="master_qr")

    def __repr__(self):
        return f"<MasterQR {self.qr_code}>"
