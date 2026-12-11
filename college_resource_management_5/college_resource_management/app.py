"""Main Flask application entry point for the Smart College Resource Management System."""

from __future__ import annotations

import datetime
import os
from collections import Counter
from typing import Any, Dict

from flask import Flask, jsonify, request, send_from_directory

from backend.auth import admin_required, auth_bp, get_current_user, login_required, sanitize_user
from backend.bookings import bookings_bp
from backend.resources import VALID_TYPES, resources_bp
from backend.storage import ensure_db_exists, load_db, update_db

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")


def create_app() -> Flask:
    """Create and configure the Flask application instance."""
    app = Flask(__name__, static_folder=FRONTEND_DIR, static_url_path="")
    app.secret_key = os.environ.get(
        "FLASK_SECRET_KEY",
        "smart-campus-3d-resource-mgmt-secret-key-2026",
    )
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

    ensure_db_exists()

    app.register_blueprint(auth_bp)
    app.register_blueprint(resources_bp)
    app.register_blueprint(bookings_bp)

    # ------------------------------------------------------------------
    # Frontend Page Routes (supports clean paths & .html links)
    # ------------------------------------------------------------------
    pages = (
        "index.html",
        "login.html",
        "register.html",
        "dashboard.html",
        "resources.html",
        "bookings.html",
        "admin.html",
    )

    @app.route("/")
    def index_page():
        return send_from_directory(FRONTEND_DIR, "index.html")

    @app.route("/<path:page_name>")
    def serve_frontend(page_name: str):
        if page_name in pages:
            return send_from_directory(FRONTEND_DIR, page_name)
        html_candidate = f"{page_name}.html"
        if html_candidate in pages:
            return send_from_directory(FRONTEND_DIR, html_candidate)
        file_path = os.path.join(FRONTEND_DIR, page_name)
        if os.path.isfile(file_path):
            return send_from_directory(FRONTEND_DIR, page_name)
        if page_name.startswith("api/"):
            return jsonify({"error": "API endpoint not found."}), 404
        return send_from_directory(FRONTEND_DIR, "index.html")

    # ------------------------------------------------------------------
    # Public Landing Page Live Metrics
    # ------------------------------------------------------------------
    @app.route("/api/public/stats", methods=["GET"])
    def public_stats():
        db = load_db()
        resources = db["resources"]
        available = sum(1 for r in resources if r.get("availability_status") == "Available")
        total_capacity = sum(int(r.get("capacity", 0)) for r in resources)
        students = sum(1 for u in db["users"] if u.get("role") == "student")
        approved_bookings = sum(1 for b in db["bookings"] if b.get("status") == "Approved")
        return (
            jsonify(
                {
                    "total_resources": len(resources),
                    "available_resources": available,
                    "total_capacity": total_capacity,
                    "active_students": students,
                    "approved_bookings": approved_bookings,
                }
            ),
            200,
        )

    # ------------------------------------------------------------------
    # Student Dashboard Statistics API
    # ------------------------------------------------------------------
    @app.route("/api/dashboard/stats", methods=["GET"])
    @login_required
    def dashboard_stats():
        user = get_current_user()
        assert user is not None

        db = load_db()
        today_str = datetime.date.today().isoformat()
        resources = db["resources"]
        available_resources = [r for r in resources if r.get("availability_status") == "Available"]

        user_bookings = [
            b for b in db["bookings"] if b.get("user_id") == user["user_id"]
        ]
        if user.get("role") == "admin":
            scoped_bookings = list(db["bookings"])
        else:
            scoped_bookings = user_bookings

        currently_booked = [b for b in scoped_bookings if b.get("status") == "Approved"]
        upcoming_bookings = sorted(
            [
                b
                for b in scoped_bookings
                if b.get("status") in ("Approved", "Pending") and b.get("date", "") >= today_str
            ],
            key=lambda b: (b.get("date", ""), b.get("start_time", "")),
        )
        pending_requests = [b for b in scoped_bookings if b.get("status") == "Pending"]

        waitlist_entries = []
        for rid, queue in db.get("waiting_lists", {}).items():
            for idx, entry in enumerate(queue):
                if entry.get("user_id") == user["user_id"]:
                    waitlist_entries.append({**entry, "position": idx + 1})

        # Distribution by resource type for charts
        type_counts = {t: 0 for t in VALID_TYPES}
        for res in resources:
            rtype = res.get("type", "")
            if rtype in type_counts:
                type_counts[rtype] += 1

        booking_type_counts = {t: 0 for t in VALID_TYPES}
        for bkg in scoped_bookings:
            rtype = bkg.get("resource_type", "")
            if rtype in booking_type_counts and bkg.get("status") != "Cancelled":
                booking_type_counts[rtype] += 1

        status_counts = Counter(b.get("status", "Pending") for b in scoped_bookings)

        recent_activity = sorted(
            scoped_bookings,
            key=lambda b: b.get("created_at", ""),
            reverse=True,
        )[:6]

        return (
            jsonify(
                {
                    "user": sanitize_user(user),
                    "metrics": {
                        "total_resources": len(resources),
                        "total_available_resources": len(available_resources),
                        "currently_booked": len(currently_booked),
                        "upcoming_bookings": len(upcoming_bookings),
                        "pending_requests": len(pending_requests),
                        "waitlist_count": len(waitlist_entries),
                    },
                    "charts": {
                        "resources_by_type": type_counts,
                        "bookings_by_type": booking_type_counts,
                        "bookings_by_status": {
                            "Approved": status_counts.get("Approved", 0),
                            "Pending": status_counts.get("Pending", 0),
                            "Rejected": status_counts.get("Rejected", 0),
                            "Cancelled": status_counts.get("Cancelled", 0),
                        },
                    },
                    "upcoming_list": upcoming_bookings[:6],
                    "recent_activity": recent_activity,
                    "waitlist_entries": waitlist_entries,
                }
            ),
            200,
        )

    # ------------------------------------------------------------------
    # Admin Overview & Student Management APIs
    # ------------------------------------------------------------------
    @app.route("/api/admin/overview", methods=["GET"])
    @admin_required
    def admin_overview():
        db = load_db()
        resources = db["resources"]
        bookings = db["bookings"]
        students = [sanitize_user(u) for u in db["users"] if u.get("role") == "student"]
        waitlists = db.get("waiting_lists", {})

        status_counter = Counter(b.get("status") for b in bookings)
        available_count = sum(1 for r in resources if r.get("availability_status") == "Available")

        # Utilization computation per resource
        approved_per_res = Counter(
            b["resource_id"] for b in bookings if b.get("status") == "Approved"
        )
        pending_per_res = Counter(
            b["resource_id"] for b in bookings if b.get("status") == "Pending"
        )

        utilization = []
        for res in resources:
            rid = res["resource_id"]
            slots_total = max(len(res.get("available_slots", [])), 1)
            approved_cnt = approved_per_res.get(rid, 0)
            pct = min(100, round((approved_cnt / slots_total) * 100))
            utilization.append(
                {
                    "resource_id": rid,
                    "name": res["name"],
                    "type": res["type"],
                    "capacity": res["capacity"],
                    "availability_status": res["availability_status"],
                    "approved_bookings": approved_cnt,
                    "pending_bookings": pending_per_res.get(rid, 0),
                    "waitlist_size": len(waitlists.get(rid, [])),
                    "utilization_pct": pct,
                }
            )

        total_waitlisted = sum(len(q) for q in waitlists.values())

        return (
            jsonify(
                {
                    "summary": {
                        "total_resources": len(resources),
                        "available_resources": available_count,
                        "unavailable_resources": len(resources) - available_count,
                        "total_students": len(students),
                        "total_bookings": len(bookings),
                        "pending_bookings": status_counter.get("Pending", 0),
                        "approved_bookings": status_counter.get("Approved", 0),
                        "rejected_bookings": status_counter.get("Rejected", 0),
                        "cancelled_bookings": status_counter.get("Cancelled", 0),
                        "total_waitlisted": total_waitlisted,
                    },
                    "utilization": utilization,
                }
            ),
            200,
        )

    @app.route("/api/admin/students", methods=["GET"])
    @admin_required
    def list_students():
        db = load_db()
        booking_counts = Counter(b.get("user_id") for b in db["bookings"])
        students = []
        for u in db["users"]:
            if u.get("role") == "student":
                item = sanitize_user(u)
                item["total_bookings"] = booking_counts.get(u["user_id"], 0)
                students.append(item)
        return jsonify({"students": students, "total": len(students)}), 200

    @app.route("/api/admin/students/<user_id>/toggle", methods=["PUT"])
    @admin_required
    def toggle_student_status(user_id: str):
        uid = user_id.strip().upper()

        def _toggle(db: Dict[str, Any]) -> Dict[str, Any]:
            for u in db["users"]:
                if u["user_id"] == uid and u.get("role") == "student":
                    u["active"] = not u.get("active", True)
                    return sanitize_user(u)
            raise LookupError(f"Student '{uid}' not found.")

        try:
            updated = update_db(_toggle)
        except LookupError as exc:
            return jsonify({"error": str(exc)}), 404

        state_label = "activated" if updated["active"] else "deactivated"
        return jsonify({"message": f"Student {updated['name']} {state_label}.", "student": updated}), 200

    @app.route("/api/admin/students/<user_id>", methods=["DELETE"])
    @admin_required
    def delete_student(user_id: str):
        uid = user_id.strip().upper()

        def _remove(db: Dict[str, Any]) -> Dict[str, Any]:
            target = next((u for u in db["users"] if u["user_id"] == uid and u.get("role") == "student"), None)
            if not target:
                raise LookupError(f"Student '{uid}' not found.")
            db["users"] = [u for u in db["users"] if u["user_id"] != uid]
            for bkg in db["bookings"]:
                if bkg["user_id"] == uid and bkg["status"] in ("Pending", "Approved"):
                    bkg["status"] = "Cancelled"
                    bkg["admin_note"] = "Student account removed by administrator."
            for rid in list(db["waiting_lists"].keys()):
                db["waiting_lists"][rid] = [
                    w for w in db["waiting_lists"][rid] if w.get("user_id") != uid
                ]
                if not db["waiting_lists"][rid]:
                    db["waiting_lists"].pop(rid, None)
            return sanitize_user(target)

        try:
            removed = update_db(_remove)
        except LookupError as exc:
            return jsonify({"error": str(exc)}), 404

        return jsonify({"message": f"Student '{removed['name']}' removed.", "user_id": uid}), 200

    @app.errorhandler(404)
    def handle_404(err: Any):
        if request.path.startswith("/api/"):
            return jsonify({"error": "Requested API resource not found."}), 404
        return send_from_directory(FRONTEND_DIR, "index.html")

    @app.errorhandler(500)
    def handle_500(err: Any):
        return jsonify({"error": "Internal server error."}), 500

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
