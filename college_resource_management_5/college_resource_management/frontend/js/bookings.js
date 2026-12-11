/* ==========================================================================
   Smart College Resource Management System - Booking & Queue Management
   ========================================================================== */

(function () {
  "use strict";

  const App = window.SmartCampusApp;
  let allResources = [];
  let currentFilter = "all";

  async function initBookingsPage() {
    const user = await App.initPageShell({ requireAuth: true });
    if (!user) return;

    const dateInput = document.getElementById("booking-date");
    const today = new Date().toISOString().split("T")[0];
    if (dateInput) {
      dateInput.min = today;
      if (!dateInput.value) dateInput.value = today;
    }

    await loadResourcesSelect();
    bindBookingEvents();
    await Promise.all([loadBookings(), loadMyWaitlists()]);
  }

  async function loadResourcesSelect() {
    const select = document.getElementById("booking-resource");
    if (!select) return;

    try {
      const data = await App.apiFetch("/api/resources?sort_by=name&order=asc");
      allResources = data.resources || [];

      select.innerHTML =
        '<option value="">-- Select a Campus Resource --</option>' +
        allResources
          .map(function (r) {
            return (
              '<option value="' +
              App.escapeHtml(r.resource_id) +
              '">' +
              App.escapeHtml(r.name) +
              " (" +
              App.escapeHtml(r.type) +
              " • Cap: " +
              App.escapeHtml(r.capacity) +
              " • " +
              App.escapeHtml(r.availability_status) +
              ")</option>"
            );
          })
          .join("");

      const params = new URLSearchParams(window.location.search);
      const preId = params.get("resource_id");
      if (preId) {
        select.value = preId.toUpperCase();
        checkDateSlotsPreview();
      }
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  function bindBookingEvents() {
    const form = document.getElementById("booking-form");
    const resSelect = document.getElementById("booking-resource");
    const dateInput = document.getElementById("booking-date");
    const statusFilter = document.getElementById("booking-status-filter");

    if (resSelect) resSelect.addEventListener("change", checkDateSlotsPreview);
    if (dateInput) dateInput.addEventListener("change", checkDateSlotsPreview);
    if (statusFilter) {
      statusFilter.addEventListener("change", function () {
        currentFilter = statusFilter.value;
        loadBookings();
      });
    }
    if (form) form.addEventListener("submit", handleBookingSubmit);
  }

  async function checkDateSlotsPreview() {
    const rid = (document.getElementById("booking-resource") || {}).value;
    const dateVal = (document.getElementById("booking-date") || {}).value;
    const preview = document.getElementById("slot-availability-preview");
    if (!preview) return;

    if (!rid || !dateVal) {
      preview.innerHTML = "";
      return;
    }

    try {
      const data = await App.apiFetch(
        "/api/resources/" + encodeURIComponent(rid) + "/availability?date=" + encodeURIComponent(dateVal)
      );
      const booked = data.booked_slots || [];
      if (!data.available && data.reason) {
        preview.innerHTML = '<div class="alert-box error">' + App.escapeHtml(data.reason) + "</div>";
        return;
      }

      if (!booked.length) {
        preview.innerHTML =
          '<div class="alert-box success">All campus slots are open on ' +
          App.escapeHtml(dateVal) +
          " for this resource.</div>";
      } else {
        const slotsHtml = booked
          .map(function (b) {
            return (
              '<span class="badge badge-pending" style="margin-right:0.35rem;">' +
              App.escapeHtml(b.start_time) +
              "–" +
              App.escapeHtml(b.end_time) +
              " (" +
              App.escapeHtml(b.status) +
              ")</span>"
            );
          })
          .join("");
        preview.innerHTML =
          '<div class="alert-box"><strong>Already reserved on ' +
          App.escapeHtml(dateVal) +
          ":</strong><div style='margin-top:0.4rem;'>" +
          slotsHtml +
          "</div></div>";
      }
    } catch (err) {
      preview.innerHTML = "";
    }
  }

  async function handleBookingSubmit(e) {
    e.preventDefault();
    const feedback = document.getElementById("booking-feedback");
    const resourceId = document.getElementById("booking-resource").value;
    const dateVal = document.getElementById("booking-date").value;
    const startTime = document.getElementById("booking-start").value;
    const endTime = document.getElementById("booking-end").value;
    const attendees = Number(document.getElementById("booking-attendees").value || 1);
    const purpose = document.getElementById("booking-purpose").value.trim();

    feedback.innerHTML = "";

    try {
      const resp = await App.apiFetch("/api/bookings", {
        method: "POST",
        body: JSON.stringify({
          resource_id: resourceId,
          date: dateVal,
          start_time: startTime,
          end_time: endTime,
          attendees: attendees,
          purpose: purpose,
        }),
      });

      App.showToast(resp.message, "success");
      feedback.innerHTML = '<div class="alert-box success">' + App.escapeHtml(resp.message) + "</div>";
      document.getElementById("booking-purpose").value = "";
      await Promise.all([loadBookings(), checkDateSlotsPreview()]);
    } catch (err) {
      const payload = err.payload || {};
      let html = '<div class="alert-box error"><strong>' + App.escapeHtml(err.message) + "</strong>";

      if (payload.can_join_waitlist) {
        html +=
          '<div style="margin-top:0.65rem;">' +
          '<button type="button" id="waitlist-fallback-btn" class="btn btn-secondary btn-sm">Join Waiting List Queue</button>' +
          "</div>";
      }

      if (payload.recommendations && payload.recommendations.length) {
        html +=
          '<div style="margin-top:0.8rem;"><strong>Smart Closest-Capacity Alternatives:</strong>' +
          '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:0.45rem;">' +
          payload.recommendations
            .slice(0, 3)
            .map(function (r) {
              return (
                '<button type="button" class="btn btn-primary btn-sm rec-pick-btn" data-id="' +
                App.escapeHtml(r.resource_id) +
                '">' +
                App.escapeHtml(r.name) +
                " (" +
                App.escapeHtml(r.capacity) +
                " seats)</button>"
              );
            })
            .join("") +
          "</div></div>";
      }

      html += "</div>";
      feedback.innerHTML = html;
      App.showToast(err.message, "error");

      const wlBtn = document.getElementById("waitlist-fallback-btn");
      if (wlBtn) {
        wlBtn.addEventListener("click", async function () {
          try {
            const wResp = await App.apiFetch("/api/waitlist", {
              method: "POST",
              body: JSON.stringify({
                resource_id: resourceId,
                preferred_date: dateVal,
                start_time: startTime,
                end_time: endTime,
                attendees: attendees,
                purpose: purpose || "Waiting list booking request",
              }),
            });
            App.showToast(wResp.message, "success");
            feedback.innerHTML = '<div class="alert-box success">' + App.escapeHtml(wResp.message) + "</div>";
            loadMyWaitlists();
          } catch (wErr) {
            App.showToast(wErr.message, "error");
          }
        });
      }

      document.querySelectorAll(".rec-pick-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          document.getElementById("booking-resource").value = btn.dataset.id;
          checkDateSlotsPreview();
          App.showToast("Switched selection to recommended resource " + btn.dataset.id, "info");
        });
      });
    }
  }

  async function loadBookings() {
    const tbody = document.getElementById("my-bookings-tbody");
    if (!tbody) return;

    try {
      const data = await App.apiFetch("/api/bookings?status=" + encodeURIComponent(currentFilter));
      const list = data.bookings || [];

      if (!list.length) {
        tbody.innerHTML =
          '<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);padding:1.8rem;">No bookings match this filter.</td></tr>';
        return;
      }

      tbody.innerHTML = list
        .map(function (b) {
          const canCancel = b.status === "Pending" || b.status === "Approved";
          return (
            "<tr>" +
            "<td><strong>" +
            App.escapeHtml(b.booking_id) +
            "</strong></td>" +
            "<td>" +
            App.escapeHtml(b.resource_name) +
            '<div style="font-size:0.76rem;color:var(--text-secondary);">' +
            App.escapeHtml(b.resource_type) +
            " • " +
            App.escapeHtml(b.attendees) +
            " attendees</div></td>" +
            "<td>" +
            App.escapeHtml(b.date) +
            '<div style="font-size:0.76rem;color:var(--text-secondary);">' +
            App.escapeHtml(b.start_time) +
            " – " +
            App.escapeHtml(b.end_time) +
            "</div></td>" +
            "<td>" +
            App.escapeHtml(b.purpose) +
            "</td>" +
            '<td><span class="' +
            App.statusBadgeClass(b.status) +
            '">' +
            App.escapeHtml(b.status) +
            "</span></td>" +
            "<td>" +
            (canCancel
              ? '<button class="btn btn-danger btn-sm cancel-booking-btn" data-id="' +
                App.escapeHtml(b.booking_id) +
                '">Cancel</button>'
              : '<span style="color:var(--text-muted);font-size:0.8rem;">Closed</span>') +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      document.querySelectorAll(".cancel-booking-btn").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          try {
            const resp = await App.apiFetch("/api/bookings/" + encodeURIComponent(btn.dataset.id) + "/cancel", {
              method: "PUT",
            });
            App.showToast(resp.message, "success");
            loadBookings();
            checkDateSlotsPreview();
          } catch (err) {
            App.showToast(err.message, "error");
          }
        });
      });
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  async function loadMyWaitlists() {
    const container = document.getElementById("my-waitlist-container");
    if (!container) return;

    try {
      const data = await App.apiFetch("/api/waitlist");
      const items = data.waitlists || [];
      if (!items.length) {
        container.innerHTML = '<p style="color:var(--text-secondary);">No active waiting list entries.</p>';
        return;
      }

      container.innerHTML = items
        .map(function (w) {
          return (
            '<div class="glass-card" style="padding:1rem;background:rgba(5,10,28,0.65);display:flex;justify-content:space-between;align-items:center;gap:0.8rem;margin-bottom:0.7rem;">' +
            "<div>" +
            "<strong>" +
            App.escapeHtml(w.resource_name || w.resource_id) +
            "</strong>" +
            '<div style="font-size:0.82rem;color:var(--text-secondary);">Position #' +
            App.escapeHtml(w.position) +
            " of " +
            App.escapeHtml(w.queue_size) +
            " • Preferred: " +
            App.escapeHtml(w.preferred_date) +
            " (" +
            App.escapeHtml(w.start_time) +
            "–" +
            App.escapeHtml(w.end_time) +
            ")</div></div>" +
            '<button class="btn btn-danger btn-sm leave-wl-btn" data-rid="' +
            App.escapeHtml(w.resource_id) +
            '">Leave Queue</button>' +
            "</div>"
          );
        })
        .join("");

      document.querySelectorAll(".leave-wl-btn").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          try {
            const resp = await App.apiFetch("/api/waitlist/" + encodeURIComponent(btn.dataset.rid), {
              method: "DELETE",
            });
            App.showToast(resp.message, "success");
            loadMyWaitlists();
          } catch (err) {
            App.showToast(err.message, "error");
          }
        });
      });
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  document.addEventListener("DOMContentLoaded", initBookingsPage);
})();
