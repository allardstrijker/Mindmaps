let allMaps = [];
let activeTag = "Alles";

function toGithubDev(item) {
  return ["https:/", "github.dev", "allardstrijker", "Mindmaps", "blob", "main", item.file].join("/");
}

function getTagIconPath(tagName) {
  return `images/${encodeURIComponent(tagName)}.png`;
}

function normalizeMapTags(m) {
  let tag = (m.tags || "Overig").trim();
  let parent = (m.parent_tag || "").trim();

  if (tag.includes(" - ") && !parent) {
    const idx = tag.indexOf(" - ");
    parent = tag.slice(idx + 3).trim();
    tag = tag.slice(0, idx).trim();
  } else if (tag.includes("/") && !parent) {
    const idx = tag.lastIndexOf("/");
    parent = tag.slice(0, idx).trim();
    tag = tag.slice(idx + 1).trim();
  }
  return { tag, parent };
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
  const tagSet = new Set();
  for (const m of allMaps) {
    const { tag, parent } = normalizeMapTags(m);
    tagSet.add(tag);
    if (parent) {
      parent.split("/").forEach(p => { if (p.trim()) tagSet.add(p.trim()); });
    }
  }
  const tags = ["Alles", ...Array.from(tagSet).sort()];
  document.getElementById("tag-filters").innerHTML = tags.map(t => {
    const icon = t === "Alles" ? "" : `<img src="${getTagIconPath(t)}" onerror="this.style.display='none'" alt="">`;
    return `<button class="tag-btn ${t === activeTag ? 'active' : ''}" onclick="setTag('${t.replace(/'/g, "\\'")}')">${icon}${t}</button>`;
  }).join("");
}

function setTag(tag) {
  activeTag = tag;
  renderTags();
  renderGrid();
}

function toggleHomeFolders(openState) {
  document.querySelectorAll("#grid details.tag-node").forEach(el => { el.open = openState; });
}

function buildTagHierarchy(items) {
  const nodes = {};
  const ensureNode = (name, parentName = "") => {
    if (!nodes[name]) nodes[name] = { name, parent: parentName, maps: [], children: [] };
    else if (parentName && !nodes[name].parent) nodes[name].parent = parentName;
    return nodes[name];
  };

  for (const m of items) {
    const { tag, parent } = normalizeMapTags(m);
    if (parent) {
      const chain = parent.split("/").map(s => s.trim()).filter(Boolean);
      let prev = "";
      for (const part of chain) {
        ensureNode(part, prev);
        prev = part;
      }
      ensureNode(tag, prev).maps.push(m);
    } else {
      ensureNode(tag, "").maps.push(m);
    }
  }

  const roots = [];
  for (const node of Object.values(nodes)) {
    if (node.parent && nodes[node.parent] && node.parent !== node.name) {
      nodes[node.parent].children.push(node);
    } else {
      roots.push(node);
    }
  }

  const countTotal = node => {
    let total = node.maps.length;
    for (const c of node.children) total += countTotal(c);
    node.totalCount = total;
    return total;
  };
  roots.forEach(countTotal);
  return roots;
}

function matchesSelectedTag(m, selectedTag) {
  if (selectedTag === "Alles") return true;
  const { tag, parent } = normalizeMapTags(m);
  if (tag === selectedTag) return true;
  return parent ? parent.split("/").map(s => s.trim()).includes(selectedTag) : false;
}

function renderTagNodeHtml(node) {
  const iconSrc = getTagIconPath(node.name);
  const mapsHtml = node.maps.length
    ? `<ul class="map-list">${node.maps.map(m => `
        <li class="map-item">
          <a class="map-icon-link" href="${toGithubDev(m)}" target="_blank" title="Bewerk direct in github.dev">
            <img src="${m.image || iconSrc}" onerror="this.outerHTML='🧠'" alt="">
          </a>
          <span class="map-title-text" onclick="openMap(${allMaps.indexOf(m)})">${m.title}</span>
        </li>`).join("")}</ul>`
    : "";

  const childrenHtml = node.children
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(c => renderTagNodeHtml(c))
    .join("");

  return `
    <details class="tag-node" open>
      <summary>
        <span class="tag-summary-left">
          <span class="tag-chevron">▶</span>
          <img class="tag-icon" src="${iconSrc}" onerror="this.outerHTML='<span class=\\'tag-icon-fallback\\'>📂</span>'" alt="">
          <span>${node.name}</span>
        </span>
        <span class="cat-count">${node.totalCount}</span>
      </summary>
      <div class="tag-children-wrap">${mapsHtml}${childrenHtml}</div>
    </details>`;
}

function renderGrid() {
  const q = document.getElementById("search").value.toLowerCase();
  const filtered = allMaps.filter(m => {
    const { tag, parent } = normalizeMapTags(m);
    const matchText = [m.title, m.wat_doet_het, tag, parent].some(v => (v || "").toLowerCase().includes(q));
    return matchesSelectedTag(m, activeTag) && matchText;
  });

  const roots = buildTagHierarchy(filtered).sort((a, b) => a.name.localeCompare(b.name));
  document.getElementById("grid").innerHTML = roots.length
    ? roots.map(r => renderTagNodeHtml(r)).join("")
    : "<p>Geen mindmaps gevonden voor deze selectie.</p>";
}

init();
