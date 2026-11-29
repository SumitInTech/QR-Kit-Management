import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

from app.database.db import init_db, SessionLocal
from app.database.seed import run_seed
from app.api import clients, kit_types, uploads, production, master_boxes, traceability, dashboard, components


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize DB tables and seed demo data on startup
    init_db()
    db = SessionLocal()
    try:
        run_seed(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="GPay QR Kit Management API",
    description="Backend API for GPay Bulk QR Kit Management, Validation, Production, Master Box & Traceability",
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register all routers
app.include_router(clients.router, prefix="/api", tags=["Clients & Jobs & Lots"])
app.include_router(components.router, prefix="/api", tags=["Components"])
app.include_router(kit_types.router, prefix="/api", tags=["Kit Types"])
app.include_router(uploads.router, prefix="/api", tags=["Uploads & Validation"])
app.include_router(production.router, prefix="/api", tags=["Production & Scanning"])
app.include_router(master_boxes.router, prefix="/api", tags=["Master Boxes"])
app.include_router(traceability.router, prefix="/api", tags=["Traceability"])
app.include_router(dashboard.router, prefix="/api", tags=["Dashboard & Reports"])


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "GPay QR Kit Management API"}
