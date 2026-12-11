/* ==========================================================================
   Smart College Resource Management System - Shared Core & Navigation
   ========================================================================== */

(function (global) {
  "use strict";

  async function apiFetch(url, options) {
    const config = Object.assign(
      {
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
      },
      options || {}
    );

    const response = await fetch(url, config);
    let data = {};
    try {
      data = await response.json();
    } catch (e) {
      data = {};
    }

    if (!response.ok) {
      const err = new Error(data.error || "Request failed with status " + response.status);
      err.status = response.status;
      err.payload = data;
      throw err;
    }
    return data;
  }

  function showToast(message, type) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className = "toast " + (type || "info");

    const text = document.createElement("span");
    text.textContent = message;

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "×";
    closeBtn.style.cssText =
      "background:none;border:none;color:#94a3b8;font-size:1.1rem;cursor:pointer;";
    closeBtn.onclick = function () {
      toast.remove();
    };

    toast.appendChild(text);
    toast.appendChild(closeBtn);
    container.appendChild(toast);

    setTimeout(function () {
      if (toast.parentNode) toast.remove();
    }, 4200);
  }

  function animateCounter(el, targetValue, durationMs) {
    if (!el) return;
    const target = Number(targetValue) || 0;
    const duration = durationMs || 900;

    if (typeof gsap !== "undefined") {
      const obj = { val: 0 };
      gsap.to(obj, {
        val: target,
        duration: duration / 1000,
        ease: "power2.out",
        onUpdate: function () {
          el.textContent = Math.round(obj.val).toLocaleString();
        },
      });
      return;
    }

    const start = performance.now();
    function step(now) {
      const progress = Math.min((now - start) / duration, 1);
      el.textContent = Math.round(target * progress).toLocaleString();
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function initTiltCards() {
    const cards = document.querySelectorAll(".tilt-card");
    cards.forEach(function (card) {
      card.addEventListener("mousemove", function (e) {
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        const rotateX = ((y - centerY) / centerY) * -5;
        const rotateY = ((x - centerX) / centerX) * 5;

        card.style.setProperty("--mouse-x", (x / rect.width) * 100 + "%");
        card.style.setProperty("--mouse-y", (y / rect.height) * 100 + "%");
        card.style.transform =
          "perspective(900px) rotateX(" +
          rotateX.toFixed(2) +
          "deg) rotateY(" +
          rotateY.toFixed(2) +
          "deg) translateY(-3px)";
      });

      card.addEventListener("mouseleave", function () {
        card.style.transform = "";
      });
    });
  }

  function statusBadgeClass(status) {
    const key = String(status || "").toLowerCase();
    if (key === "available" || key === "approved") return "badge badge-available";
    if (key === "pending" || key === "maintenance") return "badge badge-pending";
    return "badge badge-unavailable";
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }

  async function initPageShell(options) {
    const opts = options || {};
    if (global.SmartCampus3D) {
      global.SmartCampus3D.initAmbient3D("ambient-canvas");
    }
    initTiltCards();

    // Mobile nav toggle
    const toggleBtn = document.getElementById("mobile-nav-toggle");
    const navLinks = document.getElementById("nav-links");
    if (toggleBtn && navLinks) {
      toggleBtn.addEventListener("click", function () {
        navLinks.classList.toggle("open");
      });
    }

    let currentUser = null;
    try {
      const authState = await apiFetch("/api/auth/me");
      if (authState.authenticated && authState.user) {
        currentUser = authState.user;
      }
    } catch (err) {
      currentUser = null;
    }

    // Enforce route protection if specified
    if (opts.requireAuth && !currentUser) {
      window.location.href = "/login.html";
      return null;
    }
    if (opts.requireAdmin && (!currentUser || currentUser.role !== "admin")) {
      showToast("Administrator access required.", "error");
      window.location.href = currentUser ? "/dashboard.html" : "/login.html";
      return null;
    }

    renderNavAuthState(currentUser);

    if (typeof gsap !== "undefined") {
      gsap.from(".gsap-reveal", {
        y: 22,
        opacity: 0,
        duration: 0.65,
        stagger: 0.08,
        ease: "power3.out",
        clearProps: "transform",
      });
    }

    return currentUser;
  }

  function renderNavAuthState(user) {
    const navActions = document.getElementById("nav-actions");
    const adminNavLink = document.getElementById("nav-admin-link");
    const dashNavLink = document.getElementById("nav-dashboard-link");
    const bookingsNavLink = document.getElementById("nav-bookings-link");

    if (adminNavLink) {
      adminNavLink.style.display = user && user.role === "admin" ? "inline-flex" : "none";
    }
    if (dashNavLink) {
      dashNavLink.style.display = user ? "inline-flex" : "none";
    }
    if (bookingsNavLink) {
      bookingsNavLink.style.display = user ? "inline-flex" : "none";
    }

    if (!navActions) return;

    if (!user) {
      navActions.innerHTML =
        '<a href="/login.html" class="btn btn-secondary btn-sm">Login</a>' +
        '<a href="/register.html" class="btn btn-primary btn-sm">Register</a>';
      return;
    }

    navActions.innerHTML =
      '<div class="user-pill">' +
      '<span class="user-name-text">' +
      escapeHtml(user.name) +
      "</span>" +
      '<span class="user-role-tag">' +
      escapeHtml(user.role) +
      "</span>" +
      "</div>" +
      '<button id="logout-btn" class="btn btn-danger btn-sm">Logout</button>';

    const logoutBtn = document.getElementById("logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", async function () {
        try {
          await apiFetch("/api/auth/logout", { method: "POST" });
          showToast("Logged out successfully.", "success");
          setTimeout(function () {
            window.location.href = "/index.html";
          }, 400);
        } catch (err) {
          showToast(err.message, "error");
        }
      });
    }
  }

  global.SmartCampusApp = {
    apiFetch: apiFetch,
    showToast: showToast,
    animateCounter: animateCounter,
    initTiltCards: initTiltCards,
    statusBadgeClass: statusBadgeClass,
    escapeHtml: escapeHtml,
    initPageShell: initPageShell,
  };
})(window);
