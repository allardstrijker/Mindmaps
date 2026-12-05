let allMaps = [];
let activeTag = "Alles";
let currentBody = "";
let visualExpandLevel = 3;
let currentMarkmap = null;

function toGithubDev(item) {
  return ["https:/", "github.dev", "allardstrijker", "Mindmaps", "blob", "main", item.file].join("/");
}

async function init() {
  const res = await fetch("manifest.json");
  if (!res.ok) return;
  allMaps = await res.json();
  renderTags();
  renderGrid();
  document.getElementById("search").addEventListener("input", renderGrid);
}

function renderTags() {
  const tags = ["Alles", ...new Set(allMaps.map(m => m.tags || "Overig"))];
  document.getElementById("tag-filters").innerHTML = tags.map(t =>
    `<button class="tag-btn ${t === activeTag ? 'active' : ''}" onclick="setTag('${t}')">${t}</button>`
  ).join("");
}

function setTag(tag) {
  activeTag = tag;
  renderTags();
  renderGrid();
}

function renderGrid() {
  const q = document.getElementById("search").value.toLowerCase();
  const filtered = allMaps.filter(m =>
    (activeTag === "Alles" || (m.tags || "Overig") === activeTag) &&
    (m.title.toLowerCase().includes(q) || (m.wat_doet_het || "").toLowerCase().includes(q))
  );

  const grouped = {};
  for (const item of filtered) {
    const cat = item.tags || "Overig";
    if (!grouped[cat]) grouped[cat] = [];
    grouped[cat].push(item);
  }

  document.getElementById("grid").innerHTML = Object.entries(grouped).map(([cat, items]) => `
    <div class="cat-card">
      <div class="cat-header">
        <h3 class="cat-title">${cat}</h3>
        <span class="cat-count">${items.length}</span>
      </div>
      <ul class="map-list">
        ${items.map(m => `
          <li class="map-item">
            <a class="map-icon-link" href="${toGithubDev(m)}" target="_blank" title="Bewerk direct in github.dev">
              <img src="${m.image}" onerror="this.outerHTML='🧠'" alt="">
            </a>
            <span class="map-title-text" onclick="openMap(${allMaps.indexOf(m)})">${m.title}</span>
          </li>
        `).join("")}
      </ul>
    </div>
  `).join("");
}

async function openMap(index) {
  const item = allMaps[index];
  const res = await fetch(item.file);
  if (!res.ok) {
    alert("Kan het bestand nu niet laden (mogelijk tijdelijke GitHub rate limit).");
    return;
  }
  const fullText = await res.text();
  currentBody = fullText.replace(/^---[\s\S]*?---\s*/, "").trim();

  const imgEl = document.getElementById("detail-img");
  imgEl.style.display = "block";
  imgEl.src = item.image || "images/default.png";

  document.getElementById("detail-title").textContent = item.title;
  document.getElementById("detail-desc").textContent = item.wat_doet_het || "";
  document.getElementById("edit-link").href = toGithubDev(item);
  document.getElementById("raw-markdown").textContent = currentBody;

  document.getElementById("list-view").style.display = "none";
  document.getElementById("detail-view").style.display = "block";
  switchMode("rendered");
}

function showList() {
  document.getElementById("detail-view").style.display = "none";
  document.getElementById("list-view").style.display = "block";
}

function switchMode(mode) {
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
  document.getElementById("panel-rendered").style.display = mode === "rendered" ? "block" : "none";
  document.getElementById("panel-text").style.display = mode === "text" ? "block" : "none";
  document.getElementById("panel-folders").style.display = mode === "folders" ? "block" : "none";
  document.getElementById("panel-visual").style.display = mode === "visual" ? "block" : "none";

  if (mode === "rendered") renderMarkdownPage();
  if (mode === "folders") renderFolders();
  if (mode === "visual") requestAnimationFrame(() => renderMarkmap());
}

function loadScript(parts) {
  const url = parts.join("/");
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${url}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = url;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

async function renderMarkdownPage() {
  const container = document.getElementById("panel-rendered");
  try {
    const base = ["https:/", "cdn.jsdelivr.net", "npm"];
    await loadScript([...base, "marked@12.0.2", "marked.min.js"]);
    container.innerHTML = window.marked.parse(currentBody);
  } catch (err) {
    container.innerHTML = `<pre>${currentBody}</pre>`;
  }
}

function changeVisualLevel(val) {
  visualExpandLevel = parseInt(val, 10);
  renderMarkmap();
}

function fitMarkmap() {
  if (currentMarkmap) currentMarkmap.fit();
}

function toggleVisualFullscreen() {
  const panel = document.getElementById("panel-visual");
  if (!document.fullscreenElement) {
    panel.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen();
  }
}

document.addEventListener("fullscreenchange", () => {
  const btn = document.getElementById("btn-fullscreen");
  if (!btn) return;
  btn.textContent = document.fullscreenElement ? "✕ Sluit volledig scherm" : "⛶ Volledig scherm";
  setTimeout(fitMarkmap, 150);
});

async function renderMarkmap() {
  const svg = document.getElementById("svg-mindmap");
  svg.innerHTML = "";

  try {
    const base = ["https:/", "cdn.jsdelivr.net", "npm"];
    await loadScript([...base, "d3@7"]);
    await loadScript([...base, "markmap-lib@0.17.2"]);
    await loadScript([...base, "markmap-view@0.17.2"]);

    const { Transformer, Markmap } = window.markmap;
    const transformer = new Transformer();
    const { root } = transformer.transform(currentBody);
    currentMarkmap = Markmap.create(svg, { autoFit: true, initialExpandLevel: visualExpandLevel }, root);
    setTimeout(fitMarkmap, 100);
  } catch (err) {
    svg.innerHTML = "<text x='20' y='30' fill='#64748b'>Visuele bibliotheek kon niet worden geladen.</text>";
  }
}

function toggleAllFolders(openState) {
  document.querySelectorAll("#folders-tree details").forEach(el => {
    el.open = openState;
  });
}

function renderFolders() {
  const lines = currentBody.split("\n");
  const root = { title: "Root", level: -1, notes: [], children: [] };
  const stack = [root];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith(">")) {
      stack[stack.length - 1].notes.push(trimmed.replace(/^>\s*/, ""));
      continue;
    }
    let level = 0, text = trimmed;
    if (trimmed.startsWith("# ")) { level = 0; text = trimmed.slice(2); }
    else if (trimmed.startsWith("## ")) { level = 1; text = trimmed.slice(3); }
    else if (trimmed.startsWith("### ")) { level = 2; text = trimmed.slice(4); }
    else if (trimmed.match(/^-\s+/)) {
      const spaces = raw.match(/^\s*/)[0].length;
      level = 3 + Math.floor(spaces / 2);
      text = trimmed.replace(/^-\s+/, "");
    } else continue;

    const node = { title: text, level, notes: [], children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }

  function buildHtml(node, isTop = false) {
    const notesHtml = node.notes.length ? `<div class="note-box">${node.notes.join("<br>")}</div>` : "";
    if (!node.children.length) return `<div class="leaf">${node.title}${notesHtml}</div>`;
    const inner = node.children.map(c => buildHtml(c)).join("");
    return `<details ${isTop ? "open" : ""}><summary>${node.title}</summary>${notesHtml}${inner}</details>`;
  }

  document.getElementById("folders-tree").innerHTML = root.children.map(c => buildHtml(c, true)).join("");
}

function copyText() {
  navigator.clipboard.writeText(currentBody);
  alert("Mindmap tekst gekopieerd naar klembord!");
}

init();
