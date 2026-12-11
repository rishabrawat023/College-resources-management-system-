"""End-to-end API, DSA, and JSON persistence tests for Smart Campus."""

from __future__ import annotations

import datetime
import json
import os
import sys

import pytest

PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from app import create_app
from backend.resources import (
    get_resource_by_id_hash,
    linear_search_resources,
    sort_resources,
)
from backend.storage import load_db


@pytest.fixture()
def client(tmp_path, monkeypatch):
    db_file = tmp_path / "test_database.json"
    monkeypatch.setenv("SMART_CAMPUS_DB_PATH", str(db_file))
    flask_app = create_app()
    flask_app.config["TESTING"] = True
    with flask_app.test_client() as test_client:
        yield test_client


def test_auto_seed_json_and_dsa_algorithms(client):
    """Verify database.json auto-creation plus Linear Search, Merge Sort, and Hash Lookup."""
    db = load_db()
    assert len(db["resources"]) >= 10
    assert len(db["users"]) >= 3

    # Hash Lookup (O(1))
    res = get_resource_by_id_hash("RES-201", db["resources"])
    assert res is not None
    assert res["name"] == "Quantum Computing Lab"

    # Linear Search
    matches = linear_search_resources(db["resources"], "Quantum")
    assert len(matches) == 1
    assert matches[0]["resource_id"] == "RES-201"

    # Merge Sort by capacity descending
    sorted_desc = sort_resources(db["resources"], sort_by="capacity", order="desc")
    capacities = [r["capacity"] for r in sorted_desc]
    assert capacities == sorted(capacities, reverse=True)


def test_auth_register_login_logout(client):
    """Verify student registration, password hashing, login, and logout."""
    reg_resp = client.post(
        "/api/auth/register",
        json={
            "name": "Priya Patel",
            "email": "priya@campus.edu",
            "student_id": "CS2026-999",
            "department": "Computer Science",
            "password": "Password123",
        },
    )
    assert reg_resp.status_code == 201
    assert reg_resp.get_json()["user"]["role"] == "student"

    me_resp = client.get("/api/auth/me")
    assert me_resp.get_json()["authenticated"] is True

    client.post("/api/auth/logout")
    me_after = client.get("/api/auth/me")
    assert me_after.get_json()["authenticated"] is False

    # Login with registered credentials
    login_resp = client.post(
        "/api/auth/login",
        json={"email": "priya@campus.edu", "password": "Password123", "role": "student"},
    )
    assert login_resp.status_code == 200

    # Verify password hash is stored (not plaintext)
    db = load_db()
    priya = next(u for u in db["users"] if u["email"] == "priya@campus.edu")
    assert priya["password_hash"] != "Password123"


def test_booking_conflict_capacity_recommendation_and_waitlist(client):
    """Verify double-booking prevention, closest-capacity recommendation, and deque waitlist."""
    login_resp = client.post(
        "/api/auth/login",
        json={"email": "student@campus.edu", "password": "Student@123", "role": "student"},
    )
    assert login_resp.status_code == 200

    future_date = (datetime.date.today() + datetime.timedelta(days=5)).isoformat()

    # 1. Valid booking
    ok_resp = client.post(
        "/api/bookings",
        json={
            "resource_id": "RES-101",
            "date": future_date,
            "start_time": "10:00",
            "end_time": "12:00",
            "attendees": 30,
            "purpose": "Algorithms Study Group",
        },
    )
    assert ok_resp.status_code == 201
    booking_id = ok_resp.get_json()["booking"]["booking_id"]

    # 2. Overlapping conflict must be rejected with 409 + recommendations
    conflict_resp = client.post(
        "/api/bookings",
        json={
            "resource_id": "RES-101",
            "date": future_date,
            "start_time": "11:00",
            "end_time": "13:00",
            "attendees": 30,
            "purpose": "Overlapping Event",
        },
    )
    assert conflict_resp.status_code == 409
    assert conflict_resp.get_json()["can_join_waitlist"] is True
    assert len(conflict_resp.get_json()["recommendations"]) >= 1

    # 3. Capacity exceeded must fail with closest-capacity alternatives
    cap_resp = client.post(
        "/api/bookings",
        json={
            "resource_id": "RES-103",  # cap 35
            "date": future_date,
            "start_time": "10:00",
            "end_time": "12:00",
            "attendees": 55,
            "purpose": "Large Workshop",
        },
    )
    assert cap_resp.status_code == 400
    recs = cap_resp.get_json()["recommendations"]
    assert all(r["capacity"] >= 55 for r in recs)

    # 4. Unavailable resource triggers waitlist option & deque queue
    unavail_resp = client.post(
        "/api/bookings",
        json={
            "resource_id": "RES-203",
            "date": future_date,
            "start_time": "10:00",
            "end_time": "12:00",
            "attendees": 20,
            "purpose": "Robotics Sprint",
        },
    )
    assert unavail_resp.status_code == 409

    wl_resp = client.post(
        "/api/waitlist",
        json={
            "resource_id": "RES-203",
            "preferred_date": future_date,
            "start_time": "10:00",
            "end_time": "12:00",
            "attendees": 20,
            "purpose": "Robotics Sprint",
        },
    )
    assert wl_resp.status_code == 201
    assert wl_resp.get_json()["position"] == 2

    # 5. Cancel booking
    cancel_resp = client.put(f"/api/bookings/{booking_id}/cancel")
    assert cancel_resp.status_code == 200
    assert cancel_resp.get_json()["booking"]["status"] == "Cancelled"


def test_admin_resource_crud_and_booking_approval(client, tmp_path):
    """Verify Admin CRUD on resources, booking approval, and deque promotion."""
    # Student creates a booking first
    client.post(
        "/api/auth/login",
        json={"email": "student@campus.edu", "password": "Student@123", "role": "student"},
    )
    future_date = (datetime.date.today() + datetime.timedelta(days=7)).isoformat()
    bkg = client.post(
        "/api/bookings",
        json={
            "resource_id": "RES-302",
            "date": future_date,
            "start_time": "14:00",
            "end_time": "16:00",
            "attendees": 70,
            "purpose": "Research Colloquium",
        },
    )
    assert bkg.status_code == 201
    bid = bkg.get_json()["booking"]["booking_id"]
    client.post("/api/auth/logout")

    # Login as Admin
    adm_login = client.post(
        "/api/auth/login",
        json={"email": "admin@campus.edu", "password": "Admin@123", "role": "admin"},
    )
    assert adm_login.status_code == 200

    # Create resource
    create_res = client.post(
        "/api/resources",
        json={
            "name": "Metaverse XR Lab",
            "type": "Computer Lab",
            "building": "Design Center",
            "capacity": 42,
            "availability_status": "Available",
            "facilities": ["AC", "Computers", "Projector"],
        },
    )
    assert create_res.status_code == 201
    new_rid = create_res.get_json()["resource"]["resource_id"]

    # Update resource
    upd_res = client.put(f"/api/resources/{new_rid}", json={"capacity": 50})
    assert upd_res.status_code == 200
    assert upd_res.get_json()["resource"]["capacity"] == 50

    # Approve booking
    appr = client.put(f"/api/bookings/{bid}/status", json={"status": "Approved"})
    assert appr.status_code == 200
    assert appr.get_json()["booking"]["status"] == "Approved"

    # Promote waitlist (deque popleft)
    promo = client.post("/api/waitlist/RES-203/promote")
    assert promo.status_code == 200
    assert promo.get_json()["promoted"]["user_name"] == "Maya Lin"

    # Delete created resource
    del_res = client.delete(f"/api/resources/{new_rid}")
    assert del_res.status_code == 200

    # Confirm JSON file persisted on disk
    test_db_path = tmp_path / "test_database.json"
    with open(test_db_path, "r", encoding="utf-8") as fh:
        raw = json.load(fh)
    assert any(b["booking_id"] == bid and b["status"] == "Approved" for b in raw["bookings"])
