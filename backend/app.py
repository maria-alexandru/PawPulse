from flask import Flask, jsonify
from flask_cors import CORS

app = Flask(__name__)
# Allow requests from Angular (port 4200)
CORS(app, resources={r"/api/*": {"origins": "http://localhost:4200"}})

@app.route("/api/health", methods=["GET"])
def health_check():
    return jsonify({"status": "ok", "message": "PawPulse API ruleaza!"})

if __name__ == "__main__":
    app.run(debug=True, port=5000)
