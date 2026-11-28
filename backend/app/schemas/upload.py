from pydantic import BaseModel
from typing import List, Optional, Any, Dict
from datetime import datetime


class UploadResponse(BaseModel):
    id: str
    lot_id: str
    component_id: Optional[str] = None
    original_filename: str
    file_size: Optional[int] = None
    file_type: Optional[str] = None
    sheet_count: Optional[int] = None
    total_rows: Optional[int] = None
    total_columns: Optional[int] = None
    detected_headers: Optional[str] = None
    qr_column: Optional[str] = None
    component_column: Optional[str] = None
    batch_column: Optional[str] = None
    upi_column: Optional[str] = None
    cross_conflicts: Optional[int] = 0
    status: str
    valid_count: Optional[int] = 0
    duplicate_count: Optional[int] = 0
    empty_count: Optional[int] = 0
    invalid_count: Optional[int] = 0
    error_message: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class SheetPreviewRow(BaseModel):
    row_number: int
    data: Dict[str, Any]
    validation_status: Optional[str] = None
    validation_message: Optional[str] = None


class SheetPreviewResponse(BaseModel):
    sheet_name: str
    sheet_index: int
    total_rows: int
    total_columns: int
    headers: List[str]
    rows: List[SheetPreviewRow]
    page: int
    page_size: int
    total_pages: int


class FilePreviewResponse(BaseModel):
    upload_id: str
    filename: str
    file_size: int
    file_type: str
    sheet_count: int
    sheets: List[str]
    total_rows: int
    total_columns: int
    detected_headers: List[str]
    suggested_mapping: Optional[Dict[str, Optional[str]]] = None


class ColumnMappingRequest(BaseModel):
    qr_column: str
    component_column: Optional[str] = None
    batch_column: Optional[str] = None
    upi_column: Optional[str] = None


class ValidationSummary(BaseModel):
    upload_id: str
    total_records: int
    valid_count: int
    duplicate_count: int
    db_duplicate_count: int
    empty_count: int
    invalid_count: int
    status: str


class ValidationErrorRow(BaseModel):
    row_number: Optional[int]
    sheet_name: Optional[str]
    qr_code: Optional[str]
    error_type: str
    error_message: str
    component: Optional[str] = None
    batch_id: Optional[str] = None


class ValidationErrorsResponse(BaseModel):
    upload_id: str
    total: int
    page: int
    page_size: int
    total_pages: int
    items: List[ValidationErrorRow]
