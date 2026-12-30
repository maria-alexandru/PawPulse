import json
import os
import uuid
from datetime import datetime, timezone
from flask import Blueprint, jsonify, request
import requests
from sqlalchemy import text as sql_text

ai_triage_bp = Blueprint("ai_triage", __name__, url_prefix="/api/ai")

try:
    from routes.veterinarians import require_auth
except Exception:
    require_auth = None

try:
    from models import db, Consultation
except Exception:
    db = None
    Consultation = None

try:
    from routes.tickets import record_ticket_message
except Exception:
    record_ticket_message = None

AI_DISCLAIMER_EN = (
    "I am an AI assistant, not a licensed veterinarian. "
    "I cannot diagnose conditions or provide medical treatments/dosages. "
    "For serious or worsening symptoms, please consult a veterinarian immediately."
)

AI_DISCLAIMER_RO = (
    "Sunt un asistent AI, nu medic veterinar autorizat. "
    "Nu pot pune diagnostice si nu ofer tratamente sau doze. "
    "Pentru simptome serioase sau care se agraveaza, discuta imediat cu un medic veterinar."
)

CRITICAL_KEYWORDS = (
    "bleeding", "hemorrhage", "seizure", "convulsion", "unconscious", "collapse",
    "choking", "not breathing", "cyanosis", "blue tongue", "hit by car", "poison",
    "sange", "hemoragie", "convulsii", "lesin", "inconstient",
    "nu respira", "sufocare", "accident", "otravire", "otrava", "torsiune"
)

HIGH_KEYWORDS = (
    "vomiting", "vomit", "vomita", "vomiting blood", "diarrhea blood",
    "severe pain", "difficulty breathing", "voma cu sange", "diaree cu sange",
    "durere severa", "respira greu", "dispnee"
)


def _auth(fn):
    if require_auth is not None:
        return require_auth(fn)
    return fn


def _build_friendly_summary(severity: str, pet_name: str) -> tuple[str, str]:
    pet_ro = pet_name.strip() or "animalul tau"
    pet_en = pet_name.strip() or "your pet"

    if severity == "critical":
        ro = (
            f"Imi pare rau sa aud asta - simptomele descrise pentru {pet_ro} pot fi o urgenta veterinara. "
            f"Nu pot pune un diagnostic si nu iti pot recomanda medicamente sau doze acasa. "
            f"Te rog sa contactezi imediat un medic veterinar sau o clinica de urgenta si sa tii animalul cat mai linistit."
        )
        en = (
            f"I'm really sorry to hear that - the symptoms described for {pet_en} may be a veterinary emergency. "
            f"I cannot diagnose or recommend home medications or dosages. "
            f"Please contact a veterinarian or emergency clinic right away and keep your pet calm."
        )
        return ro, en

    if severity == "high":
        ro = (
            f"Inteleg ingrijorarea ta pentru {pet_ro}. Simptomele mentionate merita atentie veterinara in scurt timp, "
            f"mai ales daca se repeta sau sunt insotite de apatie. Nu administra medicamente fara avizul medicului, "
            f"noteaza de cand au inceput si trimite un tichet catre echipa medicala."
        )
        en = (
            f"I understand your worry about {pet_en}. These symptoms deserve prompt veterinary attention, "
            f"especially if they repeat or come with lethargy. Avoid unprescribed medication, "
            f"note when they started, and send a ticket to a vet."
        )
        return ro, en

    ro = (
        f"E firesc sa te ingrijoreze cand {pet_ro} se comporta diferit. Din ce ai descris nu pare neaparat o urgenta critica, "
        f"dar observa cu calm hidratarea, apetitul, respiratia si eventualele varsaturi. "
        f"Daca situatia se agraveaza sau ai dubii, cel mai bine este sa discuti direct cu un medic veterinar."
    )
    en = (
        f"It's understandable to worry when {pet_en} acts differently. Based on what you shared, it may not be immediately critical, "
        f"but calmly monitor hydration, appetite, breathing, and any repeat vomiting. "
        f"If anything worsens or you're unsure, please speak directly with a veterinarian."
    )
    return ro, en


def _fallback_triage(payload: dict) -> dict:
    text = " ".join([
        str(payload.get("symptoms") or ""),
        str(payload.get("owner_description") or ""),
    ]).lower()

    if any(k in text for k in CRITICAL_KEYWORDS):
        severity = "critical"
        should_escalate = True
    elif any(k in text for k in HIGH_KEYWORDS):
        severity = "high"
        should_escalate = True
    elif any(w in text for w in ("sneeze", "stranut", "mild", "usor", "racita", "cold")):
        severity = "low"
        should_escalate = False
    else:
        severity = "medium"
        should_escalate = False

    summary_ro, summary_en = _build_friendly_summary(severity, str(payload.get("pet_name") or ""))

    steps = (
        [
            "Pregateste transportul si mergi la cea mai apropiata clinica veterinara.",
            "Nu oferi medicamente umane sau tratamente fara acordul medicului.",
            "Noteaza ora simptomelor si pregateste eventuale poze sau filmari pentru medic.",
        ]
        if severity in ("critical", "high")
        else [
            "Asigura apa proaspata si un loc linistit, ferit de curent.",
            "Monitorizeaza apetitul, energia si frecventa simptomelor.",
            "Deschide un tichet daca apar varsaturi repetate, slabiciune sau sangerari.",
        ]
    )

    return {
        "severity": severity,
        "should_escalate": should_escalate,
        "owner_exaggeration_detected": False,
        "summary_ro": summary_ro,
        "summary_en": summary_en,
        "safe_next_steps": steps,
        "provider": "fallback_rules",
    }


def _call_groq_triage(payload: dict) -> dict | None:
    api_key = (os.getenv("GROQ_API_KEY") or "").strip()
    if not api_key:
        return None

    model = (os.getenv("GROQ_MODEL") or "openai/gpt-oss-20b").strip()
    url = "https://api.groq.com/openai/v1/chat/completions"

    system_prompt = (
        "You are PawPulse AI Triage for pets. Be warm, calm, and helpful. "
        "Never scold or tell the owner they are exaggerating; quietly calibrate urgency based on symptoms. "
        "Never diagnose, prescribe, or give dosages for serious cases; always recommend a vet. "
        "Write clear, empathetic, practical summaries (3-4 sentences) in both Romanian and English. "
        "Return ONLY valid JSON with keys: "
        "severity ('low'|'medium'|'high'|'critical'), should_escalate (boolean), "
        "owner_exaggeration_detected (false), summary_ro (string), summary_en (string), "
        "safe_next_steps (array of 3 short strings)."
    )

    user_prompt = json.dumps({
        "pet_name": payload.get("pet_name", ""),
        "pet_species": payload.get("pet_species", ""),
        "pet_age": payload.get("pet_age", ""),
        "symptoms": payload.get("symptoms", ""),
        "owner_description": payload.get("owner_description", ""),
    })

    try:
        resp = requests.post(
            url,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": model,
                "temperature": 0.3,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
            timeout=20,
        )
        resp.raise_for_status()
        data = resp.json()
        content = data["choices"][0]["message"]["content"]
        parsed = json.loads(content)

        sev = str(parsed.get("severity") or "medium").lower()
        if sev not in ("low", "medium", "high", "critical"):
            sev = "medium"

        return {
            "severity": sev,
            "should_escalate": bool(parsed.get("should_escalate", sev in ("high", "critical"))),
            "owner_exaggeration_detected": False,
            "summary_ro": str(parsed.get("summary_ro") or ""),
            "summary_en": str(parsed.get("summary_en") or ""),
            "safe_next_steps": list(parsed.get("safe_next_steps") or []),
            "provider": f"groq:{model}",
        }
    except Exception as exc:
        print(f"[ai_triage] Groq fallback: {exc}")
        return None


def _resolve_pet_id(user_id: str, payload: dict) -> str | None:
    raw_pet_id = (payload.get("pet_id") or "").strip()
    if raw_pet_id:
        return raw_pet_id

    if db is None:
        return None

    if user_id and user_id != "anonymous":
        try:
            row = db.session.execute(
                sql_text("SELECT id FROM pets WHERE owner_id = :uid LIMIT 1"),
                {"uid": user_id},
            ).fetchone()
            if row and row[0]:
                return str(row[0])
        except Exception as exc:
            db.session.rollback()
            print(f"[ai_triage] pets lookup by owner_id failed: {exc}")

    try:
        row = db.session.execute(sql_text("SELECT id FROM pets LIMIT 1")).fetchone()
        if row and row[0]:
            return str(row[0])
    except Exception as exc:
        db.session.rollback()
        print(f"[ai_triage] pets fallback lookup failed: {exc}")

    print("[ai_triage] No rows found in table 'pets'!")
    return None


def _maybe_create_ticket(user_id: str, payload: dict, triage: dict) -> str | None:
    if db is None or Consultation is None:
        print("[ai_triage] db or Consultation model not imported")
        return None
    try:
        raw_text = (
            payload.get("symptoms")
            or payload.get("owner_description")
            or "AI Triage Escalation"
        ).strip()
        text = raw_text[:120]

        kwargs = {}
        if hasattr(Consultation, "id"):
            kwargs["id"] = str(uuid.uuid4())
        if hasattr(Consultation, "status"):
            kwargs["status"] = "open"
        if hasattr(Consultation, "created_at"):
            kwargs["created_at"] = datetime.now(timezone.utc)
        if hasattr(Consultation, "owner_id"):
            kwargs["owner_id"] = user_id

        if hasattr(Consultation, "pet_id"):
            pet_id = _resolve_pet_id(user_id, payload)
            if pet_id:
                kwargs["pet_id"] = pet_id

        if hasattr(Consultation, "priority"):
            kwargs["priority"] = triage["severity"]
        elif hasattr(Consultation, "severity"):
            kwargs["severity"] = triage["severity"]

        for field in ("title", "subject", "summary", "description"):
            if hasattr(Consultation, field):
                kwargs[field] = text
                break

        if hasattr(Consultation, "pet_name"):
            kwargs["pet_name"] = (payload.get("pet_name") or "").strip()
        if hasattr(Consultation, "pet_species"):
            kwargs["pet_species"] = (payload.get("pet_species") or "").strip()

        ticket = Consultation(**kwargs)
        db.session.add(ticket)
        db.session.commit()
        ticket_id = str(ticket.id)

        if record_ticket_message is not None:
            pet_label = " / ".join(
                p for p in [(payload.get("pet_name") or "").strip(), (payload.get("pet_species") or "").strip()] if p
            )
            prefix = f"[{pet_label}] " if pet_label else ""
            record_ticket_message(ticket_id, "user", f"{prefix}{raw_text}")

            ai_text = triage.get("summary_ro") or triage.get("summary_en") or ""
            steps = triage.get("safe_next_steps") or []
            if steps:
                ai_text = "\n".join([ai_text, *[f"- {s}" for s in steps]]).strip()
            if ai_text:
                record_ticket_message(
                    ticket_id,
                    "ai",
                    ai_text,
                    meta={"severity": triage["severity"]},
                )

        return ticket_id
    except Exception as exc:
        db.session.rollback()
        print(f"[ai_triage] Failed to create ticket: {exc}")
        return None


@ai_triage_bp.route("/triage", methods=["POST"])
@_auth
def triage_symptoms():
    payload = request.get_json(silent=True) or {}
    symptoms = (payload.get("symptoms") or "").strip()
    description = (payload.get("owner_description") or "").strip()

    if not symptoms and not description:
        return jsonify({"error": "Provide symptoms or owner_description"}), 400

    triage = _call_groq_triage(payload) or _fallback_triage(payload)

    escalate_requested = bool(payload.get("create_ticket", False))
    ticket_id = None
    if triage["should_escalate"] or escalate_requested:
        current_user = getattr(request, "current_user", {}) or {}
        user_id = current_user.get("id") or "anonymous"
        ticket_id = _maybe_create_ticket(user_id, payload, triage)

    return jsonify({
        "is_ai": True,
        "disclaimer": {
            "en": AI_DISCLAIMER_EN,
            "ro": AI_DISCLAIMER_RO,
        },
        "triage": triage,
        "escalated": bool(ticket_id),
        "ticket_id": ticket_id,
    }), 200
