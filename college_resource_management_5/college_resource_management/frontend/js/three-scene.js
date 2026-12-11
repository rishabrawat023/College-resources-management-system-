/* ==========================================================================
   Smart College Resource Management System - Three.js 3D Web Experiences
   ========================================================================== */

(function (global) {
  "use strict";

  function addEdgeWireframe(mesh, colorHex, opacity) {
    const edges = new THREE.EdgesGeometry(mesh.geometry);
    const lineMat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: opacity !== undefined ? opacity : 0.65,
    });
    const wire = new THREE.LineSegments(edges, lineMat);
    mesh.add(wire);
    return wire;
  }

  /* ------------------------------------------------------------------------
     1. Ambient 3D Particle & Polyhedra Background (All Pages)
     ------------------------------------------------------------------------ */
  function initAmbient3D(canvasId) {
    if (typeof THREE === "undefined") return null;
    const canvas = document.getElementById(canvasId || "ambient-canvas");
    if (!canvas) return null;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
    } catch (err) {
      return null;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 200);
    camera.position.z = 28;

    const ambientLight = new THREE.AmbientLight(0x94a3b8, 0.7);
    scene.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    dirLight.position.set(12, 18, 14);
    scene.add(dirLight);

    // Starfield particles
    const starCount = 420;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 90;
      starPositions[i * 3 + 1] = (Math.random() - 0.5) * 60;
      starPositions[i * 3 + 2] = (Math.random() - 0.5) * 55 - 10;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.16,
      transparent: true,
      opacity: 0.65,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    // Floating wireframe glass shapes
    const shapes = [];
    const geometries = [
      new THREE.IcosahedronGeometry(1.6, 0),
      new THREE.OctahedronGeometry(1.4, 0),
      new THREE.TorusGeometry(1.3, 0.35, 10, 24),
    ];
    const palette = [0x38bdf8, 0x818cf8, 0x34d399];

    for (let i = 0; i < 8; i++) {
      const geo = geometries[i % geometries.length];
      const mat = new THREE.MeshPhongMaterial({
        color: palette[i % palette.length],
        transparent: true,
        opacity: 0.12,
        shininess: 90,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        (Math.random() - 0.5) * 44,
        (Math.random() - 0.5) * 24,
        (Math.random() - 0.5) * 18 - 6
      );
      addEdgeWireframe(mesh, palette[i % palette.length], 0.35);
      scene.add(mesh);
      shapes.push({
        mesh: mesh,
        baseY: mesh.position.y,
        speed: 0.4 + Math.random() * 0.5,
        rotSpeed: 0.003 + Math.random() * 0.004,
      });
    }

    let mouseX = 0;
    let mouseY = 0;
    window.addEventListener("mousemove", function (e) {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      mouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    });

    window.addEventListener("resize", function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    let clock = new THREE.Clock();
    function animate() {
      requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      stars.rotation.y = elapsed * 0.018;
      camera.position.x += (mouseX * 2.2 - camera.position.x) * 0.03;
      camera.position.y += (-mouseY * 1.4 - camera.position.y) * 0.03;
      camera.lookAt(0, 0, 0);

      for (let i = 0; i < shapes.length; i++) {
        const s = shapes[i];
        s.mesh.rotation.x += s.rotSpeed;
        s.mesh.rotation.y += s.rotSpeed * 1.2;
        s.mesh.position.y = s.baseY + Math.sin(elapsed * s.speed + i) * 0.9;
      }
      renderer.render(scene, camera);
    }
    animate();
    return { scene: scene, camera: camera };
  }

  /* ------------------------------------------------------------------------
     2. Interactive 3D College Campus Diorama (Landing Page)
     ------------------------------------------------------------------------ */
  function initCampus3D(canvasId, onSelectBuilding) {
    if (typeof THREE === "undefined") return null;
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
    } catch (err) {
      return null;
    }

    const parent = canvas.parentElement;
    const width = parent.clientWidth || 640;
    const height = parent.clientHeight || 500;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 150);
    camera.position.set(14, 11.5, 16);
    camera.lookAt(0, 1.2, 0);

    // Lighting
    scene.add(new THREE.AmbientLight(0xcbd5e1, 0.75));
    const keyLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
    keyLight.position.set(12, 20, 10);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x818cf8, 2.2, 40);
    rimLight.position.set(-10, 8, -8);
    scene.add(rimLight);
    const accentLight = new THREE.PointLight(0x34d399, 1.6, 30);
    accentLight.position.set(8, 5, -9);
    scene.add(accentLight);

    const campusGroup = new THREE.Group();
    scene.add(campusGroup);

    // Base Platform + Cyber Grid
    const baseGeo = new THREE.CylinderGeometry(9.6, 10.2, 0.55, 48);
    const baseMat = new THREE.MeshPhongMaterial({
      color: 0x0b1536,
      transparent: true,
      opacity: 0.92,
      shininess: 60,
    });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.y = -0.3;
    addEdgeWireframe(baseMesh, 0x38bdf8, 0.35);
    campusGroup.add(baseMesh);

    const grid = new THREE.GridHelper(16, 16, 0x38bdf8, 0x1e293b);
    grid.position.y = 0.01;
    campusGroup.add(grid);

    // Glowing orbital ring around campus
    const ringGeo = new THREE.TorusGeometry(9.9, 0.05, 8, 96);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.05;
    campusGroup.add(ring);

    const interactiveZones = [];

    function registerZone(group, info) {
      group.userData.campusInfo = info;
      group.traverse(function (child) {
        if (child.isMesh) {
          child.userData.campusInfo = info;
          interactiveZones.push(child);
        }
      });
      campusGroup.add(group);
    }

    // Building 1: Smart Classrooms Tower (Academic Block)
    const classroomGroup = new THREE.Group();
    classroomGroup.position.set(-4.2, 0, -2.5);
    const towerMat = new THREE.MeshPhongMaterial({
      color: 0x1e3a8a,
      transparent: true,
      opacity: 0.85,
      shininess: 90,
    });
    const tower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.6, 2.8), towerMat);
    tower.position.y = 2.3;
    addEdgeWireframe(tower, 0x38bdf8, 0.75);
    classroomGroup.add(tower);

    for (let fl = 0; fl < 3; fl++) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(3.28, 0.16, 2.88),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.7 })
      );
      strip.position.y = 1.1 + fl * 1.3;
      classroomGroup.add(strip);
    }
    registerZone(classroomGroup, {
      title: "Academic Tower — Smart Classrooms",
      type: "Classroom",
      detail: "Interactive smartboards, 4K laser projectors, and modular seating (35–65 capacity).",
    });

    // Building 2: Computer Lab Hub (Hexagonal Tech Pod)
    const labGroup = new THREE.Group();
    labGroup.position.set(4.1, 0, -2.2);
    const labBody = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3, 2.6, 2.9, 6),
      new THREE.MeshPhongMaterial({ color: 0x312e81, transparent: true, opacity: 0.88, shininess: 100 })
    );
    labBody.position.y = 1.45;
    addEdgeWireframe(labBody, 0x818cf8, 0.85);
    labGroup.add(labBody);

    const labRoof = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 2.3, 0.8, 6),
      new THREE.MeshBasicMaterial({ color: 0x34d399, wireframe: true })
    );
    labRoof.position.y = 3.3;
    labGroup.add(labRoof);

    registerZone(labGroup, {
      title: "Tech Innovation Block — Computer Labs",
      type: "Computer Lab",
      detail: "High-spec GPU workstations, cybersecurity sandboxes, and robotics rigs.",
    });

    // Building 3: Seminar Hall Dome
    const seminarGroup = new THREE.Group();
    seminarGroup.position.set(-3.4, 0, 3.6);
    const semBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3, 2.4, 1.3, 24),
      new THREE.MeshPhongMaterial({ color: 0x0f766e, transparent: true, opacity: 0.82 })
    );
    semBase.position.y = 0.65;
    addEdgeWireframe(semBase, 0x34d399, 0.65);
    seminarGroup.add(semBase);

    const semDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshPhongMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.4,
        wireframe: true,
      })
    );
    semDome.position.y = 1.3;
    seminarGroup.add(semDome);

    registerZone(seminarGroup, {
      title: "Innovation Hub — Seminar Halls",
      type: "Seminar Hall",
      detail: "Glass-domed executive halls for colloquiums, demos, and symposiums (90–120 seats).",
    });

    // Building 4: Grand Auditorium
    const audiGroup = new THREE.Group();
    audiGroup.position.set(3.5, 0, 3.5);
    const audiBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 3.1, 1.9, 32),
      new THREE.MeshPhongMaterial({ color: 0x1e1b4b, transparent: true, opacity: 0.9, shininess: 90 })
    );
    audiBase.position.y = 0.95;
    addEdgeWireframe(audiBase, 0xfbbf24, 0.7);
    audiGroup.add(audiBase);

    const audiCrown = new THREE.Mesh(
      new THREE.TorusGeometry(2.1, 0.14, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    audiCrown.rotation.x = Math.PI / 2;
    audiCrown.position.y = 2.05;
    audiGroup.add(audiCrown);

    registerZone(audiGroup, {
      title: "Convocation Dome — Auditoriums",
      type: "Auditorium",
      detail: "Flagship 450-seat 3D acoustic auditorium with theatrical stage lighting.",
    });

    // Central Smart Campus Core (Floating Hologram Crystal)
    const coreCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.15, 0),
      new THREE.MeshPhongMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.85,
      })
    );
    coreCrystal.position.set(0, 2.8, 0);
    addEdgeWireframe(coreCrystal, 0xffffff, 0.7);
    campusGroup.add(coreCrystal);

    // Floating 3D Resource Models orbiting the Campus:
    // 1) Floating 3D Computer Workstation
    const floatPC = new THREE.Group();
    const monitor = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.7, 0.1),
      new THREE.MeshPhongMaterial({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.5 })
    );
    const stand = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.35, 0.18),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 })
    );
    stand.position.y = -0.45;
    floatPC.add(monitor, stand);
    floatPC.position.set(6.8, 4.6, 0.5);
    campusGroup.add(floatPC);

    // 2) Floating 3D Projector with Light Cone
    const floatProjector = new THREE.Group();
    const projBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.42, 0.7),
      new THREE.MeshPhongMaterial({ color: 0x818cf8 })
    );
    addEdgeWireframe(projBody, 0xc7d2fe, 0.8);
    const beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.75, 1.8, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
      })
    );
    beamCone.rotation.z = Math.PI / 2;
    beamCone.position.x = 1.25;
    floatProjector.add(projBody, beamCone);
    floatProjector.position.set(-6.8, 4.8, 0.6);
    campusGroup.add(floatProjector);

    // 3) Floating 3D Classroom Desk/Board
    const floatDesk = new THREE.Group();
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.8, 0.08),
      new THREE.MeshPhongMaterial({ color: 0x34d399, emissive: 0x047857, emissiveIntensity: 0.45 })
    );
    addEdgeWireframe(board, 0xa7f3d0, 0.8);
    floatDesk.add(board);
    floatDesk.position.set(0, 5.5, -5.8);
    campusGroup.add(floatDesk);

    // Orbit & Parallax Interaction
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let targetRotY = 0.45;
    let targetRotX = 0.08;
    let autoRotate = true;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    canvas.addEventListener("pointerdown", function (e) {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    });

    window.addEventListener("pointerup", function () {
      isDragging = false;
    });

    canvas.addEventListener("pointermove", function (e) {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (isDragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        targetRotY += dx * 0.009;
        targetRotX = Math.max(-0.28, Math.min(0.42, targetRotX + dy * 0.005));
        prevX = e.clientX;
        prevY = e.clientY;
      }
    });

    canvas.addEventListener("click", function (e) {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveZones, false);
      if (hits.length > 0 && hits[0].object.userData.campusInfo && onSelectBuilding) {
        onSelectBuilding(hits[0].object.userData.campusInfo);
      }
    });

    function handleResize() {
      if (!parent) return;
      const w = parent.clientWidth || 640;
      const h = parent.clientHeight || 500;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener("resize", handleResize);

    const clock = new THREE.Clock();
    function renderLoop() {
      requestAnimationFrame(renderLoop);
      const t = clock.getElapsedTime();

      if (autoRotate && !isDragging) {
        targetRotY += 0.0028;
      }

      campusGroup.rotation.y += (targetRotY - campusGroup.rotation.y) * 0.08;
      campusGroup.rotation.x += (targetRotX - campusGroup.rotation.x) * 0.08;

      coreCrystal.rotation.y = t * 0.9;
      coreCrystal.position.y = 2.8 + Math.sin(t * 2) * 0.28;

      floatPC.position.y = 4.6 + Math.sin(t * 1.7) * 0.35;
      floatPC.rotation.y = -t * 0.8;

      floatProjector.position.y = 4.8 + Math.cos(t * 1.5) * 0.35;
      floatProjector.rotation.y = t * 0.6;

      floatDesk.position.y = 5.5 + Math.sin(t * 1.3 + 1.2) * 0.32;
      floatDesk.rotation.y = Math.sin(t * 0.6) * 0.5;

      renderer.render(scene, camera);
    }
    renderLoop();

    return {
      toggleAutoRotate: function () {
        autoRotate = !autoRotate;
        return autoRotate;
      },
      resetView: function () {
        targetRotY = 0.45;
        targetRotX = 0.08;
      },
    };
  }

  /* ------------------------------------------------------------------------
     3. Interactive 3D Resource Model Viewer (Resource Details Modal)
     ------------------------------------------------------------------------ */
  function initResourcePreview3D(canvasId, resourceType) {
    if (typeof THREE === "undefined") return null;
    const canvas = document.getElementById(canvasId);
    if (!canvas) return null;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: true });
    } catch (err) {
      return null;
    }

    const box = canvas.parentElement;
    const w = box.clientWidth || 640;
    const h = box.clientHeight || 240;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 80);
    camera.position.set(6.5, 4.8, 7.5);
    camera.lookAt(0, 0.6, 0);

    scene.add(new THREE.AmbientLight(0xdbeafe, 0.8));
    const light = new THREE.DirectionalLight(0x38bdf8, 1.3);
    light.position.set(6, 10, 8);
    scene.add(light);

    const model = new THREE.Group();
    scene.add(model);

    // Room floor
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(6, 0.2, 4.8),
      new THREE.MeshPhongMaterial({ color: 0x0f172a, transparent: true, opacity: 0.9 })
    );
    addEdgeWireframe(floor, 0x38bdf8, 0.45);
    model.add(floor);

    if (resourceType === "Computer Lab") {
      for (let row = -1; row <= 1; row += 2) {
        for (let col = -1.6; col <= 1.6; col += 1.6) {
          const desk = new THREE.Mesh(
            new THREE.BoxGeometry(1.1, 0.45, 0.65),
            new THREE.MeshPhongMaterial({ color: 0x1e293b })
          );
          desk.position.set(col, 0.35, row * 1.1);
          const screen = new THREE.Mesh(
            new THREE.BoxGeometry(0.65, 0.42, 0.08),
            new THREE.MeshPhongMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.55 })
          );
          screen.position.set(col, 0.82, row * 1.1);
          model.add(desk, screen);
        }
      }
    } else if (resourceType === "Seminar Hall") {
      const stage = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 0.35, 1.4),
        new THREE.MeshPhongMaterial({ color: 0x312e81 })
      );
      stage.position.set(0, 0.28, -1.5);
      addEdgeWireframe(stage, 0x818cf8, 0.7);
      const podium = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.85, 0.45),
        new THREE.MeshPhongMaterial({ color: 0x34d399 })
      );
      podium.position.set(0, 0.85, -1.3);
      model.add(stage, podium);
      for (let r = 0; r < 3; r++) {
        const arc = new THREE.Mesh(
          new THREE.BoxGeometry(4.2, 0.25 + r * 0.16, 0.5),
          new THREE.MeshPhongMaterial({ color: 0x1e3a8a, transparent: true, opacity: 0.85 })
        );
        arc.position.set(0, 0.25 + r * 0.1, 0.2 + r * 0.75);
        addEdgeWireframe(arc, 0x38bdf8, 0.5);
        model.add(arc);
      }
    } else if (resourceType === "Auditorium") {
      const domeStage = new THREE.Mesh(
        new THREE.CylinderGeometry(1.8, 2.0, 0.4, 24, 1, false, 0, Math.PI),
        new THREE.MeshPhongMaterial({ color: 0x312e81 })
      );
      domeStage.rotation.y = Math.PI;
      domeStage.position.set(0, 0.3, -1.3);
      addEdgeWireframe(domeStage, 0xfbbf24, 0.7);
      model.add(domeStage);

      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(2.3, 0.08, 8, 32, Math.PI),
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
      );
      arch.position.set(0, 0.3, -1.3);
      model.add(arch);

      for (let tier = 0; tier < 4; tier++) {
        const seatRow = new THREE.Mesh(
          new THREE.CylinderGeometry(1.8 + tier * 0.55, 1.9 + tier * 0.55, 0.22, 24, 1, false, -0.9, 1.8),
          new THREE.MeshPhongMaterial({ color: 0x0f766e, transparent: true, opacity: 0.85 })
        );
        seatRow.position.set(0, 0.22 + tier * 0.22, -0.5);
        addEdgeWireframe(seatRow, 0x34d399, 0.45);
        model.add(seatRow);
      }
    } else {
      // Classroom default
      const smartboard = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 1.35, 0.12),
        new THREE.MeshPhongMaterial({ color: 0x34d399, emissive: 0x065f46, emissiveIntensity: 0.5 })
      );
      smartboard.position.set(0, 1.2, -2.1);
      addEdgeWireframe(smartboard, 0xa7f3d0, 0.85);
      model.add(smartboard);

      for (let r = 0; r < 2; r++) {
        for (let c = -1.6; c <= 1.6; c += 1.6) {
          const desk = new THREE.Mesh(
            new THREE.BoxGeometry(1.0, 0.48, 0.6),
            new THREE.MeshPhongMaterial({ color: 0x1e3a8a })
          );
          desk.position.set(c, 0.35, 0.1 + r * 1.15);
          addEdgeWireframe(desk, 0x38bdf8, 0.55);
          model.add(desk);
        }
      }
    }

    let dragging = false;
    let lastX = 0;
    let rotY = 0.4;
    let animId = null;

    canvas.onpointerdown = function (e) {
      dragging = true;
      lastX = e.clientX;
    };
    window.addEventListener("pointerup", function () {
      dragging = false;
    });
    canvas.onpointermove = function (e) {
      if (dragging) {
        rotY += (e.clientX - lastX) * 0.012;
        lastX = e.clientX;
      }
    };

    function tick() {
      animId = requestAnimationFrame(tick);
      if (!dragging) rotY += 0.007;
      model.rotation.y = rotY;
      renderer.render(scene, camera);
    }
    tick();

    return {
      destroy: function () {
        if (animId) cancelAnimationFrame(animId);
        renderer.dispose();
      },
    };
  }

  global.SmartCampus3D = {
    initAmbient3D: initAmbient3D,
    initCampus3D: initCampus3D,
    initResourcePreview3D: initResourcePreview3D,
  };
})(window);
