const $ = (id) => document.getElementById(id);
const USER = window.CURRENT_USER || { role: "student", name: "Student" };
const IS_ADMIN = USER.role === "admin";

const api = async (url, options = {}) => {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (response.status === 401) {
    window.location.href = "/login";
    throw new Error("Session expired. Redirecting to login...");
  }
  const data = await response.json().catch(() => ({ success: false, error: "Invalid server response" }));
  if (!response.ok || data.success === false) {
    throw new Error(data.error || "Request failed");
  }
  return data;
};

const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );

function toast(message, error = false) {
  const el = $("toast");
  el.textContent = message;
  el.className = "toast show" + (error ? " error" : "");
  setTimeout(() => (el.className = "toast"), 3200);
}

function showModal(id) {
  const el = $(id);
  if (el) el.classList.add("show");
}

function closeModal(id) {
  const el = $(id);
  if (el) el.classList.remove("show");
}

function go(view) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  $(view + "View").classList.add("active");
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === view));

  const titles = {
    overview: "Overview",
    resources: IS_ADMIN ? "Manage Resources" : "Available Resources",
    bookings: IS_ADMIN ? "All Bookings" : "My Bookings",
    waiting: IS_ADMIN ? "Waiting List" : "My Queue",
  };
  $("pageTitle").textContent = titles[view] || "Overview";

  if (view === "overview") loadDashboard();
  if (view === "resources") loadResources();
  if (view === "bookings") loadBookings();
  if (view === "waiting") loadWaiting();
}

document.querySelectorAll(".nav-item").forEach((b) => b.addEventListener("click", () => go(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeModal(b.dataset.close)));
document.querySelectorAll(".modal-backdrop").forEach((m) =>
  m.addEventListener("click", (e) => {
    if (e.target === m) closeModal(m.id);
  })
);

$("todayLabel").textContent = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
}).format(new Date());

async function logout() {
  try {
    const res = await api("/api/auth/logout", { method: "POST" });
    window.location.href = res.redirect || "/login";
  } catch {
    window.location.href = "/logout";
  }
}

$("sidebarLogoutBtn")?.addEventListener("click", logout);
$("topLogoutBtn")?.addEventListener("click", logout);

async function loadDashboard() {
  try {
    const d = await api("/api/dashboard");
    $("statResources").textContent = d.total_resources;
    $("statBookings").textContent = d.total_bookings;
    $("statWaiting").textContent = d.waiting_count;
    $("statAvailable").textContent = d.available_count;

    if (IS_ADMIN && $("statAvailNote")) {
      $("statAvailNote").textContent = d.unavailable_count
        ? `${d.unavailable_count} currently unavailable`
        : "All spaces open";
    }

    const icons = {
      Classroom: "▤",
      "Computer Lab": "⌘",
      "Seminar Hall": "▣",
      Auditorium: "▥",
    };
    $("distribution").innerHTML = Object.entries(d.type_counts)
      .map(
        ([k, v]) => `
      <div class="distribution-card">
        <div class="dist-icon">${icons[k] || "▤"}</div>
        <b>${escapeHtml(k)}</b>
        <strong>${v}</strong>
        <small>${IS_ADMIN ? "registered spaces" : "available spaces"}</small>
      </div>`
      )
      .join("");

    $("recentRows").innerHTML = d.recent_bookings.length
      ? d.recent_bookings
          .map(
            (b) => `
        <tr>
          <td><b>${escapeHtml(b.resource_name)}</b></td>
          <td>${escapeHtml(b.booked_by)}</td>
          <td>${escapeHtml(b.date)}</td>
          <td>${escapeHtml(b.start_time)}–${escapeHtml(b.end_time)}</td>
          <td>${escapeHtml(b.purpose)}</td>
        </tr>`
          )
          .join("")
      : `<tr><td colspan="5" class="empty">No bookings yet. Reserve your first space!</td></tr>`;
  } catch (e) {
    toast(e.message, true);
  }
}

async function loadResources() {
  try {
    const params = new URLSearchParams({
      q: $("resourceSearch").value,
      type: $("typeFilter").value,
      sort: $("sortFilter").value,
    });
    if (IS_ADMIN && $("availabilityFilter")) {
      params.set("availability", $("availabilityFilter").value);
    }

    const d = await api("/api/resources?" + params);
    $("resourceGrid").innerHTML = d.resources.length
      ? d.resources
          .map((r) => {
            const status = r.availability_status || (r.available ? "Available" : "Unavailable");
            const isAvail = status === "Available";
            return `
        <article class="resource-card ${isAvail ? "" : "is-unavailable"}">
          <div class="resource-card-head">
            <span class="resource-type">${escapeHtml(r.type)}</span>
            <span class="avail-badge ${escapeHtml(status)}">${isAvail ? "●" : "○"} ${escapeHtml(status)}</span>
          </div>
          <h4>${escapeHtml(r.name)}</h4>
          <div class="resource-location">⌖ ${escapeHtml(r.location)} · <small>${escapeHtml(r.id)}</small></div>
          ${r.availability_note ? `<div class="resource-note">${escapeHtml(r.availability_note)}</div>` : ""}
          <div class="resource-capacity">
            <div><strong>${r.capacity}</strong> <span>person capacity</span></div>
            <span class="soft-pill">${r.booking_count || 0} bookings</span>
          </div>
          <div class="feature-list">
            ${r.smartboard ? '<span class="feature">Smartboard</span>' : ""}
            ${r.projector ? '<span class="feature">Projector</span>' : ""}
            ${r.pcs ? `<span class="feature">${r.pcs} PCs</span>` : ""}
            ${r.ac ? '<span class="feature">AC</span>' : '<span class="feature">No AC</span>'}
          </div>
          <div class="card-actions">
            <button class="small-btn" onclick="viewResourceDetails('${escapeHtml(r.id)}')">Details</button>
            <button class="small-btn primary" ${isAvail ? "" : "disabled"} onclick="openBookingFor('${escapeHtml(r.id)}')">Book</button>
            ${
              IS_ADMIN
                ? `
              <button class="small-btn" onclick="editResource('${escapeHtml(r.id)}')">Edit</button>
              <button class="small-btn" onclick="openAvailabilityModal('${escapeHtml(r.id)}')">Availability</button>
              <button class="small-btn danger" onclick="deleteResource('${escapeHtml(r.id)}')">Delete</button>
            `
                : ""
            }
          </div>
        </article>`;
          })
          .join("")
      : '<div class="panel empty">No resources match your search.</div>';
  } catch (e) {
    toast(e.message, true);
  }
}

["resourceSearch", "typeFilter", "sortFilter", "availabilityFilter"].forEach((id) => {
  const el = $(id);
  if (el) el.addEventListener(id === "resourceSearch" ? "input" : "change", loadResources);
});

// Resource Details Modal (Both Roles)
let activeDetailResourceId = null;

async function renderDetailSlots(resourceId, dateVal = "") {
  const query = dateVal ? `?date=${encodeURIComponent(dateVal)}` : "";
  const d = await api(`/api/resources/${encodeURIComponent(resourceId)}${query}`);
  const slotContainer = $("detailSlotList");
  if (!slotContainer) return;

  slotContainer.innerHTML = d.bookings.length
    ? d.bookings
        .map(
          (s) => `
      <div class="slot-item">
        <div>
          <b>${escapeHtml(s.date)} · ${escapeHtml(s.start_time)}–${escapeHtml(s.end_time)}</b>
          <div style="color:#6c7b91;font-size:10px;">${escapeHtml(s.purpose)}</div>
        </div>
        <span class="soft-pill">${escapeHtml(s.booked_by)}${s.is_mine ? " (You)" : ""}</span>
      </div>`
        )
        .join("")
    : `<div class="empty" style="padding:16px;">No occupied slots${dateVal ? " on " + escapeHtml(dateVal) : ""}. Free to book!</div>`;
}

async function viewResourceDetails(id) {
  try {
    activeDetailResourceId = id;
    const d = await api(`/api/resources/${encodeURIComponent(id)}`);
    const r = d.resource;
    const status = r.availability_status || "Available";

    $("detailType").textContent = `${r.type.toUpperCase()} · ${r.id}`;
    $("detailName").textContent = r.name;

    const features = [
      r.smartboard ? "Smartboard" : null,
      r.projector ? "Projector" : null,
      r.pcs ? `${r.pcs} Workstations` : null,
      r.ac ? "Air Conditioned" : "Standard Ventilation",
    ]
      .filter(Boolean)
      .map((f) => `<span class="feature">${escapeHtml(f)}</span>`)
      .join("");

    $("detailBody").innerHTML = `
      <div class="detail-hero">
        <div class="detail-stat"><small>Capacity</small><strong>${r.capacity} seats</strong></div>
        <div class="detail-stat"><small>Location</small><strong>${escapeHtml(r.location)}</strong></div>
        <div class="detail-stat"><small>Status</small><strong>${escapeHtml(status)}</strong></div>
      </div>
      ${
        r.availability_note
          ? `<div class="resource-note" style="margin-bottom:12px;"><b>Note:</b> ${escapeHtml(r.availability_note)}</div>`
          : ""
      }
      <div class="feature-list" style="border-top:0;padding-top:0;">${features}</div>
      <div class="detail-slots-box">
        <div class="detail-slots-head">
          <b>Booked Time Slots (${d.waiting_count} in queue)</b>
          <input type="date" id="detailSlotDate">
        </div>
        <div class="slot-list" id="detailSlotList"></div>
      </div>
    `;

    $("detailSlotDate").addEventListener("change", (e) => renderDetailSlots(id, e.target.value));
    await renderDetailSlots(id);

    const bookBtn = $("detailBookBtn");
    bookBtn.disabled = !r.available;
    bookBtn.textContent = r.available ? "Book this resource" : `Currently ${status}`;
    bookBtn.onclick = () => {
      closeModal("detailModal");
      openBookingFor(r.id);
    };

    showModal("detailModal");
  } catch (e) {
    toast(e.message, true);
  }
}

// Admin Resource CRUD & Availability Control
if (IS_ADMIN) {
  $("addResourceBtn").onclick = () => {
    $("resourceForm").reset();
    $("resourceId").value = "";
    $("rAvailabilityStatus").value = "Available";
    $("resourceModalTitle").textContent = "Add resource";
    showModal("resourceModal");
  };

  window.editResource = async function (id) {
    try {
      const d = await api("/api/resources");
      const r = d.resources.find((x) => x.id === id);
      if (!r) return;
      $("resourceId").value = r.id;
      $("rName").value = r.name;
      $("rType").value = r.type;
      $("rCapacity").value = r.capacity;
      $("rLocation").value = r.location;
      $("rPcs").value = r.pcs;
      $("rSmartboard").checked = r.smartboard;
      $("rProjector").checked = r.projector;
      $("rAc").checked = r.ac;
      $("rAvailabilityStatus").value = r.availability_status || "Available";
      $("rAvailabilityNote").value = r.availability_note || "";
      $("resourceModalTitle").textContent = "Edit resource";
      showModal("resourceModal");
    } catch (e) {
      toast(e.message, true);
    }
  };

  window.deleteResource = async function (id) {
    if (!confirm("Delete this resource? This cannot be undone.")) return;
    try {
      await api("/api/resources/" + encodeURIComponent(id), { method: "DELETE" });
      toast("Resource deleted.");
      loadResources();
      loadDashboard();
    } catch (e) {
      toast(e.message, true);
    }
  };

  $("resourceForm").onsubmit = async (e) => {
    e.preventDefault();
    const id = $("resourceId").value;
    const payload = {
      name: $("rName").value,
      type: $("rType").value,
      capacity: $("rCapacity").value,
      location: $("rLocation").value,
      pcs: $("rPcs").value,
      smartboard: $("rSmartboard").checked,
      projector: $("rProjector").checked,
      ac: $("rAc").checked,
      availability_status: $("rAvailabilityStatus").value,
      availability_note: $("rAvailabilityNote").value,
    };
    try {
      await api(id ? "/api/resources/" + encodeURIComponent(id) : "/api/resources", {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(payload),
      });
      closeModal("resourceModal");
      toast(id ? "Resource updated." : "Resource added.");
      loadResources();
      loadDashboard();
    } catch (e) {
      toast(e.message, true);
    }
  };

  let selectedAvailStatus = "Available";
  document.querySelectorAll("#availStatusPills .status-choice").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedAvailStatus = btn.dataset.status;
      document
        .querySelectorAll("#availStatusPills .status-choice")
        .forEach((b) => b.classList.toggle("active", b.dataset.status === selectedAvailStatus));
    });
  });

  window.openAvailabilityModal = async function (id) {
    try {
      const d = await api("/api/resources");
      const r = d.resources.find((x) => x.id === id);
      if (!r) return;
      $("availResourceId").value = r.id;
      $("availModalTitle").textContent = `Availability · ${r.name}`;
      $("availNoteInput").value = r.availability_note || "";
      selectedAvailStatus = r.availability_status || "Available";
      document
        .querySelectorAll("#availStatusPills .status-choice")
        .forEach((b) => b.classList.toggle("active", b.dataset.status === selectedAvailStatus));
      showModal("availabilityModal");
    } catch (e) {
      toast(e.message, true);
    }
  };

  $("availabilityForm").onsubmit = async (e) => {
    e.preventDefault();
    const id = $("availResourceId").value;
    try {
      const res = await api(`/api/resources/${encodeURIComponent(id)}/availability`, {
        method: "PATCH",
        body: JSON.stringify({
          availability_status: selectedAvailStatus,
          availability_note: $("availNoteInput").value,
        }),
      });
      closeModal("availabilityModal");
      toast(res.message || "Availability updated.");
      loadResources();
      loadDashboard();
    } catch (e) {
      toast(e.message, true);
    }
  };
}

// Booking Flows (Both Roles)
async function populateResourceSelect(preselectId = "") {
  const d = await api("/api/resources");
  const bookable = d.resources.filter((r) => r.available);
  if (!bookable.length) {
    throw new Error("No resources are currently available for booking.");
  }
  $("bResource").innerHTML = bookable
    .map(
      (r) =>
        `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} · ${escapeHtml(r.type)} (${r.capacity} seats)</option>`
    )
    .join("");
  if (preselectId && bookable.some((r) => r.id === preselectId)) {
    $("bResource").value = preselectId;
  }
}

async function openBookingFor(preselectId = "") {
  try {
    await populateResourceSelect(preselectId);
    $("bookingForm").reset();
    if (preselectId) $("bResource").value = preselectId;
    $("bName").value = USER.name || "";
    const today = new Date().toISOString().slice(0, 10);
    $("bDate").min = today;
    $("bDate").value = today;
    showModal("bookingModal");
  } catch (e) {
    toast(e.message, true);
  }
}

$("newBookingBtn")?.addEventListener("click", () => openBookingFor());
$("resourcesBookBtn")?.addEventListener("click", () => openBookingFor());
$("heroBookBtn")?.addEventListener("click", () => openBookingFor());

async function loadBookings() {
  try {
    const d = await api("/api/bookings");
    $("bookingCount").textContent = d.bookings.length + " bookings";
    $("bookingRows").innerHTML = d.bookings.length
      ? d.bookings
          .map(
            (b) => `
        <tr>
          <td><b>${escapeHtml(b.resource_name)}</b></td>
          <td>${escapeHtml(b.booked_by)}</td>
          <td>${escapeHtml(b.date)}</td>
          <td>${escapeHtml(b.start_time)}–${escapeHtml(b.end_time)}</td>
          <td>${escapeHtml(b.purpose)}</td>
          <td><button class="small-btn danger" onclick="cancelBooking('${escapeHtml(b.id)}')">Cancel</button></td>
        </tr>`
          )
          .join("")
      : '<tr><td colspan="6" class="empty">No confirmed bookings found.</td></tr>';
  } catch (e) {
    toast(e.message, true);
  }
}

$("bookingForm").onsubmit = async (e) => {
  e.preventDefault();
  const payload = {
    resource_id: $("bResource").value,
    booked_by: $("bName").value,
    purpose: $("bPurpose").value,
    date: $("bDate").value,
    start_time: $("bStart").value,
    end_time: $("bEnd").value,
  };
  try {
    const d = await api("/api/bookings", { method: "POST", body: JSON.stringify(payload) });
    closeModal("bookingModal");
    toast(d.message || (d.status === "waiting" ? "Added to waiting list." : "Booking confirmed."));
    loadBookings();
    loadWaiting();
    loadDashboard();
    loadResources();
  } catch (e) {
    toast(e.message, true);
  }
};

window.cancelBooking = async function (id) {
  if (!confirm("Cancel this booking?")) return;
  try {
    const d = await api("/api/bookings/" + encodeURIComponent(id), { method: "DELETE" });
    toast(d.message);
    loadBookings();
    loadWaiting();
    loadDashboard();
    loadResources();
  } catch (e) {
    toast(e.message, true);
  }
};

async function loadWaiting() {
  try {
    const d = await api("/api/waiting-list");
    $("waitingCount").textContent = d.waiting_list.length + " requests";
    $("waitingRows").innerHTML = d.waiting_list.length
      ? d.waiting_list
          .map(
            (w, i) => `
        <tr>
          <td><span class="soft-pill">#${w.queue_position || i + 1}</span></td>
          <td><b>${escapeHtml(w.resource_name)}</b></td>
          <td>${escapeHtml(w.booked_by)}</td>
          <td>${escapeHtml(w.date)}</td>
          <td>${escapeHtml(w.start_time)}–${escapeHtml(w.end_time)}</td>
          <td>${escapeHtml(w.purpose)}</td>
          <td><button class="small-btn danger" onclick="cancelWaiting('${escapeHtml(w.id)}')">Remove</button></td>
        </tr>`
          )
          .join("")
      : '<tr><td colspan="7" class="empty">The waiting list is empty.</td></tr>';
  } catch (e) {
    toast(e.message, true);
  }
}

window.cancelWaiting = async function (id) {
  if (!confirm("Remove this request from the waiting list?")) return;
  try {
    await api("/api/waiting-list/" + encodeURIComponent(id), { method: "DELETE" });
    toast("Waiting request removed.");
    loadWaiting();
    loadDashboard();
  } catch (e) {
    toast(e.message, true);
  }
};

loadDashboard();
