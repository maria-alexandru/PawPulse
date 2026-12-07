import os
from dotenv import load_dotenv
from flask import Flask, jsonify
from flask_cors import CORS
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import text
from models import db, User, Veterinarian, Pet, Consultation, ConsultationMessage, Review, MapEntry

load_dotenv()

# PostgreSQL (Supabase) configuration
DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("Could not find DATABASE_URL in .env file from folder backend")

for prefix in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(prefix):
        DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len(prefix):]
        break

app = Flask(__name__)
# Allow requests from Angular (port 4200)
CORS(app, resources={r"/api/*": {"origins": "http://localhost:4200"}})

app.config["SQLALCHEMY_DATABASE_URI"] = DATABASE_URL
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {"pool_pre_ping": True}

db.init_app(app)

@app.route("/api/health", methods=["GET"])
def health_check():
    return jsonify({"status": "ok", "message": "PawPulse API ruleaza!"})

@app.route("/db-check", methods=["GET"])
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
