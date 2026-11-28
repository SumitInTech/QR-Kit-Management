from sqlalchemy import Column, String, Text, Boolean, DateTime, func, Index
from sqlalchemy.orm import relationship
from app.database.db import Base
import uuid


class Component(Base):
    __tablename__ = "components"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    component_code = Column(String(50), nullable=False, unique=True)
    component_name = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    has_qr_data = Column(Boolean, nullable=False, default=True)
    requires_upi = Column(Boolean, nullable=False, default=False)
    qr_column_hint = Column(String(100), nullable=True, default="QR ID")
    upi_column_hint = Column(String(100), nullable=True, default="UPI ID")
    is_system_defined = Column(Boolean, nullable=False, default=False)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    uploads = relationship("Upload", back_populates="component")

    __table_args__ = (
        Index("ix_components_code", "component_code"),
        Index("ix_components_active", "is_active"),
    )

    def __repr__(self):
        return f"<Component {self.component_code}>"
