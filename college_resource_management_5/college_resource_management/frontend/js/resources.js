/* ==========================================================================
   Smart College Resource Management System - Resource Explorer & 3D Details
   ========================================================================== */

(function () {
  "use strict";

  const App = window.SmartCampusApp;
  let currentTypeFilter = "all";
  let currentUser = null;
  let activePreview3D = null;

  async function initResourcesPage() {
    currentUser = await App.initPageShell({ requireAuth: false });

    const params = new URLSearchParams(window.location.search);
    const urlType = params.get("type");
    if (urlType) {
      currentTypeFilter = urlType;
      document.querySelectorAll(".filter-pill").forEach(function (btn) {
        btn.classList.toggle("active", btn.dataset.type === urlType);
      });
    }

    bindControls();
    await loadResources();
  }

  function bindControls() {
    const searchInput = document.getElementById("resource-search");
    const sortSelect = document.getElementById("resource-sort");
    const statusSelect = document.getElementById("resource-status-filter");

    let debounceTimer;
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(loadResources, 220);
      });
    }

    if (sortSelect) sortSelect.addEventListener("change", loadResources);
    if (statusSelect) statusSelect.addEventListener("change", loadResources);

    document.querySelectorAll(".filter-pill").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll(".filter-pill").forEach(function (b) {
          b.classList.remove("active");
        });
        btn.classList.add("active");
        currentTypeFilter = btn.dataset.type || "all";
        loadResources();
      });
    });

    const recForm = document.getElementById("recommend-form");
    if (recForm) {
      recForm.addEventListener("submit", handleRecommendationSubmit);
    }

    const modalClose = document.getElementById("resource-modal-close");
    const modalBackdrop = document.getElementById("resource-detail-modal");
    if (modalClose) {
      modalClose.addEventListener("click", closeResourceModal);
    }
    if (modalBackdrop) {
      modalBackdrop.addEventListener("click", function (e) {
        if (e.target === modalBackdrop) closeResourceModal();
      });
    }
  }

  async function loadResources() {
    const grid = document.getElementById("resources-grid");
    const countLabel = document.getElementById("resources-count-label");
    if (!grid) return;

    const search = (document.getElementById("resource-search") || {}).value || "";
    const sortVal = (document.getElementById("resource-sort") || {}).value || "capacity:asc";
    const statusVal = (document.getElementById("resource-status-filter") || {}).value || "all";
    const parts = sortVal.split(":");

    const qs = new URLSearchParams({
      search: search.trim(),
      type: currentTypeFilter,
      status: statusVal,
      sort_by: parts[0] || "capacity",
      order: parts[1] || "asc",
    });

    try {
      const data = await App.apiFetch("/api/resources?" + qs.toString());
      const items = data.resources || [];
      if (countLabel) {
        countLabel.textContent = items.length + " campus resource" + (items.length === 1 ? "" : "s") + " found";
      }

      if (!items.length) {
        grid.innerHTML =
          '<div class="glass-card" style="grid-column:1/-1;text-align:center;padding:2.5rem;">' +
          "<h3>No matching resources found</h3>" +
          '<p style="color:var(--text-secondary);margin-top:0.4rem;">Try adjusting your search keywords, resource type, or availability filter.</p>' +
          "</div>";
        return;
      }

      grid.innerHTML = items.map(renderResourceCard).join("");
      App.initTiltCards();
      bindCardButtons();
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  function renderResourceCard(res) {
    const facilitiesHtml = (res.facilities || [])
      .map(function (f) {
        return '<span class="facility-chip">' + App.escapeHtml(f) + "</span>";
      })
      .join(" ");

    const isAvailable = res.availability_status === "Available";
    const primaryAction = isAvailable
      ? '<a href="/bookings.html?resource_id=' +
        encodeURIComponent(res.resource_id) +
        '" class="btn btn-primary btn-sm">Book Slot</a>'
      : '<button class="btn btn-secondary btn-sm join-waitlist-btn" data-id="' +
        App.escapeHtml(res.resource_id) +
        '">Join Queue (' +
        (res.waitlist_count || 0) +
        ")</button>";

    return (
      '<article class="glass-card tilt-card" style="display:flex;flex-direction:column;justify-content:space-between;gap:1rem;">' +
      "<div>" +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.75rem;">' +
      '<span class="badge badge-type">' +
      App.escapeHtml(res.type) +
      "</span>" +
      '<span class="' +
      App.statusBadgeClass(res.availability_status) +
      '">' +
      App.escapeHtml(res.availability_status) +
      "</span>" +
      "</div>" +
      '<h3 style="font-size:1.15rem;margin-bottom:0.25rem;">' +
      App.escapeHtml(res.name) +
      "</h3>" +
      '<p style="font-size:0.83rem;color:var(--text-secondary);margin-bottom:0.75rem;">' +
      App.escapeHtml(res.resource_id) +
      " • " +
      App.escapeHtml(res.building) +
      " (" +
      App.escapeHtml(res.floor || "Main") +
      ")</p>" +
      '<p style="font-size:0.86rem;color:#cbd5e1;margin-bottom:0.85rem;">' +
      App.escapeHtml(res.description || "") +
      "</p>" +
      '<div style="display:flex;justify-content:space-between;align-items:center;padding:0.65rem 0.85rem;border-radius:10px;background:rgba(5,10,28,0.55);margin-bottom:0.85rem;">' +
      '<span style="font-size:0.82rem;color:var(--text-secondary);">Seating Capacity</span>' +
      '<strong style="color:var(--accent-cyan);font-size:1rem;">' +
      App.escapeHtml(res.capacity) +
      " seats</strong>" +
      "</div>" +
      '<div style="display:flex;flex-wrap:wrap;gap:0.35rem;">' +
      facilitiesHtml +
      "</div>" +
      "</div>" +
      '<div style="display:flex;gap:0.6rem;flex-wrap:wrap;padding-top:0.5rem;border-top:1px solid rgba(148,163,184,0.12);">' +
      '<button class="btn btn-secondary btn-sm view-detail-btn" data-id="' +
      App.escapeHtml(res.resource_id) +
      '">3D View &amp; Availability</button>' +
      primaryAction +
      "</div>" +
      "</article>"
    );
  }

  function bindCardButtons() {
    document.querySelectorAll(".view-detail-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openResourceModal(btn.dataset.id);
      });
    });

    document.querySelectorAll(".join-waitlist-btn").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        if (!currentUser) {
          App.showToast("Please log in to join a waiting list.", "error");
          window.location.href = "/login.html";
          return;
        }
        try {
          const resp = await App.apiFetch("/api/waitlist", {
            method: "POST",
            body: JSON.stringify({ resource_id: btn.dataset.id }),
          });
          App.showToast(resp.message, "success");
          loadResources();
        } catch (err) {
          App.showToast(err.message, "error");
        }
      });
    });
  }

  async function openResourceModal(resourceId) {
    const modal = document.getElementById("resource-detail-modal");
    const body = document.getElementById("resource-modal-body");
    if (!modal || !body) return;

    try {
      const data = await App.apiFetch("/api/resources/" + encodeURIComponent(resourceId));
      const res = data.resource;
      const today = new Date().toISOString().split("T")[0];

      body.innerHTML =
        '<div class="preview-3d-box"><canvas id="resource-preview-canvas"></canvas>' +
        '<div style="position:absolute;bottom:0.6rem;left:0.8rem;font-size:0.75rem;color:#94a3b8;background:rgba(5,8,22,0.75);padding:0.25rem 0.6rem;border-radius:999px;">Drag to rotate 3D ' +
        App.escapeHtml(res.type) +
        " model</div></div>" +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.8rem;">' +
        "<div><h2 style='font-size:1.35rem;'>" +
        App.escapeHtml(res.name) +
        "</h2><p style='color:var(--text-secondary);font-size:0.88rem;'>" +
        App.escapeHtml(res.resource_id) +
        " • " +
        App.escapeHtml(res.building) +
        " • " +
        App.escapeHtml(res.floor || "") +
        "</p></div>" +
        '<span class="' +
        App.statusBadgeClass(res.availability_status) +
        '">' +
        App.escapeHtml(res.availability_status) +
        "</span>" +
        "</div>" +
        '<p style="color:#cbd5e1;margin-bottom:1rem;">' +
        App.escapeHtml(res.description) +
        "</p>" +
        '<div class="form-row" style="margin-bottom:1rem;">' +
        '<div class="glass-card" style="padding:0.9rem;">' +
        '<div style="font-size:0.78rem;color:var(--text-secondary);">Capacity</div>' +
        '<strong style="font-size:1.25rem;color:var(--accent-cyan);">' +
        App.escapeHtml(res.capacity) +
        " Seats</strong></div>" +
        '<div class="glass-card" style="padding:0.9rem;">' +
        '<div style="font-size:0.78rem;color:var(--text-secondary);">Waitlist Queue</div>' +
        '<strong style="font-size:1.25rem;color:var(--accent-indigo);">' +
        App.escapeHtml(res.waitlist_count || 0) +
        " Waiting</strong></div>" +
        "</div>" +
        '<div style="margin-bottom:1rem;"><strong style="font-size:0.86rem;">Available Time Slots:</strong>' +
        '<div style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-top:0.45rem;">' +
        (res.available_slots || [])
          .map(function (s) {
            return '<span class="facility-chip">' + App.escapeHtml(s) + "</span>";
          })
          .join("") +
        "</div></div>" +
        '<div class="glass-card" style="padding:1rem;background:rgba(5,10,28,0.65);margin-bottom:1rem;">' +
        '<strong style="font-size:0.9rem;">Check Slot Availability</strong>' +
        '<div class="form-row" style="margin-top:0.65rem;">' +
        '<input type="date" id="avail-check-date" class="form-control" value="' +
        today +
        '" min="' +
        today +
        '">' +
        '<div style="display:flex;gap:0.4rem;">' +
        '<input type="time" id="avail-check-start" class="form-control" value="10:00">' +
        '<input type="time" id="avail-check-end" class="form-control" value="12:00">' +
        "</div></div>" +
        '<div style="display:flex;gap:0.6rem;margin-top:0.75rem;align-items:center;">' +
        '<button type="button" id="run-avail-check-btn" class="btn btn-secondary btn-sm">Check Availability</button>' +
        '<a href="/bookings.html?resource_id=' +
        encodeURIComponent(res.resource_id) +
        '" class="btn btn-primary btn-sm">Proceed to Book</a>' +
        "</div>" +
        '<div id="avail-check-result" style="margin-top:0.7rem;font-size:0.86rem;"></div>' +
        "</div>";

      modal.classList.add("open");

      if (activePreview3D) {
        activePreview3D.destroy();
        activePreview3D = null;
      }
      if (window.SmartCampus3D) {
        activePreview3D = window.SmartCampus3D.initResourcePreview3D("resource-preview-canvas", res.type);
      }

      document.getElementById("run-avail-check-btn").addEventListener("click", async function () {
        const d = document.getElementById("avail-check-date").value;
        const st = document.getElementById("avail-check-start").value;
        const et = document.getElementById("avail-check-end").value;
        const out = document.getElementById("avail-check-result");

        try {
          const check = await App.apiFetch(
            "/api/resources/" +
              encodeURIComponent(res.resource_id) +
              "/availability?date=" +
              encodeURIComponent(d) +
              "&start_time=" +
              encodeURIComponent(st) +
              "&end_time=" +
              encodeURIComponent(et)
          );
          if (check.available) {
            out.innerHTML = '<div class="alert-box success">' + App.escapeHtml(check.reason) + "</div>";
          } else {
            out.innerHTML = '<div class="alert-box error">' + App.escapeHtml(check.reason) + "</div>";
          }
        } catch (err) {
          out.innerHTML = '<div class="alert-box error">' + App.escapeHtml(err.message) + "</div>";
        }
      });
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  function closeResourceModal() {
    const modal = document.getElementById("resource-detail-modal");
    if (modal) modal.classList.remove("open");
    if (activePreview3D) {
      activePreview3D.destroy();
      activePreview3D = null;
    }
  }

  async function handleRecommendationSubmit(e) {
    e.preventDefault();
    const out = document.getElementById("recommend-results");
    const cap = document.getElementById("rec-capacity").value;
    const type = document.getElementById("rec-type").value;
    const fac = document.getElementById("rec-facilities").value;

    try {
      const data = await App.apiFetch("/api/resources/recommend", {
        method: "POST",
        body: JSON.stringify({
          capacity: Number(cap),
          type: type,
          facilities: fac,
        }),
      });

      const recs = data.recommendations || [];
      if (!recs.length) {
        out.innerHTML =
          '<div class="alert-box error">No available resources match that minimum capacity right now.</div>';
        return;
      }

      out.innerHTML =
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:0.85rem;margin-top:0.85rem;">' +
        recs
          .map(function (r, idx) {
            return (
              '<div class="glass-card" style="padding:1rem;background:rgba(7,13,34,0.75);border-color:' +
              (idx === 0 ? "rgba(52,211,153,0.55)" : "var(--glass-border)") +
              ';">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.35rem;">' +
              '<span class="badge badge-available">' +
              (idx === 0 ? "Best Closest Match" : "Alternative") +
              "</span>" +
              '<span style="font-size:0.78rem;color:var(--accent-cyan);">' +
              App.escapeHtml(r.capacity) +
              " seats</span></div>" +
              "<strong>" +
              App.escapeHtml(r.name) +
              "</strong>" +
              '<p style="font-size:0.8rem;color:var(--text-secondary);margin:0.25rem 0 0.65rem;">' +
              App.escapeHtml(r.match_reason) +
              " • " +
              App.escapeHtml(r.type) +
              "</p>" +
              '<a href="/bookings.html?resource_id=' +
              encodeURIComponent(r.resource_id) +
              '" class="btn btn-primary btn-sm">Reserve This</a>' +
              "</div>"
            );
          })
          .join("") +
        "</div>";
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  document.addEventListener("DOMContentLoaded", initResourcesPage);
})();
