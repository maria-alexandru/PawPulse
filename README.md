# PawPulse

Full-stack web application built with **Angular 22** (Frontend) and **Python Flask** (Backend).

## Project Structure

```text
PawPulse/
├── backend/            # Python Flask REST API
│   ├── routes/         # Route blueprints (health, media, map entries)
│   ├── venv/           # Python virtual environment
│   ├── .env            # Local environment variables (gitignored)
│   ├── app.py          # Server entry point and blueprint registration
│   ├── models.py       # SQLAlchemy database models
│   ├── requirements.txt
│   └── README.md
├── frontend/           # Angular 22
│   ├── src/
│   ├── angular.json
│   ├── package.json
│   └── README.md
├── .gitignore
└── README.md
```

## Prerequisites

- **Python:** 3.10+
- **Node.js:** v22.22.3+, v24.15.0+, or v26.0.0+
- **npm:** v10+

## Running the Project

Open two separate terminals in the root `PawPulse/` directory to run both services simultaneously.

### 1. Backend (Flask)

1. Navigate to the `backend` directory:
   ```bash
   cd backend
   ```

2. Create a Python virtual environment (first-time setup only):
   ```bash
   python3 -m venv venv
   ```

3. Activate the virtual environment:
   - **Linux / macOS:**
     ```bash
     source venv/bin/activate
     ```
   - **Windows (PowerShell):**
     ```powershell
     .\venv\Scripts\Activate.ps1
     ```

4. Install the required Python dependencies (first-time setup or after updates):
   ```bash
   pip install -r requirements.txt
   ```

5. Start the Flask development server:
   ```bash
   python app.py
   ```

The backend API will be available at `http://127.0.0.1:5000`.

### 2. Frontend (Angular)

1. Ensure a compatible Node.js version is active (if using `nvm`):
   ```bash
   nvm use 26
   ```

2. Navigate to the `frontend` directory:
   ```bash
   cd frontend
   ```

3. Install the npm dependencies (first-time setup):
   ```bash
   npm install
   ```

4. Start the Angular development server:
   ```bash
   npm start
   ```

The frontend application will be available at `http://localhost:4200`.