let allMaps = [];
let activeTag = "Alles";
let currentBody = "";

async function init() {
  const res = await fetch("manifest.json");
  if (!res.ok) {
    document.getElementById("grid").innerHTML =
      "<p>Kon manifest.json niet laden (mogelijk een tijdelijke GitHub rate limit). Ververs de pagina over een paar minuten.</p>";
    return;
  }
  allMaps = await res.json();
  renderTags();
  renderGrid();
  document.getElementById("search").addEventListener("input", renderGrid);
}

function renderTags() {
  const tags = ["Alles", ...new Set(allMaps.map(m => m.tags))];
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
    (activeTag === "Alles" || m.tags === activeTag) &&
    (m.title.toLowerCase().includes(q) || (m.wat_doet_het || "").toLowerCase().includes(q))
  );
  document.getElementById("grid").innerHTML = filtered.map(m => `
    <div class="card" onclick="openMap(${allMaps.indexOf(m)})">
      <div class="card-top">
        <img src="${m.image}" onerror="this.src='images/default.png'" alt="">
        <div>
          <span class="badge">${m.tags}</span>
          <h3>${m.title}</h3>
        </div>
      </div>
      <p>${m.wat_doet_het || "Klik om deze mindmap te openen."}</p>
    </div>
  `).join("");
}

async function openMap(index) {
  const item = allMaps[index];
  const res = await fetch(item.file);
  if (!res.ok) {
    alert("GitHub blokkeert dit netwerk tijdelijk (Rate limit). Wacht een paar minuten of schakel over op 4G/5G.");
    return;
  }
  const fullText = await res.text();
  currentBody = fullText.replace(/^---[\s\S]*?---\s*/, "").trim();

  document.getElementById("detail-title").textContent = item.title;
  document.getElementById("detail-desc").textContent = item.wat_doet_het || "";
  document.getElementById("edit-link").href = item.github_edit;
  document.getElementById("raw-markdown").textContent = currentBody;

  document.getElementById("list-view").style.display = "none";
  document.getElementById("detail-view").style.display = "block";
  switchMode("visual");
}

function showList() {
  document.getElementById("detail-view").style.display = "none";
  document.getElementById("list-view").style.display = "block";
}

function switchMode(mode) {
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
  document.getElementById("panel-visual").style.display = mode === "visual" ? "block" : "none";
  document.getElementById("panel-folders").style.display = mode === "folders" ? "block" : "none";
  document.getElementById("panel-text").style.display = mode === "text" ? "block" : "none";

  if (mode === "visual") renderMarkmap();
  if (mode === "folders") renderFolders();
}

function renderMarkmap() {
  const svg = document.getElementById("svg-mindmap");
  svg.innerHTML = "";
  const { Transformer, Markmap } = window.markmap;
  const transformer = new Transformer();
  const { root } = transformer.transform(currentBody);
  Markmap.create(svg, { autoFit: true, initialExpandLevel: 3 }, root);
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

  document.getElementById("panel-folders").innerHTML = root.children.map(c => buildHtml(c, true)).join("");
}

function copyText() {
  navigator.clipboard.writeText(currentBody);
  alert("Mindmap tekst gekopieerd naar klembord!");
}

init();
