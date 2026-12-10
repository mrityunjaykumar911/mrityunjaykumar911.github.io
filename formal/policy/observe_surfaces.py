#!/usr/bin/env python3
"""
Where does each PII value actually land on the built site? The observation half of
PolicyObserved (see Disclosure.tla, P5).

Input is dist/ plus what a browser saw on every HTML sink after its scripts ran
(rendered.json, written by scripts/check-disclosure-observed.mjs). Output is the
Carried table, {sink: {source: [surface, ...]}}, which gen_policy_tla.py turns into
the PolicyObserved instance for TLC to judge. This script decides nothing itself.

Surfaces, per sink type:
  HTML  text            the rendered page's visible text (after JavaScript)
        link            link targets in the rendered page
        source_literal  the plain value in the bytes as served
        source_encoded  only an encoded form in those bytes
  PDF   text, link      extracted text; link annotations (URI actions)
  other text files      text, plus source_literal / source_encoded
  media                 nothing to read; not observed

Values are read from the source of truth and never printed; findings name the sink,
the source label and the surface only.

    python observe_surfaces.py --repo . --policy policy.json --rendered r.json --out o.json
"""

import argparse, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_artifacts import (PHONE_RE, TEXT_EXT, detect, encodings_of,  # noqa: E402
                             extract_text, load_secrets)

MEDIA_EXT = {".mp4", ".webm"}


def pdf_links(path):
    try:
        from pypdf import PdfReader
    except ImportError:
        return ""
    out = []
    for page in PdfReader(path).pages:
        for ref in page.get("/Annots") or []:
            a = ref.get_object()
            uri = (a.get("/A") or {}).get("/URI")
            if uri:
                out.append(str(uri))
    return "\n".join(out)


def found(src, text, detectors, secrets):
    return bool(text) and detect(src, text, text.lower(), detectors, secrets)


def source_surfaces(src, raw, detectors, secrets):
    """Literal in the served bytes, or only an encoded form of it."""
    if not raw:
        return set()
    low = raw.lower()
    if src in secrets:
        forms = encodings_of(secrets[src], detectors[src]["encodings"])
        literal = forms.pop("literal", None)
        if literal and literal.lower() in low:
            return {"source_literal"}
        return {"source_encoded"} if any(f.lower() in low for f in forms.values()) else set()
    if detectors[src]["kind"] == "phone":
        return {"source_literal"} if PHONE_RE.search(raw) else set()
    return set()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=".")
    ap.add_argument("--policy", default="policy.json")
    ap.add_argument("--dist", default="dist")
    ap.add_argument("--rendered", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    P = json.load(open(a.policy))
    detectors = {k: v for k, v in P["detectors"].items() if not k.startswith("_")}
    pii = [s for s, v in P["sources"].items() if not s.startswith("_") and v["pii"]]
    secrets = load_secrets(a.repo)
    rendered = json.load(open(a.rendered))
    missing = [s for s in pii if s not in secrets and detectors[s]["kind"] != "phone"]
    if missing:
        sys.exit(f"observe: no value for {missing} in src/data/resume.yaml; cannot observe")

    carried = {}
    for key, sink in P["sinks"].items():
        if key.startswith("_"):
            continue
        rel = sink["path"][len("dist/"):] if sink["path"].startswith("dist/") else sink["path"]
        path = os.path.join(a.dist, rel)
        ext = os.path.splitext(path)[1].lower()
        if not os.path.exists(path) or ext in MEDIA_EXT:
            continue
        if ext == ".html":
            if key not in rendered:
                sys.exit(f"observe: {key} was not rendered; every HTML sink must be")
            text, links = rendered[key]["text"], "\n".join(rendered[key]["links"])
            raw = open(path, encoding="utf-8", errors="ignore").read()
        elif ext == ".pdf":
            text, links, raw = extract_text(path), pdf_links(path), ""
        elif ext in TEXT_EXT:
            raw = open(path, encoding="utf-8", errors="ignore").read()
            text, links = raw, ""
        else:
            continue
        for src in pii:
            us = set()
            if found(src, text, detectors, secrets):
                us.add("text")
            if found(src, links, detectors, secrets):
                us.add("link")
            us |= source_surfaces(src, raw, detectors, secrets)
            if us:
                carried.setdefault(key, {})[src] = sorted(us)
                print(f"OBSERVED {key:<20} <- {src:<14} on {', '.join(sorted(us))}")

    json.dump(carried, open(a.out, "w"), indent=2, sort_keys=True)


if __name__ == "__main__":
    main()
