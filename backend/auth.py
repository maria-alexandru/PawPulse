import os
import uuid
from functools import wraps
from flask import request, jsonify, g
import jwt
from jwt import PyJWKClient
from models import User

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")
SUPABASE_JWT_AUD = os.getenv("SUPABASE_JWT_AUD", "authenticated")

_jwks_client = (
    PyJWKClient(f"{SUPABASE_URL}/auth/v1/.well-known/jwks.json")
    if SUPABASE_URL
    else None
)


def _decode_token(token: str) -> dict:
    header = jwt.get_unverified_header(token)
    alg = header.get("alg", "")

    if alg.startswith("HS"):
        if not SUPABASE_JWT_SECRET:
            raise jwt.InvalidTokenError("Missing SUPABASE_JWT_SECRET")
        return jwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=["HS256"],
            audience=SUPABASE_JWT_AUD,
        )

    if not _jwks_client:
        raise jwt.InvalidTokenError("Missing SUPABASE_URL for JWKS validation")

    signing_key = _jwks_client.get_signing_key_from_jwt(token)
    return jwt.decode(
        token,
        signing_key.key,
        algorithms=[alg],
        audience=SUPABASE_JWT_AUD,
    )


def require_auth(allowed_roles=None, require_approved=True):
    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            auth_header = request.headers.get("Authorization", "")
            if not auth_header.startswith("Bearer "):
                return jsonify({"error": "Missing or invalid Authorization header"}), 401

            token = auth_header.split(" ", 1)[1].strip()
            try:
                payload = _decode_token(token)
            except jwt.ExpiredSignatureError:
                return jsonify({"error": "Token expired"}), 401
            except jwt.InvalidTokenError as exc:
                return jsonify({"error": f"Invalid token: {exc}"}), 401

            sub = payload.get("sub")
            try:
                user_uuid = uuid.UUID(str(sub))
            except (ValueError, TypeError):
                return jsonify({"error": "Invalid subject claim in token"}), 401

            user = User.query.get(user_uuid)
            if not user:
                return jsonify({"error": "User not found in database"}), 401

            if require_approved and not user.is_approved:
                return jsonify({"error": "Account pending approval"}), 403

            if allowed_roles and user.role not in allowed_roles:
                return jsonify({"error": "Forbidden: insufficient role"}), 403

            g.current_user = user
            g.jwt_payload = payload
            return fn(*args, **kwargs)

        return wrapper

    return decorator