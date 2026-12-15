# PawPulse Backend (Flask REST API)

Backend REST API built with **Python**, **Flask**, **SQLAlchemy**, and **PostgreSQL (Supabase)** for the PawPulse platform. It handles database persistence, health checks, and media upload/retrieval via **Supabase Storage**.

## Project Structure

```text
backend/
├── routes/
│   ├── __init__.py
│   ├── health.py         # Health and database connectivity checks (/api/health, /api/db-check)
│   ├── media.py          # Photo upload and URL retrieval via Supabase Storage (/api/media/*)
│   └── map_entries.py    # CRUD operations for map entries such as alerts and events (/api/map-entries)
├── venv/                 # Python virtual environment
├── .env                  # Environment variables (not committed to Git)
├── .env.example          # Example environment configuration
├── app.py                # Application setup, CORS, SQLAlchemy init, blueprint registration
├── models.py             # SQLAlchemy ORM models
├── requirements.txt      # Python dependencies
└── README.md