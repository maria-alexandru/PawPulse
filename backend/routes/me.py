from flask import Blueprint, jsonify, g
from auth import require_auth

me_bp = Blueprint("me", __name__)

@me_bp.get("/api/me")
@require_auth(require_approved=False)
def get_me():
    u = g.current_user
    return jsonify({
        "id": str(u.id),
        "email": u.email,
        "role": u.role,
        "is_approved": u.is_approved,
    })