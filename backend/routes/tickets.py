from datetime import datetime, timezone
import json
import os
import uuid
from flask import Blueprint, jsonify, request
import requests

tickets_bp = Blueprint("tickets", __name__, url_prefix="/api/tickets")

try:
    from routes.veterinarians import require_auth, require_role
except Exception:
    require_auth = None
    require_role = None

try:
    from models import db, Consultation, VeterinarianProfile
except Exception:
    try:
        from models import db, Consultation
    except Exception:
        db = None
        Consultation = None
    VeterinarianProfile = None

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

TICKET_MESSAGES: dict[str, list[dict]] = {}
TICKET_SUMMARIES: dict[str, dict] = {}


def record_ticket_message(
    ticket_id: str,
    sender: str,
    text: str,
    meta: dict | None = None,
) -> dict:
    if sender == "invite":
        normalized = "invite"
    elif sender == "ai":
        normalized = "ai"
    elif sender in ("vet", "veterinarian", "admin"):
        normalized = "vet"
    else:
        normalized = "user"

    msg = {
        "id": str(uuid.uuid4()),
        "sender": normalized,
        "text": text.strip(),
        "time": datetime.now(timezone.utc).strftime("%H:%M"),
        "meta": meta or {},
    }
    TICKET_MESSAGES.setdefault(str(ticket_id), []).append(msg)
    return msg


def _auth_role_decorator(*roles):
    if require_role is not None:
        return require_role(*roles)

    def _passthrough(fn):
        return fn

    return _passthrough


def _auth_user_decorator(fn):
    if require_auth is not None:
        return require_auth(fn)
    return fn


def _is_vet_role(role: str) -> bool:
    return (role or "").strip().lower() in ("vet", "veterinarian", "admin")


def _normalize_severity(val: str) -> str:
    s = (val or "medium").strip().lower()
    return s if s in SEVERITY_RANK else "medium"


def _lookup_vet_clinic(vet_id: str) -> dict:
    if not vet_id or db is None or VeterinarianProfile is None:
        return {}
    try:
        prof = VeterinarianProfile.query.filter_by(user_id=vet_id).first()
        if not prof:
            return {}
        return {
            "clinic_name": getattr(prof, "clinic_name", None) or "",
            "clinic_address": getattr(prof, "address", None)
            or getattr(prof, "clinic_address", None)
            or "",
        }
    except Exception:
        return {}


def _serialize_ticket(item) -> dict:
    item_id = str(getattr(item, "id", ""))
    msgs = TICKET_MESSAGES.get(item_id, [])
    first_owner_msg = next((m["text"] for m in msgs if m.get("sender") == "user"), "")
    last_msg = msgs[-1] if msgs else None

    created = getattr(item, "created_at", None)
    raw_sev = getattr(item, "severity", None) or getattr(item, "priority", None) or "medium"
    severity = _normalize_severity(str(raw_sev))
    conv_id = getattr(item, "conversation_id", None) or item_id
    assigned_vet_id = str(getattr(item, "assigned_vet_id", None) or "")
    clinic_info = _lookup_vet_clinic(assigned_vet_id)

    title = (
        getattr(item, "title", None)
        or getattr(item, "subject", None)
        or getattr(item, "summary", None)
        or first_owner_msg
        or "Consultation ticket"
    )

    return {
        "id": item_id,
        "title": title,
        "pet_name": getattr(item, "pet_name", None) or "",
        "pet_species": getattr(item, "pet_species", None) or "",
        "owner_name": getattr(item, "owner_name", None) or "Owner",
        "owner_id": str(getattr(item, "owner_id", "") or ""),
        "assigned_vet_id": assigned_vet_id,
        "vet_name": getattr(item, "vet_name", None) or clinic_info.get("clinic_name") or "Dr. Vet",
        "vet_avatar": getattr(item, "vet_avatar", None) or "",
        "clinic_name": clinic_info.get("clinic_name") or "PawPulse Clinic",
        "clinic_address": clinic_info.get("clinic_address") or "",
        "severity": severity,
        "status": str(getattr(item, "status", None) or "open").lower(),
        "conversation_id": str(conv_id),
        "created_at": created.isoformat() if hasattr(created, "isoformat") else created,
        "last_message": last_msg["text"] if last_msg else title,
        "last_message_time": last_msg["time"] if last_msg else "",
        "unread_count": sum(1 for m in msgs if m.get("sender") in ("vet", "invite")),
        "ai_summary": TICKET_SUMMARIES.get(item_id),
    }


@tickets_bp.route("", methods=["GET"])
@_auth_role_decorator("vet", "veterinarian", "admin")
def list_tickets():
    status_filter = (request.args.get("status") or "").strip().lower()
    severity_filter = (request.args.get("severity") or "").strip().lower()

    if db is None or Consultation is None:
        return jsonify({"tickets": []}), 200

    rows = Consultation.query.all()
    tickets = [_serialize_ticket(r) for r in rows]

    if status_filter and status_filter != "all":
        tickets = [t for t in tickets if t["status"] == status_filter]
    if severity_filter and severity_filter != "all":
        tickets = [t for t in tickets if t["severity"] == severity_filter]

    tickets.sort(key=lambda t: (SEVERITY_RANK.get(t["severity"], 99), t["created_at"] or ""))
    return jsonify({"tickets": tickets}), 200


@tickets_bp.route("/mine", methods=["GET"])
@_auth_user_decorator
def list_my_tickets():
    if db is None or Consultation is None:
        return jsonify({"tickets": []}), 200

    current_user = getattr(request, "current_user", {}) or {}
    user_id = str(current_user.get("id") or "")
    rows = Consultation.query.filter_by(owner_id=user_id).all() if user_id else []
    tickets = [_serialize_ticket(r) for r in rows]
    tickets.sort(key=lambda t: t["created_at"] or "", reverse=True)
    return jsonify({"tickets": tickets}), 200


@tickets_bp.route("/<ticket_id>", methods=["GET"])
@_auth_user_decorator
def get_ticket(ticket_id: str):
    if db is None or Consultation is None:
        return jsonify({"error": "Consultation model not configured"}), 500

    item = Consultation.query.filter_by(id=ticket_id).first()
    if not item:
        return jsonify({"error": "Ticket not found", "deleted": True}), 404

    current_user = getattr(request, "current_user", {}) or {}
    role = str(current_user.get("role") or "")
    user_id = str(current_user.get("id") or "")
    owner_id = str(getattr(item, "owner_id", "") or "")

    if not _is_vet_role(role) and user_id != owner_id:
        return jsonify({"error": "Forbidden"}), 403

    return jsonify({"ticket": _serialize_ticket(item)}), 200


@tickets_bp.route("/<ticket_id>", methods=["DELETE"])
@_auth_user_decorator
def delete_ticket(ticket_id: str):
    if db is None or Consultation is None:
        return jsonify({"error": "Consultation model not configured"}), 500

    item = Consultation.query.filter_by(id=ticket_id).first()
    if not item:
        return jsonify({"error": "Ticket not found"}), 404

    current_user = getattr(request, "current_user", {}) or {}
    role = str(current_user.get("role") or "")
    user_id = str(current_user.get("id") or "")
    owner_id = str(getattr(item, "owner_id", "") or "")

    if not _is_vet_role(role) and user_id != owner_id:
        return jsonify({"error": "Forbidden"}), 403

    db.session.delete(item)
    db.session.commit()
    TICKET_MESSAGES.pop(str(ticket_id), None)
    TICKET_SUMMARIES.pop(str(ticket_id), None)
    return jsonify({"deleted": True, "id": str(ticket_id)}), 200


@tickets_bp.route("/<ticket_id>/status", methods=["PATCH"])
@_auth_role_decorator("vet", "veterinarian", "admin")
def update_ticket_status(ticket_id: str):
    data = request.get_json(silent=True) or {}
    next_status = (data.get("status") or "").strip().lower()
    if next_status not in ALLOWED_STATUSES:
        return jsonify({"error": "Invalid ticket status"}), 400

    item = Consultation.query.filter_by(id=ticket_id).first()
    if not item:
        return jsonify({"error": "Ticket not found"}), 404

    item.status = next_status
    if hasattr(item, "assigned_vet_id") and getattr(request, "current_user", None):
        if not getattr(item, "assigned_vet_id", None):
            item.assigned_vet_id = request.current_user.get("id")
    db.session.commit()
    return jsonify({"ticket": _serialize_ticket(item)}), 200


@tickets_bp.route("/<ticket_id>/claim", methods=["POST"])
@_auth_role_decorator("vet", "veterinarian", "admin")
def claim_ticket(ticket_id: str):
    if db is None or Consultation is None:
        return jsonify({"error": "Consultation model not configured"}), 500

    current_user = getattr(request, "current_user", {}) or {}
    vet_id = str(current_user.get("id") or "")
    if not vet_id:
        return jsonify({"error": "Missing vet id"}), 400

    item = Consultation.query.filter_by(id=ticket_id).first()
    if not item:
        return jsonify({"error": "Ticket not found"}), 404

    current_vet = getattr(item, "assigned_vet_id", None)
    if current_vet and str(current_vet) != vet_id:
        return jsonify({"error": "Ticket already claimed by another vet"}), 409

    if hasattr(item, "assigned_vet_id"):
        item.assigned_vet_id = vet_id
    if hasattr(item, "status") and (item.status or "open").lower() == "open":
        item.status = "in_progress"
    db.session.commit()
    return jsonify({"ticket": _serialize_ticket(item)}), 200


@tickets_bp.route("/<ticket_id>/reassign", methods=["POST"])
@_auth_role_decorator("vet", "veterinarian", "admin")
def reassign_ticket(ticket_id: str):
    if db is None or Consultation is None:
        return jsonify({"error": "Consultation model not configured"}), 500

    data = request.get_json(silent=True) or {}
    target_vet_id = str(data.get("vet_id") or "").strip()
    if not target_vet_id:
        return jsonify({"error": "vet_id is required"}), 400

    item = Consultation.query.filter_by(id=ticket_id).first()
    if not item:
        return jsonify({"error": "Ticket not found"}), 404

    if hasattr(item, "assigned_vet_id"):
        item.assigned_vet_id = target_vet_id
    if hasattr(item, "status") and (item.status or "").lower() == "open":
        item.status = "in_progress"
    db.session.commit()
    return jsonify({"ticket": _serialize_ticket(item)}), 200


@tickets_bp.route("/<ticket_id>/messages", methods=["GET"])
@_auth_user_decorator
def get_ticket_messages(ticket_id: str):
    if db is not None and Consultation is not None:
        exists = Consultation.query.filter_by(id=ticket_id).first()
        if not exists:
            TICKET_MESSAGES.pop(str(ticket_id), None)
            TICKET_SUMMARIES.pop(str(ticket_id), None)
            return jsonify({"error": "Ticket not found", "deleted": True}), 404
    return jsonify({"messages": TICKET_MESSAGES.get(str(ticket_id), [])}), 200


@tickets_bp.route("/<ticket_id>/messages", methods=["POST"])
@_auth_user_decorator
def post_ticket_message(ticket_id: str):
    if db is not None and Consultation is not None:
        item = Consultation.query.filter_by(id=ticket_id).first()
        if not item:
            return jsonify({"error": "Ticket not found", "deleted": True}), 404
        status = str(getattr(item, "status", None) or "open").lower()
        if status in ("resolved", "closed"):
            return jsonify({"error": "Ticket is closed"}), 409

    data = request.get_json(silent=True) or {}
    text = (data.get("text") or "").strip()
    if not text:
        return jsonify({"error": "Message text is required"}), 400

    current_user = getattr(request, "current_user", {}) or {}
    user_role = str(current_user.get("role") or "").lower()
    requested_role = str(data.get("sender_role") or "").lower()

    if requested_role == "invite" and _is_vet_role(user_role):
        role = "invite"
    elif _is_vet_role(user_role):
        role = "vet"
    else:
        role = "user"

    meta = {}
    if role in ("vet", "invite"):
        vet_id = str(current_user.get("id") or "")
        clinic_info = _lookup_vet_clinic(vet_id)
        meta["vet_name"] = current_user.get("name") or current_user.get("full_name") or "Dr. Veterinarian"
        meta["vet_avatar"] = current_user.get("avatar_url") or ""
        meta["clinic_name"] = data.get("clinic_name") or clinic_info.get("clinic_name") or "PawPulse Clinic"
        meta["clinic_address"] = data.get("clinic_address") or clinic_info.get("clinic_address") or ""

    msg = record_ticket_message(str(ticket_id), role, text, meta=meta)
    return jsonify({"message": msg}), 201


@tickets_bp.route("/<ticket_id>/ai-summary", methods=["POST"])
@_auth_role_decorator("vet", "veterinarian", "admin")
def generate_vet_ai_summary(ticket_id: str):
    item = Consultation.query.filter_by(id=ticket_id).first() if Consultation else None
    if not item:
        return jsonify({"error": "Ticket not found"}), 404

    msgs = TICKET_MESSAGES.get(str(ticket_id), [])
    transcript = "\n".join(f"{m['sender']}: {m['text']}" for m in msgs) or (getattr(item, "title", "") or "No messages")

    api_key = (os.getenv("GROQ_API_KEY") or "").strip()
    model = (os.getenv("GROQ_MODEL") or "openai/gpt-oss-20b").strip()
    summary = None

    if api_key:
        try:
            resp = requests.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": model,
                    "temperature": 0.25,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "You are a clinical assistant for licensed veterinarians. "
                                "Summarize the pet consultation concisely for the vet. "
                                "Return JSON: {\"headline\": string, \"key_symptoms\": [string], "
                                "\"suggested_triage_action\": string, \"red_flags\": [string]}."
                            ),
                        },
                        {"role": "user", "content": transcript},
                    ],
                },
                timeout=20,
            )
            resp.raise_for_status()
            summary = json.loads(resp.json()["choices"][0]["message"]["content"])
        except Exception:
            summary = None

    if not summary:
        sev = str(getattr(item, "priority", None) or getattr(item, "severity", None) or "medium").upper()
        summary = {
            "headline": f"{sev} case - review symptoms and progression.",
            "key_symptoms": [m["text"] for m in msgs if m.get("sender") == "user"][:3] or ["No description available"],
            "suggested_triage_action": "Invite to clinic if vomiting repeats, lethargy worsens, or bleeding appears.",
            "red_flags": ["Dyspnea", "Collapse", "Active bleeding"],
        }

    TICKET_SUMMARIES[str(ticket_id)] = summary
    return jsonify({"summary": summary}), 200
