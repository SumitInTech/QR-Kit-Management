from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime


class ProductionRunCreate(BaseModel):
    lot_id: str
    kit_type_id: str
    moq: int = Field(..., ge=1)
    notes: Optional[str] = None


class ProductionRunResponse(BaseModel):
    id: str
    run_number: str
    lot_id: str
    lot_name: Optional[str] = None
    job_code: Optional[str] = None
    client_name: Optional[str] = None
    kit_type_id: str
    kit_type_code: Optional[str] = None
    moq: int
    status: str
    completed_kits: int
    notes: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Scan ─────────────────────────────────────────────────────────────────────

class ScanRequest(BaseModel):
    qr_code: str = Field(..., min_length=1)
    production_run_id: str


class ComponentProgress(BaseModel):
    component_name: str
    required: int
    consumed: int


class ProductionProgress(BaseModel):
    completed_kits: int
    moq: int
    remaining: int


class DuplicateDetail(BaseModel):
    kit_number: Optional[str] = None
    kit_status: Optional[str] = None
    run_number: Optional[str] = None
    component_name: Optional[str] = None
    scanned_at: Optional[datetime] = None
    scanned_by: Optional[str] = None
    master_box_number: Optional[str] = None


class ScanResponse(BaseModel):
    scan_id: Optional[str] = None
    status: str  # ACCEPTED | REJECTED | WRONG_COMPONENT | DUPLICATE | NOT_FOUND
    qr_code: str
    component_name: Optional[str] = None
    kit_id: Optional[str] = None
    kit_number: Optional[str] = None
    kit_status: Optional[str] = None
    kit_qr_code: Optional[str] = None
    kit_qr_image: Optional[str] = None
    component_progress: Optional[ComponentProgress] = None
    production_progress: Optional[ProductionProgress] = None
    next_component: Optional[str] = None
    message: str
    rejected_reason: Optional[str] = None
    already_in_kit: Optional[str] = None
    duplicate_detail: Optional[DuplicateDetail] = None
    moq_complete: bool = False
    master_box_id: Optional[str] = None
    master_box_number: Optional[str] = None
    # Rich rejection context (production-level scan UX)
    owner_component: Optional[str] = None
    owner_status: Optional[str] = None
    usage_hint: Optional[str] = None
    used_in: Optional[DuplicateDetail] = None
    normalized_from: Optional[str] = None
    expected_component: Optional[str] = None
    searched_as: Optional[str] = None


# ── Kit ──────────────────────────────────────────────────────────────────────

class KitComponentResponse(BaseModel):
    id: str
    component_type_name: Optional[str] = None
    qr_code: Optional[str] = None
    scanned_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class KitResponse(BaseModel):
    id: str
    kit_number: str
    production_run_id: str
    run_number: Optional[str] = None
    master_box_id: Optional[str] = None
    master_box_number: Optional[str] = None
    status: str
    total_required: int
    total_consumed: int
    components: List[KitComponentResponse] = []
    completed_at: Optional[datetime] = None
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Master Box ───────────────────────────────────────────────────────────────

class MasterBoxResponse(BaseModel):
    id: str
    box_number: str
    production_run_id: str
    run_number: Optional[str] = None
    kit_type_code: Optional[str] = None
    client_name: Optional[str] = None
    job_code: Optional[str] = None
    lot_name: Optional[str] = None
    kit_count: int
    moq: int
    status: str
    master_qr_code: Optional[str] = None
    master_qr_image: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class MasterBoxKitListResponse(BaseModel):
    box_number: str
    kit_count: int
    page: int
    page_size: int
    total_pages: int
    kits: List[KitResponse]


# ── Audit Log ────────────────────────────────────────────────────────────────

class AuditLogResponse(BaseModel):
    id: str
    event_type: str
    entity_type: Optional[str] = None
    entity_id: Optional[str] = None
    entity_reference: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    actor: str
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Traceability ─────────────────────────────────────────────────────────────

class TraceabilityTimelineEvent(BaseModel):
    event_type: str
    description: Optional[str] = None
    timestamp: datetime


class TraceabilityResult(BaseModel):
    query: str
    query_type: str  # QR | KIT | BOX | JOB | LOT
    qr_code: Optional[str] = None
    component_name: Optional[str] = None
    kit_number: Optional[str] = None
    kit_status: Optional[str] = None
    master_box_number: Optional[str] = None
    master_qr_code: Optional[str] = None
    run_number: Optional[str] = None
    client_name: Optional[str] = None
    job_code: Optional[str] = None
    lot_name: Optional[str] = None
    timeline: List[TraceabilityTimelineEvent] = []
    found: bool = True


# ── Dashboard ────────────────────────────────────────────────────────────────

class DashboardStats(BaseModel):
    total_qr: int
    valid_qr: int
    used_qr: int
    completed_kits: int
    master_boxes: int
    active_production_runs: int
    total_uploads: int
    total_clients: int


# ── Reports ──────────────────────────────────────────────────────────────────

class QRSummaryReport(BaseModel):
    total_qr: int
    available_qr: int
    consumed_qr: int
    invalid_qr: int
    duplicate_qr: int


class ValidationSummaryReport(BaseModel):
    total_uploads: int
    total_records: int
    valid_records: int
    duplicate_records: int
    empty_records: int
    invalid_records: int


class ProductionSummaryReport(BaseModel):
    total_runs: int
    active_runs: int
    completed_runs: int
    total_kits: int
    completed_kits: int
    total_master_boxes: int
