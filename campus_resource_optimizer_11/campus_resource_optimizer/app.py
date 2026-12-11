from flask import Flask, render_template, request, jsonify, session, redirect, url_for
from pathlib import Path
from datetime import datetime, timedelta
from functools import wraps
from werkzeug.security import generate_password_hash, check_password_hash
import json
import os
import secrets
import threading
import uuid

app = Flask(__name__)
BASE_DIR = Path(__file__).resolve().parent
DATA_FILE = BASE_DIR / "database.json"
SECRET_FILE = BASE_DIR / ".secret_key"
LOCK = threading.RLock()

RESOURCE_TYPES = ["Classroom", "Computer Lab", "Seminar Hall", "Auditorium"]
AVAILABILITY_STATUSES = ["Available", "Maintenance", "Unavailable"]
TIME_FORMAT = "%H:%M"


def load_secret_key():
    env_key = os.environ.get("FLASK_SECRET_KEY")
    if env_key:
        return env_key
    if SECRET_FILE.exists():
        key = SECRET_FILE.read_text(encoding="utf-8").strip()
        if key:
            return key
    key = secrets.token_hex(32)
    SECRET_FILE.write_text(key, encoding="utf-8")
    return key


app.secret_key = load_secret_key()
app.permanent_session_lifetime = timedelta(hours=12)


def default_users():
    return [
        {
            "id": "U_ADMIN1",
            "username": "admin",
            "name": "Dr. Arvind Mehta",
            "role": "admin",
            "student_id": "",
            "department": "Campus Administration",
            "password_hash": generate_password_hash("admin123"),
        },
        {
            "id": "U_STU001",
            "username": "student",
            "name": "Rishabh Sharma",
            "role": "student",
            "student_id": "STU202601",
            "department": "CSIT",
            "password_hash": generate_password_hash("student123"),
        },
        {
            "id": "U_STU002",
            "username": "ananya",
            "name": "Ananya Verma",
            "role": "student",
            "student_id": "STU202602",
            "department": "ECE",
            "password_hash": generate_password_hash("student123"),
        },
    ]


def default_data():
    return {
        "resources": [
            {
                "id": "R001",
                "name": "A-Block Room 101",
                "type": "Classroom",
                "capacity": 60,
                "location": "A Block, First Floor",
                "smartboard": True,
                "projector": True,
                "pcs": 0,
                "ac": True,
                "available": True,
                "availability_status": "Available",
                "availability_note": "Open for lectures and tutorials",
            },
            {
                "id": "R002",
                "name": "Computer Lab 1",
                "type": "Computer Lab",
                "capacity": 40,
                "location": "IT Block, Ground Floor",
                "smartboard": False,
                "projector": True,
                "pcs": 40,
                "ac": True,
                "available": True,
                "availability_status": "Available",
                "availability_note": "40 workstations with lab software",
            },
            {
                "id": "R003",
                "name": "Seminar Hall",
                "type": "Seminar Hall",
                "capacity": 120,
                "location": "Admin Block, Second Floor",
                "smartboard": True,
                "projector": True,
                "pcs": 0,
                "ac": True,
                "available": True,
                "availability_status": "Available",
                "availability_note": "Audio-visual ready for seminars",
            },
            {
                "id": "R004",
                "name": "Main Auditorium",
                "type": "Auditorium",
                "capacity": 350,
                "location": "Central Campus",
                "smartboard": False,
                "projector": True,
                "pcs": 0,
                "ac": True,
                "available": True,
                "availability_status": "Available",
                "availability_note": "Main stage and surround sound",
            },
            {
                "id": "R005",
                "name": "B-Block Room 204",
                "type": "Classroom",
                "capacity": 45,
                "location": "B Block, Second Floor",
                "smartboard": False,
                "projector": True,
                "pcs": 0,
                "ac": False,
                "available": True,
                "availability_status": "Available",
                "availability_note": "Standard classroom",
            },
        ],
        "bookings": [],
        "waiting_list": [],
        "users": default_users(),
    }


def normalize_resource(resource):
    status = resource.get("availability_status")
    if status not in AVAILABILITY_STATUSES:
        is_avail = resource.get("available", True)
        status = "Available" if is_avail else "Unavailable"
    resource["availability_status"] = status
    resource["available"] = status == "Available"
    resource.setdefault("availability_note", "")
    return resource


def load_data():
    with LOCK:
        if not DATA_FILE.exists():
            save_data(default_data())
        try:
            with DATA_FILE.open("r", encoding="utf-8") as f:
                data = json.load(f)
            changed = False
            for key in ("resources", "bookings", "waiting_list", "users"):
                if key not in data or not isinstance(data[key], list):
                    data[key] = []
                    changed = True
            if not data["users"]:
                data["users"] = default_users()
                changed = True
            for res in data["resources"]:
                before = (
                    res.get("availability_status"),
                    res.get("available"),
                    res.get("availability_note"),
                )
                normalize_resource(res)
                after = (
                    res.get("availability_status"),
                    res.get("available"),
                    res.get("availability_note"),
                )
                if before != after:
                    changed = True
            if changed:
                save_data(data)
            return data
        except (json.JSONDecodeError, OSError):
            backup = DATA_FILE.with_suffix(".corrupt.json")
            try:
                DATA_FILE.replace(backup)
            except OSError:
                pass
            data = default_data()
            save_data(data)
            return data


def save_data(data):
    with LOCK:
        temp = DATA_FILE.with_suffix(".tmp")
        with temp.open("w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        temp.replace(DATA_FILE)


def api_error(message, status=400):
    return jsonify({"success": False, "error": message}), status


def public_user(user):
    return {
        "id": user["id"],
        "username": user["username"],
        "name": user["name"],
        "role": user["role"],
        "student_id": user.get("student_id", ""),
        "department": user.get("department", ""),
    }


def get_current_user(data=None):
    user_id = session.get("user_id")
    if not user_id:
        return None
    if data is None:
        data = load_data()
    user = next((u for u in data["users"] if u["id"] == user_id), None)
    if not user:
        session.clear()
        return None
    return user


def login_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_current_user()
        if not user:
            if request.path.startswith("/api/"):
                return api_error("Authentication required. Please log in.", 401)
            return redirect(url_for("login_page"))
        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user = get_current_user()
        if not user:
            return api_error("Authentication required. Please log in.", 401)
        if user["role"] != "admin":
            return api_error("Admin privileges are required for this action.", 403)
        return fn(*args, **kwargs)

    return wrapper


def parse_slot(date_text, start_text, end_text):
    try:
        day = datetime.strptime(date_text, "%Y-%m-%d").date()
        start = datetime.strptime(start_text, TIME_FORMAT).time()
        end = datetime.strptime(end_text, TIME_FORMAT).time()
        if end <= start:
            raise ValueError("End time must be later than start time.")
        return day, start, end
    except ValueError as exc:
        raise ValueError(str(exc))


def overlaps(a_start, a_end, b_start, b_end):
    return a_start < b_end and b_start < a_end


def slot_conflict(data, resource_id, date_text, start_text, end_text, ignore_booking_id=None):
    for booking in data["bookings"]:
        if booking["resource_id"] != resource_id or booking["date"] != date_text:
            continue
        if ignore_booking_id and booking["id"] == ignore_booking_id:
            continue
        if overlaps(start_text, end_text, booking["start_time"], booking["end_time"]):
            return booking
    return None


def next_id(prefix):
    return f"{prefix}{uuid.uuid4().hex[:7].upper()}"


def resource_index(resources):
    # Dictionary/hash table: O(1) average resource lookup by ID.
    return {resource["id"]: resource for resource in resources}


# -------------------- Auth & Page Routes --------------------


@app.route("/login")
def login_page():
    if get_current_user():
        return redirect(url_for("index"))
    return render_template("login.html")


@app.route("/logout")
def logout_redirect():
    session.clear()
    return redirect(url_for("login_page"))


@app.route("/")
@login_required
def index():
    user = get_current_user()
    return render_template("index.html", current_user=public_user(user))


@app.post("/api/auth/login")
def api_login():
    payload = request.get_json(silent=True) or {}
    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", ""))
    portal_role = str(payload.get("role", "")).strip().lower()

    if portal_role not in ("student", "admin"):
        return api_error("Please select Student Login or Admin Login.")
    if not username or not password:
        return api_error("Username and password are required.")

    data = load_data()
    user = next(
        (u for u in data["users"] if u["username"].lower() == username.lower()),
        None,
    )
    if not user or not check_password_hash(user["password_hash"], password):
        return api_error("Invalid username or password.", 401)

    if user["role"] != portal_role:
        expected = "Admin Login" if user["role"] == "admin" else "Student Login"
        return api_error(
            f"This account is registered as {user['role'].title()}. Please use {expected}.",
            403,
        )

    session.permanent = True
    session["user_id"] = user["id"]
    session["role"] = user["role"]
    return jsonify({"success": True, "user": public_user(user), "redirect": "/"})


@app.post("/api/auth/register")
def api_register_student():
    payload = request.get_json(silent=True) or {}
    name = str(payload.get("name", "")).strip()
    username = str(payload.get("username", "")).strip()
    password = str(payload.get("password", ""))
    student_id = str(payload.get("student_id", "")).strip()
    department = str(payload.get("department", "")).strip() or "General"

    if not name or not username or not password:
        return api_error("Full name, username, and password are required.")
    if len(username) < 3 or not all(c.isalnum() or c in "._-" for c in username):
        return api_error(
            "Username must be at least 3 characters (letters, numbers, ., _, -)."
        )
    if len(password) < 6:
        return api_error("Password must be at least 6 characters long.")

    data = load_data()
    if any(u["username"].lower() == username.lower() for u in data["users"]):
        return api_error("That username is already taken.", 409)

    user = {
        "id": next_id("U_"),
        "username": username.lower(),
        "name": name,
        "role": "student",
        "student_id": student_id or f"STU{uuid.uuid4().hex[:6].upper()}",
        "department": department,
        "password_hash": generate_password_hash(password),
    }
    data["users"].append(user)
    save_data(data)

    session.permanent = True
    session["user_id"] = user["id"]
    session["role"] = user["role"]
    return jsonify({"success": True, "user": public_user(user), "redirect": "/"}), 201


@app.post("/api/auth/logout")
def api_logout():
    session.clear()
    return jsonify({"success": True, "redirect": "/login"})


@app.get("/api/auth/me")
@login_required
def api_me():
    user = get_current_user()
    return jsonify({"success": True, "user": public_user(user)})


# -------------------- Dashboard --------------------


@app.get("/api/dashboard")
@login_required
def dashboard():
    data = load_data()
    user = get_current_user(data)
    is_admin = user["role"] == "admin"

    visible_resources = (
        data["resources"]
        if is_admin
        else [r for r in data["resources"] if r["available"]]
    )
    available_resources = [r for r in data["resources"] if r["available"]]

    visible_bookings = (
        data["bookings"]
        if is_admin
        else [b for b in data["bookings"] if b.get("user_id") == user["id"]]
    )
    visible_waiting = (
        data["waiting_list"]
        if is_admin
        else [w for w in data["waiting_list"] if w.get("user_id") == user["id"]]
    )

    counts = {
        kind: sum(r["type"] == kind for r in visible_resources)
        for kind in RESOURCE_TYPES
    }

    return jsonify(
        {
            "success": True,
            "role": user["role"],
            "total_resources": len(visible_resources),
            "total_bookings": len(visible_bookings),
            "waiting_count": len(visible_waiting),
            "available_count": len(available_resources),
            "unavailable_count": len(data["resources"]) - len(available_resources),
            "type_counts": counts,
            "recent_bookings": sorted(
                visible_bookings,
                key=lambda b: (b["date"], b["start_time"]),
                reverse=True,
            )[:5],
        }
    )


# -------------------- Resources --------------------


@app.get("/api/resources")
@login_required
def get_resources():
    data = load_data()
    user = get_current_user(data)
    is_admin = user["role"] == "admin"

    query = request.args.get("q", "").strip().lower()
    kind = request.args.get("type", "").strip()
    availability = request.args.get("availability", "").strip()
    sort_by = request.args.get("sort", "name")

    booking_counts = {}
    for b in data["bookings"]:
        booking_counts[b["resource_id"]] = booking_counts.get(b["resource_id"], 0) + 1

    results = []
    for r in data["resources"]:
        if not is_admin and not r["available"]:
            continue
        if is_admin and availability and r["availability_status"] != availability:
            continue
        searchable = " ".join(
            str(r.get(k, "")) for k in ("id", "name", "type", "location")
        ).lower()
        if (not query or query in searchable) and (not kind or r["type"] == kind):
            enriched = dict(r)
            enriched["booking_count"] = booking_counts.get(r["id"], 0)
            results.append(enriched)

    if sort_by == "capacity":
        results.sort(key=lambda r: int(r.get("capacity", 0)), reverse=True)
    else:
        results.sort(key=lambda r: r.get("name", "").lower())

    return jsonify({"success": True, "resources": results})


@app.get("/api/resources/<resource_id>")
@login_required
def get_resource_detail(resource_id):
    data = load_data()
    user = get_current_user(data)
    is_admin = user["role"] == "admin"

    resource = resource_index(data["resources"]).get(resource_id)
    if not resource:
        return api_error("Resource not found.", 404)
    if not is_admin and not resource["available"]:
        return api_error("This resource is currently unavailable.", 403)

    date_filter = request.args.get("date", "").strip()
    slots = []
    for b in sorted(data["bookings"], key=lambda x: (x["date"], x["start_time"])):
        if b["resource_id"] != resource_id:
            continue
        if date_filter and b["date"] != date_filter:
            continue
        is_mine = b.get("user_id") == user["id"]
        slot_info = {
            "id": b["id"] if (is_admin or is_mine) else None,
            "date": b["date"],
            "start_time": b["start_time"],
            "end_time": b["end_time"],
            "is_mine": is_mine,
            "booked_by": b["booked_by"] if (is_admin or is_mine) else "Reserved",
            "purpose": b["purpose"] if (is_admin or is_mine) else "Scheduled booking",
        }
        slots.append(slot_info)

    waiting_count = sum(
        1 for w in data["waiting_list"] if w["resource_id"] == resource_id
    )
    return jsonify(
        {
            "success": True,
            "resource": resource,
            "bookings": slots,
            "waiting_count": waiting_count,
        }
    )


@app.post("/api/resources")
@admin_required
def add_resource():
    payload = request.get_json(silent=True) or {}
    required = ["name", "type", "capacity", "location"]
    if any(not str(payload.get(k, "")).strip() for k in required):
        return api_error("Please complete all required resource fields.")
    if payload["type"] not in RESOURCE_TYPES:
        return api_error("Invalid resource type.")
    status = str(payload.get("availability_status", "Available")).strip() or "Available"
    if status not in AVAILABILITY_STATUSES:
        return api_error("Invalid availability status.")
    try:
        capacity = int(payload["capacity"])
        pcs = int(payload.get("pcs", 0) or 0)
        if capacity < 1 or pcs < 0:
            raise ValueError()
    except (TypeError, ValueError):
        return api_error("Capacity must be at least 1 and PCs cannot be negative.")

    data = load_data()
    resource = {
        "id": next_id("R"),
        "name": str(payload["name"]).strip(),
        "type": payload["type"],
        "capacity": capacity,
        "location": str(payload["location"]).strip(),
        "smartboard": bool(payload.get("smartboard")),
        "projector": bool(payload.get("projector")),
        "pcs": pcs,
        "ac": bool(payload.get("ac")),
        "availability_status": status,
        "available": status == "Available",
        "availability_note": str(payload.get("availability_note", "")).strip(),
    }
    data["resources"].append(resource)
    save_data(data)
    return jsonify({"success": True, "resource": resource}), 201


@app.put("/api/resources/<resource_id>")
@admin_required
def update_resource(resource_id):
    payload = request.get_json(silent=True) or {}
    data = load_data()
    resource = resource_index(data["resources"]).get(resource_id)
    if not resource:
        return api_error("Resource not found.", 404)

    new_type = payload.get("type", resource["type"])
    if new_type not in RESOURCE_TYPES:
        return api_error("Invalid resource type.")

    status = str(
        payload.get("availability_status", resource["availability_status"])
    ).strip()
    if status not in AVAILABILITY_STATUSES:
        return api_error("Invalid availability status.")

    try:
        capacity = int(payload.get("capacity", resource["capacity"]))
        pcs = int(payload.get("pcs", resource["pcs"]))
        if capacity < 1 or pcs < 0:
            raise ValueError()
    except (TypeError, ValueError):
        return api_error("Capacity must be at least 1 and PCs cannot be negative.")

    new_name = str(payload.get("name", resource["name"])).strip()
    new_location = str(payload.get("location", resource["location"])).strip()
    if not new_name or not new_location:
        return api_error("Resource name and location cannot be empty.")

    resource.update(
        {
            "name": new_name,
            "type": new_type,
            "capacity": capacity,
            "location": new_location,
            "smartboard": bool(payload.get("smartboard", resource["smartboard"])),
            "projector": bool(payload.get("projector", resource["projector"])),
            "pcs": pcs,
            "ac": bool(payload.get("ac", resource["ac"])),
            "availability_status": status,
            "available": status == "Available",
            "availability_note": str(
                payload.get("availability_note", resource.get("availability_note", ""))
            ).strip(),
        }
    )
    save_data(data)
    return jsonify({"success": True, "resource": resource})


@app.patch("/api/resources/<resource_id>/availability")
@admin_required
def update_resource_availability(resource_id):
    payload = request.get_json(silent=True) or {}
    data = load_data()
    resource = resource_index(data["resources"]).get(resource_id)
    if not resource:
        return api_error("Resource not found.", 404)

    if "availability_status" in payload:
        status = str(payload["availability_status"]).strip()
    elif "available" in payload:
        status = "Available" if bool(payload["available"]) else "Unavailable"
    else:
        return api_error("Availability status is required.")

    if status not in AVAILABILITY_STATUSES:
        return api_error("Availability status must be Available, Maintenance, or Unavailable.")

    resource["availability_status"] = status
    resource["available"] = status == "Available"
    if "availability_note" in payload:
        resource["availability_note"] = str(payload["availability_note"] or "").strip()

    save_data(data)
    return jsonify(
        {
            "success": True,
            "resource": resource,
            "message": f"{resource['name']} marked as {status}.",
        }
    )


@app.delete("/api/resources/<resource_id>")
@admin_required
def delete_resource(resource_id):
    data = load_data()
    if not any(r["id"] == resource_id for r in data["resources"]):
        return api_error("Resource not found.", 404)
    if any(b["resource_id"] == resource_id for b in data["bookings"]) or any(
        w["resource_id"] == resource_id for w in data["waiting_list"]
    ):
        return api_error(
            "Cannot delete this resource while it has active bookings or waiting-list entries."
        )
    data["resources"] = [r for r in data["resources"] if r["id"] != resource_id]
    save_data(data)
    return jsonify({"success": True})


# -------------------- Bookings & Waiting List --------------------


@app.get("/api/bookings")
@login_required
def get_bookings():
    data = load_data()
    user = get_current_user(data)
    bookings = (
        data["bookings"]
        if user["role"] == "admin"
        else [b for b in data["bookings"] if b.get("user_id") == user["id"]]
    )
    return jsonify(
        {
            "success": True,
            "bookings": sorted(bookings, key=lambda b: (b["date"], b["start_time"])),
        }
    )


@app.post("/api/bookings")
@login_required
def create_booking():
    payload = request.get_json(silent=True) or {}
    data = load_data()
    user = get_current_user(data)

    booked_by_input = str(payload.get("booked_by", "")).strip()
    if user["role"] == "student":
        booked_by = booked_by_input or user["name"]
    else:
        booked_by = booked_by_input or user["name"]

    for key in ("resource_id", "purpose", "date", "start_time", "end_time"):
        if not str(payload.get(key, "")).strip():
            return api_error(f"{key.replace('_', ' ').capitalize()} is required.")
    if not booked_by:
        return api_error("Booked by is required.")

    try:
        day, _, _ = parse_slot(
            payload["date"], payload["start_time"], payload["end_time"]
        )
        if day < datetime.now().date():
            return api_error("Booking date cannot be in the past.")
    except ValueError as exc:
        return api_error(str(exc))

    resource = resource_index(data["resources"]).get(payload["resource_id"])
    if not resource:
        return api_error("Selected resource does not exist.", 404)
    if not resource["available"]:
        return api_error(
            f"'{resource['name']}' is currently {resource['availability_status']} and cannot be booked."
        )

    conflict = slot_conflict(
        data,
        payload["resource_id"],
        payload["date"],
        payload["start_time"],
        payload["end_time"],
    )
    booking = {
        "id": next_id("B"),
        "resource_id": payload["resource_id"],
        "resource_name": resource["name"],
        "booked_by": booked_by,
        "user_id": user["id"],
        "username": user["username"],
        "booked_by_role": user["role"],
        "purpose": str(payload["purpose"]).strip(),
        "date": payload["date"],
        "start_time": payload["start_time"],
        "end_time": payload["end_time"],
    }
    if conflict:
        waiting = {
            "id": next_id("W"),
            **booking,
            "requested_at": datetime.now().isoformat(timespec="seconds"),
        }
        data["waiting_list"].append(waiting)
        save_data(data)
        return (
            jsonify(
                {
                    "success": True,
                    "status": "waiting",
                    "message": "Time slot is occupied. Added to the FIFO waiting list.",
                    "waiting": waiting,
                }
            ),
            201,
        )

    data["bookings"].append(booking)
    save_data(data)
    return jsonify({"success": True, "status": "booked", "booking": booking}), 201


def promote_waiting(data, resource_id):
    # FIFO promotion: inspect in insertion order and promote the first currently conflict-free request.
    for waiting in list(data["waiting_list"]):
        if waiting["resource_id"] != resource_id:
            continue
        if not slot_conflict(
            data,
            resource_id,
            waiting["date"],
            waiting["start_time"],
            waiting["end_time"],
        ):
            data["waiting_list"].remove(waiting)
            booking = {
                k: waiting[k]
                for k in (
                    "resource_id",
                    "resource_name",
                    "booked_by",
                    "purpose",
                    "date",
                    "start_time",
                    "end_time",
                )
            }
            for optional_key in ("user_id", "username", "booked_by_role"):
                if optional_key in waiting:
                    booking[optional_key] = waiting[optional_key]
            booking["id"] = next_id("B")
            data["bookings"].append(booking)
            return booking
    return None


@app.delete("/api/bookings/<booking_id>")
@login_required
def cancel_booking(booking_id):
    data = load_data()
    user = get_current_user(data)
    booking = next((b for b in data["bookings"] if b["id"] == booking_id), None)
    if not booking:
        return api_error("Booking not found.", 404)

    if user["role"] != "admin" and booking.get("user_id") != user["id"]:
        return api_error("You can only cancel your own bookings.", 403)

    data["bookings"].remove(booking)
    promoted = promote_waiting(data, booking["resource_id"])
    save_data(data)
    return jsonify(
        {
            "success": True,
            "promoted": promoted,
            "message": "Booking cancelled."
            + (
                " The first eligible waiting request has been confirmed."
                if promoted
                else ""
            ),
        }
    )


@app.get("/api/waiting-list")
@login_required
def get_waiting():
    data = load_data()
    user = get_current_user(data)
    is_admin = user["role"] == "admin"

    items = []
    for idx, w in enumerate(data["waiting_list"]):
        if is_admin or w.get("user_id") == user["id"]:
            entry = dict(w)
            entry["queue_position"] = idx + 1
            items.append(entry)

    return jsonify({"success": True, "waiting_list": items})


@app.delete("/api/waiting-list/<waiting_id>")
@login_required
def cancel_waiting(waiting_id):
    data = load_data()
    user = get_current_user(data)
    item = next((w for w in data["waiting_list"] if w["id"] == waiting_id), None)
    if not item:
        return api_error("Waiting-list entry not found.", 404)

    if user["role"] != "admin" and item.get("user_id") != user["id"]:
        return api_error("You can only remove your own waiting-list requests.", 403)

    data["waiting_list"].remove(item)
    save_data(data)
    return jsonify({"success": True})


@app.errorhandler(404)
def not_found(_):
    if request.path.startswith("/api/"):
        return api_error("API endpoint not found.", 404)
    return "Page not found", 404


@app.errorhandler(500)
def server_error(_):
    return api_error("Unexpected server error. Check the terminal for details.", 500)


if __name__ == "__main__":
    load_data()
    port = int(os.environ.get("PORT", 5000))
    app.run(debug=True, host="127.0.0.1", port=port)
