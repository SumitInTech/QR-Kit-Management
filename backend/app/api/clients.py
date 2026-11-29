from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database.db import get_db
from app.models.client import Client
from app.models.job import Job
from app.models.lot import Lot
from app.schemas.client_job_lot import (
    ClientCreate, ClientResponse,
    JobCreate, JobResponse,
    LotCreate, LotResponse,
)
from app.utils.audit import log_event
import uuid

router = APIRouter()

# ── Clients ──────────────────────────────────────────────────────────────────

@router.get("/clients", response_model=list[ClientResponse])
def list_clients(db: Session = Depends(get_db)):
    return db.query(Client).order_by(Client.name).all()


@router.post("/clients", response_model=ClientResponse, status_code=201)
def create_client(data: ClientCreate, db: Session = Depends(get_db)):
    existing = db.query(Client).filter_by(code=data.code.upper()).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Client with code '{data.code}' already exists.")
    client = Client(id=str(uuid.uuid4()), name=data.name, code=data.code.upper(), description=data.description)
    db.add(client)
    log_event(db, "CLIENT_CREATED", f"Client '{data.name}' created", entity_type="Client", entity_id=client.id, entity_reference=data.code)
    db.commit()
    db.refresh(client)
    return client


@router.get("/clients/{client_id}", response_model=ClientResponse)
def get_client(client_id: str, db: Session = Depends(get_db)):
    c = db.query(Client).filter_by(id=client_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Client not found.")
    return c


# ── Jobs ─────────────────────────────────────────────────────────────────────

@router.get("/jobs", response_model=list[JobResponse])
def list_jobs(client_id: str = None, db: Session = Depends(get_db)):
    q = db.query(Job)
    if client_id:
        q = q.filter_by(client_id=client_id)
    jobs = q.order_by(Job.created_at.desc()).all()
    result = []
    for j in jobs:
        r = JobResponse.model_validate(j)
        r.client_name = j.client.name if j.client else None
        result.append(r)
    return result


@router.post("/jobs", response_model=JobResponse, status_code=201)
def create_job(data: JobCreate, db: Session = Depends(get_db)):
    client = db.query(Client).filter_by(id=data.client_id).first()
    if not client:
        raise HTTPException(status_code=404, detail="Client not found.")
    existing = db.query(Job).filter_by(code=data.code).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Job with code '{data.code}' already exists.")
    job = Job(id=str(uuid.uuid4()), client_id=data.client_id, name=data.name, code=data.code, description=data.description)
    db.add(job)
    log_event(db, "JOB_CREATED", f"Job '{data.code}' created", entity_type="Job", entity_id=job.id, entity_reference=data.code)
    db.commit()
    db.refresh(job)
    r = JobResponse.model_validate(job)
    r.client_name = client.name
    return r


@router.get("/jobs/{job_id}", response_model=JobResponse)
def get_job(job_id: str, db: Session = Depends(get_db)):
    j = db.query(Job).filter_by(id=job_id).first()
    if not j:
        raise HTTPException(status_code=404, detail="Job not found.")
    r = JobResponse.model_validate(j)
    r.client_name = j.client.name if j.client else None
    return r


# ── Lots ─────────────────────────────────────────────────────────────────────

@router.get("/lots", response_model=list[LotResponse])
def list_lots(job_id: str = None, db: Session = Depends(get_db)):
    q = db.query(Lot)
    if job_id:
        q = q.filter_by(job_id=job_id)
    lots = q.order_by(Lot.created_at.desc()).all()
    result = []
    for lot in lots:
        r = LotResponse.model_validate(lot)
        r.job_code = lot.job.code if lot.job else None
        r.client_name = lot.job.client.name if lot.job and lot.job.client else None
        result.append(r)
    return result


@router.post("/lots", response_model=LotResponse, status_code=201)
def create_lot(data: LotCreate, db: Session = Depends(get_db)):
    job = db.query(Job).filter_by(id=data.job_id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    lot = Lot(id=str(uuid.uuid4()), job_id=data.job_id, name=data.name, reference=data.reference, description=data.description)
    db.add(lot)
    log_event(db, "LOT_CREATED", f"Lot '{data.name}' created", entity_type="Lot", entity_id=lot.id, entity_reference=data.name)
    db.commit()
    db.refresh(lot)
    r = LotResponse.model_validate(lot)
    r.job_code = job.code
    r.client_name = job.client.name if job.client else None
    return r


@router.get("/lots/{lot_id}", response_model=LotResponse)
def get_lot(lot_id: str, db: Session = Depends(get_db)):
    lot = db.query(Lot).filter_by(id=lot_id).first()
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found.")
    r = LotResponse.model_validate(lot)
    r.job_code = lot.job.code if lot.job else None
    r.client_name = lot.job.client.name if lot.job and lot.job.client else None
    return r
