"""Resource management, DSA search/sort/hash-lookup, and smart recommendations."""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from flask import Blueprint, jsonify, request

from backend.auth import admin_required
from backend.storage import load_db, update_db

resources_bp = Blueprint("resources", __name__, url_prefix="/api/resources")

VALID_TYPES = ("Classroom", "Computer Lab", "Seminar Hall", "Auditorium")
VALID_STATUSES = ("Available", "Unavailable", "Maintenance")


def normalize_resource_type(raw_type: str) -> str:
    """Normalize singular/plural variations to canonical resource type names."""
    mapping = {
        "classroom": "Classroom",
        "classrooms": "Classroom",
        "computer lab": "Computer Lab",
        "computer labs": "Computer Lab",
        "lab": "Computer Lab",
        "seminar hall": "Seminar Hall",
        "seminar halls": "Seminar Hall",
        "auditorium": "Auditorium",
        "auditoriums": "Auditorium",
    }
    key = raw_type.strip().lower()
    return mapping.get(key, raw_type.strip())


# ---------------------------------------------------------------------------
# DSA 1: Dictionary / Hash Lookup (O(1) average access by Resource ID)
# ---------------------------------------------------------------------------
def build_resource_map(resources: List[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    """Build a dictionary hash table mapping resource_id -> resource object."""
    return {res["resource_id"]: res for res in resources}


def get_resource_by_id_hash(
    resource_id: str, resources: Optional[List[Dict[str, Any]]] = None
) -> Optional[Dict[str, Any]]:
    """Lookup a resource in O(1) time using a dictionary hash map."""
    if resources is None:
        resources = load_db()["resources"]
    resource_map = build_resource_map(resources)
    return resource_map.get(resource_id.strip().upper())


# ---------------------------------------------------------------------------
# DSA 2: Linear Search (O(n) sequential match across multiple fields)
# ---------------------------------------------------------------------------
def linear_search_resources(resources: List[Dict[str, Any]], query: str) -> List[Dict[str, Any]]:
    """Perform sequential linear search across ID, name, type, building, and facilities."""
    term = query.strip().lower()
    if not term:
        return list(resources)

    matches: List[Dict[str, Any]] = []
    for res in resources:
        facilities_str = " ".join(res.get("facilities", [])).lower()
        searchable_fields = (
            res.get("resource_id", "").lower(),
            res.get("name", "").lower(),
            res.get("type", "").lower(),
            res.get("building", "").lower(),
            res.get("description", "").lower(),
            facilities_str,
        )
        if any(term in field for field in searchable_fields):
            matches.append(res)
    return matches


# ---------------------------------------------------------------------------
# DSA 3: Merge Sort (O(n log n) deterministic sorting by capacity or name)
# ---------------------------------------------------------------------------
def _merge_sort(
    items: List[Dict[str, Any]], sort_by: str, reverse: bool
) -> List[Dict[str, Any]]:
    if len(items) <= 1:
        return items

    mid = len(items) // 2
    left = _merge_sort(items[:mid], sort_by, reverse)
    right = _merge_sort(items[mid:], sort_by, reverse)
    return _merge(left, right, sort_by, reverse)


def _merge(
    left: List[Dict[str, Any]],
    right: List[Dict[str, Any]],
    sort_by: str,
    reverse: bool,
) -> List[Dict[str, Any]]:
    merged: List[Dict[str, Any]] = []
    i = 0
    j = 0

    def _key(item: Dict[str, Any]) -> Any:
        if sort_by == "capacity":
            return int(item.get("capacity", 0))
        return str(item.get("name", "")).lower()

    while i < len(left) and j < len(right):
        left_val = _key(left[i])
        right_val = _key(right[j])
        take_left = left_val >= right_val if reverse else left_val <= right_val
        if take_left:
            merged.append(left[i])
            i += 1
        else:
            merged.append(right[j])
            j += 1

    merged.extend(left[i:])
    merged.extend(right[j:])
    return merged


def sort_resources(
    resources: List[Dict[str, Any]], sort_by: str = "capacity", order: str = "asc"
) -> List[Dict[str, Any]]:
    """Sort resources using Merge Sort by 'capacity' or 'name'."""
    normalized_by = sort_by.strip().lower() if sort_by else "capacity"
    if normalized_by not in ("capacity", "name"):
        normalized_by = "capacity"
    reverse = order.strip().lower() == "desc"
    return _merge_sort(list(resources), normalized_by, reverse)


# ---------------------------------------------------------------------------
# Time helpers shared with booking conflict checking & recommendations
# ---------------------------------------------------------------------------
def parse_time_to_minutes(time_str: str) -> int:
    """Convert HH:MM 24-hour string to minutes since midnight."""
    parts = time_str.strip().split(":")
    if len(parts) != 2:
        raise ValueError(f"Invalid time format '{time_str}'. Expected HH:MM.")
    hour = int(parts[0])
    minute = int(parts[1])
    if not (0 <= hour <= 23 and 0 <= minute <= 59):
        raise ValueError(f"Time '{time_str}' out of valid 24-hour range.")
    return hour * 60 + minute


def has_time_overlap(start_a: str, end_a: str, start_b: str, end_b: str) -> bool:
    """Return True if [start_a, end_a) overlaps [start_b, end_b)."""
    sa = parse_time_to_minutes(start_a)
    ea = parse_time_to_minutes(end_a)
    sb = parse_time_to_minutes(start_b)
    eb = parse_time_to_minutes(end_b)
    return sa < eb and sb < ea


def is_slot_free(
    bookings: List[Dict[str, Any]],
    resource_id: str,
    date_str: str,
    start_time: str,
    end_time: str,
    exclude_booking_id: Optional[str] = None,
) -> Tuple[bool, List[Dict[str, Any]]]:
    """Check whether a resource has zero active conflicting bookings in the given window."""
    conflicts: List[Dict[str, Any]] = []
    for bkg in bookings:
        if exclude_booking_id and bkg.get("booking_id") == exclude_booking_id:
            continue
        if bkg.get("resource_id") != resource_id:
            continue
        if bkg.get("date") != date_str:
            continue
        if bkg.get("status") not in ("Approved", "Pending"):
            continue
        if has_time_overlap(bkg["start_time"], bkg["end_time"], start_time, end_time):
            conflicts.append(bkg)
    return (len(conflicts) == 0, conflicts)


# ---------------------------------------------------------------------------
# DSA 4: Smart Closest-Capacity Recommendation System
# ---------------------------------------------------------------------------
def recommend_resources(
    db: Dict[str, Any],
    required_capacity: int,
    preferred_type: str = "",
    required_facilities: Optional[List[str]] = None,
    date_str: str = "",
    start_time: str = "",
    end_time: str = "",
    exclude_resource_id: str = "",
) -> List[Dict[str, Any]]:
    """Recommend closest-capacity available resources matching constraints."""
    normalized_type = normalize_resource_type(preferred_type) if preferred_type else ""
    req_facs = {f.strip().lower() for f in (required_facilities or []) if f.strip()}

    candidates: List[Tuple[Tuple[int, int, int, int], Dict[str, Any]]] = []
    for res in db["resources"]:
        if exclude_resource_id and res["resource_id"] == exclude_resource_id:
            continue
        if res.get("availability_status") != "Available":
            continue
        if int(res.get("capacity", 0)) < required_capacity:
            continue

        if date_str and start_time and end_time:
            free, _ = is_slot_free(db["bookings"], res["resource_id"], date_str, start_time, end_time)
            if not free:
                continue

        res_facs = {f.lower() for f in res.get("facilities", [])}
        missing_facs = len(req_facs - res_facs)
        type_penalty = 0 if (not normalized_type or res.get("type") == normalized_type) else 1
        capacity_delta = int(res["capacity"]) - required_capacity

        # Rank by: 1) all requested facilities present, 2) preferred type match, 3) closest capacity
        score_tuple = (missing_facs, type_penalty, capacity_delta, int(res["capacity"]))
        enriched = dict(res)
        enriched["capacity_fit_delta"] = capacity_delta
        enriched["match_reason"] = (
            f"Closest fit (+{capacity_delta} seats)"
            if capacity_delta > 0
            else "Exact capacity match"
        )
        candidates.append((score_tuple, enriched))

    candidates.sort(key=lambda item: item[0])
    return [item[1] for item in candidates[:5]]


def _next_resource_id(resources: List[Dict[str, Any]], res_type: str) -> str:
    prefix_map = {
        "Classroom": 100,
        "Computer Lab": 200,
        "Seminar Hall": 300,
        "Auditorium": 400,
    }
    base = prefix_map.get(res_type, 500)
    used_nums = set()
    for res in resources:
        rid = str(res.get("resource_id", ""))
        if rid.startswith("RES-"):
            try:
                used_nums.add(int(rid.split("-")[1]))
            except (IndexError, ValueError):
                pass
    candidate = base + 1
    while candidate in used_nums:
        candidate += 1
    return f"RES-{candidate}"


@resources_bp.route("", methods=["GET"])
def list_resources():
    """List, search (Linear Search), filter, and sort (Merge Sort) campus resources."""
    db = load_db()
    resources = list(db["resources"])

    search_query = request.args.get("search", "").strip()
    type_filter = request.args.get("type", "").strip()
    status_filter = request.args.get("status", "").strip()
    sort_by = request.args.get("sort_by", "").strip()
    order = request.args.get("order", "asc").strip()

    if search_query:
        resources = linear_search_resources(resources, search_query)

    if type_filter and type_filter.lower() != "all":
        canonical_type = normalize_resource_type(type_filter)
        resources = [r for r in resources if r.get("type") == canonical_type]

    if status_filter and status_filter.lower() != "all":
        resources = [
            r for r in resources if r.get("availability_status", "").lower() == status_filter.lower()
        ]

    if sort_by:
        resources = sort_resources(resources, sort_by=sort_by, order=order)

    waitlists = db.get("waiting_lists", {})
    enriched = []
    for res in resources:
        item = dict(res)
        item["waitlist_count"] = len(waitlists.get(res["resource_id"], []))
        enriched.append(item)

    return jsonify({"resources": enriched, "total": len(enriched)}), 200


@resources_bp.route("/recommend", methods=["GET", "POST"])
def recommend_endpoint():
    """Recommend closest-capacity available resources based on user requirements."""
    if request.method == "POST":
        payload = request.get_json(silent=True) or {}
    else:
        payload = request.args

    try:
        required_capacity = int(payload.get("capacity", 1))
    except (TypeError, ValueError):
        return jsonify({"error": "Capacity must be a positive integer."}), 400

    if required_capacity <= 0:
        return jsonify({"error": "Capacity must be greater than zero."}), 400

    preferred_type = str(payload.get("type", "")).strip()
    date_str = str(payload.get("date", "")).strip()
    start_time = str(payload.get("start_time", "")).strip()
    end_time = str(payload.get("end_time", "")).strip()

    raw_facilities = payload.get("facilities", "")
    if isinstance(raw_facilities, list):
        facilities = [str(f).strip() for f in raw_facilities]
    else:
        facilities = [f.strip() for f in str(raw_facilities).split(",") if f.strip()]

    if (start_time or end_time) and not (date_str and start_time and end_time):
        return jsonify({"error": "Provide date, start_time, and end_time together to check slot availability."}), 400

    if start_time and end_time:
        try:
            if parse_time_to_minutes(start_time) >= parse_time_to_minutes(end_time):
                return jsonify({"error": "End time must be after start time."}), 400
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

    db = load_db()
    recommendations = recommend_resources(
        db=db,
        required_capacity=required_capacity,
        preferred_type=preferred_type,
        required_facilities=facilities,
        date_str=date_str,
        start_time=start_time,
        end_time=end_time,
    )

    return (
        jsonify(
            {
                "required_capacity": required_capacity,
                "recommendations": recommendations,
                "count": len(recommendations),
            }
        ),
        200,
    )


@resources_bp.route("/<resource_id>", methods=["GET"])
def get_resource(resource_id: str):
    """Retrieve single resource details via O(1) Dictionary / Hash Lookup."""
    db = load_db()
    resource = get_resource_by_id_hash(resource_id, db["resources"])
    if not resource:
        return jsonify({"error": f"Resource '{resource_id}' not found."}), 404

    item = dict(resource)
    item["waitlist_count"] = len(db.get("waiting_lists", {}).get(resource["resource_id"], []))
    item["upcoming_bookings"] = [
        {
            "booking_id": b["booking_id"],
            "date": b["date"],
            "start_time": b["start_time"],
            "end_time": b["end_time"],
            "status": b["status"],
        }
        for b in db["bookings"]
        if b["resource_id"] == resource["resource_id"] and b["status"] in ("Approved", "Pending")
    ]
    return jsonify({"resource": item}), 200


@resources_bp.route("/<resource_id>/availability", methods=["GET"])
def check_resource_availability(resource_id: str):
    """Check whether a resource is available for a specific date and time range."""
    db = load_db()
    resource = get_resource_by_id_hash(resource_id, db["resources"])
    if not resource:
        return jsonify({"error": f"Resource '{resource_id}' not found."}), 404

    date_str = request.args.get("date", "").strip()
    start_time = request.args.get("start_time", "").strip()
    end_time = request.args.get("end_time", "").strip()

    if not date_str:
        return jsonify({"error": "Date parameter (YYYY-MM-DD) is required."}), 400

    day_bookings = [
        {
            "booking_id": b["booking_id"],
            "start_time": b["start_time"],
            "end_time": b["end_time"],
            "status": b["status"],
            "purpose": b.get("purpose", ""),
        }
        for b in db["bookings"]
        if b["resource_id"] == resource["resource_id"]
        and b["date"] == date_str
        and b["status"] in ("Approved", "Pending")
    ]

    if resource.get("availability_status") != "Available":
        return (
            jsonify(
                {
                    "available": False,
                    "reason": f"Resource is currently marked '{resource.get('availability_status')}'.",
                    "booked_slots": day_bookings,
                    "can_join_waitlist": True,
                }
            ),
            200,
        )

    if start_time and end_time:
        try:
            if parse_time_to_minutes(start_time) >= parse_time_to_minutes(end_time):
                return jsonify({"error": "End time must be after start time."}), 400
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        free, conflicts = is_slot_free(
            db["bookings"], resource["resource_id"], date_str, start_time, end_time
        )
        return (
            jsonify(
                {
                    "available": free,
                    "reason": "Time slot is available." if free else "Selected time overlaps an existing booking.",
                    "conflicts": [
                        {
                            "booking_id": c["booking_id"],
                            "start_time": c["start_time"],
                            "end_time": c["end_time"],
                            "status": c["status"],
                        }
                        for c in conflicts
                    ],
                    "booked_slots": day_bookings,
                    "can_join_waitlist": not free,
                }
            ),
            200,
        )

    return (
        jsonify(
            {
                "available": True,
                "booked_slots": day_bookings,
                "available_slots": resource.get("available_slots", []),
            }
        ),
        200,
    )


@resources_bp.route("", methods=["POST"])
@admin_required
def create_resource():
    """Create a new campus resource (Admin only)."""
    payload = request.get_json(silent=True) or {}
    name = str(payload.get("name", "")).strip()
    raw_type = str(payload.get("type", "")).strip()
    res_type = normalize_resource_type(raw_type)
    building = str(payload.get("building", "")).strip()
    floor = str(payload.get("floor", "Ground Floor")).strip() or "Ground Floor"
    status = str(payload.get("availability_status", "Available")).strip()
    description = str(payload.get("description", "")).strip()

    try:
        capacity = int(payload.get("capacity", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Capacity must be a valid integer."}), 400

    if len(name) < 2:
        return jsonify({"error": "Resource name must be at least 2 characters."}), 400
    if res_type not in VALID_TYPES:
        return jsonify({"error": f"Resource type must be one of: {', '.join(VALID_TYPES)}."}), 400
    if len(building) < 2:
        return jsonify({"error": "Building name is required."}), 400
    if capacity <= 0:
        return jsonify({"error": "Capacity must be greater than 0."}), 400
    if status not in VALID_STATUSES:
        return jsonify({"error": f"Status must be one of: {', '.join(VALID_STATUSES)}."}), 400

    raw_facilities = payload.get("facilities", [])
    if isinstance(raw_facilities, str):
        facilities = [f.strip() for f in raw_facilities.split(",") if f.strip()]
    elif isinstance(raw_facilities, list):
        facilities = [str(f).strip() for f in raw_facilities if str(f).strip()]
    else:
        facilities = []

    raw_slots = payload.get("available_slots", [])
    if isinstance(raw_slots, str):
        slots = [s.strip() for s in raw_slots.split(",") if s.strip()]
    elif isinstance(raw_slots, list) and raw_slots:
        slots = [str(s).strip() for s in raw_slots if str(s).strip()]
    else:
        slots = ["08:00-10:00", "10:00-12:00", "12:00-14:00", "14:00-16:00", "16:00-18:00"]

    custom_id = str(payload.get("resource_id", "")).strip().upper()

    def _add_resource(db: Dict[str, Any]) -> Dict[str, Any]:
        rid = custom_id or _next_resource_id(db["resources"], res_type)
        if rid in build_resource_map(db["resources"]):
            raise ValueError(f"Resource ID '{rid}' already exists.")

        new_res = {
            "resource_id": rid,
            "name": name,
            "type": res_type,
            "building": building,
            "floor": floor,
            "capacity": capacity,
            "availability_status": status,
            "available_slots": slots,
            "facilities": facilities,
            "description": description or f"{res_type} located in {building}.",
        }
        db["resources"].append(new_res)
        return new_res

    try:
        created = update_db(_add_resource)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 409

    return jsonify({"message": "Resource added successfully.", "resource": created}), 201


@resources_bp.route("/<resource_id>", methods=["PUT"])
@admin_required
def update_resource(resource_id: str):
    """Update an existing campus resource (Admin only)."""
    payload = request.get_json(silent=True) or {}
    rid = resource_id.strip().upper()

    def _mutate(db: Dict[str, Any]) -> Dict[str, Any]:
        res_map = build_resource_map(db["resources"])
        target = res_map.get(rid)
        if not target:
            raise LookupError(f"Resource '{rid}' not found.")

        if "name" in payload:
            name = str(payload["name"]).strip()
            if len(name) < 2:
                raise ValueError("Resource name must be at least 2 characters.")
            target["name"] = name

        if "type" in payload:
            res_type = normalize_resource_type(str(payload["type"]))
            if res_type not in VALID_TYPES:
                raise ValueError(f"Resource type must be one of: {', '.join(VALID_TYPES)}.")
            target["type"] = res_type

        if "building" in payload:
            building = str(payload["building"]).strip()
            if len(building) < 2:
                raise ValueError("Building name is required.")
            target["building"] = building

        if "floor" in payload:
            target["floor"] = str(payload["floor"]).strip() or "Ground Floor"

        if "capacity" in payload:
            try:
                cap = int(payload["capacity"])
            except (TypeError, ValueError):
                raise ValueError("Capacity must be an integer.")
            if cap <= 0:
                raise ValueError("Capacity must be greater than 0.")
            target["capacity"] = cap

        if "availability_status" in payload:
            status = str(payload["availability_status"]).strip()
            if status not in VALID_STATUSES:
                raise ValueError(f"Status must be one of: {', '.join(VALID_STATUSES)}.")
            target["availability_status"] = status

        if "facilities" in payload:
            raw_fac = payload["facilities"]
            if isinstance(raw_fac, str):
                target["facilities"] = [f.strip() for f in raw_fac.split(",") if f.strip()]
            elif isinstance(raw_fac, list):
                target["facilities"] = [str(f).strip() for f in raw_fac if str(f).strip()]

        if "available_slots" in payload:
            raw_slots = payload["available_slots"]
            if isinstance(raw_slots, str):
                target["available_slots"] = [s.strip() for s in raw_slots.split(",") if s.strip()]
            elif isinstance(raw_slots, list):
                target["available_slots"] = [str(s).strip() for s in raw_slots if str(s).strip()]

        if "description" in payload:
            target["description"] = str(payload["description"]).strip()

        return target

    try:
        updated = update_db(_mutate)
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    return jsonify({"message": "Resource updated successfully.", "resource": updated}), 200


@resources_bp.route("/<resource_id>", methods=["DELETE"])
@admin_required
def delete_resource(resource_id: str):
    """Delete a campus resource and clean up associated waiting lists (Admin only)."""
    rid = resource_id.strip().upper()

    def _remove(db: Dict[str, Any]) -> Dict[str, Any]:
        res_map = build_resource_map(db["resources"])
        target = res_map.get(rid)
        if not target:
            raise LookupError(f"Resource '{rid}' not found.")

        db["resources"] = [r for r in db["resources"] if r["resource_id"] != rid]
        db["waiting_lists"].pop(rid, None)
        for bkg in db["bookings"]:
            if bkg["resource_id"] == rid and bkg["status"] in ("Pending", "Approved"):
                bkg["status"] = "Cancelled"
                bkg["admin_note"] = "Resource removed by administrator."
        return target

    try:
        deleted = update_db(_remove)
    except LookupError as exc:
        return jsonify({"error": str(exc)}), 404

    return (
        jsonify(
            {
                "message": f"Resource '{deleted['name']}' deleted successfully.",
                "resource_id": rid,
            }
        ),
        200,
    )
