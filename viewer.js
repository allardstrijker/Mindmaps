let currentBody = "";
let currentMode = "rendered";
let currentLevel = 99;
let currentMarkmap = null;

function getFilteredMarkdown(maxLevel) {
  if (maxLevel >= 99) return currentBody;
  const lines = currentBody.split("\n");
  const out = [];
  let lastLevel = 1;

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (lastLevel <= maxLevel) out.push("");
      continue;
    }
    if (trimmed.startsWith(">")) {
      if (lastLevel <= maxLevel) out.push(raw);
      continue;
    }

    let level = null;
    if (trimmed.startsWith("# ")) level = 1;
    else if (trimmed.startsWith("## ")) level = 2;
    else if (trimmed.startsWith("### ")) level = 3;
    else if (trimmed.match(/^-\s+/)) {
      level = 4 + Math.floor(raw.match(/^\s*/)[0].length / 2);
    }

    if (level !== null) {
      lastLevel = level;
      if (level <= maxLevel) out.push(raw);
    } else if (lastLevel <= maxLevel) {
      out.push(raw);
    }
  }
  return out.join("\n").trim();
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

  const { tag } = normalizeMapTags(item);
  const imgEl = document.getElementById("detail-img");
  imgEl.style.display = "block";
  imgEl.src = item.image || getTagIconPath(tag);

  document.getElementById("detail-title").textContent = item.title;
  document.getElementById("detail-desc").textContent = item.wat_doet_het || "";
  document.getElementById("edit-link").href = toGithubDev(item);

  document.getElementById("list-view").style.display = "none";
  document.getElementById("detail-view").style.display = "block";
  switchMode("rendered");
}

function showList() {
  document.getElementById("detail-view").style.display = "none";
  document.getElementById("list-view").style.display = "block";
}

function changeGlobalLevel(val) {
  currentLevel = parseInt(val, 10);
  renderActiveView();
}

function switchMode(mode) {
  currentMode = mode;
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
  document.getElementById("panel-rendered").style.display = mode === "rendered" ? "block" : "none";
  document.getElementById("panel-text").style.display = mode === "text" ? "block" : "none";
  document.getElementById("panel-folders").style.display = mode === "folders" ? "block" : "none";
  document.getElementById("panel-visual").style.display = mode === "visual" ? "block" : "none";
  renderActiveView();
}

function renderActiveView() {
  if (currentMode === "rendered") renderMarkdownPage();
  if (currentMode === "text") {
    document.getElementById("raw-markdown").textContent = getFilteredMarkdown(currentLevel);
  }
  if (currentMode === "folders") renderFolders();
  if (currentMode === "visual") requestAnimationFrame(() => renderMarkmap());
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
  const md = getFilteredMarkdown(currentLevel);
  try {
    const base = ["https:/", "cdn.jsdelivr.net", "npm"];
    await loadScript([...base, "marked@12.0.2", "marked.min.js"]);
    container.innerHTML = window.marked.parse(md);
  } catch (err) {
    container.innerHTML = `<pre>${md}</pre>`;
  }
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
    currentMarkmap = Markmap.create(svg, { autoFit: true, initialExpandLevel: currentLevel }, root);
    setTimeout(fitMarkmap, 100);
  } catch (err) {
    svg.innerHTML = "<text x='20' y='30' fill='#64748b'>Visuele bibliotheek kon niet worden geladen.</text>";
  }
}

function toggleAllFolders(openState) {
  document.querySelectorAll("#folders-tree details").forEach(el => { el.open = openState; });
}

function renderFolders() {
  const lines = currentBody.split("\n");
  const root = { title: "Root", level: 0, notes: [], children: [] };
  const stack = [root];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith(">")) {
      stack[stack.length - 1].notes.push(trimmed.replace(/^>\s*/, ""));
      continue;
    }
    let level = 0, text = trimmed;
    if (trimmed.startsWith("# ")) { level = 1; text = trimmed.slice(2); }
    else if (trimmed.startsWith("## ")) { level = 2; text = trimmed.slice(3); }
    else if (trimmed.startsWith("### ")) { level = 3; text = trimmed.slice(4); }
    else if (trimmed.match(/^-\s+/)) {
      level = 4 + Math.floor(raw.match(/^\s*/)[0].length / 2);
      text = trimmed.replace(/^-\s+/, "");
    } else continue;

    const node = { title: text, level, notes: [], children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= level) stack.pop();
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  }

  function buildHtml(node) {
    const notesHtml = node.notes.length ? `<div class="note-box">${node.notes.join("<br>")}</div>` : "";
    if (!node.children.length) return `<div class="leaf">${node.title}${notesHtml}</div>`;
    const isOpen = node.level < currentLevel;
    const inner = node.children.map(c => buildHtml(c)).join("");
    return `<details ${isOpen ? "open" : ""}><summary>${node.title}</summary>${notesHtml}${inner}</details>`;
  }

  document.getElementById("folders-tree").innerHTML = root.children.map(c => buildHtml(c)).join("");
}

function copyText() {
  navigator.clipboard.writeText(getFilteredMarkdown(currentLevel));
  alert("Mindmap tekst (tot het geselecteerde niveau) gekopieerd naar klembord!");
}
