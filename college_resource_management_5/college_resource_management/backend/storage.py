"""JSON file persistence layer for the Smart College Resource Management System.

All application data is stored in `database.json` with schema validation,
thread-safe locking, automatic seed initialization, and atomic file replacement.
"""

from __future__ import annotations

import copy
import datetime
import json
import os
import threading
from typing import Any, Callable, Dict

from werkzeug.security import generate_password_hash

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DB_PATH = os.path.join(BASE_DIR, "database.json")

_DB_LOCK = threading.RLock()

REQUIRED_KEYS = ("users", "resources", "bookings", "waiting_lists")


def get_db_path() -> str:
    """Return the active database JSON path (supports env override for tests)."""
    return os.environ.get("SMART_CAMPUS_DB_PATH", DEFAULT_DB_PATH)


def _today_offset(days: int) -> str:
    """Return an ISO date string offset from today."""
    return (datetime.date.today() + datetime.timedelta(days=days)).isoformat()


def create_seed_data() -> Dict[str, Any]:
    """Generate clean initial data so the platform is ready on first launch."""
    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()

    users = [
        {
            "user_id": "USR-001",
            "name": "Dr. Evelyn Carter",
            "email": "admin@campus.edu",
            "student_id": "ADMIN-001",
            "department": "Campus Operations",
            "role": "admin",
            "active": True,
            "password_hash": generate_password_hash("Admin@123"),
            "created_at": now_iso,
        },
        {
            "user_id": "USR-101",
            "name": "Aarav Sharma",
            "email": "student@campus.edu",
            "student_id": "CS2026-042",
            "department": "Computer Science",
            "role": "student",
            "active": True,
            "password_hash": generate_password_hash("Student@123"),
            "created_at": now_iso,
        },
        {
            "user_id": "USR-102",
            "name": "Maya Lin",
            "email": "maya@campus.edu",
            "student_id": "EC2026-019",
            "department": "Electronics & Robotics",
            "role": "student",
            "active": True,
            "password_hash": generate_password_hash("Maya@123"),
            "created_at": now_iso,
        },
    ]

    default_slots = [
        "08:00-10:00",
        "10:00-12:00",
        "12:00-14:00",
        "14:00-16:00",
        "16:00-18:00",
    ]

    resources = [
        {
            "resource_id": "RES-101",
            "name": "Horizon Smart Classroom A1",
            "type": "Classroom",
            "building": "Academic Tower A",
            "floor": "1st Floor",
            "capacity": 45,
            "availability_status": "Available",
            "available_slots": list(default_slots),
            "facilities": ["AC", "Projector", "Smartboard", "Wi-Fi"],
            "description": "Interactive smart lecture classroom with dual-screen projection and acoustic panels.",
        },
        {
            "resource_id": "RES-102",
            "name": "Beacon Lecture Studio B2",
            "type": "Classroom",
            "building": "Academic Tower B",
            "floor": "2nd Floor",
            "capacity": 65,
            "availability_status": "Available",
            "available_slots": list(default_slots),
            "facilities": ["AC", "Projector", "Smartboard", "Audio System"],
            "description": "Tiered collaborative classroom ideal for workshops and core engineering lectures.",
        },
        {
            "resource_id": "RES-103",
            "name": "Vertex Active Learning Room",
            "type": "Classroom",
            "building": "Science Wing",
            "floor": "3rd Floor",
            "capacity": 35,
            "availability_status": "Available",
            "available_slots": ["09:00-11:00", "11:00-13:00", "14:00-16:00", "16:00-18:00"],
            "facilities": ["AC", "Smartboard", "Wi-Fi"],
            "description": "Modular pod classroom designed for agile student team sprints and tutorials.",
        },
        {
            "resource_id": "RES-201",
            "name": "Quantum Computing Lab",
            "type": "Computer Lab",
            "building": "Tech Innovation Block",
            "floor": "2nd Floor",
            "capacity": 60,
            "availability_status": "Available",
            "available_slots": list(default_slots),
            "facilities": ["AC", "Computers", "Projector", "Smartboard", "High-Speed Fiber"],
            "description": "60 high-spec GPU workstations configured for AI, ML, and distributed computing labs.",
        },
        {
            "resource_id": "RES-202",
            "name": "Cybersecurity & Cloud Lab",
            "type": "Computer Lab",
            "building": "Tech Innovation Block",
            "floor": "3rd Floor",
            "capacity": 40,
            "availability_status": "Available",
            "available_slots": list(default_slots),
            "facilities": ["AC", "Computers", "Projector", "Smartboard"],
            "description": "Isolated sandbox lab equipped with 40 dual-monitor terminals and network racks.",
        },
        {
            "resource_id": "RES-203",
            "name": "Embedded Robotics Lab",
            "type": "Computer Lab",
            "building": "Mechatronics Center",
            "floor": "1st Floor",
            "capacity": 30,
            "availability_status": "Unavailable",
            "available_slots": ["10:00-12:00", "14:00-16:00"],
            "facilities": ["AC", "Computers", "Smartboard", "IoT Kits"],
            "description": "Specialized hardware-in-the-loop lab undergoing firmware upgrade; waiting list active.",
        },
        {
            "resource_id": "RES-301",
            "name": "Turing Executive Seminar Hall",
            "type": "Seminar Hall",
            "building": "Innovation Hub",
            "floor": "4th Floor",
            "capacity": 120,
            "availability_status": "Available",
            "available_slots": list(default_slots),
            "facilities": ["AC", "Projector", "Smartboard", "Dolby Audio", "Livestream Rig"],
            "description": "Glass-walled executive seminar hall for tech talks, hackathons, and thesis defenses.",
        },
        {
            "resource_id": "RES-302",
            "name": "Orion Research Colloquium Hall",
            "type": "Seminar Hall",
            "building": "Central Library Complex",
            "floor": "2nd Floor",
            "capacity": 90,
            "availability_status": "Available",
            "available_slots": ["08:00-10:00", "10:00-12:00", "14:00-16:00", "16:00-18:00"],
            "facilities": ["AC", "Projector", "Audio System", "Wi-Fi"],
            "description": "Acoustic seminar hall suited for symposiums, club orientations, and guest lectures.",
        },
        {
            "resource_id": "RES-401",
            "name": "Grand Nebula Auditorium",
            "type": "Auditorium",
            "building": "Cultural & Convocation Dome",
            "floor": "Ground Floor",
            "capacity": 450,
            "availability_status": "Available",
            "available_slots": ["09:00-12:00", "13:00-16:00", "17:00-20:00"],
            "facilities": ["AC", "Projector", "Stage Lighting", "Concert Audio", "Green Room"],
            "description": "Flagship 450-seat 3D acoustic auditorium with 4K laser projection and theatrical rigging.",
        },
        {
            "resource_id": "RES-402",
            "name": "Aurora Mini Auditorium",
            "type": "Auditorium",
            "building": "Student Activity Center",
            "floor": "1st Floor",
            "capacity": 220,
            "availability_status": "Maintenance",
            "available_slots": ["09:00-12:00", "14:00-17:00"],
            "facilities": ["AC", "Projector", "Smartboard", "Stage Lighting"],
            "description": "Mid-size amphitheater undergoing acoustic calibration; join the waiting list for priority slots.",
        },
    ]

    bookings = [
        {
            "booking_id": "BKG-1001",
            "resource_id": "RES-201",
            "resource_name": "Quantum Computing Lab",
            "resource_type": "Computer Lab",
            "user_id": "USR-101",
            "user_name": "Aarav Sharma",
            "user_email": "student@campus.edu",
            "date": _today_offset(1),
            "start_time": "10:00",
            "end_time": "12:00",
            "attendees": 48,
            "purpose": "Neural Networks Practical & Model Benchmarking",
            "status": "Approved",
            "admin_note": "Approved for CS402 lab session.",
            "created_at": now_iso,
        },
        {
            "booking_id": "BKG-1002",
            "resource_id": "RES-301",
            "resource_name": "Turing Executive Seminar Hall",
            "resource_type": "Seminar Hall",
            "user_id": "USR-101",
            "user_name": "Aarav Sharma",
            "user_email": "student@campus.edu",
            "date": _today_offset(2),
            "start_time": "14:00",
            "end_time": "16:00",
            "attendees": 95,
            "purpose": "AI & Robotics Club Annual Demo Day",
            "status": "Pending",
            "admin_note": "",
            "created_at": now_iso,
        },
        {
            "booking_id": "BKG-1003",
            "resource_id": "RES-101",
            "resource_name": "Horizon Smart Classroom A1",
            "resource_type": "Classroom",
            "user_id": "USR-102",
            "user_name": "Maya Lin",
            "user_email": "maya@campus.edu",
            "date": _today_offset(1),
            "start_time": "14:00",
            "end_time": "16:00",
            "attendees": 38,
            "purpose": "IEEE Student Chapter Study Group",
            "status": "Approved",
            "admin_note": "Confirmed.",
            "created_at": now_iso,
        },
        {
            "booking_id": "BKG-1004",
            "resource_id": "RES-401",
            "resource_name": "Grand Nebula Auditorium",
            "resource_type": "Auditorium",
            "user_id": "USR-101",
            "user_name": "Aarav Sharma",
            "user_email": "student@campus.edu",
            "date": _today_offset(-2),
            "start_time": "09:00",
            "end_time": "12:00",
            "attendees": 320,
            "purpose": "Inter-College Smart Campus Ideathon",
            "status": "Approved",
            "admin_note": "Completed event.",
            "created_at": now_iso,
        },
    ]

    waiting_lists = {
        "RES-203": [
            {
                "wait_id": "WAIT-501",
                "resource_id": "RES-203",
                "user_id": "USR-102",
                "user_name": "Maya Lin",
                "user_email": "maya@campus.edu",
                "preferred_date": _today_offset(3),
                "start_time": "10:00",
                "end_time": "12:00",
                "attendees": 24,
                "purpose": "Autonomous Rover Sensor Calibration",
                "joined_at": now_iso,
            }
        ]
    }

    return {
        "users": users,
        "resources": resources,
        "bookings": bookings,
        "waiting_lists": waiting_lists,
    }


def validate_db_data(data: Any) -> None:
    """Validate database dictionary structure before writing to disk."""
    if not isinstance(data, dict):
        raise ValueError("Database root must be a JSON object.")

    for key in REQUIRED_KEYS:
        if key not in data:
            raise ValueError(f"Missing required database collection: '{key}'.")

    if not isinstance(data["users"], list):
        raise ValueError("'users' must be a list.")
    if not isinstance(data["resources"], list):
        raise ValueError("'resources' must be a list.")
    if not isinstance(data["bookings"], list):
        raise ValueError("'bookings' must be a list.")
    if not isinstance(data["waiting_lists"], dict):
        raise ValueError("'waiting_lists' must be an object mapping resource IDs to queues.")

    for user in data["users"]:
        if not isinstance(user, dict) or not user.get("user_id") or not user.get("email"):
            raise ValueError("Each user entry must contain 'user_id' and 'email'.")

    for res in data["resources"]:
        if not isinstance(res, dict) or not res.get("resource_id") or not res.get("name"):
            raise ValueError("Each resource entry must contain 'resource_id' and 'name'.")
        if not isinstance(res.get("capacity"), int) or res["capacity"] <= 0:
            raise ValueError(f"Resource '{res.get('resource_id')}' must have a positive integer capacity.")

    for bkg in data["bookings"]:
        if not isinstance(bkg, dict) or not bkg.get("booking_id") or not bkg.get("resource_id"):
            raise ValueError("Each booking entry must contain 'booking_id' and 'resource_id'.")


def ensure_db_exists() -> None:
    """Create `database.json` with seed data if missing or empty."""
    db_path = get_db_path()
    with _DB_LOCK:
        parent = os.path.dirname(db_path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        if not os.path.exists(db_path) or os.path.getsize(db_path) == 0:
            seed = create_seed_data()
            save_db(seed)


def load_db() -> Dict[str, Any]:
    """Read and validate the entire database from `database.json`."""
    db_path = get_db_path()
    with _DB_LOCK:
        ensure_db_exists()
        with open(db_path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        validate_db_data(data)
        return copy.deepcopy(data)


def save_db(data: Dict[str, Any]) -> None:
    """Validate and atomically write database contents to `database.json`."""
    validate_db_data(data)
    db_path = get_db_path()
    parent = os.path.dirname(db_path)
    if parent:
        os.makedirs(parent, exist_ok=True)

    tmp_path = f"{db_path}.tmp.{os.getpid()}.{threading.get_ident()}"
    with _DB_LOCK:
        try:
            with open(tmp_path, "w", encoding="utf-8") as fh:
                json.dump(data, fh, indent=2, ensure_ascii=False)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_path, db_path)
        finally:
            if os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass


def update_db(mutator: Callable[[Dict[str, Any]], Any]) -> Any:
    """Thread-safely load, mutate, validate, and save the database in one lock."""
    with _DB_LOCK:
        data = load_db()
        result = mutator(data)
        save_db(data)
        return result
