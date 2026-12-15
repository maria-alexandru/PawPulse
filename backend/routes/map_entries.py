from datetime import datetime
from flask import Blueprint, jsonify, request
from models import db, MapEntry

map_entries_bp = Blueprint("map_entries", __name__, url_prefix="/api/map-entries")


def _parse_iso_datetime(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return "INVALID"


def _serialize_map_entry(entry: MapEntry) -> dict:
    return {
        "id": str(entry.id),
        "creator_id": str(entry.creator_id),
        "entry_type": entry.entry_type,
        "title": entry.title,
        "description": entry.description,
        "status": entry.status,
        "event_date": entry.event_date.isoformat() if entry.event_date else None,
        "latitude": entry.latitude,
        "longitude": entry.longitude,
        "image_url": entry.image_url,
        "created_at": entry.created_at.isoformat() if entry.created_at else None,
    }


@map_entries_bp.route("", methods=["GET"])
def get_map_entries():
    query = MapEntry.query

    entry_type = (request.args.get("entry_type") or "").strip()
    status = (request.args.get("status") or "").strip()

    if entry_type:
        query = query.filter(MapEntry.entry_type == entry_type)
    if status:
        query = query.filter(MapEntry.status == status)

    entries = query.order_by(MapEntry.created_at.desc()).all()
    return jsonify([_serialize_map_entry(e) for e in entries]), 200


@map_entries_bp.route("", methods=["POST"])
def create_map_entry():
    data = request.get_json(silent=True) or {}

    required_fields = ("creator_id", "entry_type", "title", "latitude", "longitude")
    missing = [field for field in required_fields if data.get(field) in (None, "")]
    if missing:
        return jsonify({"error": f"Missing required fields: {', '.join(missing)}"}), 400

    try:
        lat = float(data["latitude"])
        lng = float(data["longitude"])
    except (ValueError, TypeError):
        return jsonify({"error": "Invalid latitude or longitude"}), 400

    event_date = _parse_iso_datetime(data.get("event_date"))
    if event_date == "INVALID":
        return jsonify({"error": "Invalid event_date format (use ISO 8601)"}), 400

    entry = MapEntry(
        creator_id=data["creator_id"],
        entry_type=str(data["entry_type"]).strip(),
        title=str(data["title"]).strip(),
        description=data.get("description"),
        status=data.get("status", "active"),
        event_date=event_date,
        latitude=lat,
        longitude=lng,
        image_url=data.get("image_url"),
    )

    db.session.add(entry)
    db.session.commit()

    return jsonify(_serialize_map_entry(entry)), 201


@map_entries_bp.route("/<entry_id>", methods=["PATCH"])
def update_map_entry(entry_id):
    entry = db.session.get(MapEntry, entry_id)
    if not entry:
        return jsonify({"error": "Map entry not found"}), 404

    data = request.get_json(silent=True) or {}

    for field in ("entry_type", "title", "description", "status", "image_url"):
        if field in data:
            setattr(entry, field, data[field])

    if "latitude" in data and data["latitude"] is not None:
        try:
            entry.latitude = float(data["latitude"])
        except (ValueError, TypeError):
            return jsonify({"error": "Invalid latitude"}), 400

    if "longitude" in data and data["longitude"] is not None:
        try:
            entry.longitude = float(data["longitude"])
        except (ValueError, TypeError):
            return jsonify({"error": "Invalid longitude"}), 400

    if "event_date" in data:
        parsed_date = _parse_iso_datetime(data["event_date"])
        if parsed_date == "INVALID":
            return jsonify({"error": "Invalid event_date format"}), 400
        entry.event_date = parsed_date

    db.session.commit()
    return jsonify(_serialize_map_entry(entry)), 200