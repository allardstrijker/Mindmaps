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
    parent = tag.slice(0, idx).trim();
    tag = tag.slice(idx + 3).trim();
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
  document.querySelectorAll("#grid details.subtag-group").forEach(el => { el.open = openState; });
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

function renderMapItems(maps, fallbackIcon) {
  if (!maps.length) return "";
  return `<ul class="map-list">${maps.map(m => `
    <li class="map-item">
      <a class="map-icon-link" href="${toGithubDev(m)}" target="_blank" title="Bewerk direct in github.dev">
        <img src="${m.image || fallbackIcon}" onerror="this.outerHTML='🧠'" alt="">
      </a>
      <span class="map-title-text" onclick="openMap(${allMaps.indexOf(m)})">${m.title}</span>
    </li>`).join("")}</ul>`;
}

function renderSubtagHtml(node) {
  const iconSrc = getTagIconPath(node.name);
  const mapsHtml = renderMapItems(node.maps, iconSrc);
  const childrenHtml = node.children
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(c => renderSubtagHtml(c))
    .join("");

  return `
    <details class="subtag-group" open>
      <summary>
        <span class="subtag-left">
          <span class="tag-chevron">▶</span>
          <img class="tag-icon" src="${iconSrc}" onerror="this.style.display='none'" alt="">
          <span>${node.name}</span>
        </span>
        <span class="cat-count">${node.totalCount}</span>
      </summary>
      <div class="subtag-body">${mapsHtml}${childrenHtml}</div>
    </details>`;
}

function renderRootCardHtml(rootNode) {
  const iconSrc = getTagIconPath(rootNode.name);
  const directMapsHtml = renderMapItems(rootNode.maps, iconSrc);
  const subtagsHtml = rootNode.children
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(c => renderSubtagHtml(c))
    .join("");

  return `
    <div class="cat-card">
      <div class="cat-header">
        <div class="cat-header-left">
          <img class="tag-icon" src="${iconSrc}" onerror="this.style.display='none'" alt="">
          <h3 class="cat-title">${rootNode.name}</h3>
        </div>
        <span class="cat-count">${rootNode.totalCount}</span>
      </div>
      ${directMapsHtml}
      ${subtagsHtml}
    </div>`;
}

function renderGrid() {
  const q = document.getElementById("search").value.toLowerCase();
  const filtered = allMaps.filter(m => {
    const { tag, parent } = normalizeMapTags(m);
    const matchText = [m.title, m.wat_doet_het, tag, parent].some(v => (v || "").toLowerCase().includes(q));
    return matchesSelectedTag(m, activeTag) && matchText;
  });

  const grid = document.getElementById("grid");
  grid.className = "category-grid";
  const roots = buildTagHierarchy(filtered).sort((a, b) => a.name.localeCompare(b.name));
  grid.innerHTML = roots.length
    ? roots.map(r => renderRootCardHtml(r)).join("")
    : "<p>Geen mindmaps gevonden voor deze selectie.</p>";
}

init();
