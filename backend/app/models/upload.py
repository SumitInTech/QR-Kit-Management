from sqlalchemy import Column, String, Text, Integer, BigInteger, DateTime, ForeignKey, func, Enum
from sqlalchemy.orm import relationship
from app.database.db import Base
import uuid
import enum


class UploadStatus(str, enum.Enum):
    PENDING = "PENDING"
    PROCESSING = "PROCESSING"
    VALIDATED = "VALIDATED"
    IMPORTED = "IMPORTED"
    FAILED = "FAILED"
    NOT_UPLOADED = "NOT_UPLOADED"
    UPLOADING = "UPLOADING"
    PARSING = "PARSING"
    VALIDATING = "VALIDATING"
    VALID = "VALID"
    INVALID = "INVALID"
    REGISTERED = "REGISTERED"
    REPLACED = "REPLACED"
    ARCHIVED = "ARCHIVED"


class Upload(Base):
    __tablename__ = "uploads"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    lot_id = Column(String(36), ForeignKey("lots.id"), nullable=False)
    filename = Column(String(500), nullable=False)
    original_filename = Column(String(500), nullable=False)
    file_size = Column(BigInteger, nullable=True)
    file_type = Column(String(50), nullable=True)
    sheet_count = Column(Integer, nullable=True)
    total_rows = Column(Integer, nullable=True)
    total_columns = Column(Integer, nullable=True)
    detected_headers = Column(Text, nullable=True)  # JSON string
    qr_column = Column(String(200), nullable=True)  # user-mapped QR identifier column
    component_column = Column(String(200), nullable=True)  # user-mapped component column
    batch_column = Column(String(200), nullable=True)  # user-mapped batch column
    component_id = Column(String(36), ForeignKey("components.id"), nullable=True)
    stored_filename = Column(String(500), nullable=True)
    record_count = Column(Integer, nullable=True, default=0)
    valid_records = Column(Integer, nullable=True, default=0)
    error_records = Column(Integer, nullable=True, default=0)
    cross_conflicts = Column(Integer, nullable=True, default=0)
    upi_column = Column(String(200), nullable=True)
    validated_at = Column(DateTime, nullable=True)
    status = Column(String(20), nullable=False, default=UploadStatus.PENDING)
    valid_count = Column(Integer, nullable=True, default=0)
    duplicate_count = Column(Integer, nullable=True, default=0)
    empty_count = Column(Integer, nullable=True, default=0)
    invalid_count = Column(Integer, nullable=True, default=0)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    lot = relationship("Lot", back_populates="uploads")
    qr_records = relationship("QRRecord", back_populates="upload")
    component = relationship("Component", back_populates="uploads")

    def __repr__(self):
        return f"<Upload {self.original_filename} [{self.status}]>"
