import json
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

IMPORT_DIR = Path("import")
OUTPUT_DIR = Path("mindmaps")
DEFAULT_IMAGE = "images/default.png"
GITHUB_EDIT_BASE = "https://github.com"


def parse_txt(filepath):
    lines = Path(filepath).read_text(encoding="utf-8", errors="replace").splitlines()
    body = []
    for line in lines:
        stripped = line.lstrip()
        if not stripped:
            continue
        indent = len(line) - len(stripped)
        if indent == 0:
            body.append(f"# {stripped}")
        elif indent <= 4:
            body.append(f"## {stripped}")
        else:
            extra_spaces = "  " * max(0, (indent // 2) - 3)
            body.append(f"{extra_spaces}- {stripped}")
    return "Overig", body


def parse_mm(filepath):
    tree = ET.parse(filepath)
    root = tree.getroot()
    body = []

    def walk(node, depth):
        text = node.attrib.get("TEXT", "").strip()
        if text:
            if depth == 0:
                body.append(f"# {text}")
            elif depth == 1:
                body.append(f"## {text}")
            elif depth == 2:
                body.append(f"### {text}")
            else:
                spaces = "  " * (depth - 3)
                body.append(f"{spaces}- {text}")

        for rich in node.findall("richcontent"):
            note_text = "".join(rich.itertext()).strip()
            for n_line in note_text.splitlines():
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
        xml_content = Path(filepath).read_text(encoding="utf-8", errors="replace")

    try:
        root = ET.fromstring(xml_content)
    except ET.ParseError:
        return "Overig", []

    topics = {}
    children_map = {}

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
        text = info["text"]
        if text:
            if depth == 0:
                body.append(f"# {text}")
            elif depth == 1:
                body.append(f"## {text}")
            elif depth == 2:
                body.append(f"### {text}")
            else:
                spaces = "  " * (depth - 3)
                body.append(f"{spaces}- {text}")

        if info["note"]:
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
        meta = {
            "title": md_file.stem,
            "tags": "Overig",
            "image": DEFAULT_IMAGE,
            "wat_doet_het": "",
        }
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
    Path("manifest.json").write_text(
        json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8"
    )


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
                    f"---\n"
                    f"title: {filepath.stem}\n"
                    f"tags: {tag}\n"
                    f"image: {DEFAULT_IMAGE}\n"
                    f"wat_doet_het: \n"
                    f"---\n\n"
                )
                out_file.write_text(
                    frontmatter + "\n".join(body_lines) + "\n", encoding="utf-8"
                )
                print(f"Geconverteerd: {filepath.name} -> {out_file.name}")

    build_manifest()


if __name__ == "__main__":
    main()
