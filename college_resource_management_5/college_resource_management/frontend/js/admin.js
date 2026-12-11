/* ==========================================================================
   Smart College Resource Management System - Admin Control Center
   ========================================================================== */

(function () {
  "use strict";

  const App = window.SmartCampusApp;
  let cachedResources = [];

  async function initAdminPage() {
    const user = await App.initPageShell({ requireAuth: true, requireAdmin: true });
    if (!user) return;

    bindAdminEvents();
    await refreshAllAdminData();
  }

  async function refreshAllAdminData() {
    await Promise.all([
      loadOverview(),
      loadAdminResources(),
      loadAdminBookings(),
      loadAdminStudents(),
      loadAdminWaitlists(),
    ]);
  }

  function bindAdminEvents() {
    const addForm = document.getElementById("admin-add-resource-form");
    if (addForm) addForm.addEventListener("submit", handleAddResource);

    const editForm = document.getElementById("admin-edit-resource-form");
    if (editForm) editForm.addEventListener("submit", handleEditResource);

    const editModalClose = document.getElementById("edit-resource-close");
    const editBackdrop = document.getElementById("edit-resource-modal");
    if (editModalClose) {
      editModalClose.addEventListener("click", function () {
        editBackdrop.classList.remove("open");
      });
    }

    const bookingFilter = document.getElementById("admin-booking-filter");
    if (bookingFilter) bookingFilter.addEventListener("change", loadAdminBookings);
  }

  async function loadOverview() {
    try {
      const data = await App.apiFetch("/api/admin/overview");
      const s = data.summary;

      App.animateCounter(document.getElementById("adm-total-resources"), s.total_resources);
      App.animateCounter(document.getElementById("adm-pending-bookings"), s.pending_bookings);
      App.animateCounter(document.getElementById("adm-total-students"), s.total_students);
      App.animateCounter(document.getElementById("adm-waitlist-count"), s.total_waitlisted);

      const utilBody = document.getElementById("admin-utilization-list");
      if (utilBody) {
        utilBody.innerHTML = (data.utilization || [])
          .map(function (u) {
            return (
              '<div style="margin-bottom:0.85rem;">' +
              '<div style="display:flex;justify-content:space-between;font-size:0.85rem;margin-bottom:0.3rem;">' +
              "<span><strong>" +
              App.escapeHtml(u.name) +
              "</strong> (" +
              App.escapeHtml(u.type) +
              ")</span>" +
              '<span style="color:var(--accent-cyan);">' +
              App.escapeHtml(u.utilization_pct) +
              "% (" +
              App.escapeHtml(u.approved_bookings) +
              " approved)</span>" +
              "</div>" +
              '<div class="progress-track"><div class="progress-fill" style="width:' +
              Math.max(4, Number(u.utilization_pct) || 0) +
              '%;"></div></div>' +
              "</div>"
            );
          })
          .join("");
      }
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  async function loadAdminResources() {
    const tbody = document.getElementById("admin-resources-tbody");
    if (!tbody) return;

    try {
      const data = await App.apiFetch("/api/resources?sort_by=name&order=asc");
      cachedResources = data.resources || [];

      tbody.innerHTML = cachedResources
        .map(function (r) {
          return (
            "<tr>" +
            "<td><strong>" +
            App.escapeHtml(r.resource_id) +
            "</strong></td>" +
            "<td>" +
            App.escapeHtml(r.name) +
            '<div style="font-size:0.76rem;color:var(--text-secondary);">' +
            App.escapeHtml(r.building) +
            "</div></td>" +
            '<td><span class="badge badge-type">' +
            App.escapeHtml(r.type) +
            "</span></td>" +
            "<td>" +
            App.escapeHtml(r.capacity) +
            "</td>" +
            '<td><span class="' +
            App.statusBadgeClass(r.availability_status) +
            '">' +
            App.escapeHtml(r.availability_status) +
            "</span></td>" +
            '<td style="display:flex;gap:0.4rem;">' +
            '<button class="btn btn-secondary btn-sm edit-res-btn" data-id="' +
            App.escapeHtml(r.resource_id) +
            '">Edit</button>' +
            '<button class="btn btn-danger btn-sm del-res-btn" data-id="' +
            App.escapeHtml(r.resource_id) +
            '">Delete</button>' +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      document.querySelectorAll(".edit-res-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          openEditModal(btn.dataset.id);
        });
      });

      document.querySelectorAll(".del-res-btn").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          if (!window.confirm("Delete resource " + btn.dataset.id + "? Active bookings will be cancelled.")) {
            return;
          }
          try {
            const resp = await App.apiFetch("/api/resources/" + encodeURIComponent(btn.dataset.id), {
              method: "DELETE",
            });
            App.showToast(resp.message, "success");
            refreshAllAdminData();
          } catch (err) {
            App.showToast(err.message, "error");
          }
        });
      });
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  async function handleAddResource(e) {
    e.preventDefault();
    const payload = {
      name: document.getElementById("new-res-name").value.trim(),
      type: document.getElementById("new-res-type").value,
      building: document.getElementById("new-res-building").value.trim(),
      floor: document.getElementById("new-res-floor").value.trim(),
      capacity: Number(document.getElementById("new-res-capacity").value),
      availability_status: document.getElementById("new-res-status").value,
      facilities: document.getElementById("new-res-facilities").value,
      description: document.getElementById("new-res-desc").value.trim(),
    };

    try {
      const resp = await App.apiFetch("/api/resources", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      App.showToast(resp.message, "success");
      e.target.reset();
      refreshAllAdminData();
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  function openEditModal(resourceId) {
    const res = cachedResources.find(function (r) {
      return r.resource_id === resourceId;
    });
    if (!res) return;

    document.getElementById("edit-res-id").value = res.resource_id;
    document.getElementById("edit-res-name").value = res.name;
    document.getElementById("edit-res-type").value = res.type;
    document.getElementById("edit-res-building").value = res.building;
    document.getElementById("edit-res-capacity").value = res.capacity;
    document.getElementById("edit-res-status").value = res.availability_status;
    document.getElementById("edit-res-facilities").value = (res.facilities || []).join(", ");
    document.getElementById("edit-resource-modal").classList.add("open");
  }

  async function handleEditResource(e) {
    e.preventDefault();
    const rid = document.getElementById("edit-res-id").value;
    const payload = {
      name: document.getElementById("edit-res-name").value.trim(),
      type: document.getElementById("edit-res-type").value,
      building: document.getElementById("edit-res-building").value.trim(),
      capacity: Number(document.getElementById("edit-res-capacity").value),
      availability_status: document.getElementById("edit-res-status").value,
      facilities: document.getElementById("edit-res-facilities").value,
    };

    try {
      const resp = await App.apiFetch("/api/resources/" + encodeURIComponent(rid), {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      App.showToast(resp.message, "success");
      document.getElementById("edit-resource-modal").classList.remove("open");
      refreshAllAdminData();
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  async function loadAdminBookings() {
    const tbody = document.getElementById("admin-bookings-tbody");
    const filterEl = document.getElementById("admin-booking-filter");
    if (!tbody) return;

    const status = filterEl ? filterEl.value : "all";
    try {
      const data = await App.apiFetch("/api/bookings?status=" + encodeURIComponent(status));
      const bookings = data.bookings || [];

      if (!bookings.length) {
        tbody.innerHTML =
          '<tr><td colspan="6" style="text-align:center;color:var(--text-secondary);padding:1.5rem;">No bookings in this view.</td></tr>';
        return;
      }

      tbody.innerHTML = bookings
        .map(function (b) {
          const isPending = b.status === "Pending";
          const canCancel = b.status === "Approved";
          let actions = '<span style="color:var(--text-muted);font-size:0.8rem;">No actions</span>';

          if (isPending) {
            actions =
              '<button class="btn btn-emerald btn-sm approve-bkg-btn" data-id="' +
              App.escapeHtml(b.booking_id) +
              '">Approve</button> ' +
              '<button class="btn btn-danger btn-sm reject-bkg-btn" data-id="' +
              App.escapeHtml(b.booking_id) +
              '">Reject</button>';
          } else if (canCancel) {
            actions =
              '<button class="btn btn-danger btn-sm admin-cancel-bkg-btn" data-id="' +
              App.escapeHtml(b.booking_id) +
              '">Cancel</button>';
          }

          return (
            "<tr>" +
            "<td><strong>" +
            App.escapeHtml(b.booking_id) +
            "</strong></td>" +
            "<td>" +
            App.escapeHtml(b.user_name) +
            '<div style="font-size:0.75rem;color:var(--text-secondary);">' +
            App.escapeHtml(b.user_email) +
            "</div></td>" +
            "<td>" +
            App.escapeHtml(b.resource_name) +
            '<div style="font-size:0.75rem;color:var(--text-secondary);">' +
            App.escapeHtml(b.date) +
            " • " +
            App.escapeHtml(b.start_time) +
            "–" +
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
            actions +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      document.querySelectorAll(".approve-bkg-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          updateBookingStatus(btn.dataset.id, "Approved");
        });
      });

      document.querySelectorAll(".reject-bkg-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          updateBookingStatus(btn.dataset.id, "Rejected");
        });
      });

      document.querySelectorAll(".admin-cancel-bkg-btn").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          try {
            const resp = await App.apiFetch("/api/bookings/" + encodeURIComponent(btn.dataset.id) + "/cancel", {
              method: "PUT",
            });
            App.showToast(resp.message, "success");
            refreshAllAdminData();
          } catch (err) {
            App.showToast(err.message, "error");
          }
        });
      });
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  async function updateBookingStatus(bookingId, status) {
    try {
      const resp = await App.apiFetch("/api/bookings/" + encodeURIComponent(bookingId) + "/status", {
        method: "PUT",
        body: JSON.stringify({ status: status }),
      });
      App.showToast(resp.message, "success");
      refreshAllAdminData();
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  async function loadAdminStudents() {
    const tbody = document.getElementById("admin-students-tbody");
    if (!tbody) return;

    try {
      const data = await App.apiFetch("/api/admin/students");
      const students = data.students || [];

      tbody.innerHTML = students
        .map(function (st) {
          return (
            "<tr>" +
            "<td><strong>" +
            App.escapeHtml(st.student_id) +
            "</strong></td>" +
            "<td>" +
            App.escapeHtml(st.name) +
            '<div style="font-size:0.76rem;color:var(--text-secondary);">' +
            App.escapeHtml(st.email) +
            "</div></td>" +
            "<td>" +
            App.escapeHtml(st.department) +
            "</td>" +
            "<td>" +
            App.escapeHtml(st.total_bookings) +
            "</td>" +
            '<td><span class="' +
            (st.active ? "badge badge-available" : "badge badge-unavailable") +
            '">' +
            (st.active ? "Active" : "Suspended") +
            "</span></td>" +
            '<td style="display:flex;gap:0.4rem;">' +
            '<button class="btn btn-secondary btn-sm toggle-stu-btn" data-id="' +
            App.escapeHtml(st.user_id) +
            '">' +
            (st.active ? "Deactivate" : "Activate") +
            "</button>" +
            '<button class="btn btn-danger btn-sm del-stu-btn" data-id="' +
            App.escapeHtml(st.user_id) +
            '">Remove</button>' +
            "</td>" +
            "</tr>"
          );
        })
        .join("");

      document.querySelectorAll(".toggle-stu-btn").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          try {
            const resp = await App.apiFetch("/api/admin/students/" + encodeURIComponent(btn.dataset.id) + "/toggle", {
              method: "PUT",
            });
            App.showToast(resp.message, "success");
            loadAdminStudents();
          } catch (err) {
            App.showToast(err.message, "error");
          }
        });
      });

      document.querySelectorAll(".del-stu-btn").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          if (!window.confirm("Remove this student account permanently?")) return;
          try {
            const resp = await App.apiFetch("/api/admin/students/" + encodeURIComponent(btn.dataset.id), {
              method: "DELETE",
            });
            App.showToast(resp.message, "success");
            refreshAllAdminData();
          } catch (err) {
            App.showToast(err.message, "error");
          }
        });
      });
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  async function loadAdminWaitlists() {
    const container = document.getElementById("admin-waitlist-container");
    if (!container) return;

    try {
      const data = await App.apiFetch("/api/waitlist");
      const lists = data.waitlists || [];
      if (!lists.length) {
        container.innerHTML = '<p style="color:var(--text-secondary);">All waiting lists are currently empty.</p>';
        return;
      }

      container.innerHTML = lists
        .map(function (item) {
          const queueNames = (item.queue || [])
            .map(function (q, i) {
              return "#" + (i + 1) + " " + App.escapeHtml(q.user_name) + " (" + App.escapeHtml(q.preferred_date) + ")";
            })
            .join(" → ");

          return (
            '<div class="glass-card" style="padding:1rem;background:rgba(5,10,28,0.65);display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;margin-bottom:0.75rem;">' +
            "<div>" +
            "<strong>" +
            App.escapeHtml(item.resource_name) +
            " (" +
            App.escapeHtml(item.resource_id) +
            ")</strong>" +
            '<div style="font-size:0.82rem;color:var(--text-secondary);margin-top:0.25rem;">FIFO Queue (' +
            App.escapeHtml(item.size) +
            "): " +
            queueNames +
            "</div></div>" +
            '<button class="btn btn-primary btn-sm promote-wl-btn" data-rid="' +
            App.escapeHtml(item.resource_id) +
            '">Dequeue Next (popleft)</button>' +
            "</div>"
          );
        })
        .join("");

      document.querySelectorAll(".promote-wl-btn").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          try {
            const resp = await App.apiFetch("/api/waitlist/" + encodeURIComponent(btn.dataset.rid) + "/promote", {
              method: "POST",
            });
            App.showToast(resp.message, "success");
            refreshAllAdminData();
          } catch (err) {
            App.showToast(err.message, "error");
          }
        });
      });
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  document.addEventListener("DOMContentLoaded", initAdminPage);
})();
