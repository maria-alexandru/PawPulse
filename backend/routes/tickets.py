from datetime import datetime, timezone
from flask import Blueprint, jsonify, request

tickets_bp = Blueprint("tickets", __name__, url_prefix="/api/tickets")

try:
    from routes.veterinarians import require_role
except Exception:
    require_role = None

try:
    from models import db, Consultation
except Exception:
    db = None
    Consultation = None

SEVERITY_RANK = {
    "critical": 0,
    "emergency": 0,
    "high": 1,
    "urgent": 1,
    "medium": 2,
    "normal": 2,
    "low": 3,
}

ALLOWED_STATUSES = {"open", "in_progress", "resolved", "closed"}


def _auth_decorator(*roles):
    if require_role is not None:
        return require_role(*roles)

    def _passthrough(fn):
        return fn

    return _passthrough


def _normalize_severity(val: str) -> str:
    s = (val or "medium").strip().lower()
    return s if s in SEVERITY_RANK else "medium"


def _serialize_ticket(item) -> dict:
    if isinstance(item, dict):
        severity = _normalize_severity(item.get("severity") or item.get("priority"))
        return {
            "id": str(item.get("id", "")),
            "title": item.get("title") or item.get("subject") or "Consultation ticket",
            "pet_name": item.get("pet_name") or "",
            "pet_species": item.get("pet_species") or "",
            "owner_name": item.get("owner_name") or item.get("owner_email") or "Owner",
            "owner_id": str(item.get("owner_id") or ""),
            "severity": severity,
            "status": (item.get("status") or "open").lower(),
            "conversation_id": str(item.get("conversation_id") or item.get("id") or ""),
            "created_at": item.get("created_at"),
        }

    created = getattr(item, "created_at", None)
    raw_sev = (
        getattr(item, "severity", None)
        or getattr(item, "priority", None)
        or "medium"
    )
    severity = _normalize_severity(str(raw_sev))
    item_id = str(getattr(item, "id", ""))
    conv_id = getattr(item, "conversation_id", None) or item_id

    return {
        "id": item_id,
        "title": getattr(item, "title", None)
        or getattr(item, "subject", None)
        or getattr(item, "summary", None)
        or "Consultation ticket",
        "pet_name": getattr(item, "pet_name", None) or "",
        "pet_species": getattr(item, "pet_species", None) or "",
        "owner_name": getattr(item, "owner_name", None) or "Owner",
        "owner_id": str(getattr(item, "owner_id", "") or ""),
        "severity": severity,
        "status": str(getattr(item, "status", None) or "open").lower(),
        "conversation_id": str(conv_id),
        "created_at": created.isoformat() if hasattr(created, "isoformat") else created,
    }


@tickets_bp.route("", methods=["GET"])
@_auth_decorator("vet", "veterinarian", "admin")
def list_tickets():
    status_filter = (request.args.get("status") or "").strip().lower()
    severity_filter = (request.args.get("severity") or "").strip().lower()

    if db is None or Consultation is None:
        return jsonify({"tickets": [], "warning": "Consultation model not imported"}), 200

    try:
        rows = Consultation.query.all()
    except Exception as exc:
        db.session.rollback()
        return jsonify({"error": f"Failed to query tickets: {exc}"}), 500

    tickets = [_serialize_ticket(r) for r in rows]

    if status_filter and status_filter != "all":
        tickets = [t for t in tickets if t["status"] == status_filter]
    if severity_filter and severity_filter != "all":
        tickets = [t for t in tickets if t["severity"] == severity_filter]

    tickets.sort(
        key=lambda t: (
            SEVERITY_RANK.get(t["severity"], 99),
            t["created_at"] or "",
        )
    )

    return jsonify({"tickets": tickets}), 200


@tickets_bp.route("/<ticket_id>/status", methods=["PATCH"])
@_auth_decorator("vet", "veterinarian", "admin")
def update_ticket_status(ticket_id: str):
    data = request.get_json(silent=True) or {}
    next_status = (data.get("status") or "").strip().lower()

    if next_status not in ALLOWED_STATUSES:
        return jsonify({"error": "Invalid ticket status"}), 400

    if db is None or Consultation is None:
        return jsonify({"error": "Consultation model not configured"}), 500

    item = Consultation.query.filter_by(id=ticket_id).first()
    if not item:
        return jsonify({"error": "Ticket not found"}), 404

    item.status = next_status
    if hasattr(item, "assigned_vet_id") and getattr(request, "current_user", None):
        if not getattr(item, "assigned_vet_id", None):
            item.assigned_vet_id = request.current_user.get("id")
    if hasattr(item, "updated_at"):
        item.updated_at = datetime.now(timezone.utc)

    db.session.commit()
    return jsonify({"ticket": _serialize_ticket(item)}), 200
