from flask import Blueprint, jsonify
from sqlalchemy import text
from models import db

health_bp = Blueprint("health", __name__, url_prefix="/api")


@health_bp.route("/health", methods=["GET"])
def health_check():
    return jsonify({"status": "ok", "message": "PawPulse API ruleaza!"})


@health_bp.route("/db-check", methods=["GET"])
def db_check():
    row = db.session.execute(
        text("SELECT current_database() AS db, version() AS version")
    ).mappings().one()
    return jsonify({"status": True, "data": dict(row)})