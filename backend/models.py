import uuid
from datetime import datetime, timezone
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy.dialects.postgresql import UUID

db = SQLAlchemy()


def utcnow():
    return datetime.now(timezone.utc)


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = db.Column(db.String(255), unique=True, nullable=False)
    role = db.Column(db.String(50), nullable=False, default="owner")
    is_approved = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    # Relationships
    veterinarian_profile = db.relationship("Veterinarian", back_populates="user", uselist=False, cascade="all, delete-orphan")
    pets = db.relationship("Pet", back_populates="owner", cascade="all, delete-orphan")
    consultations = db.relationship("Consultation", back_populates="owner", foreign_keys="Consultation.owner_id")
    messages = db.relationship("ConsultationMessage", back_populates="sender")
    reviews = db.relationship("Review", back_populates="author", cascade="all, delete-orphan")
    map_entries = db.relationship("MapEntry", back_populates="creator", cascade="all, delete-orphan")


class Veterinarian(db.Model):
    __tablename__ = "veterinarians"

    id = db.Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    clinic_name = db.Column(db.String(255), nullable=False)
    clinic_address = db.Column(db.Text)
    is_online = db.Column(db.Boolean, nullable=False, default=False)
    specialization = db.Column(db.String(255))
    bio = db.Column(db.Text)
    avatar_url = db.Column(db.Text)
    clinic_photo_url = db.Column(db.Text)

    # Relationships
    user = db.relationship("User", back_populates="veterinarian_profile")
    consultations = db.relationship("Consultation", back_populates="veterinarian")

class Pet(db.Model):
    __tablename__ = "pets"

    id = db.Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    name = db.Column(db.String(100), nullable=False)
    species = db.Column(db.String(100), nullable=False)
    breed = db.Column(db.String(100))
    age = db.Column(db.Integer)
    image_url = db.Column(db.Text)

    # Relationships
    owner = db.relationship("User", back_populates="pets")
    consultations = db.relationship("Consultation", back_populates="pet", cascade="all, delete-orphan")


class Consultation(db.Model):
    __tablename__ = "consultations"

    id = db.Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    pet_id = db.Column(UUID(as_uuid=True), db.ForeignKey("pets.id", ondelete="CASCADE"), nullable=False)
    veterinarian_id = db.Column(UUID(as_uuid=True), db.ForeignKey("veterinarians.id", ondelete="SET NULL"), nullable=True)
    status = db.Column(db.String(50), nullable=False, default="open")
    priority = db.Column(db.String(50), nullable=False, default="normal")
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    # Relationships
    owner = db.relationship("User", back_populates="consultations", foreign_keys=[owner_id])
    pet = db.relationship("Pet", back_populates="consultations")
    veterinarian = db.relationship("Veterinarian", back_populates="consultations")
    messages = db.relationship("ConsultationMessage", back_populates="consultation", cascade="all, delete-orphan")


class ConsultationMessage(db.Model):
    __tablename__ = "consultation_messages"

    id = db.Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    consultation_id = db.Column(UUID(as_uuid=True), db.ForeignKey("consultations.id", ondelete="CASCADE"), nullable=False)
    sender_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    sender_type = db.Column(db.String(50), nullable=False)
    content = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    # Relationships
    consultation = db.relationship("Consultation", back_populates="messages")
    sender = db.relationship("User", back_populates="messages")


class Review(db.Model):
    __tablename__ = "reviews"

    id = db.Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    author_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    location_ref = db.Column(db.String(255), nullable=False)
    rating = db.Column(db.Integer, nullable=False)
    comment = db.Column(db.Text)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    # Relationships
    author = db.relationship("User", back_populates="reviews")


class MapEntry(db.Model):
    __tablename__ = "map_entries"

    id = db.Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    creator_id = db.Column(UUID(as_uuid=True), db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    entry_type = db.Column(db.String(50), nullable=False)
    title = db.Column(db.String(255), nullable=False)
    description = db.Column(db.Text)
    status = db.Column(db.String(50), nullable=False, default="active")
    event_date = db.Column(db.DateTime(timezone=True))
    latitude = db.Column(db.Float, nullable=False)
    longitude = db.Column(db.Float, nullable=False)
    image_url = db.Column(db.Text)
    created_at = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)

    # Relationships
    creator = db.relationship("User", back_populates="map_entries")