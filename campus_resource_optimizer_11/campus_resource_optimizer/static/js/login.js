const $ = (id) => document.getElementById(id);

const ROLE_COPY = {
  student: {
    badge: "STUDENT ACCESS PORTAL",
    subtitle:
      "Discover available classrooms, computer labs, seminar halls, and auditoriums — inspect real-time room details and book your slot effortlessly.",
    previewIcon: "🎓",
    previewTitle: "Student Capabilities",
    previewDesc: "Self-service campus space booking",
    capabilities: [
      "View all currently available resources",
      "Check room specs, capacity & live time slots",
      "Book available spaces or join FIFO queue",
      "View and manage your own reservations",
    ],
    heading: "Welcome back, Student",
    subtext: "Sign in with your student account to browse & book campus resources.",
    btnLabel: "Sign in as Student",
  },
  admin: {
    badge: "ADMINISTRATION PORTAL",
    subtitle:
      "Full operational control over campus infrastructure — add facilities, edit specifications, manage availability windows, and oversee every booking.",
    previewIcon: "🛡️",
    previewTitle: "Admin Capabilities",
    previewDesc: "Full campus resource governance",
    capabilities: [
      "Add, edit & remove campus resources",
      "Manage availability (Available / Maintenance / Unavailable)",
      "Book spaces & oversee all campus schedules",
      "Manage waiting list & auto-promotion queue",
    ],
    heading: "Administrator Sign In",
    subtext: "Sign in with admin credentials to manage campus resources & bookings.",
    btnLabel: "Sign in as Admin",
  },
};

let currentRole = "student";
let registerMode = false;

function showAlert(message) {
  const box = $("authAlert");
  box.textContent = message;
  box.hidden = false;
  box.style.animation = "none";
  void box.offsetWidth;
  box.style.animation = "";
}

function clearAlert() {
  $("authAlert").hidden = true;
}

function setRole(role) {
  currentRole = role;
  document.body.dataset.role = role;

  document.querySelectorAll(".role-tab").forEach((tab) => {
    const active = tab.dataset.role === role;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });

  const cfg = ROLE_COPY[role];
  $("portalBadgeText").textContent = cfg.badge;
  $("portalSubtitle").textContent = cfg.subtitle;
  $("previewIcon").textContent = cfg.previewIcon;
  $("previewTitle").textContent = cfg.previewTitle;
  $("previewDesc").textContent = cfg.previewDesc;
  $("capabilityList").innerHTML = cfg.capabilities
    .map((item) => `<li><span>✓</span> ${item}</li>`)
    .join("");

  if (role === "admin" && registerMode) {
    setRegisterMode(false);
  }
  $("registerToggleRow").hidden = role === "admin";

  if (!registerMode) {
    $("authHeading").textContent = cfg.heading;
    $("authSubtext").textContent = cfg.subtext;
    $("loginSubmitBtn").querySelector(".btn-label").textContent = cfg.btnLabel;
  }

  const card = $("authCard");
  card.classList.remove("flip-pulse");
  void card.offsetWidth;
  card.classList.add("flip-pulse");
  clearAlert();
}

function setRegisterMode(enabled) {
  registerMode = enabled;
  $("loginForm").hidden = enabled;
  $("registerForm").hidden = !enabled;
  clearAlert();

  if (enabled) {
    $("authHeading").textContent = "Create Student Account";
    $("authSubtext").textContent =
      "Register with your student details to immediately access CampusFlow.";
    $("registerPrompt").textContent = "Already have a student account?";
    $("toggleRegisterBtn").textContent = "Back to Student Login";
  } else {
    const cfg = ROLE_COPY[currentRole];
    $("authHeading").textContent = cfg.heading;
    $("authSubtext").textContent = cfg.subtext;
    $("registerPrompt").textContent = "New student on campus?";
    $("toggleRegisterBtn").textContent = "Create Student Account";
  }
}

document.querySelectorAll(".role-tab").forEach((btn) => {
  btn.addEventListener("click", () => setRole(btn.dataset.role));
});

$("toggleRegisterBtn").addEventListener("click", () => {
  setRegisterMode(!registerMode);
});

document.querySelectorAll("[data-toggle-pw]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = $(btn.dataset.togglePw);
    input.type = input.type === "password" ? "text" : "password";
  });
});

$("fillStudentDemo").addEventListener("click", () => {
  setRole("student");
  setRegisterMode(false);
  $("loginUsername").value = "student";
  $("loginPassword").value = "student123";
  $("loginUsername").focus();
});

$("fillAdminDemo").addEventListener("click", () => {
  setRole("admin");
  $("loginUsername").value = "admin";
  $("loginPassword").value = "admin123";
  $("loginUsername").focus();
});

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();
  const btn = $("loginSubmitBtn");
  const label = btn.querySelector(".btn-label");
  const prevText = label.textContent;
  btn.disabled = true;
  label.textContent = "Signing in...";

  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: $("loginUsername").value.trim(),
        password: $("loginPassword").value,
        role: currentRole,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Unable to sign in.");
    }
    window.location.href = data.redirect || "/";
  } catch (err) {
    showAlert(err.message);
    btn.disabled = false;
    label.textContent = prevText;
  }
});

$("registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAlert();
  const btn = $("registerSubmitBtn");
  const label = btn.querySelector(".btn-label");
  const prevText = label.textContent;
  btn.disabled = true;
  label.textContent = "Creating account...";

  try {
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: $("regName").value.trim(),
        department: $("regDept").value.trim(),
        student_id: $("regStudentId").value.trim(),
        username: $("regUsername").value.trim(),
        password: $("regPassword").value,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error || "Could not create account.");
    }
    window.location.href = data.redirect || "/";
  } catch (err) {
    showAlert(err.message);
    btn.disabled = false;
    label.textContent = prevText;
  }
});

// Subtle interactive 3D mouse tilt on the showcase stack
const tiltStage = $("tiltStage");
if (tiltStage) {
  const stack = tiltStage.querySelector(".card-3d-stack");
  let tiltFrame = null;
  tiltStage.addEventListener("mousemove", (e) => {
    const rect = tiltStage.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    if (tiltFrame) cancelAnimationFrame(tiltFrame);
    tiltFrame = requestAnimationFrame(() => {
      stack.style.transition = "none";
      stack.style.transform = `rotateY(${x * 12}deg) rotateX(${-y * 10}deg)`;
    });
  });
  tiltStage.addEventListener("mouseleave", () => {
    if (tiltFrame) cancelAnimationFrame(tiltFrame);
    stack.style.transition = "transform 0.3s ease-out";
    stack.style.transform = "rotateY(0deg) rotateX(0deg)";
  });
}
