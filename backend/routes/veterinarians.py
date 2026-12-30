import base64
import json
import os
import uuid
from datetime import datetime, timezone
from functools import wraps
from flask import Blueprint, jsonify, request
import requests

veterinarians_bp = Blueprint("veterinarians", __name__, url_prefix="/api/veterinarians")

try:
    from models import db, Veterinarian
except Exception:
    db = None
    Veterinarian = None

try:
    from models import User
except Exception:
    User = None

ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def _decode_jwt_payload_unverified(token: str) -> dict:
    parts = token.split(".")
    if len(parts) != 3:
        return {}
    payload_b64 = parts[1]
    padding = "=" * (-len(payload_b64) % 4)
    raw = base64.urlsafe_b64decode(payload_b64 + padding)
    return json.loads(raw.decode("utf-8"))


def _resolve_user_role(user_id: str, payload: dict) -> str:
    if db is not None and User is not None:
        try:
            db_user = User.query.filter_by(id=user_id).first()
            if db_user and getattr(db_user, "role", None):
                return str(db_user.role).strip().lower()
        except Exception:
            db.session.rollback()

    app_meta = payload.get("app_metadata") or {}
    user_meta = payload.get("user_metadata") or {}
    role = payload.get("role") or app_meta.get("role") or user_meta.get("role")
    if role == "authenticated":
        role = app_meta.get("app_role") or user_meta.get("role") or "owner"
    return str(role or "owner").strip().lower()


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
        if not user_id:
            return jsonify({"error": "Token missing subject"}), 401

        user_id_str = str(user_id)
        role = _resolve_user_role(user_id_str, payload)
        request.current_user = {"id": user_id_str, "role": role}
        return fn(*args, **kwargs)

    return wrapper


def require_role(*allowed_roles: str):
    normalized_allowed = {r.strip().lower() for r in allowed_roles}

    def decorator(fn):
        @wraps(fn)
        @require_auth
        def wrapper(*args, **kwargs):
            user = getattr(request, "current_user", {})
            role = (user.get("role") or "").strip().lower()
            if role not in normalized_allowed:
                return jsonify({"error": "Forbidden: veterinarian role required", "role": role}), 403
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
        "clinic_address": getattr(vet, "clinic_address", "") or "",
        "specialization": getattr(vet, "specialization", "") or "",
        "bio": getattr(vet, "bio", "") or "",
        "license_number": getattr(vet, "license_number", "") or "",
        "avatar_url": getattr(vet, "avatar_url", "") or "",
        "clinic_photo_url": getattr(vet, "clinic_photo_url", "") or "",
        "is_online": bool(getattr(vet, "is_online", False)),
        "last_seen_at": last_seen.isoformat() if hasattr(last_seen, "isoformat") else last_seen,
    }


def _upload_to_supabase_storage(file_storage, folder: str) -> str | None:
    supabase_url = (os.getenv("SUPABASE_URL") or "").rstrip("/")
    service_key = (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    bucket = (os.getenv("SUPABASE_BUCKET") or "pawpulse-media").strip()

    if not supabase_url or not service_key:
        return None

    content_type = (file_storage.mimetype or "").lower()
    ext = ALLOWED_IMAGE_TYPES.get(content_type)
    if not ext:
        return None

    object_path = f"{folder}/{uuid.uuid4()}{ext}"
    upload_url = f"{supabase_url}/storage/v1/object/{bucket}/{object_path}"
    raw_bytes = file_storage.read()
    if not raw_bytes or len(raw_bytes) > 5 * 1024 * 1024:
        return None

    resp = requests.post(
        upload_url,
        headers={
            "Authorization": f"Bearer {service_key}",
            "apikey": service_key,
            "Content-Type": content_type,
            "x-upsert": "true",
        },
        data=raw_bytes,
        timeout=20,
    )
    if resp.status_code not in (200, 201):
        return None

    return f"{supabase_url}/storage/v1/object/public/{bucket}/{object_path}"


@veterinarians_bp.route("/online", methods=["GET"])
def list_online_veterinarians():
    if db is None or Veterinarian is None:
        return jsonify({"veterinarians": [], "warning": "SQLAlchemy Veterinarian model not imported"}), 200

    vets = Veterinarian.query.filter_by(is_online=True).all()
    return jsonify({"veterinarians": [_serialize_vet(v) for v in vets]}), 200


@veterinarians_bp.route("/me", methods=["GET"])
@require_role("vet", "veterinarian", "admin")
def get_my_veterinarian_profile():
    user_id = request.current_user["id"]
    if db is None or Veterinarian is None:
        return jsonify({"error": "Database model not configured"}), 500

    vet = Veterinarian.query.filter_by(user_id=user_id).first()
    if not vet:
        return jsonify({"error": "Veterinarian profile not found"}), 404

    return jsonify({"veterinarian": _serialize_vet(vet)}), 200


@veterinarians_bp.route("/me", methods=["PUT", "PATCH"])
@require_role("vet", "veterinarian", "admin")
def update_my_veterinarian_profile():
    user_id = request.current_user["id"]
    data = request.get_json(silent=True) or {}

    if db is None or Veterinarian is None:
        return jsonify({"error": "Database model not configured"}), 500

    vet = Veterinarian.query.filter_by(user_id=user_id).first()
    if not vet:
        clinic_name = (data.get("clinic_name") or "").strip() or "Veterinary Clinic"
        vet = Veterinarian(user_id=user_id, clinic_name=clinic_name, is_online=False)
        db.session.add(vet)

    allowed_fields = (
        "clinic_name",
        "clinic_address",
        "specialization",
        "bio",
        "license_number",
        "avatar_url",
        "clinic_photo_url",
    )
    updated_any = False
    for field in allowed_fields:
        if field in data and (isinstance(data[field], str) or data[field] is None):
            if hasattr(vet, field):
                val = data[field].strip() if isinstance(data[field], str) else None
                setattr(vet, field, val)
                updated_any = True

    if not updated_any:
        return jsonify({"error": "No valid profile fields provided"}), 400

    if hasattr(vet, "updated_at"):
        vet.updated_at = datetime.now(timezone.utc)

    db.session.commit()
    return jsonify({"veterinarian": _serialize_vet(vet)}), 200


@veterinarians_bp.route("/me/status", methods=["PATCH"])
@require_role("vet", "veterinarian", "admin")
def update_my_online_status():
    user_id = request.current_user["id"]
    data = request.get_json(silent=True) or {}

    if "is_online" not in data or not isinstance(data["is_online"], bool):
        return jsonify({"error": "is_online must be a boolean"}), 400

    if db is None or Veterinarian is None:
        return jsonify({"error": "Database model not configured"}), 500

    vet = Veterinarian.query.filter_by(user_id=user_id).first()
    if not vet:
        clinic_name = (data.get("clinic_name") or "").strip() or "Veterinary Clinic"
        vet = Veterinarian(
            user_id=user_id,
            clinic_name=clinic_name,
            is_online=data["is_online"],
        )
        db.session.add(vet)
    else:
        vet.is_online = data["is_online"]

    now_utc = datetime.now(timezone.utc)
    if hasattr(vet, "last_seen_at"):
        vet.last_seen_at = now_utc

    db.session.commit()
    return jsonify({"veterinarian": _serialize_vet(vet)}), 200


@veterinarians_bp.route("/me/media", methods=["POST"])
@require_role("vet", "veterinarian", "admin")
def upload_my_veterinarian_media():
    user_id = request.current_user["id"]
    if db is None or Veterinarian is None:
        return jsonify({"error": "Database model not configured"}), 500

    vet = Veterinarian.query.filter_by(user_id=user_id).first()
    if not vet:
        vet = Veterinarian(user_id=user_id, clinic_name="Veterinary Clinic", is_online=False)
        db.session.add(vet)

    avatar_url = None
    clinic_photo_url = None

    generic_file = request.files.get("file")
    folder_hint = (request.form.get("folder") or "").strip().lower()

    if generic_file is not None:
        if "clinic" in folder_hint:
            clinic_photo_url = _upload_to_supabase_storage(generic_file, f"vets/{user_id}/clinic")
            if not clinic_photo_url:
                return jsonify({"error": "Invalid or failed clinic photo upload (max 5MB, jpg/png/webp)"}), 400
            if hasattr(vet, "clinic_photo_url"):
                vet.clinic_photo_url = clinic_photo_url
        else:
            avatar_url = _upload_to_supabase_storage(generic_file, f"vets/{user_id}/avatar")
            if not avatar_url:
                return jsonify({"error": "Invalid or failed avatar upload (max 5MB, jpg/png/webp)"}), 400
            if hasattr(vet, "avatar_url"):
                vet.avatar_url = avatar_url

    if "avatar" in request.files:
        avatar_url = _upload_to_supabase_storage(request.files["avatar"], f"vets/{user_id}/avatar")
        if not avatar_url:
            return jsonify({"error": "Invalid or failed avatar upload (max 5MB, jpg/png/webp)"}), 400
        if hasattr(vet, "avatar_url"):
            vet.avatar_url = avatar_url

    if "clinic_photo" in request.files:
        clinic_photo_url = _upload_to_supabase_storage(
            request.files["clinic_photo"], f"vets/{user_id}/clinic"
        )
        if not clinic_photo_url:
            return jsonify({"error": "Invalid or failed clinic photo upload (max 5MB, jpg/png/webp)"}), 400
        if hasattr(vet, "clinic_photo_url"):
            vet.clinic_photo_url = clinic_photo_url

    if not avatar_url and not clinic_photo_url:
        return jsonify({"error": "No image file provided (file, avatar, or clinic_photo)"}), 400

    db.session.commit()
    serialized = _serialize_vet(vet)
    if avatar_url:
        serialized["avatar_url"] = avatar_url
    if clinic_photo_url:
        serialized["clinic_photo_url"] = clinic_photo_url

    return jsonify({"veterinarian": serialized, "url": avatar_url or clinic_photo_url}), 200
