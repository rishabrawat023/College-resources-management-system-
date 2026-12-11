"""Authentication, session management, and role-based access control."""

from __future__ import annotations

import datetime
import re
from functools import wraps
from typing import Any, Callable, Dict, Optional

from flask import Blueprint, jsonify, request, session
from werkzeug.security import check_password_hash, generate_password_hash

from backend.storage import load_db, update_db

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def sanitize_user(user: Dict[str, Any]) -> Dict[str, Any]:
    """Return user dictionary without sensitive credential fields."""
    return {
        "user_id": user["user_id"],
        "name": user["name"],
        "email": user["email"],
        "student_id": user.get("student_id", ""),
        "department": user.get("department", ""),
        "role": user.get("role", "student"),
        "active": user.get("active", True),
        "created_at": user.get("created_at", ""),
    }


def get_current_user() -> Optional[Dict[str, Any]]:
    """Fetch the currently logged-in user from Flask session."""
    user_id = session.get("user_id")
    if not user_id:
        return None
    db = load_db()
    for user in db["users"]:
        if user["user_id"] == user_id and user.get("active", True):
            return user
    return None


def login_required(fn: Callable[..., Any]) -> Callable[..., Any]:
    """Decorator enforcing an authenticated Flask session."""

    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        user = get_current_user()
        if not user:
            return jsonify({"error": "Authentication required. Please log in."}), 401
        return fn(*args, **kwargs)

    return wrapper


def admin_required(fn: Callable[..., Any]) -> Callable[..., Any]:
    """Decorator enforcing an authenticated admin Flask session."""

    @wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        user = get_current_user()
        if not user:
            return jsonify({"error": "Authentication required. Please log in."}), 401
        if user.get("role") != "admin":
            return jsonify({"error": "Administrator privileges required."}), 403
        return fn(*args, **kwargs)

    return wrapper


def _next_user_id(users: list[Dict[str, Any]]) -> str:
    max_num = 100
    for u in users:
        uid = str(u.get("user_id", ""))
        if uid.startswith("USR-"):
            try:
                max_num = max(max_num, int(uid.split("-")[1]))
            except (IndexError, ValueError):
                pass
    return f"USR-{max_num + 1}"


@auth_bp.route("/register", methods=["POST"])
def register():
    """Register a new student account with secure password hashing."""
    payload = request.get_json(silent=True) or {}
    name = str(payload.get("name", "")).strip()
    email = str(payload.get("email", "")).strip().lower()
    student_id = str(payload.get("student_id", "")).strip().upper()
    department = str(payload.get("department", "")).strip()
    password = str(payload.get("password", ""))

    if len(name) < 2:
        return jsonify({"error": "Full name must be at least 2 characters."}), 400
    if not EMAIL_REGEX.match(email):
        return jsonify({"error": "Please provide a valid email address."}), 400
    if len(student_id) < 3:
        return jsonify({"error": "Student ID / Roll Number must be at least 3 characters."}), 400
    if len(department) < 2:
        return jsonify({"error": "Department is required."}), 400
    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters long."}), 400

    def _create_user(db: Dict[str, Any]) -> Dict[str, Any]:
        for existing in db["users"]:
            if existing["email"].lower() == email:
                raise ValueError("An account with this email already exists.")
            if existing.get("student_id", "").upper() == student_id:
                raise ValueError("This Student ID is already registered.")

        new_user = {
            "user_id": _next_user_id(db["users"]),
            "name": name,
            "email": email,
            "student_id": student_id,
            "department": department,
            "role": "student",
            "active": True,
            "password_hash": generate_password_hash(password),
            "created_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
        db["users"].append(new_user)
        return new_user

    try:
        created = update_db(_create_user)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 409

    session["user_id"] = created["user_id"]
    session["role"] = created["role"]
    session["name"] = created["name"]
    session["email"] = created["email"]

    return (
        jsonify(
            {
                "message": "Registration successful. Welcome to Smart Campus!",
                "user": sanitize_user(created),
            }
        ),
        201,
    )


@auth_bp.route("/login", methods=["POST"])
def login():
    """Authenticate a student or admin user and establish a Flask session."""
    payload = request.get_json(silent=True) or {}
    email = str(payload.get("email", "")).strip().lower()
    password = str(payload.get("password", ""))
    expected_role = str(payload.get("role", "")).strip().lower()

    if not email or not password:
        return jsonify({"error": "Email and password are required."}), 400

    db = load_db()
    matched_user = None
    for user in db["users"]:
        if user["email"].lower() == email:
            matched_user = user
            break

    if not matched_user or not check_password_hash(matched_user.get("password_hash", ""), password):
        return jsonify({"error": "Invalid email or password."}), 401

    if not matched_user.get("active", True):
        return jsonify({"error": "Your account has been deactivated by an administrator."}), 403

    if expected_role in ("student", "admin") and matched_user.get("role") != expected_role:
        return (
            jsonify(
                {
                    "error": f"This account is registered as '{matched_user.get('role')}'. "
                    f"Please use the {matched_user.get('role').title()} login tab."
                }
            ),
            403,
        )

    session["user_id"] = matched_user["user_id"]
    session["role"] = matched_user["role"]
    session["name"] = matched_user["name"]
    session["email"] = matched_user["email"]

    return (
        jsonify(
            {
                "message": f"Welcome back, {matched_user['name']}!",
                "user": sanitize_user(matched_user),
            }
        ),
        200,
    )


@auth_bp.route("/logout", methods=["POST"])
def logout():
    """Clear the active Flask user session."""
    session.clear()
    return jsonify({"message": "Logged out successfully."}), 200


@auth_bp.route("/me", methods=["GET"])
def me():
    """Return the authenticated user's profile or unauthenticated state."""
    user = get_current_user()
    if not user:
        return jsonify({"authenticated": False, "user": None}), 200
    return jsonify({"authenticated": True, "user": sanitize_user(user)}), 200
