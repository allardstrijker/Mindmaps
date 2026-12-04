import os
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from html import unescape

IMPORT_DIR = Path("import")
OUTPUT_DIR = Path("mindmaps")
DEFAULT_IMAGE = "images/default.png"

def clean_html(raw_html: str) -> str:
    if not raw_html:
        return ""
    text = re.sub(r"<br\s*/?>", "\n", raw_html, flags=re.IGNORECASE)
    text = re.sub(r"</p>", "\n", text, flags=re.IGNORECASE)
    text = re.sub(r"<[^>]+>", "", text)
    return unescape(text).strip()

def format_line(level: int, text: str, note: str = "") -> list[str]:
    lines = []
    text = text.strip().replace("\n", " ")
    if not text:
        return lines

    if level == 0:
        lines.append(f"# {text}")
        indent = ""
    elif level == 1:
        lines.append(f"\n## {text}")
        indent = ""
    elif level == 2:
        lines.append(f"### {text}")
        indent = ""
    else:
        indent = "  " * (level - 3)
        lines.append(f"{indent}- {text}")
        indent += "  "

    if note:
        for note_line in note.splitlines():
            note_line = note_line.strip()
            if note_line:
                lines.append(f"{indent}> {note_line}")
    return lines

def extract_tag(lines: list[str]) -> tuple[str, list[str]]:
    tag = "Overig"
    filtered = []
    for line in lines:
        match = re.match(r"^(?:#+\s*|-\s*|>\s*)?tags?:\s*(.+)$", line.strip(), re.IGNORECASE)
        if match and tag == "Overig":
            tag = match.group(1).strip()
        else:
            filtered.append(line)
    return tag, filtered

# --- 1. FREEPLANE (.mm) ---
def parse_mm(filepath: Path) -> tuple[str, list[str]]:
    tree = ET.parse(filepath)
    root = tree.getroot()
    top_node = root.find("node")
    lines = []

    def walk(node, level=0):
        text = node.attrib.get("TEXT", "")
        if not text:
            rich_node = node.find("richcontent[@TYPE='NODE']")
            if rich_node is not None:
                text = clean_html(ET.tostring(rich_node, encoding="unicode"))

        note = ""
        rich_note = node.find("richcontent[@TYPE='NOTE']")
        if rich_note is not None:
            note = clean_html(ET.tostring(rich_note, encoding="unicode"))

        lines.extend(format_line(level, text, note))
        for child in node.findall("node"):
            walk(child, level + 1)

    if top_node is not None:
        walk(top_node, 0)
    return extract_tag(lines)

# --- 2. SIMPLEMIND (.smmx) ---
def parse_smmx(filepath: Path) -> tuple[str, list[str]]:
    with zipfile.ZipFile(filepath, "r") as z:
        xml_data = z.read("document/mindmap.xml")
    root = ET.fromstring(xml_data)
    topics = root.findall(".//topic")

    nodes = {}
    children_map = {}
    root_id = None

    for t in topics:
        tid = t.attrib.get("id")
        parent = t.attrib.get("parent", "-1")
        text = t.attrib.get("text", "").replace("\\N", " ")
        note_el = t.find("note")
        note = note_el.text.strip() if note_el is not None and note_el.text else ""
        nodes[tid] = (text, note)
        if parent == "-1" or parent not in [x.attrib.get("id") for x in topics]:
            if root_id is None:
                root_id = tid
        children_map.setdefault(parent, []).append(tid)

    lines = []
    def walk(tid, level=0):
        if tid not in nodes:
            return
        text, note = nodes[tid]
        lines.extend(format_line(level, text, note))
        for child_id in children_map.get(tid, []):
            walk(child_id, level + 1)

    if root_id:
        walk(root_id, 0)
    return extract_tag(lines)

# --- 3. TEKST (.txt) ---
def parse_txt(filepath: Path) -> tuple[str, list[str]]:
    raw_lines = filepath.read_text(encoding="utf-8", errors="replace").splitlines()
    lines = []
    for raw in raw_lines:
        if not raw.strip():
            continue
        if raw.lstrip().startswith(">"):
            lines.append(raw)
            continue
        stripped = raw.lstrip(" \t")
        spaces = len(raw) - len(stripped)
        clean_text = re.sub(r"^[-*•]\s+", "", stripped)
        level = spaces // 2
        lines.extend(format_line(level, clean_text))
    return extract_tag(lines)

def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    if not IMPORT_DIR.exists():
        return

    for filepath in sorted(IMPORT_DIR.iterdir()):
        ext = filepath.suffix.lower()
        if ext not in {".mm", ".smmx", ".txt"}:
            continue

        out_file = OUTPUT_DIR / f"{filepath.stem}.md"
        if out_file.exists():
            print(f"Overgeslagen (bestaat al): {out_file.name}")
            continue

        if ext == ".mm":
            tag, body_lines = parse_mm(filepath)
        elif ext == ".smmx":
            tag, body_lines = parse_smmx(filepath)
        else:
            tag, body_lines = parse_txt(filepath)

        title = filepath.stem.replace("-", " ").replace("_", " ")
        frontmatter = [
            "---",
            f"title: {title}",
            f"tags: {tag}",
            f"image: {DEFAULT_IMAGE}",
            "wat_doet_het: ",
            "---",
            ""
        ]
        out_file.write_text("\n".join(frontmatter + body_lines).strip() + "\n", encoding="utf-8")
        print(f"Geconverteerd: {filepath.name} -> {out_file.name}")
import json

def build_manifest():
    items = []
    for md_file in sorted(OUTPUT_DIR.glob("*.md")):
        content = md_file.read_text(encoding="utf-8")
        meta = {"title": md_file.stem, "tags": "Overig", "image": DEFAULT_IMAGE, "wat_doet_het": ""}
        if content.startswith("---"):
            parts = content.split("---", 2)
            if len(parts) >= 3:
                for line in parts[1].splitlines():
                    if ":" in line:
                        k, v = line.split(":", 1)
                        meta[k.strip().lower()] = v.strip()
        items.append({
            "file": f"mindmaps/{md_file.name}",
            "github_edit": f"https://github.com{md_file.name}",
            **meta
        })
    Path("manifest.json").write_text(json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8")
    build_manifest()
if __name__ == "__main__":
    main()

