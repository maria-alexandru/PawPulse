import os
from dotenv import load_dotenv
from flask import Flask, jsonify
from flask_cors import CORS
from sqlalchemy import text
from models import db
from routes.health import health_bp
from routes.media import media_bp
from routes.map_entries import map_entries_bp
from routes.reviews import reviews_bp
from routes.places_filter import places_bp
from routes.me import me_bp
from routes.veterinarians import veterinarians_bp
<<<<<<< Updated upstream

=======
from routes.tickets import tickets_bp
from routes.ai_triage import ai_triage_bp
>>>>>>> Stashed changes

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("Could not find DATABASE_URL in .env file from folder backend")

for prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(prefix):
        DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len(prefix):]
        break

app = Flask(__name__)
CORS(
    app,
    resources={
        r"/api/*": {
            "origins": "http://localhost:4200",
            "allow_headers": ["Content-Type", "Authorization", "X-User-Id"],
        }
    },
)

app.config["SQLALCHEMY_DATABASE_URI"] = DATABASE_URL
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {"pool_pre_ping": True}

db.init_app(app)

app.register_blueprint(health_bp)
app.register_blueprint(media_bp)
app.register_blueprint(map_entries_bp)
app.register_blueprint(reviews_bp)
app.register_blueprint(places_bp)
app.register_blueprint(me_bp)
app.register_blueprint(veterinarians_bp)
<<<<<<< Updated upstream
=======
app.register_blueprint(tickets_bp)
app.register_blueprint(ai_triage_bp)
>>>>>>> Stashed changes

@app.route("/api/health", methods=["GET"])
def health_check():
    return jsonify({"status": "ok", "message": "PawPulse API ruleaza!"})


@app.route("/api/db-check", methods=["GET"])
def db_check():
    row = db.session.execute(
        text("SELECT current_database() AS db, version() AS version")
    ).mappings().one()
    return jsonify({"status": True, "data": dict(row)})


if __name__ == "__main__":
    with app.app_context():
        db.create_all()
        print("Connected successfully to Supabase")
    app.run(debug=True, port=5000)