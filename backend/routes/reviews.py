# reviews_routes.py
import uuid
from flask import Blueprint, jsonify, request
from sqlalchemy import func
from models import Review, User, db

reviews_bp = Blueprint("reviews", __name__, url_prefix="/api/reviews")


def _resolve_author_id() -> uuid.UUID | None:
    """Temporary (no auth): read X-User-Id or body author_id; otherwise fall back to the first user in DB."""
    raw = request.headers.get("X-User-Id") or (request.get_json(silent=True) or {}).get("author_id")
    if raw:
        try:
            return uuid.UUID(str(raw))
        except ValueError:
            return None
    first_user = db.session.query(User.id).first()
    return first_user[0] if first_user else None


@reviews_bp.get("")
def list_reviews():
    # Validate required location reference query parameter
    location_ref = (request.args.get("location_ref") or "").strip()
    if not location_ref:
        return jsonify({"error": "location_ref is required"}), 400

    # Fetch reviews ordered newest-first along with author email
    rows = (
        db.session.query(Review, User.email)
        .join(User, User.id == Review.author_id)
        .filter(Review.location_ref == location_ref)
        .order_by(Review.created_at.desc())
        .all()
    )

    # Compute total review count and average rating for the location
    stats = (
        db.session.query(
            func.count(Review.id),
            func.coalesce(func.avg(Review.rating), 0.0),
        )
        .filter(Review.location_ref == location_ref)
        .one()
    )

    # Serialize review entries
    items = [
        {
            "id": str(rev.id),
            "location_ref": rev.location_ref,
            "rating": rev.rating,
            "comment": rev.comment,
            "created_at": rev.created_at.isoformat(),
            "author": {
                "id": str(rev.author_id),
                "email": email,
            },
        }
        for rev, email in rows
    ]

    return jsonify({
        "location_ref": location_ref,
        "count": int(stats[0]),
        "average_rating": round(float(stats[1]), 2),
        "reviews": items,
    })


@reviews_bp.post("")
def create_review():
    # Parse and normalize incoming payload
    data = request.get_json(silent=True) or {}
    location_ref = (data.get("location_ref") or "").strip()
    comment = (data.get("comment") or "").strip() or None

    # Validate rating range (1 to 5)
    try:
        rating = int(data.get("rating"))
    except (TypeError, ValueError):
        return jsonify({"error": "rating must be an integer between 1 and 5"}), 400

    if not location_ref:
        return jsonify({"error": "location_ref is required"}), 400
    if rating < 1 or rating > 5:
        return jsonify({"error": "rating must be between 1 and 5"}), 400

    # Resolve and verify author existence
    author_id = _resolve_author_id()
    if not author_id or not db.session.get(User, author_id):
        return jsonify({"error": "valid author_id / user required"}), 400

    # Persist the new review
    review = Review(
        author_id=author_id,
        location_ref=location_ref,
        rating=rating,
        comment=comment,
    )
    db.session.add(review)
    db.session.commit()

    # Return created review with author details
    user = db.session.get(User, author_id)
    return jsonify({
        "id": str(review.id),
        "location_ref": review.location_ref,
        "rating": review.rating,
        "comment": review.comment,
        "created_at": review.created_at.isoformat(),
        "author": {
            "id": str(user.id),
            "email": user.email,
        },
    }), 201