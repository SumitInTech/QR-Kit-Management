from sqlalchemy import Column, String, Text, Integer, DateTime, ForeignKey, func, Index
from sqlalchemy.orm import relationship
from app.database.db import Base
import uuid
import enum


class QRStatus(str, enum.Enum):
    AVAILABLE = "AVAILABLE"
    CONSUMED = "CONSUMED"
    INVALID = "INVALID"
    DUPLICATE = "DUPLICATE"
    EMPTY = "EMPTY"


class ValidationStatus(str, enum.Enum):
    VALID = "VALID"
    DUPLICATE = "DUPLICATE"
    DB_DUPLICATE = "DB_DUPLICATE"
    EMPTY = "EMPTY"
    INVALID = "INVALID"


class QRRecord(Base):
    __tablename__ = "qr_records"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    upload_id = Column(String(36), ForeignKey("uploads.id"), nullable=True)
    lot_id = Column(String(36), ForeignKey("lots.id"), nullable=False)
    component_type_id = Column(String(36), ForeignKey("component_types.id"), nullable=True)

    qr_code = Column(String(500), nullable=False)
    upi_id = Column(String(500), nullable=True)
    string_value = Column(Text, nullable=True)
    component_id = Column(String(36), ForeignKey("components.id"), nullable=True)
    qr_id = Column(String(500), nullable=True)
    batch_id = Column(String(200), nullable=True)
    row_number = Column(Integer, nullable=True)
    sheet_name = Column(String(100), nullable=True)

    status = Column(String(20), nullable=False, default=QRStatus.AVAILABLE)
    validation_status = Column(String(20), nullable=False, default=ValidationStatus.VALID)
    validation_message = Column(Text, nullable=True)

    kit_component_id = Column(String(36), ForeignKey("kit_components.id"), nullable=True)

    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    upload = relationship("Upload", back_populates="qr_records")
    lot = relationship("Lot")
    component_type = relationship("ComponentType", back_populates="qr_records")
    kit_component = relationship("KitComponent", back_populates="qr_record", foreign_keys=[kit_component_id])

    __table_args__ = (
        Index("ix_qr_records_qr_code", "qr_code"),
        Index("ix_qr_records_status", "status"),
        Index("ix_qr_records_validation_status", "validation_status"),
        Index("ix_qr_records_lot_id", "lot_id"),
        Index("ix_qr_records_lot_qr", "lot_id", "qr_code"),
        Index("ix_qr_records_lot_upi", "lot_id", "upi_id"),
    )

    def __repr__(self):
        return f"<QRRecord {self.qr_code} [{self.status}]>"
