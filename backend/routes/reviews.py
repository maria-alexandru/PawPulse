# reviews_routes.py
import uuid
from flask import Blueprint, jsonify, request
from sqlalchemy import func
from models import Review, User, db

reviews_bp = Blueprint("reviews", __name__, url_prefix="/api/reviews")

ALLOWED_KINDS = {"vet", "petFriendly"}


@reviews_bp.get("/filter")
def filter_reviews():
    kind = (request.args.get("kind") or "").strip()
    if kind not in ALLOWED_KINDS:
        return jsonify({"error": "Invalid kind"}), 400

    try:
        min_rating = float(request.args.get("min_rating", "0"))
        min_reviews = int(request.args.get("min_reviews", "0"))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid numeric filter"}), 400

    min_rating = max(0.0, min(5.0, min_rating))
    min_reviews = max(0, min_reviews)

    avg_expr = func.avg(Review.rating)
    count_expr = func.count(Review.id)

    query = (
        db.session.query(
            Review.location_ref,
            avg_expr.label("average_rating"),
            count_expr.label("count"),
        )
        .filter(Review.location_ref.like(f"{kind}:%"))
        .group_by(Review.location_ref)
    )

    having_clauses = []
    if min_rating > 0:
        having_clauses.append(avg_expr >= min_rating)
    if min_reviews > 0:
        having_clauses.append(count_expr >= min_reviews)

    if having_clauses:
        query = query.having(*having_clauses)

    rows = query.all()

    items = []
    for location_ref, average_rating, count in rows:
        parts = location_ref.split(":", 1)
        if len(parts) != 2 or not parts[1].isdigit():
            continue
        items.append(
            {
                "location_ref": location_ref,
                "oid": int(parts[1]),
                "average_rating": round(float(average_rating), 2),
                "count": int(count),
            }
        )

    return jsonify({"items": items})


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