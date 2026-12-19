from __future__ import annotations

import io
from typing import Any

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def generate_prediction_pdf(prediction: dict[str, Any]) -> bytes:
    """Generate a clean commercial valuation PDF report with estimate, uncertainty, comps, and limitations."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, title="EstateLens AI Valuation Report")
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("ELTitle", parent=styles["Heading1"], textColor=colors.HexColor("#0F172A"))
    sub_style = ParagraphStyle("ELSub", parent=styles["Normal"], textColor=colors.HexColor("#475569"), fontSize=10)
    h2_style = ParagraphStyle("ELH2", parent=styles["Heading2"], textColor=colors.HexColor("#0F172A"), spaceBefore=10)

    inp = prediction.get("input_summary", {})
    currency = prediction.get("currency", "USD")
    elements: list[Any] = [
        Paragraph("EstateLens AI — Property Valuation Report", title_style),
        Paragraph(
            f"Report ID: {prediction.get('id', '')} | Generated: {prediction.get('created_at', '')[:19]} UTC",
            sub_style,
        ),
        Spacer(1, 12),
        Paragraph("Subject Property Summary", h2_style),
    ]

    summary_rows = [
        ["Location", f"{inp.get('locality', '')}, {inp.get('city', '')}, {inp.get('country', '')}"],
        ["Property Type", str(inp.get("property_type", "")).replace("_", " ").title()],
        ["Normalized Area", f"{prediction.get('normalized_area_sqft', 0):,.0f} sq ft"],
        ["Bedrooms / Bathrooms", f"{inp.get('bedrooms') or 'N/A'} / {inp.get('bathrooms') or 'N/A'}"],
        ["Expected Estimate", f"{currency} {prediction.get('expected_price', 0):,.0f}"],
        [
            f"{int(prediction.get('confidence_level', 0.9) * 100)}% Conformal Range",
            f"{currency} {prediction.get('lower_price', 0):,.0f} — {currency} {prediction.get('upper_price', 0):,.0f}",
        ],
        ["Price per Sq Ft", f"{currency} {prediction.get('price_per_sqft', 0):,.2f}"],
        ["Model", f"{prediction.get('model_name', '')} ({prediction.get('model_version', '')})"],
    ]
    tbl = Table(summary_rows, colWidths=[170, 340])
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.extend([tbl, Spacer(1, 12), Paragraph("Top Explainable AI Drivers (SHAP)", h2_style)])

    shap_rows = [["Factor", "Value", "USD Impact"]]
    for f in prediction.get("shap_factors", [])[:6]:
        sign = "+" if f.get("impact_usd", 0) >= 0 else ""
        shap_rows.append([f.get("display_name", ""), f.get("feature_value", ""), f"{sign}${f.get('impact_usd', 0):,.0f}"])
    if len(shap_rows) > 1:
        stbl = Table(shap_rows, colWidths=[210, 170, 130])
        stbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F172A")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        elements.append(stbl)

    elements.extend([Spacer(1, 12), Paragraph("Comparable Verified Transactions", h2_style)])
    comp_rows = [["Locality", "Type", "Area (sqft)", "Price (USD)", "Similarity"]]
    for c in prediction.get("comparable_properties", [])[:5]:
        comp_rows.append(
            [
                str(c.get("locality", ""))[:26],
                str(c.get("property_type", "")).replace("_", " ").title(),
                f"{c.get('area_sqft', 0):,.0f}",
                f"${c.get('price_usd', 0):,.0f}",
                f"{c.get('similarity_score', 0):.1f}%",
            ]
        )
    if len(comp_rows) > 1:
        ctbl = Table(comp_rows, colWidths=[160, 100, 80, 100, 70])
        ctbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F766E")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        elements.append(ctbl)

    elements.extend(
        [
            Spacer(1, 14),
            Paragraph("Disclaimer & Limitations", h2_style),
            Paragraph(prediction.get("disclaimer", ""), sub_style),
        ]
    )
    for lim in prediction.get("model_limitations", []):
        elements.append(Paragraph(f"• {lim}", sub_style))

    doc.build(elements)
    return buf.getvalue()
