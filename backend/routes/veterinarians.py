import base64
import json
import os
from datetime import datetime, timezone
from functools import wraps
from flask import Blueprint, jsonify, request

veterinarians_bp = Blueprint("veterinarians", __name__, url_prefix="/api/veterinarians")

try:
    from models import db, Veterinarian
except Exception:
    db = None
    Veterinarian = None


def _decode_jwt_payload_unverified(token: str) -> dict:
    parts = token.split(".")
    if len(parts) != 3:
        return {}
    payload_b64 = parts[1]
    padding = "=" * (-len(payload_b64) % 4)
    raw = base64.urlsafe_b64decode(payload_b64 + padding)
    return json.loads(raw.decode("utf-8"))


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "")
        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Missing or invalid Bearer token"}), 401
        token = auth_header.split(" ", 1)[1].strip()
        try:
            payload = _decode_jwt_payload_unverified(token)
        except Exception:
            return jsonify({"error": "Malformed JWT token"}), 401

        user_id = payload.get("sub") or payload.get("user_id")
        app_meta = payload.get("app_metadata") or {}
        user_meta = payload.get("user_metadata") or {}
        role = payload.get("role") or app_meta.get("role") or user_meta.get("role")

        if role == "authenticated":
            role = app_meta.get("app_role") or user_meta.get("role") or "owner"

        if not user_id:
            return jsonify({"error": "Token missing subject"}), 401

        request.current_user = {"id": str(user_id), "role": role}
        return fn(*args, **kwargs)
    return wrapper


def require_role(required_role: str):
    def decorator(fn):
        @wraps(fn)
        @require_auth
        def wrapper(*args, **kwargs):
            user = getattr(request, "current_user", {})
            if user.get("role") != required_role:
                return jsonify({"error": "Forbidden: veterinarian role required"}), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator


def _serialize_vet(vet) -> dict:
    if isinstance(vet, dict):
        return vet
    last_seen = getattr(vet, "last_seen_at", None)
    return {
        "id": str(getattr(vet, "id", "")),
        "user_id": str(getattr(vet, "user_id", "")),
        "clinic_name": getattr(vet, "clinic_name", "") or "",
        "specialization": getattr(vet, "specialization", "") or "",
        "bio": getattr(vet, "bio", "") or "",
        "license_number": getattr(vet, "license_number", "") or "",
        "is_online": bool(getattr(vet, "is_online", False)),
        "last_seen_at": last_seen.isoformat() if hasattr(last_seen, "isoformat") else last_seen,
    }


@veterinarians_bp.route("/online", methods=["GET"])
def list_online_veterinarians():
    if db is None or Veterinarian is None:
        return jsonify({"veterinarians": [], "warning": "SQLAlchemy Veterinarian model not imported"}), 200

    vets = Veterinarian.query.filter_by(is_online=True).all()
    return jsonify({"veterinarians": [_serialize_vet(v) for v in vets]}), 200


@veterinarians_bp.route("/me", methods=["GET"])
@require_role("veterinarian")
def get_my_veterinarian_profile():
    user_id = request.current_user["id"]
    if db is None or Veterinarian is None:
        return jsonify({"error": "Database model not configured"}), 500

    vet = Veterinarian.query.filter_by(user_id=user_id).first()
    if not vet:
        return jsonify({"error": "Veterinarian profile not found"}), 404

    return jsonify({"veterinarian": _serialize_vet(vet)}), 200


@veterinarians_bp.route("/me", methods=["PUT"])
@require_role("veterinarian")
def update_my_veterinarian_profile():
    user_id = request.current_user["id"]
    data = request.get_json(silent=True) or {}

    if db is None or Veterinarian is None:
        return jsonify({"error": "Database model not configured"}), 500

    vet = Veterinarian.query.filter_by(user_id=user_id).first()
    if not vet:
        vet = Veterinarian(user_id=user_id, is_online=False)
        db.session.add(vet)

    allowed_fields = ("clinic_name", "specialization", "bio", "license_number")
    updated_any = False
    for field in allowed_fields:
        if field in data and isinstance(data[field], str):
            setattr(vet, field, data[field].strip())
            updated_any = True

    if not updated_any:
        return jsonify({"error": "No valid profile fields provided"}), 400

    if hasattr(vet, "updated_at"):
        vet.updated_at = datetime.now(timezone.utc)

    db.session.commit()
    return jsonify({"veterinarian": _serialize_vet(vet)}), 200


@veterinarians_bp.route("/me/status", methods=["PATCH"])
@require_role("veterinarian")
def update_my_online_status():
    user_id = request.current_user["id"]
    data = request.get_json(silent=True) or {}

    if "is_online" not in data or not isinstance(data["is_online"], bool):
        return jsonify({"error": "is_online must be a boolean"}), 400

    if db is None or Veterinarian is None:
        return jsonify({"error": "Database model not configured"}), 500

    vet = Veterinarian.query.filter_by(user_id=user_id).first()
    if not vet:
        return jsonify({"error": "Veterinarian profile not found"}), 404

    now_utc = datetime.now(timezone.utc)
    vet.is_online = data["is_online"]
    if hasattr(vet, "last_seen_at"):
        vet.last_seen_at = now_utc

    db.session.commit()
    return jsonify({"veterinarian": _serialize_vet(vet)}), 200
