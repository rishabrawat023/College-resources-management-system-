/* ==========================================================================
   Smart College Resource Management System - Student Dashboard & Charts
   ========================================================================== */

(function () {
  "use strict";

  const App = window.SmartCampusApp;

  function drawDonutChart(canvasId, labels, values, colors) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    const width = rect.width || 420;
    const height = rect.height || 260;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const total = values.reduce(function (a, b) {
      return a + b;
    }, 0);

    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.34;
    const cy = height * 0.5;
    const radius = Math.min(cx, cy) - 18;
    const innerRadius = radius * 0.6;

    if (total === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
      ctx.lineWidth = radius - innerRadius;
      ctx.stroke();

      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 13px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No Data", cx, cy + 4);
    } else {
      let startAngle = -Math.PI / 2;
      for (let i = 0; i < values.length; i++) {
        const sliceAngle = (values[i] / total) * Math.PI * 2;
        if (sliceAngle > 0) {
          ctx.beginPath();
          ctx.arc(cx, cy, radius, startAngle, startAngle + sliceAngle);
          ctx.arc(cx, cy, innerRadius, startAngle + sliceAngle, startAngle, true);
          ctx.closePath();
          ctx.fillStyle = colors[i % colors.length];
          ctx.fill();
          startAngle += sliceAngle;
        }
      }

      ctx.fillStyle = "#f1f5f9";
      ctx.font = "800 22px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(total), cx, cy + 4);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 11px Inter, sans-serif";
      ctx.fillText("Total", cx, cy + 20);
    }

    // Legend on the right
    const legendX = width * 0.65;
    let legendY = 44;
    for (let j = 0; j < labels.length; j++) {
      ctx.fillStyle = colors[j % colors.length];
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(legendX, legendY - 10, 12, 12, 3) : ctx.rect(legendX, legendY - 10, 12, 12);
      ctx.fill();

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 12px Inter, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(labels[j] + " (" + values[j] + ")", legendX + 20, legendY);
      legendY += 34;
    }
  }

  function drawBarChart(canvasId, labels, values, colors) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    const width = rect.width || 420;
    const height = rect.height || 260;

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const padLeft = 36;
    const padRight = 20;
    const padTop = 24;
    const padBottom = 38;
    const chartW = width - padLeft - padRight;
    const chartH = height - padTop - padBottom;
    const maxVal = Math.max.apply(null, values.concat([4]));

    // Grid lines
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = padTop + (chartH / 4) * g;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(width - padRight, y);
      ctx.stroke();
    }

    const barSpace = chartW / Math.max(labels.length, 1);
    const barW = Math.min(46, barSpace * 0.52);

    for (let i = 0; i < labels.length; i++) {
      const val = values[i] || 0;
      const barH = (val / maxVal) * (chartH - 12);
      const x = padLeft + barSpace * i + (barSpace - barW) / 2;
      const y = padTop + chartH - barH;

      const grad = ctx.createLinearGradient(x, y, x, padTop + chartH);
      grad.addColorStop(0, colors[i % colors.length]);
      grad.addColorStop(1, "rgba(15, 23, 42, 0.3)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(x, y, barW, Math.max(barH, 3), [8, 8, 2, 2]);
      } else {
        ctx.rect(x, y, barW, Math.max(barH, 3));
      }
      ctx.fill();

      ctx.fillStyle = "#f1f5f9";
      ctx.font = "700 12px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(String(val), x + barW / 2, y - 6);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 11px Inter, sans-serif";
      ctx.fillText(labels[i], x + barW / 2, height - 14);
    }
  }

  async function initDashboard() {
    const user = await App.initPageShell({ requireAuth: true });
    if (!user) return;

    const welcomeEl = document.getElementById("dashboard-welcome");
    if (welcomeEl) {
      welcomeEl.textContent = "Welcome back, " + user.name + " (" + (user.department || user.role) + ")";
    }

    try {
      const data = await App.apiFetch("/api/dashboard/stats");
      const m = data.metrics;

      App.animateCounter(document.getElementById("stat-available"), m.total_available_resources);
      App.animateCounter(document.getElementById("stat-booked"), m.currently_booked);
      App.animateCounter(document.getElementById("stat-upcoming"), m.upcoming_bookings);
      App.animateCounter(document.getElementById("stat-pending"), m.pending_requests);

      const typeMap = data.charts.resources_by_type || {};
      const typeLabels = Object.keys(typeMap);
      const typeValues = Object.values(typeMap);
      const typeColors = ["#38bdf8", "#818cf8", "#34d399", "#fbbf24"];

      const statusMap = data.charts.bookings_by_status || {};
      const statusLabels = Object.keys(statusMap);
      const statusValues = Object.values(statusMap);
      const statusColors = ["#34d399", "#fbbf24", "#fb7185", "#94a3b8"];

      drawDonutChart("chart-resource-types", typeLabels, typeValues, typeColors);
      drawBarChart("chart-booking-status", statusLabels, statusValues, statusColors);

      window.addEventListener("resize", function () {
        drawDonutChart("chart-resource-types", typeLabels, typeValues, typeColors);
        drawBarChart("chart-booking-status", statusLabels, statusValues, statusColors);
      });

      renderUpcoming(data.upcoming_list || []);
      renderActivity(data.recent_activity || []);
      renderWaitlist(data.waitlist_entries || []);
    } catch (err) {
      App.showToast(err.message, "error");
    }
  }

  function renderUpcoming(items) {
    const container = document.getElementById("upcoming-bookings-list");
    if (!container) return;
    if (!items.length) {
      container.innerHTML =
        '<p style="color:var(--text-secondary);">No upcoming bookings yet. <a href="/resources.html" style="color:var(--accent-cyan);">Explore resources</a> to reserve a slot.</p>';
      return;
    }

    container.innerHTML = items
      .map(function (b) {
        return (
          '<div class="glass-card" style="padding:1rem; margin-bottom:0.75rem; background:rgba(7,13,34,0.65);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">' +
          "<strong>" +
          App.escapeHtml(b.resource_name) +
          "</strong>" +
          '<span class="' +
          App.statusBadgeClass(b.status) +
          '">' +
          App.escapeHtml(b.status) +
          "</span>" +
          "</div>" +
          '<div style="font-size:0.84rem;color:var(--text-secondary);margin-top:0.35rem;">' +
          App.escapeHtml(b.date) +
          " • " +
          App.escapeHtml(b.start_time) +
          " – " +
          App.escapeHtml(b.end_time) +
          " • " +
          App.escapeHtml(b.purpose) +
          "</div>" +
          "</div>"
        );
      })
      .join("");
  }

  function renderActivity(items) {
    const container = document.getElementById("recent-activity-list");
    if (!container) return;
    if (!items.length) {
      container.innerHTML = '<p style="color:var(--text-secondary);">No recent booking activity.</p>';
      return;
    }

    container.innerHTML = items
      .map(function (b) {
        return (
          '<div style="display:flex;justify-content:space-between;align-items:center;padding:0.7rem 0;border-bottom:1px solid rgba(148,163,184,0.12);">' +
          "<div>" +
          '<div style="font-weight:600;font-size:0.9rem;">' +
          App.escapeHtml(b.booking_id) +
          " — " +
          App.escapeHtml(b.resource_name) +
          "</div>" +
          '<div style="font-size:0.8rem;color:var(--text-secondary);">' +
          App.escapeHtml(b.date) +
          " (" +
          App.escapeHtml(b.start_time) +
          "-" +
          App.escapeHtml(b.end_time) +
          ")" +
          "</div>" +
          "</div>" +
          '<span class="' +
          App.statusBadgeClass(b.status) +
          '">' +
          App.escapeHtml(b.status) +
          "</span>" +
          "</div>"
        );
      })
      .join("");
  }

  function renderWaitlist(entries) {
    const container = document.getElementById("dashboard-waitlist");
    if (!container) return;
    if (!entries.length) {
      container.innerHTML =
        '<p style="color:var(--text-secondary);">You are not in any resource waiting list queue.</p>';
      return;
    }

    container.innerHTML = entries
      .map(function (w) {
        return (
          '<div class="glass-card" style="padding:0.9rem; margin-bottom:0.65rem; background:rgba(7,13,34,0.65);">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;">' +
          "<strong>" +
          App.escapeHtml(w.resource_id) +
          "</strong>" +
          '<span class="badge badge-type">Queue #' +
          App.escapeHtml(w.position) +
          "</span>" +
          "</div>" +
          '<div style="font-size:0.82rem;color:var(--text-secondary);margin-top:0.3rem;">' +
          "Preferred: " +
          App.escapeHtml(w.preferred_date) +
          " • " +
          App.escapeHtml(w.start_time) +
          "-" +
          App.escapeHtml(w.end_time) +
          "</div>" +
          "</div>"
        );
      })
      .join("");
  }

  document.addEventListener("DOMContentLoaded", initDashboard);
})();
