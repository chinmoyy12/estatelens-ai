from __future__ import annotations

import io
import re
from typing import Any

from docx import Document as DocxDocument
from PIL import Image
from pypdf import PdfReader

MONEY_RE = re.compile(
    r"(?:USD|INR|SGD|EUR|GBP|Rs\.?|₹|\$|€|£)\s*[\d,]+(?:\.\d{1,2})?(?:\s*(?:Lakhs?|Crores?|Million|M|K))?",
    re.IGNORECASE,
)
AREA_RE = re.compile(
    r"([\d,]+(?:\.\d+)?)\s*(sq\.?\s*ft|sqft|square\s*feet|sq\.?\s*m|sqm|m2|m²|sq\.?\s*yd|sqyd|acres?|bigha|katha)",
    re.IGNORECASE,
)
DATE_RE = re.compile(r"\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b")
PIN_ZIP_RE = re.compile(r"\b(?:PIN|ZIP|Postal(?:\s*Code)?)[:\s#-]*([A-Z0-9 -]{4,10})\b", re.IGNORECASE)

CLAUSE_KEYWORDS = {
    "sale_agreement": ("sale deed", "agreement to sell", "conveyance", "consideration"),
    "tax_receipt": ("property tax", "municipal tax", "assessment year", "receipt"),
    "floor_plan": ("floor plan", "carpet area", "super built-up", "balcony"),
    "registration_or_rera": ("rera", "stamp duty", "registration", "sub-registrar", "ulpin", "khata"),
    "energy_certificate": ("epc", "energy performance", "dpe", "kwh/m"),
}


def _extract_facts_from_pages(pages: list[tuple[int, str]]) -> dict[str, Any]:
    extracted_facts: list[dict[str, Any]] = []
    detected_categories: set[str] = set()

    for page_num, text in pages:
        clean = " ".join(text.split())
        if not clean:
            continue

        low = clean.lower()
        for cat, kws in CLAUSE_KEYWORDS.items():
            if any(k in low for k in kws):
                detected_categories.add(cat)

        for m in MONEY_RE.finditer(clean):
            val = m.group(0).strip()
            snippet = clean[max(0, m.start() - 35) : min(len(clean), m.end() + 35)]
            extracted_facts.append(
                {
                    "field": "declared_amount",
                    "value": val,
                    "page": page_num,
                    "confidence": "high",
                    "source_snippet": snippet,
                }
            )

        for m in AREA_RE.finditer(clean):
            val = f"{m.group(1)} {m.group(2)}".strip()
            snippet = clean[max(0, m.start() - 35) : min(len(clean), m.end() + 35)]
            extracted_facts.append(
                {
                    "field": "property_area",
                    "value": val,
                    "page": page_num,
                    "confidence": "high",
                    "source_snippet": snippet,
                }
            )

        for m in DATE_RE.finditer(clean):
            extracted_facts.append(
                {
                    "field": "referenced_date",
                    "value": m.group(0),
                    "page": page_num,
                    "confidence": "medium",
                    "source_snippet": clean[max(0, m.start() - 25) : min(len(clean), m.end() + 25)],
                }
            )

        for m in PIN_ZIP_RE.finditer(clean):
            extracted_facts.append(
                {
                    "field": "postal_or_pin_code",
                    "value": m.group(1).strip(),
                    "page": page_num,
                    "confidence": "high",
                    "source_snippet": clean[max(0, m.start() - 25) : min(len(clean), m.end() + 25)],
                }
            )

    # Deduplicate by (field, value, page)
    seen: set[tuple[str, str, int]] = set()
    unique_facts = []
    for f in extracted_facts:
        key = (f["field"], f["value"], f["page"])
        if key not in seen:
            seen.add(key)
            unique_facts.append(f)

    total_chars = sum(len(t.strip()) for _, t in pages)
    conf_score = 0.0
    if total_chars > 40:
        conf_score = min(92.0, 45.0 + min(45.0, len(unique_facts) * 6.5))

    return {
        "page_count": len(pages),
        "total_extracted_characters": total_chars,
        "detected_document_categories": sorted(detected_categories) or ["general_property_document"],
        "confidence_score": round(conf_score, 1),
        "low_confidence_warning": (
            "Little or no selectable text extracted (scanned image PDF or low-text file). Manual review required."
            if total_chars < 40
            else None
        ),
        "extracted_facts": unique_facts[:60],
        "preview_excerpt": (pages[0][1][:500] if pages and pages[0][1] else ""),
        "disclaimer": (
            "Automated text extraction is an assistant only. It NEVER establishes legal title clarity, "
            "dispute-free status, or ownership verification."
        ),
    }


def analyze_uploaded_document(file_bytes: bytes, filename: str) -> dict[str, Any]:
    """Extract page-referenced structured property facts from PDF, DOCX, TXT, or image files."""
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    pages: list[tuple[int, str]] = []

    if ext == "pdf":
        reader = PdfReader(io.BytesIO(file_bytes))
        for idx, page in enumerate(reader.pages[:30], start=1):
            pages.append((idx, page.extract_text() or ""))
    elif ext == "docx":
        doc = DocxDocument(io.BytesIO(file_bytes))
        text = "\n".join(p.text for p in doc.paragraphs if p.text.strip())
        for tbl in doc.tables:
            for row in tbl.rows:
                text += "\n" + " | ".join(c.text.strip() for c in row.cells if c.text.strip())
        pages.append((1, text))
    elif ext in {"txt", "md", "csv"}:
        pages.append((1, file_bytes.decode("utf-8", errors="replace")))
    elif ext in {"png", "jpg", "jpeg", "webp"}:
        img = Image.open(io.BytesIO(file_bytes))
        pages.append((1, f"[Raster image {img.size[0]}x{img.size[1]} px, mode={img.mode} — OCR engine not installed locally]"))
    else:
        raise ValueError(f"Unsupported document format '.{ext}'. Supported: pdf, docx, txt, png, jpg.")

    result = _extract_facts_from_pages(pages)
    result["filename"] = filename
    result["file_type"] = ext
    return result
