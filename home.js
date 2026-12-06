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

function buildBlocks(items) {
  const blocks = {};
  const ensureBlock = name => {
    if (!blocks[name]) blocks[name] = { name, directMaps: [], subtags: {}, totalCount: 0 };
    return blocks[name];
  };

  for (const m of items) {
    const { tag, parent } = normalizeMapTags(m);
    if (parent) {
      const parts = parent.split("/").map(s => s.trim()).filter(Boolean);
      const blockName = parts[0];
      const subPath = parts.slice(1).concat(tag).join(" › ");
      const blk = ensureBlock(blockName);
      if (!blk.subtags[subPath]) {
        blk.subtags[subPath] = { name: subPath, iconTag: tag, maps: [] };
      }
      blk.subtags[subPath].maps.push(m);
      blk.totalCount++;
    } else {
      const blk = ensureBlock(tag);
      blk.directMaps.push(m);
      blk.totalCount++;
    }
  }
  return Object.values(blocks).sort((a, b) => a.name.localeCompare(b.name));
}

function renderBlockHtml(blk) {
  const blockIcon = getTagIconPath(blk.name);
  const directHtml = renderMapItems(blk.directMaps, blockIcon);

  const subtagsHtml = Object.values(blk.subtags)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(sub => {
      const subIcon = getTagIconPath(sub.iconTag);
      return `
        <details class="subtag-group" open>
          <summary>
            <span class="subtag-left">
              <span class="tag-chevron">▶</span>
              <img class="tag-icon" src="${subIcon}" onerror="this.style.display='none'" alt="">
              <span>${sub.name}</span>
            </span>
            <span class="cat-count">${sub.maps.length}</span>
          </summary>
          <div class="subtag-body">${renderMapItems(sub.maps, subIcon)}</div>
        </details>`;
    })
    .join("");

  return `
    <div class="cat-card">
      <div class="cat-header">
        <div class="cat-header-left">
          <img class="tag-icon" src="${blockIcon}" onerror="this.style.display='none'" alt="">
          <h3 class="cat-title">${blk.name}</h3>
        </div>
        <span class="cat-count">${blk.totalCount}</span>
      </div>
      ${directHtml}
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
  const blocks = buildBlocks(filtered);
  grid.innerHTML = blocks.length
    ? blocks.map(b => renderBlockHtml(b)).join("")
    : "<p>Geen mindmaps gevonden voor deze selectie.</p>";
}

init();
