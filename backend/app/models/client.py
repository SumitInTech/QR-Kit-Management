from sqlalchemy import Column, String, Text, DateTime, func
from sqlalchemy.orm import relationship
from app.database.db import Base
import uuid


class Client(Base):
    __tablename__ = "clients"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = Column(String(255), nullable=False, unique=True)
    code = Column(String(50), nullable=False, unique=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    jobs = relationship("Job", back_populates="client", cascade="all, delete-orphan")

    def __repr__(self):
        return f"<Client {self.code}: {self.name}>"
