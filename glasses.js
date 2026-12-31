// ==========================================================
// FLOATING GLASSES
// Black camera glasses modelled in 3D. They drift slowly through the
// empty space of each section, behind the content, and fade into the
// background. Without WebGL the page simply has no glasses.
// ==========================================================

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.155/build/three.module.js';

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
const $ = selector => document.querySelector(selector);

const STAGE = 340;            // canvas size in px
const BACKGROUND = "#0e0f12";
const WIDTH = 14.6;           // frame width in model units (1 unit = 1 cm)

// ================= RESTING PLACES =================
// x / y: centre in the viewport, size: width in px, turn: which way they face

let stops = [];

function box(selector) {
  const r = $(selector).getBoundingClientRect();
  return {
    left: r.left, right: r.right,
    top: r.top + scrollY, bottom: r.bottom + scrollY,
    x: r.left + r.width / 2, y: r.top + scrollY + r.height / 2
  };
}

function measure() {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const top = id => box("#" + id).top;

  if (vw <= 900) {
    // Stacked layout: the free strip above each section title
    stops = ["home", "about", "skills", "experience", "projects", "contact"].map((id, i) => ({
      at: top(id), x: i === 0 ? vw / 2 : vw - 62, y: 52, size: 76, turn: i % 2 ? -0.45 : 0.45
    }));
  } else {
    const name = box(".gradient-text");
    const text = box(".hero-description");
    const gap = box(".hero-right").left - name.right;
    const about = top("about");
    const logSpace = box(".about-right .terminal").top - about;
    const timeline = box(".timeline");
    const experience = top("experience");
    const projects = top("projects");
    const grid = box(".project-grid");
    const contact = box("#contact");
    const info = box(".contact-terminal");
    const size = clamp(vw * 0.125, 120, 180);

    stops = [
      { at: 0, x: name.right + gap * 0.53, y: mix(box("h1").top, text.top, 0.42), size: Math.min(size, gap * 0.6), turn: 0.5 },
      { at: about, x: box(".about-right .terminal").x, y: logSpace / 2, size: Math.min(size * 0.8, logSpace), turn: -0.45 },
      { at: top("skills"), x: vw * 0.16, y: vh * 0.52, size, turn: 0.5 },
      ...[...document.querySelectorAll(".timeline-item")].map(item => {
        const r = item.getBoundingClientRect();
        const middle = r.top + scrollY + r.height / 2;
        const at = Math.max(experience, middle - vh / 2);
        const left = item.classList.contains("left");
        return { at, x: mix(timeline.left, timeline.right, left ? 0.79 : 0.21), y: middle - at, size, turn: left ? -0.5 : 0.5 };
      }),
      { at: projects, x: mix(grid.left, grid.right, 0.75), y: box(".project-card:last-child").y - projects, size, turn: -0.5 },
      { at: contact.top, x: info.x, y: (info.bottom + contact.bottom) / 2 - contact.top, size: size * 0.9, turn: 0.45 }
    ];
  }

  const maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
  stops.forEach(s => { s.at = Math.min(s.at, maxScroll); });
}

function sample(scroll) {
  let i = 0;
  while (i < stops.length - 2 && scroll >= stops[i + 1].at) i++;
  const a = stops[i];
  const b = stops[i + 1];
  const t = smooth(clamp((scroll - a.at) / Math.max(1, b.at - a.at)));
  return {
    x: mix(a.x, b.x, t), y: mix(a.y, b.y, t),
    size: mix(a.size, b.size, t), turn: mix(a.turn, b.turn, t)
  };
}

// ================= MODEL =================

const bend = x => -0.021 * x * x;       // the front curves around the face
const LENS_X = 3.62;

// Outlines of the right side, seen from the front, around the lens centre
const LENS = [[-2.38, 1.35], [-1.5, 1.78], [0.2, 1.95], [1.9, 1.95], [2.55, 1.5], [2.45, 0.1], [2.08, -1.25], [1.05, -1.82], [-0.85, -1.82], [-2.0, -1.1], [-2.45, 0.2]];
const RIM = [[-2.85, 1.75], [-1.6, 2.32], [0.2, 2.56], [2.1, 2.66], [3.5, 2.5], [3.12, 0.3], [2.62, -1.6], [1.25, -2.27], [-1.0, -2.27], [-2.46, -1.4], [-2.95, 0.2]];

// Radius of a closed outline for every angle, so two outlines can be joined
function outline(points, steps) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], 0)), true, "centripetal");
  const polar = curve.getPoints(600).map(p => [Math.atan2(p.y, p.x), Math.hypot(p.x, p.y)]).sort((a, b) => a[0] - b[0]);
  return Array.from({ length: steps }, (_, i) => {
    const angle = -Math.PI + (i / steps) * Math.PI * 2;
    let k = polar.findIndex(p => p[0] >= angle);
    if (k <= 0) k = 0;
    const r = polar[k][1];
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  });
}

// Joins rings of points into one smooth surface
function skin(rings, closedAlong) {
  const around = rings[0].length;
  const index = [];
  const last = closedAlong ? rings.length : rings.length - 1;
  for (let i = 0; i < last; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * around + j;
      const b = i * around + (j + 1) % around;
      const c = ((i + 1) % rings.length) * around + j;
      const d = ((i + 1) % rings.length) * around + (j + 1) % around;
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(rings.flat(2), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// Rounded rectangle cross-section, values from -1 to 1
const PROFILE = Array.from({ length: 28 }, (_, i) => {
  const a = (i / 28) * Math.PI * 2;
  const power = v => Math.sign(v) * Math.pow(Math.abs(v), 0.42);
  return [power(Math.cos(a)), power(Math.sin(a))];
});

function rimGeometry(side) {
  const steps = 160;
  const inner = outline(LENS, steps);
  const outer = outline(RIM, steps);
  return skin(inner.map((p, i) => PROFILE.map(([u, v]) => {
    const t = (u + 1) / 2;
    const x = side * (LENS_X + mix(p[0], outer[i][0], t));
    return [x, mix(p[1], outer[i][1], t), bend(x) + v * 0.24];
  })), true);
}

function lensGeometry(side) {
  const edge = outline(LENS, 96);
  const rings = [0.001, 0.35, 0.7, 1.02].map(scale => edge.map(([px, py]) => {
    const x = side * (LENS_X + px * scale);
    return [x, py * scale, bend(x) + 0.1 * (1 - scale * scale)];
  }));
  return skin(rings, false);
}

function bridgeGeometry() {
  return skin(Array.from({ length: 25 }, (_, i) => {
    const k = (i / 24) * 2 - 1;
    const x = k * 1.12;
    const half = 0.35 + 0.2 * k * k;
    const middle = 1.36 + 0.02 * k * k;
    return PROFILE.map(([u, v]) => [x, middle + u * half, bend(x) + v * 0.24]);
  }), false);
}

function templeGeometry(side) {
  const path = new THREE.CatmullRomCurve3([
    [6.98, 1.72, -0.75], [7.12, 1.7, -2.2], [7.15, 1.62, -5.5], [7.05, 1.62, -8.6], [6.9, 1.3, -11], [6.75, 0.1, -12.7], [6.55, -1.7, -13.9]
  ].map(p => new THREE.Vector3(side * p[0], p[1], p[2])));
  const steps = 60;
  return skin(Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const p = path.getPoint(t);
    const d = path.getTangent(t);
    const up = new THREE.Vector3(0, -d.z, d.y).normalize();
    // Deep at the hinge, where the electronics sit, slimmer towards the ear
    const half = (mix(0.74, 0.4, smooth(clamp((t - 0.3) / 0.25))) + 0.12 * smooth(clamp((t - 0.72) / 0.2))) * (t > 0.96 ? Math.sqrt(1 - ((t - 0.96) / 0.041) ** 2) : 1);
    return PROFILE.map(([u, v]) => [p.x + v * 0.21, p.y + up.y * u * half, p.z + up.z * u * half]);
  }), false);
}

// The script logo as pen strokes: [line width, ...points]
const LOGO = [
  [21, 178, 268, 260, 215, 336, 184, 374, 202, 374, 255, 325, 325, 226, 394, 268, 432, 318, 485],
  [17, 308, 225, 286, 310, 256, 400, 230, 475],
  [14, 366, 356, 332, 372, 306, 402, 322, 414, 352, 388, 369, 354, 360, 390, 372, 402, 388, 380],
  [14, 391, 348, 381, 382, 398, 386, 434, 338, 412, 420, 385, 508],
  [15, 515, 370, 538, 285, 574, 192, 622, 126, 650, 140, 634, 196, 574, 252, 592, 300, 570, 358, 515, 414],
  [14, 656, 294, 624, 312, 603, 338, 620, 346, 646, 322, 660, 292, 650, 326, 660, 338, 677, 318],
  [14, 696, 278, 684, 328, 697, 300, 722, 270, 733, 280, 726, 310, 748, 316]
];

// Draws the logo level, `width` wide, with its top left corner at x / y
function drawLogo(ctx, x, y, width, color, extra = 0) {
  const k = width / 600;
  const at = (px, py) => [x + (px - 165) * k, y + (py - 235 + (px - 165) * 0.2) * k * 0.8];
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineCap = ctx.lineJoin = "round";
  LOGO.forEach(([line, ...n]) => {
    const points = [];
    for (let i = 0; i < n.length; i += 2) points.push(new THREE.Vector2(...at(n[i], n[i + 1])));
    ctx.lineWidth = (line + extra) * k;
    ctx.beginPath();
    new THREE.SplineCurve(points).getPoints(70).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.arc(...at(474, 344), (13 + extra / 2) * k, 0, Math.PI * 2);
  ctx.fill();
}

function paint(width, height, sharpness, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = sharpness;
  return texture;
}

// Soft studio lights in the page's colours, seen only as reflections
function studio(renderer) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#07080a");
  const panel = (color, power, w, h, x, y, z) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide })
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel("#ffffff", 5, 9, 2.4, 0, 8, 4);
  panel("#ffe2cc", 2.2, 2, 6, -6, 2, 7);
  panel("#dfe6f5", 3.6, 16, 1.6, 0, 4.2, 11);
  panel("#aeb8cc", 1.15, 18, 9, 0, -1, 13);
  panel("#ff6a00", 7, 2.5, 9, -9, 0, -1);
  panel("#3b82f6", 8, 2.5, 9, 9, 0, -1);
  const generator = new THREE.PMREMGenerator(renderer);
  const texture = generator.fromScene(scene, 0.03).texture;
  generator.dispose();
  return texture;
}

function buildGlasses(sharpness) {
  const group = new THREE.Group();
  const frame = new THREE.MeshPhysicalMaterial({
    color: "#22262f", roughness: 0.3, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.14, side: THREE.DoubleSide
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: "#1b2430", roughness: 0.05, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide
  });
  const badge = new THREE.MeshBasicMaterial({
    map: paint(512, 256, sharpness, ctx => drawLogo(ctx, 40, 40, 430, "#d9dbdf", 4)), transparent: true, opacity: 0.85, depthWrite: false
  });
  const add = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    return mesh;
  };

  [-1, 1].forEach(side => {
    add(rimGeometry(side), frame);
    add(templeGeometry(side), frame);
    add(lensGeometry(side), glass).renderOrder = 2;

    // Small metal logo on the outside of the arm
    const logo = add(new THREE.PlaneGeometry(2, 1), badge);
    logo.position.set(side * 7.37, 1.68, -3.2);
    logo.rotation.y = side * Math.PI / 2;

    // Camera on one corner, capture light on the other
    const x = side * (LENS_X + 2.86);
    const place = (mesh, lift) => {
      mesh.position.set(x, 2.02, bend(x) + 0.24 + lift);
      mesh.rotation.y = side * 0.26;
      return mesh;
    };
    place(add(new THREE.TorusGeometry(0.27, 0.035, 12, 48), new THREE.MeshStandardMaterial({ color: "#565c68", metalness: 0.9, roughness: 0.25 })), 0.015);
    place(add(new THREE.CircleGeometry(0.26, 40), new THREE.MeshPhysicalMaterial({ color: "#05070c", roughness: 0.06, clearcoat: 1 })), 0.02);
    place(add(new THREE.CircleGeometry(side > 0 ? 0.12 : 0.07, 32), new THREE.MeshBasicMaterial({ color: side > 0 ? "#1d3a66" : "#cfd6e2" })), 0.03);
  });
  add(bridgeGeometry(), frame);

  // Turn around the middle of the visible front, not the empty space behind it
  group.children.forEach(mesh => { mesh.position.z += 2.6; });
  return group;
}

// ================= START =================

async function init() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(STAGE, STAGE);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.45;   // overall brightness of the glasses

  const canvas = renderer.domElement;
  canvas.className = "glasses3d";
  canvas.setAttribute("aria-hidden", "true");

  const scene = new THREE.Scene();
  scene.environment = studio(renderer);
  // The arms sink into the page background towards the ears
  scene.fog = new THREE.Fog(BACKGROUND, 60, 82);
  const camera = new THREE.PerspectiveCamera(20, 1, 1, 200);
  camera.position.z = 60;
  const pxPerUnit = STAGE / (2 * 60 * Math.tan(THREE.MathUtils.degToRad(10)));

  const glasses = buildGlasses(renderer.capabilities.getMaxAnisotropy());
  const holder = new THREE.Group();
  holder.add(glasses);
  scene.add(holder);

  document.body.prepend(canvas);
  await document.fonts.ready;
  measure();

  let follow = window.scrollY;
  let last = performance.now();
  let time = 0;
  let running = false;

  function draw(pose, scrollOffset) {
    canvas.style.transform = `translate3d(${pose.x - STAGE / 2}px, ${pose.y - STAGE / 2 - scrollOffset}px, 0)`;
    holder.scale.setScalar(Math.max(0.0001, pose.size / WIDTH / pxPerUnit));
    glasses.rotation.set(
      0.16 + Math.sin(time * 0.45) * 0.035,
      pose.turn + Math.sin(time * 0.35) * 0.09,
      Math.sin(time * 0.3) * 0.025
    );
    glasses.position.y = Math.sin(time * 0.6) * 0.45;
    renderer.render(scene, camera);
  }

  function frame(now) {
    if (reduceMotion.matches) { running = false; still(); return; }
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    time += dt;
    // Slow follow: they glide after the scroll instead of jumping with it
    follow += (window.scrollY - follow) * (1 - Math.exp(-3.4 * dt));
    draw(sample(follow), 0);
  }

  // Reduced motion: one still pair in the hero that scrolls away with it
  function still() {
    if (reduceMotion.matches) draw(stops[0], window.scrollY);
  }

  function start() {
    if (reduceMotion.matches) { still(); return; }
    if (running) return;
    running = true;
    follow = window.scrollY;
    last = performance.now();
    requestAnimationFrame(frame);
  }

  const refresh = () => { measure(); still(); };
  new ResizeObserver(refresh).observe(document.body);
  window.addEventListener("resize", refresh);
  window.addEventListener("scroll", still, { passive: true });
  reduceMotion.addEventListener("change", start);
  start();
  canvas.classList.add("ready");
}

init().catch(error => console.warn("Glasses unavailable:", error.message));
