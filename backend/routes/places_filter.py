from datetime import datetime
import re
import unicodedata
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from flask import Blueprint, jsonify, request
from sqlalchemy import func
from models import Review, db

places_bp = Blueprint("places", __name__, url_prefix="/api/places")

ALLOWED_KINDS = {"vet", "petFriendly"}
DAY_NAMES = ("sun", "mon", "tue", "wed", "thu", "fri", "sat")
TIME_INTERVAL_RE = re.compile(r"(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})")
HOUR_QUERY_RE = re.compile(r"^\s*(\d{1,2})(?::(\d{2}))?\s*h?\s*$")


def _now_bucharest() -> datetime:
    try:
        return datetime.now(ZoneInfo("Europe/Bucharest"))
    except ZoneInfoNotFoundError:
        return datetime.now()


def _normalize_text(value: str) -> str:
    text = unicodedata.normalize("NFD", value.lower())
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = re.sub(r"[–—−]", "-", text)
    text = re.sub(r"[^a-z0-9:/\-\s]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _expand_synonyms(normalized: str) -> str:
    text = normalized
    text = re.sub(
        r"\b(non\s*stop|nonstop|24\s*h|24/7|00:00\s*-\s*24:00|permanently\s*open)\b",
        " 24_7 ",
        text,
    )
    text = re.sub(
        r"\b(l\s*-\s*v|luni\s*-\s*vineri|mon\s*-\s*fri|mo\s*-\s*fr|weekdays)\b",
        " mon tue wed thu fri ",
        text,
    )
    text = re.sub(
        r"\b(s\s*-\s*d|weekend|weekends|mo\s*-\s*su|daily|zilnic)\b",
        " mon tue wed thu fri sat sun ",
        text,
    )
    text = re.sub(r"\b(luni|lu|mon|monday)\b", " mon ", text)
    text = re.sub(r"\b(marti|ma|tue|tuesday)\b", " tue ", text)
    text = re.sub(r"\b(miercuri|mi|wed|wednesday)\b", " wed ", text)
    text = re.sub(r"\b(joi|jo|thu|thursday)\b", " thu ", text)
    text = re.sub(r"\b(vineri|vi|fri|friday)\b", " fri ", text)
    text = re.sub(r"\b(sambata|sa|sat|saturday)\b", " sat ", text)
    text = re.sub(r"\b(duminica|du|sun|sunday)\b", " sun ", text)
    return re.sub(r"\s+", " ", text).strip()


def _parse_query_minutes(raw_text: str) -> int | None:
    match = HOUR_QUERY_RE.match(raw_text.lower())
    if not match:
        return None
    hour = int(match.group(1))
    minute = int(match.group(2) or 0)
    if 0 <= hour <= 23 and 0 <= minute <= 59:
        return hour * 60 + minute
    return None


def _matches_time_intervals(opening_hours: str, day: int, minutes: int) -> bool:
    matches = list(TIME_INTERVAL_RE.finditer(opening_hours))
    if not matches:
        return False

    norm_hours = _expand_synonyms(_normalize_text(opening_hours))
    day_token = DAY_NAMES[day] if 0 <= day < len(DAY_NAMES) else ""
    has_explicit_day = any(d in norm_hours for d in DAY_NAMES)

    if has_explicit_day and day_token not in norm_hours:
        return False

    for m in matches:
        start = int(m.group(1)) * 60 + int(m.group(2))
        end = int(m.group(3)) * 60 + int(m.group(4))
        if end == 0 or end < start:
            end += 24 * 60
        if start <= minutes <= end:
            return True

    return False


def _matches_opening_hours(
    opening_hours: str | None,
    raw_text: str,
    open_now: bool,
    day: int | None,
    at_time_minutes: int | None,
) -> bool:
    raw = raw_text.strip()
    query_minutes = _parse_query_minutes(raw) if raw else None
    effective_minutes = at_time_minutes if at_time_minutes is not None else query_minutes

    has_schedule = (
        open_now
        or day is not None
        or effective_minutes is not None
    )

    if not raw and not has_schedule:
        return True
    if not opening_hours or not opening_hours.strip():
        return False

    norm_hours = _expand_synonyms(_normalize_text(opening_hours))
    is_24_7 = "24_7" in norm_hours

    if has_schedule:
        now = _now_bucharest()
        default_day = (now.weekday() + 1) % 7  # Sun=0..Sat=6
        target_day = day if day is not None else default_day
        target_minutes = (
            effective_minutes
            if effective_minutes is not None
            else (now.hour * 60 + now.minute)
        )

        day_token = DAY_NAMES[target_day] if 0 <= target_day < len(DAY_NAMES) else ""
        has_explicit_day = any(d in norm_hours for d in DAY_NAMES)
        has_intervals = bool(TIME_INTERVAL_RE.search(opening_hours))

        if open_now or effective_minutes is not None:
            in_interval = _matches_time_intervals(opening_hours, target_day, target_minutes)
            if not is_24_7 and not in_interval:
                return False
        elif day is not None:
            # Day-only filter: allow 24/7, matching explicit day, or unscheduled interval entries
            if not is_24_7 and has_explicit_day and day_token not in norm_hours:
                return False
            if not is_24_7 and not has_explicit_day and not has_intervals:
                return False

    # Pure time queries (e.g. "12", "12:30") are already validated against intervals
    if not raw or query_minutes is not None:
        return True

    tokens = [t for t in _expand_synonyms(_normalize_text(raw)).split() if len(t) >= 2]
    if not tokens:
        return True

    return all(token in norm_hours for token in tokens)


def _parse_optional_int(value: object, min_val: int, max_val: int) -> int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    parsed = int(value)
    return parsed if min_val <= parsed <= max_val else None


@places_bp.post("/filter")
def filter_places():
    payload = request.get_json(silent=True) or {}

    kind = str(payload.get("kind") or "").strip()
    if kind not in ALLOWED_KINDS:
        return jsonify({"error": "Invalid kind"}), 400

    places = payload.get("places")
    if not isinstance(places, list):
        return jsonify({"error": "places must be a list"}), 400

    try:
        min_rating = float(payload.get("min_rating", 0))
        min_reviews = int(payload.get("min_reviews", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Invalid numeric filter"}), 400

    min_rating = max(0.0, min(5.0, min_rating))
    min_reviews = max(0, min_reviews)

    raw_text = str(payload.get("raw_text") or "")
    open_now = bool(payload.get("open_now", False))

    day = _parse_optional_int(payload.get("day"), 0, 6)
    at_time_minutes = _parse_optional_int(payload.get("at_time_minutes"), 0, 1439)

    candidates: list[tuple[int, str]] = []
    refs: list[str] = []
    for item in places:
        if not isinstance(item, dict):
            continue
        oid_raw = item.get("oid")
        if isinstance(oid_raw, bool):
            continue
        try:
            oid = int(oid_raw)
        except (TypeError, ValueError):
            continue
        if oid <= 0:
            continue
        opening_hours = item.get("opening_hours")
        hours_str = opening_hours if isinstance(opening_hours, str) else ""
        candidates.append((oid, hours_str))
        refs.append(f"{kind}:{oid}")

    review_stats: dict[str, tuple[float, int]] = {}
    if refs and (min_rating > 0 or min_reviews > 0):
        rows = (
            db.session.query(
                Review.location_ref,
                func.avg(Review.rating),
                func.count(Review.id),
            )
            .filter(Review.location_ref.in_(refs))
            .group_by(Review.location_ref)
            .all()
        )
        for loc_ref, avg_val, cnt_val in rows:
            review_stats[loc_ref] = (float(avg_val or 0.0), int(cnt_val or 0))

    matched_oids: list[int] = []
    for oid, hours_str in candidates:
        if not _matches_opening_hours(hours_str, raw_text, open_now, day, at_time_minutes):
            continue

        if min_rating > 0 or min_reviews > 0:
            avg_val, cnt_val = review_stats.get(f"{kind}:{oid}", (0.0, 0))
            if min_rating > 0 and avg_val < min_rating:
                continue
            if min_reviews > 0 and cnt_val < min_reviews:
                continue

        matched_oids.append(oid)

    return jsonify({"oids": matched_oids})