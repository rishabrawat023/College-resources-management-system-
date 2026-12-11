"""Booking management, conflict detection, and deque-based waiting lists."""

from __future__ import annotations

import datetime
from collections import deque
from typing import Any, Deque, Dict, List

from flask import Blueprint, jsonify, request

from backend.auth import admin_required, get_current_user, login_required
from backend.resources import (
    get_resource_by_id_hash,
    is_slot_free,
    parse_time_to_minutes,
    recommend_resources,
)
from backend.storage import load_db, update_db

bookings_bp = Blueprint("bookings", __name__, url_prefix="/api")


def _next_booking_id(bookings: List[Dict[str, Any]]) -> str:
    max_num = 1000
    for bkg in bookings:
        bid = str(bkg.get("booking_id", ""))
        if bid.startswith("BKG-"):
            try:
                max_num = max(max_num, int(bid.split("-")[1]))
            except (IndexError, ValueError):
                pass
    return f"BKG-{max_num + 1}"


def _next_wait_id(waiting_lists: Dict[str, List[Dict[str, Any]]]) -> str:
    max_num = 500
    for queue_items in waiting_lists.values():
        for entry in queue_items:
            wid = str(entry.get("wait_id", ""))
            if wid.startswith("WAIT-"):
                try:
                    max_num = max(max_num, int(wid.split("-")[1]))
                except (IndexError, ValueError):
                    pass
    return f"WAIT-{max_num + 1}"


# ---------------------------------------------------------------------------
# DSA 5: Queue using collections.deque for Resource Waiting Lists
# ---------------------------------------------------------------------------
def get_waitlist_deque(db: Dict[str, Any], resource_id: str) -> Deque[Dict[str, Any]]:
    """Load the waiting list for a resource into a collections.deque FIFO queue."""
    items = db.get("waiting_lists", {}).get(resource_id, [])
    return deque(items)


def save_waitlist_deque(db: Dict[str, Any], resource_id: str, queue: Deque[Dict[str, Any]]) -> None:
    """Persist a collections.deque back into JSON-serializable waiting_lists."""
    if queue:
        db["waiting_lists"][resource_id] = list(queue)
    else:
        db["waiting_lists"].pop(resource_id, None)


@bookings_bp.route("/bookings", methods=["GET"])
@login_required
def list_bookings():
    """Return bookings for the current student, or all bookings for an admin."""
    user = get_current_user()
    assert user is not None

    db = load_db()
    bookings = list(db["bookings"])

    if user.get("role") != "admin":
        bookings = [b for b in bookings if b.get("user_id") == user["user_id"]]

    status_filter = request.args.get("status", "").strip()
    if status_filter and status_filter.lower() != "all":
        bookings = [b for b in bookings if b.get("status", "").lower() == status_filter.lower()]

    bookings.sort(key=lambda b: (b.get("date", ""), b.get("start_time", "")), reverse=True)
    return jsonify({"bookings": bookings, "total": len(bookings)}), 200


@bookings_bp.route("/bookings", methods=["POST"])
@login_required
def create_booking():
    """Create a booking request after validating availability, capacity, and time conflicts."""
    user = get_current_user()
    assert user is not None

    payload = request.get_json(silent=True) or {}
    resource_id = str(payload.get("resource_id", "")).strip().upper()
    date_str = str(payload.get("date", "")).strip()
    start_time = str(payload.get("start_time", "")).strip()
    end_time = str(payload.get("end_time", "")).strip()
    purpose = str(payload.get("purpose", "")).strip()

    try:
        attendees = int(payload.get("attendees", 1))
    except (TypeError, ValueError):
        return jsonify({"error": "Expected attendees must be a valid integer."}), 400

    if not resource_id or not date_str or not start_time or not end_time:
        return jsonify({"error": "Resource, date, start time, and end time are required."}), 400
    if len(purpose) < 3:
        return jsonify({"error": "Please enter a brief booking purpose (at least 3 characters)."}), 400
    if attendees <= 0:
        return jsonify({"error": "Expected attendees must be at least 1."}), 400

    try:
        booking_date = datetime.date.fromisoformat(date_str)
    except ValueError:
        return jsonify({"error": "Invalid date format. Expected YYYY-MM-DD."}), 400

    if booking_date < datetime.date.today():
        return jsonify({"error": "Cannot book a resource for a past date."}), 400

    try:
        start_min = parse_time_to_minutes(start_time)
        end_min = parse_time_to_minutes(end_time)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    if start_min >= end_min:
        return jsonify({"error": "End time must be strictly after start time."}), 400
    if end_min - start_min < 30:
        return jsonify({"error": "Minimum booking duration is 30 minutes."}), 400

    db = load_db()
    resource = get_resource_by_id_hash(resource_id, db["resources"])
    if not resource:
        return jsonify({"error": f"Resource '{resource_id}' was not found."}), 404

    if attendees > int(resource["capacity"]):
        alternatives = recommend_resources(
            db=db,
            required_capacity=attendees,
            preferred_type=resource["type"],
            date_str=date_str,
            start_time=start_time,
            end_time=end_time,
            exclude_resource_id=resource_id,
        )
        return (
            jsonify(
                {
                    "error": (
                        f"Capacity exceeded: '{resource['name']}' holds at most "
                        f"{resource['capacity']} people, but {attendees} were requested."
                    ),
                    "recommendations": alternatives,
                }
            ),
            400,
        )

    if resource.get("availability_status") != "Available":
        alternatives = recommend_resources(
            db=db,
            required_capacity=attendees,
            preferred_type=resource["type"],
            date_str=date_str,
            start_time=start_time,
            end_time=end_time,
            exclude_resource_id=resource_id,
        )
        return (
            jsonify(
                {
                    "error": (
                        f"'{resource['name']}' is currently '{resource['availability_status']}' "
                        "and cannot be booked directly."
                    ),
                    "can_join_waitlist": True,
                    "recommendations": alternatives,
                }
            ),
            409,
        )

    def _insert_booking(live_db: Dict[str, Any]) -> Dict[str, Any]:
        live_res = get_resource_by_id_hash(resource_id, live_db["resources"])
        if not live_res or live_res.get("availability_status") != "Available":
            raise PermissionError("Resource is no longer available.")

        free, conflicts = is_slot_free(
            live_db["bookings"], resource_id, date_str, start_time, end_time
        )
        if not free:
            raise FileExistsError(
                f"Time conflict with existing booking {conflicts[0]['booking_id']} "
                f"({conflicts[0]['start_time']}-{conflicts[0]['end_time']})."
            )

        new_booking = {
            "booking_id": _next_booking_id(live_db["bookings"]),
            "resource_id": live_res["resource_id"],
            "resource_name": live_res["name"],
            "resource_type": live_res["type"],
            "user_id": user["user_id"],
            "user_name": user["name"],
            "user_email": user["email"],
            "date": date_str,
            "start_time": start_time,
            "end_time": end_time,
            "attendees": attendees,
            "purpose": purpose,
            "status": "Pending",
            "admin_note": "",
            "created_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
        live_db["bookings"].append(new_booking)
        return new_booking

    try:
        created = update_db(_insert_booking)
    except PermissionError as exc:
        return jsonify({"error": str(exc), "can_join_waitlist": True}), 409
    except FileExistsError as exc:
        alternatives = recommend_resources(
            db=load_db(),
            required_capacity=attendees,
            preferred_type=resource["type"],
            date_str=date_str,
            start_time=start_time,
            end_time=end_time,
            exclude_resource_id=resource_id,
        )
        return (
            jsonify(
                {
                    "error": str(exc),
                    "can_join_waitlist": True,
                    "recommendations": alternatives,
                }
            ),
            409,
        )

    return (
        jsonify(
            {
                "message": (
                    f"Booking request {created['booking_id']} submitted for {created['resource_name']}. "
                    "Status: Pending approval."
                ),
                "booking": created,
            }
        ),
        201,
    )


@bookings_bp.route("/bookings/<booking_id>/cancel", methods=["PUT"])
@login_required
def cancel_booking(booking_id: str):
    """Cancel an existing booking (owner student or admin)."""
    user = get_current_user()
    assert user is not None
    bid = booking_id.strip().upper()

    def _cancel(db: Dict[str, Any]) -> Dict[str, Any]:
        target = next((b for b in db["bookings"] if b["booking_id"] == bid), None)
        if not target:
            raise LookupError(f"Booking '{bid}' not found.")

        if user.get("role") != "admin" and target.get("user_id") != user["user_id"]:
            raise PermissionError("You can only cancel your own bookings.")

        if target["status"] in ("Cancelled", "Rejected"):
            raise ValueError(f"Booking '{bid}' is already {target['status'].lower()}.")

        target["status"] = "Cancelled"
        if user.get("role") == "admin" and not target.get("admin_note"):
            target["admin_note"] = "Cancelled by administrator."

        queue = get_waitlist_deque(db, target["resource_id"])
        next_in_queue = queue[0] if queue else None
        return {"booking": target, "next_waiter": next_in_queue, "waitlist_size": len(queue)}

    try:
        result = update_db(_cancel)
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except PermissionError as exc:
        return jsonify({"error": str(exc)}), 403
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    return (
        jsonify(
            {
                "message": f"Booking {bid} has been cancelled.",
                "booking": result["booking"],
                "next_waiter": result["next_waiter"],
                "waitlist_size": result["waitlist_size"],
            }
        ),
        200,
    )


@bookings_bp.route("/bookings/<booking_id>/status", methods=["PUT"])
@admin_required
def update_booking_status(booking_id: str):
    """Approve or reject a booking request (Admin only)."""
    bid = booking_id.strip().upper()
    payload = request.get_json(silent=True) or {}
    new_status = str(payload.get("status", "")).strip().title()
    admin_note = str(payload.get("admin_note", "")).strip()

    if new_status not in ("Approved", "Rejected"):
        return jsonify({"error": "Status must be 'Approved' or 'Rejected'."}), 400

    def _update_status(db: Dict[str, Any]) -> Dict[str, Any]:
        target = next((b for b in db["bookings"] if b["booking_id"] == bid), None)
        if not target:
            raise LookupError(f"Booking '{bid}' not found.")

        if target["status"] == "Cancelled":
            raise ValueError("Cannot update a booking that was already cancelled.")

        if new_status == "Approved":
            resource = get_resource_by_id_hash(target["resource_id"], db["resources"])
            if not resource or resource.get("availability_status") != "Available":
                raise ValueError("Cannot approve: the associated resource is currently unavailable.")
            free, conflicts = is_slot_free(
                db["bookings"],
                target["resource_id"],
                target["date"],
                target["start_time"],
                target["end_time"],
                exclude_booking_id=bid,
            )
            if not free:
                raise FileExistsError(
                    f"Cannot approve due to overlap with {conflicts[0]['booking_id']}."
                )

        target["status"] = new_status
        target["admin_note"] = admin_note or f"{new_status} by administrator."
        return target

    try:
        updated = update_db(_update_status)
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except FileExistsError as exc:
        return jsonify({"error": str(exc)}), 409
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    return (
        jsonify(
            {
                "message": f"Booking {bid} marked as {new_status}.",
                "booking": updated,
            }
        ),
        200,
    )


@bookings_bp.route("/waitlist", methods=["GET"])
@login_required
def get_waitlists():
    """View waiting list queues (all for admin, or user's queued entries + counts for student)."""
    user = get_current_user()
    assert user is not None

    db = load_db()
    resource_id = request.args.get("resource_id", "").strip().upper()
    waitlists = db.get("waiting_lists", {})

    if resource_id:
        queue = get_waitlist_deque(db, resource_id)
        entries = list(queue)
        if user.get("role") != "admin":
            entries = [
                {"position": idx + 1, **item}
                for idx, item in enumerate(queue)
                if item.get("user_id") == user["user_id"]
            ]
        return jsonify({"resource_id": resource_id, "queue": entries, "total": len(queue)}), 200

    if user.get("role") == "admin":
        formatted = []
        for rid, items in waitlists.items():
            res = get_resource_by_id_hash(rid, db["resources"])
            formatted.append(
                {
                    "resource_id": rid,
                    "resource_name": res["name"] if res else rid,
                    "queue": items,
                    "size": len(items),
                }
            )
        return jsonify({"waitlists": formatted}), 200

    my_entries = []
    for rid in waitlists:
        queue = get_waitlist_deque(db, rid)
        res = get_resource_by_id_hash(rid, db["resources"])
        for idx, entry in enumerate(queue):
            if entry.get("user_id") == user["user_id"]:
                my_entries.append(
                    {
                        **entry,
                        "resource_name": res["name"] if res else rid,
                        "position": idx + 1,
                        "queue_size": len(queue),
                    }
                )
    return jsonify({"waitlists": my_entries}), 200


@bookings_bp.route("/waitlist", methods=["POST"])
@login_required
def join_waitlist():
    """Enqueue the current user into a resource's FIFO deque waiting list."""
    user = get_current_user()
    assert user is not None

    payload = request.get_json(silent=True) or {}
    resource_id = str(payload.get("resource_id", "")).strip().upper()
    preferred_date = str(payload.get("preferred_date") or payload.get("date") or "").strip()
    start_time = str(payload.get("start_time", "10:00")).strip()
    end_time = str(payload.get("end_time", "12:00")).strip()
    purpose = str(payload.get("purpose", "Priority slot request")).strip()

    try:
        attendees = int(payload.get("attendees", 1))
    except (TypeError, ValueError):
        attendees = 1

    if not resource_id:
        return jsonify({"error": "resource_id is required."}), 400

    def _enqueue(db: Dict[str, Any]) -> Dict[str, Any]:
        res = get_resource_by_id_hash(resource_id, db["resources"])
        if not res:
            raise LookupError(f"Resource '{resource_id}' not found.")

        queue = get_waitlist_deque(db, resource_id)
        for existing in queue:
            if existing.get("user_id") == user["user_id"]:
                raise ValueError("You are already in the waiting list for this resource.")

        entry = {
            "wait_id": _next_wait_id(db["waiting_lists"]),
            "resource_id": resource_id,
            "user_id": user["user_id"],
            "user_name": user["name"],
            "user_email": user["email"],
            "preferred_date": preferred_date or datetime.date.today().isoformat(),
            "start_time": start_time,
            "end_time": end_time,
            "attendees": attendees,
            "purpose": purpose,
            "joined_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }
        queue.append(entry)
        save_waitlist_deque(db, resource_id, queue)
        return {"entry": entry, "position": len(queue), "resource_name": res["name"]}

    try:
        res_info = update_db(_enqueue)
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 409

    return (
        jsonify(
            {
                "message": (
                    f"Added to waiting list for {res_info['resource_name']} "
                    f"(Queue position #{res_info['position']})."
                ),
                "entry": res_info["entry"],
                "position": res_info["position"],
            }
        ),
        201,
    )


@bookings_bp.route("/waitlist/<resource_id>", methods=["DELETE"])
@login_required
def leave_waitlist(resource_id: str):
    """Remove the current user from a resource's waiting list."""
    user = get_current_user()
    assert user is not None
    rid = resource_id.strip().upper()

    def _remove(db: Dict[str, Any]) -> bool:
        queue = get_waitlist_deque(db, rid)
        filtered = deque(item for item in queue if item.get("user_id") != user["user_id"])
        if len(filtered) == len(queue):
            return False
        save_waitlist_deque(db, rid, filtered)
        return True

    removed = update_db(_remove)
    if not removed:
        return jsonify({"error": "You are not currently in the waiting list for this resource."}), 404

    return jsonify({"message": f"Removed from waiting list for {rid}."}), 200


@bookings_bp.route("/waitlist/<resource_id>/promote", methods=["POST"])
@admin_required
def promote_waitlist_next(resource_id: str):
    """Pop the first student from the collections.deque queue (Admin only)."""
    rid = resource_id.strip().upper()

    def _pop_left(db: Dict[str, Any]) -> Dict[str, Any]:
        queue = get_waitlist_deque(db, rid)
        if not queue:
            raise LookupError(f"Waiting list for '{rid}' is empty.")
        next_student = queue.popleft()
        save_waitlist_deque(db, rid, queue)
        return {"promoted": next_student, "remaining": len(queue)}

    try:
        result = update_db(_pop_left)
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404

    return (
        jsonify(
            {
                "message": f"Dequeued {result['promoted']['user_name']} from {rid} waiting list.",
                "promoted": result["promoted"],
                "remaining": result["remaining"],
            }
        ),
        200,
    )
