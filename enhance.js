// ==========================================================
// ENHANCEMENT LAYER
// 1. Avatar rings that turn with the scroll.
// 2. Timeline cards that swing in from the timeline.
// 3. A slight tilt on the hero code window.
// 4. A repository list that updates itself from GitHub.
// ==========================================================

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const $ = selector => document.querySelector(selector);

const avatar = $(".avatar");
const heroRight = $(".hero-right");

// ================= SCROLL + POINTER MOTION =================

let cards = [];
let aboutTop = 0;
let follow = window.scrollY;   // scroll position, smoothed
let last = performance.now();
const tilt = { x: 0, y: 0, targetX: 0, targetY: 0 };

function measure() {
  aboutTop = $("#about").getBoundingClientRect().top + scrollY;
  cards = [...document.querySelectorAll(".timeline-item")].map(item => {
    const r = item.getBoundingClientRect();
    return {
      el: item.querySelector(".timeline-card"),
      left: item.classList.contains("left"),
      y: r.top + scrollY + r.height / 2
    };
  });
}

function setTransform(el, value) {
  if (el.style.transform !== value) el.style.transform = value;
}

function swingCards() {
  const vh = window.innerHeight;
  const enabled = window.innerWidth > 900;

  cards.forEach(card => {
    // 0 once the card is near the middle of the screen, 1 below the fold
    const t = clamp(((card.y - window.scrollY) / vh - 0.6) / 0.5, 0, 1);
    if (!enabled || t === 0) {
      setTransform(card.el, "");
      return;
    }
    const angle = (card.left ? 1 : -1) * t * 14;
    card.el.style.transformOrigin = card.left ? "100% 50%" : "0% 50%";
    setTransform(card.el, `perspective(1100px) rotateY(${angle.toFixed(2)}deg)`);
  });
}

function tiltHero(dt) {
  const k = 1 - Math.exp(-8 * dt);
  tilt.x += (tilt.targetX - tilt.x) * k;
  tilt.y += (tilt.targetY - tilt.y) * k;

  const resting = Math.abs(tilt.x) < 0.01 && Math.abs(tilt.y) < 0.01;
  setTransform(heroRight, resting
    ? ""
    : `perspective(1200px) rotateX(${tilt.x.toFixed(2)}deg) rotateY(${tilt.y.toFixed(2)}deg)`);
}

function frame(now) {
  if (reduceMotion.matches) return;
  requestAnimationFrame(frame);

  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  follow += (window.scrollY - follow) * (1 - Math.exp(-9 * dt));
  if (Math.abs(window.scrollY - follow) < 0.1) follow = window.scrollY;

  // One turn per screen, exactly the original angle when About is at rest
  const turns = (follow - aboutTop) / window.innerHeight;
  avatar.style.setProperty("--arc", `${(turns * 360).toFixed(1)}deg`);

  swingCards();
  tiltHero(dt);
}

function start() {
  measure();
  if (reduceMotion.matches) {
    avatar.style.removeProperty("--arc");
    cards.forEach(card => setTransform(card.el, ""));
    setTransform(heroRight, "");
    return;
  }
  last = performance.now();
  follow = window.scrollY;
  requestAnimationFrame(frame);
}

$("#home").addEventListener("pointermove", event => {
  if (!finePointer.matches || window.innerWidth <= 900) return;
  tilt.targetY = (event.clientX / window.innerWidth - 0.5) * 7;
  tilt.targetX = (0.5 - event.clientY / window.innerHeight) * 5;
});
$("#home").addEventListener("pointerleave", () => {
  tilt.targetX = tilt.targetY = 0;
});

new ResizeObserver(measure).observe(document.body);
window.addEventListener("resize", measure);
reduceMotion.addEventListener("change", start);
start();

// ================= LIVE REPOSITORIES =================
// The list in index.html stays in place until GitHub answers, and remains
// as the fallback when it cannot be reached. Answers are kept for 10 minutes
// because GitHub allows 60 requests an hour per visitor.

const GITHUB_USER = "bnithin0605";
const CACHE_KEY = "github-repos";
const CACHE_TIME = 10 * 60 * 1000;

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY));
  } catch {
    return null;
  }
}

async function fetchRepos() {
  const repos = [];
  for (let page = 1; ; page++) {
    const response = await fetch(
      `https://api.github.com/users/${GITHUB_USER}/repos?per_page=100&sort=pushed&page=${page}`
    );
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    const batch = await response.json();
    repos.push(...batch.map(repo => ({
      name: repo.name,
      url: repo.html_url,
      language: repo.language,
      pushed: repo.pushed_at || repo.created_at
    })));
    if (batch.length < 100) return repos;
  }
}

function timeAgo(date) {
  const seconds = Math.max(0, (Date.now() - new Date(date)) / 1000);
  const units = [["year", 31536000], ["month", 2592000], ["week", 604800],
                 ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, size] of units) {
    const count = Math.floor(seconds / size);
    if (count >= 1) return `${count} ${unit}${count > 1 ? "s" : ""} ago`;
  }
  return "just now";
}

// The main projects have longer names, so hyphens decide the order:
//   two or more hyphens first, then one, then none.
// Inside each group AI projects lead, then more hyphens, then the latest update.
const AI_WORDS = new Set([
  "ai", "genai", "ml", "nlp", "llm", "llms", "gpt", "rag", "agent", "agents", "agentic", "multiagent",
  "retriever", "retrieval", "embedding", "embeddings", "transformer", "transformers", "neural", "learning",
  "vision", "chatbot", "copilot", "assistant", "prompt", "prompts", "mcp", "langchain", "langgraph"
]);

const hyphens = repo => repo.name.split("-").length - 1;
const isAI = repo => repo.name.toLowerCase().split(/[-_.]/).some(word => AI_WORDS.has(word));

function byImportance(a, b) {
  return Math.min(hyphens(b), 2) - Math.min(hyphens(a), 2)
    || isAI(b) - isAI(a)
    || hyphens(b) - hyphens(a)
    || new Date(b.pushed) - new Date(a.pushed);
}

function showRepos(repos) {
  const items = [...repos].sort(byImportance).map(repo => {
    const li = document.createElement("li");
    const link = document.createElement("a");
    const name = document.createElement("h4");
    const details = document.createElement("span");

    link.href = repo.url;
    link.target = "_blank";
    name.textContent = repo.name;
    details.textContent =
      [repo.language, `Updated ${timeAgo(repo.pushed)}`].filter(Boolean).join(" · ");

    link.append(name, details);
    li.append(link);
    return li;
  });

  $(".repo-list").replaceChildren(...items);
  $(".repo-count").textContent = repos.length;
}

async function updateRepos() {
  const cache = readCache();
  if (cache?.repos?.length) showRepos(cache.repos);
  if (cache && Date.now() - cache.time < CACHE_TIME) return;

  try {
    const repos = await fetchRepos();
    if (!repos.length) return;
    showRepos(repos);
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ time: Date.now(), repos }));
    } catch { /* private browsing: works without the cache */ }
  } catch (error) {
    console.warn("Live repositories unavailable, keeping the current list:", error.message);
  }
}

updateRepos();
