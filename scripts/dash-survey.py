#!/usr/bin/env python3
"""Survey em/en dash usage in src/: classify each occurrence as
string-literal / jsx-text / comment / code, dump a full report."""
import os, re, json, sys

SRC = "/home/z/my-project/src"
DASHES = "\u2014\u2013"  # em, en

report = []  # {file, line, cls, text}
counts = {"string": 0, "jsx": 0, "comment": 0, "code": 0}

def strip_strings(line):
    """Replace quoted string contents with dots (naive but fine for survey)."""
    out = []
    i = 0
    n = len(line)
    q = None
    while i < n:
        c = line[i]
        if q:
            if c == "\\":
                i += 2
                continue
            if c == q:
                q = None
            out.append(".")
            i += 1
        else:
            if c in "\"'`":
                q = c
                out.append(".")
            else:
                out.append(c)
            i += 1
    return "".join(out)

def classify(line):
    stripped = strip_strings(line)
    if any(d in stripped for d in DASHES):
        # dash survives outside quotes -> comment or jsx or code
        t = stripped.strip()
        if t.startswith("//") or t.startswith("/*") or t.startswith("*"):
            return "comment"
        # jsx text: text between > and < on this line
        if re.search(r">[^<>]*[\u2014\u2013]", stripped):
            return "jsx"
        # bare text line (JSX multiline text) or a comment continuation
        if re.match(r"^\s*[A-Za-z(]", t) and ("<" not in t and "=" not in t.split("\u2014")[0]):
            return "jsx"
        return "code"
    else:
        return "string"

for root, dirs, files in os.walk(SRC):
    for f in files:
        if not f.endswith((".ts", ".tsx", ".css", ".txt")):
            continue
        p = os.path.join(root, f)
        try:
            with open(p, encoding="utf-8") as fh:
                for ln, line in enumerate(fh, 1):
                    if any(d in line for d in DASHES):
                        cls = classify(line)
                        counts[cls] += 1
                        report.append({"file": p.replace(SRC + "/", ""), "line": ln,
                                       "cls": cls, "text": line.rstrip()[:200]})
        except Exception as e:
            print(f"ERR {p}: {e}", file=sys.stderr)

with open("/tmp/dash-report.json", "w") as fh:
    json.dump(report, fh, ensure_ascii=False, indent=1)

print("COUNTS:", json.dumps(counts))
# show code-classified ones (suspicious) fully
print("\n=== CODE-CLASSIFIED (review manually) ===")
for r in report:
    if r["cls"] == "code":
        print(f"{r['file']}:{r['line']}: {r['text']}")
