import json
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

IMPORT_DIR = Path("import")
OUTPUT_DIR = Path("mindmaps")
DEFAULT_IMAGE = "images/default.png"
GITHUB_EDIT_BASE = "https://github.com"

def read_text_safe(filepath):
    raw = Path(filepath).read_bytes()
    for enc in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")

def format_node(text, depth):
    if depth == 0:
        return f"# {text}"
    if depth == 1:
        return f"## {text}"
    if depth == 2:
        return f"### {text}"
    return f"{'  ' * (depth - 3)}- {text}"

def parse_txt(filepath):
    lines = read_text_safe(filepath).splitlines()
    body = []
    for line in lines:
        expanded = line.replace("\t", "  ")
        stripped = expanded.lstrip(" ")
        if not stripped:
            continue
        indent = len(expanded) - len(stripped)
        depth = indent // 2
        body.append(format_node(stripped, depth))
    return "Overig", body

def parse_mm(filepath):
    tree = ET.parse(filepath)
    root = tree.getroot()
    body = []

    def walk(node, depth):
        text = node.attrib.get("TEXT", "").strip()
        if text:
            body.append(format_node(text, depth))
        for rich in node.findall("richcontent"):
            for n_line in "".join(rich.itertext()).strip().splitlines():
                if n_line.strip():
                    body.append(f"> {n_line.strip()}")
        for child in node.findall("node"):
            walk(child, depth + 1)

    top_node = root.find("node")
    if top_node is not None:
        walk(top_node, 0)
    return "Overig", body

def parse_smmx(filepath):
    if zipfile.is_zipfile(filepath):
        with zipfile.ZipFile(filepath, "r") as z:
            xml_name = next((n for n in z.namelist() if n.endswith(".xml")), None)
            if not xml_name:
                return "Overig", []
            xml_content = z.read(xml_name).decode("utf-8", errors="replace")
    else:
        xml_content = read_text_safe(filepath)

    try:
        root = ET.fromstring(xml_content)
    except ET.ParseError:
        return "Overig", []

    topics, children_map = {}, {}
    for topic in root.findall(".//topic"):
        t_id = topic.attrib.get("id")
        parent_id = topic.attrib.get("parent", "-1")
        text = topic.attrib.get("text", "").strip().replace("\\N", " ")
        note_el = topic.find("note")
        note = "".join(note_el.itertext()).strip() if note_el is not None else ""
        topics[t_id] = {"text": text, "note": note}
        children_map.setdefault(parent_id, []).append(t_id)

    body = []
    def walk(t_id, depth):
        info = topics.get(t_id)
        if not info:
            return
        if info["text"]:
            body.append(format_node(info["text"], depth))
        for n_line in info["note"].splitlines():
            if n_line.strip():
                body.append(f"> {n_line.strip()}")
        for child_id in children_map.get(t_id, []):
            walk(child_id, depth + 1)

    for root_id in children_map.get("-1", []):
        walk(root_id, 0)
    return "Overig", body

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
            "github_edit": f"{GITHUB_EDIT_BASE}/{md_file.name}",
            **meta,
        })
    Path("manifest.json").write_text(json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8")

def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    if IMPORT_DIR.exists():
        for filepath in sorted(IMPORT_DIR.iterdir()):
            if not filepath.is_file():
                continue
            ext = filepath.suffix.lower()
            if ext == ".txt":
                tag, body_lines = parse_txt(filepath)
            elif ext == ".mm":
                tag, body_lines = parse_mm(filepath)
            elif ext == ".smmx":
                tag, body_lines = parse_smmx(filepath)
            else:
                continue

            if not body_lines:
                continue

            out_file = OUTPUT_DIR / f"{filepath.stem}.md"
            if not out_file.exists():
                frontmatter = (
                    f"---\ntitle: {filepath.stem}\ntags: {tag}\n"
                    f"image: {DEFAULT_IMAGE}\nwat_doet_het: \n---\n\n"
                )
                out_file.write_text(frontmatter + "\n".join(body_lines) + "\n", encoding="utf-8")

    build_manifest()

if __name__ == "__main__":
    main()
