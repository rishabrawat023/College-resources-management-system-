# Smart College Resource Management System

> **Smart Management. Better Campus. Efficient Resources.**

A futuristic, interactive 3D web platform for managing and reserving college classrooms, computer labs, seminar halls, and auditoriums — built with **HTML5, CSS3, Vanilla JavaScript, Three.js, GSAP, Python, Flask, and atomic JSON storage (`database.json`)**.

---

## Technology Stack

- **Frontend:** HTML5, CSS3 (Glassmorphism + 3D Hover Tilt), Vanilla JavaScript, **Three.js** (Interactive 3D Campus Twin, Ambient 3D Polyhedra, and 3D Resource Model Viewer), **GSAP** (Smooth page reveals, counters, ScrollTrigger).
- **Backend:** Python 3, Flask, Flask REST APIs, Werkzeug password hashing, Flask session auth.
- **Storage:** JSON file (`database.json`) with schema validation, thread-safe locking, and atomic replacement (`os.replace`).

---

## Project Structure

```text
college_resource_management/
├── app.py
├── database.json                 # Auto-created with seed data if missing
├── requirements.txt
├── backend/
│   ├── __init__.py
│   ├── auth.py                   # Registration, login, logout, session decorators
│   ├── resources.py              # Resource CRUD, Linear Search, Merge Sort, Hash Lookup, Recommender
│   ├── bookings.py               # Conflict detection, booking workflow, collections.deque waiting lists
│   └── storage.py                # Atomic JSON read/write & schema validation
├── frontend/
│   ├── index.html                # 3D Interactive Campus Landing Page
│   ├── login.html                # Student & Admin Login
│   ├── register.html             # Student Registration
│   ├── dashboard.html            # Student Dashboard + Canvas Charts
│   ├── resources.html            # Resource Explorer + Smart Recommender + 3D Modal
│   ├── bookings.html             # Booking Form, Conflict Guard & FIFO Waitlist
│   ├── admin.html                # Admin Control Center
│   ├── css/
│   │   ├── style.css
│   │   └── animations.css
│   ├── js/
│   │   ├── main.js
│   │   ├── three-scene.js
│   │   ├── dashboard.js
│   │   ├── resources.js
│   │   ├── bookings.js
│   │   └── admin.js
│   └── assets/
│       └── favicon.svg
└── tests/
    └── test_api.py
```

---

## Smart Features & DSA Implementation (`backend/`)

1. **Linear Search (`linear_search_resources`)** — Sequential keyword matching across ID, name, type, building, description, and facilities.
2. **Merge Sort (`sort_resources`)** — Deterministic $O(n \log n)$ sorting by `capacity` or `name` (`asc`/`desc`).
3. **Dictionary / Hash Lookup (`build_resource_map`, `get_resource_by_id_hash`)** — $O(1)$ average lookup by `resource_id`.
4. **Queue (`collections.deque`)** — FIFO waiting lists (`get_waitlist_deque`, `save_waitlist_deque`, `popleft()` promotion) for unavailable or fully booked spaces.
5. **Closest-Capacity Recommendation System (`recommend_resources`)** — Ranks available spaces matching required capacity, type, facilities, and open time slot.
6. **Booking Conflict Detection (`has_time_overlap`, `is_slot_free`)** — Interval overlap detection preventing double-bookings on the same date & resource.

---

## How to Run in VS Code

1. **Open the Project Folder** in VS Code:
   `File -> Open Folder -> college_resource_management`

2. **Open Integrated Terminal** (`Ctrl + ~`) and activate the virtual environment:
   - **Windows (PowerShell):**
     ```powershell
     .\venv\Scripts\Activate.ps1
     ```
     *(If creating a fresh venv: `python -m venv venv` then `python -m pip install -r requirements.txt`)*
   - **macOS / Linux:**
     ```bash
     source venv/bin/activate
     pip install -r requirements.txt
     ```

3. **Run the Flask Server:**
   ```bash
   python app.py
   ```

4. **Open in Browser:**
   Visit [http://127.0.0.1:5000](http://127.0.0.1:5000)

5. **Run Automated Tests:**
   ```bash
   python -m pytest -v
   ```

---

## Demo Credentials

| Role | Email | Password |
| :--- | :--- | :--- |
| **Student** | `student@campus.edu` | `Student@123` |
| **Admin** | `admin@campus.edu` | `Admin@123` |
