import os
import uuid
import requests
from flask import Blueprint, jsonify, request

media_bp = Blueprint("media", __name__, url_prefix="/api/media")

MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024  # 2 MB
ALLOWED_EXTENSIONS = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".png": "image/png",
}


def _get_supabase_config():
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    bucket = os.getenv("SUPABASE_BUCKET", "pawpulse-media")
    return url, key, bucket


def _validate_and_get_extension(file_storage):
    filename = (file_storage.filename or "").lower().strip()
    ext = os.path.splitext(filename)[1]
    if ext not in ALLOWED_EXTENSIONS:
        return None, None

    content_type = (file_storage.mimetype or "").lower()
    expected_mime = ALLOWED_EXTENSIONS[ext]
    if content_type and content_type != expected_mime:
        return None, None

    file_storage.stream.seek(0, os.SEEK_END)
    size = file_storage.stream.tell()
    file_storage.stream.seek(0)

    if size == 0:
        return None, None
    if size > MAX_FILE_SIZE_BYTES:
        return "TOO_LARGE", None

    if ext in (".jpg", ".jpeg"):
        normalized_ext = ".jpg"
    elif ext == ".webp":
        normalized_ext = ".webp"
    else:
        normalized_ext = ".png"

    return normalized_ext, expected_mime


def _build_public_url(supabase_url: str, bucket: str, object_path: str) -> str:
    return f"{supabase_url}/storage/v1/object/public/{bucket}/{object_path}"


@media_bp.route("/upload", methods=["POST"])
def upload_photo():
    supabase_url, service_role_key, bucket = _get_supabase_config()
    if not supabase_url or not service_role_key:
        return jsonify({"error": "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables"}), 500

    if "file" not in request.files:
        return jsonify({"error": "Missing 'file' field in request"}), 400

    file = request.files["file"]
    folder = (request.form.get("folder") or "general").strip("/").replace("..", "")

    ext, mime_type = _validate_and_get_extension(file)
    if ext == "TOO_LARGE":
        return jsonify({"error": "File exceeds the 2 MB maximum size limit"}), 400
    if not ext:
        return jsonify({"error": "Only .jpg, .webp, and .png files are allowed"}), 400

    object_path = f"{folder}/{uuid.uuid4().hex}{ext}"
    file_bytes = file.read()

    upload_url = f"{supabase_url}/storage/v1/object/{bucket}/{object_path}"
    headers = {
        "Authorization": f"Bearer {service_role_key}",
        "apikey": service_role_key,
        "Content-Type": mime_type,
        "x-upsert": "true",
    }

    resp = requests.post(upload_url, headers=headers, data=file_bytes, timeout=20)
    if resp.status_code not in (200, 201):
        return jsonify({
            "error": "Failed to upload file to Supabase Storage",
            "details": resp.text,
        }), 502

    public_url = _build_public_url(supabase_url, bucket, object_path)
    return jsonify({
        "status": "ok",
        "path": object_path,
        "url": public_url,
    }), 201


@media_bp.route("/photo", methods=["GET"])
def get_photo_url():
    supabase_url, _, bucket = _get_supabase_config()

    path = (request.args.get("path") or "").strip().lstrip("/")
    existing_url = (request.args.get("url") or "").strip()

    if existing_url:
        return jsonify({"status": "ok", "url": existing_url}), 200

    if not path:
        return jsonify({"error": "Provide either 'path' or 'url' query parameter"}), 400

    if ".." in path:
        return jsonify({"error": "Invalid file path"}), 400

    if not supabase_url:
        return jsonify({"error": "Missing SUPABASE_URL environment variable"}), 500

    return jsonify({
        "status": "ok",
        "path": path,
        "url": _build_public_url(supabase_url, bucket, path),
    }), 200