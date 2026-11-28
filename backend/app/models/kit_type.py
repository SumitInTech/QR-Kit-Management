from sqlalchemy import Column, String, Text, Integer, DateTime, ForeignKey, func
from sqlalchemy.orm import relationship
from app.database.db import Base
import uuid


class ComponentType(Base):
    __tablename__ = "component_types"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String(100), nullable=False, unique=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    kit_components = relationship("KitTypeComponent", back_populates="component_type")
    qr_records = relationship("QRRecord", back_populates="component_type")


class KitType(Base):
    __tablename__ = "kit_types"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String(100), nullable=False, unique=True)
    code = Column(String(50), nullable=False, unique=True)
    description = Column(Text, nullable=True)
    total_components = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    components = relationship("KitTypeComponent", back_populates="kit_type", cascade="all, delete-orphan")
    production_runs = relationship("ProductionRun", back_populates="kit_type")

    def __repr__(self):
        return f"<KitType {self.code}>"


class KitTypeComponent(Base):
    __tablename__ = "kit_type_components"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    kit_type_id = Column(String(36), ForeignKey("kit_types.id"), nullable=False)
    component_type_id = Column(String(36), ForeignKey("component_types.id"), nullable=False)
    quantity = Column(Integer, nullable=False, default=1)
    sequence = Column(Integer, nullable=False, default=0)

    kit_type = relationship("KitType", back_populates="components")
    component_type = relationship("ComponentType", back_populates="kit_components")
