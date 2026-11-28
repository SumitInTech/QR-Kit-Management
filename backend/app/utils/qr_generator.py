import qrcode
import qrcode.image.svg
from io import BytesIO
import base64
import os

# Public frontend base URL encoded inside printed QR labels.
# Phones must reach this host, so on LAN deployments set e.g.
# PUBLIC_FRONTEND_URL=http://192.168.1.5:3000 before starting the backend.
PUBLIC_FRONTEND_URL = os.environ.get("PUBLIC_FRONTEND_URL", "http://localhost:3000").rstrip("/")


def generate_qr_base64(data: str, box_size: int = 10, border: int = 4) -> str:
    """Generate a QR code PNG and return as base64-encoded string."""
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=box_size,
        border=border,
    )
    qr.add_data(data)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white")
    buffer = BytesIO()
    img.save(buffer, format="PNG")
    buffer.seek(0)
    return base64.b64encode(buffer.read()).decode("utf-8")


def generate_master_qr_code(box_number: str) -> str:
    """Generate unique Master QR identifier string."""
    return f"MQR-{box_number}"


def generate_kit_qr_code(kit_number: str) -> str:
    """Generate unique Kit QR identifier string."""
    return f"KITQR-{kit_number}"


def trace_url(qr_code: str) -> str:
    """Deep link any phone scanner lands on: opens this item in Traceability."""
    return f"{PUBLIC_FRONTEND_URL}/traceability?q={qr_code}"


def generate_label_qr_image(qr_code: str) -> str | None:
    """QR image for a printed label — encodes the traceability URL, not just the ID."""
    try:
        return generate_qr_base64(trace_url(qr_code))
    except Exception:
        return None
