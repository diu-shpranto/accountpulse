"""CSV / XLSX report generation (separate per platform + combined)."""
from __future__ import annotations
import csv, io
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter

COLUMNS = {
    "gmail": [("email", "Email"), ("status", "Connection Status"),
              ("last_checked", "Last Checked"), ("error_details", "Error Details")],
    "amazon": [("email", "Email"), ("status", "Verification Status"),
               ("last_checked", "Last Checked"), ("verification_notes", "Verification Notes")],
    "prime": [("email", "Email"), ("status", "Connection Status"),
              ("subscription_status", "Subscription Status"), ("last_checked", "Last Checked")],
    "combined": [("email", "Email"), ("platform", "Platform"), ("status", "Status"),
                 ("subscription_status", "Subscription Status"),
                 ("last_checked", "Last Checked"), ("notes", "Notes")],
}

def _rows(report: str, accounts: list[dict]) -> tuple[list[str], list[list]]:
    cols = COLUMNS[report]
    return [h for _, h in cols], [[a.get(k) or "" for k, _ in cols] for a in accounts]

def to_csv(report: str, accounts: list[dict]) -> bytes:
    headers, rows = _rows(report, accounts)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(headers); w.writerows(rows)
    return buf.getvalue().encode("utf-8-sig")

def to_xlsx(report: str, accounts: list[dict]) -> bytes:
    headers, rows = _rows(report, accounts)
    wb = Workbook(); ws = wb.active
    ws.title = f"{report.title()} Report"[:31]
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="0B3D2E")
    for r in rows:
        ws.append(r)
    for i, h in enumerate(headers, 1):
        width = max(len(h), *(len(str(r[i-1])) for r in rows)) if rows else len(h)
        ws.column_dimensions[get_column_letter(i)].width = min(max(width + 2, 14), 60)
    ws.freeze_panes = "A2"
    buf = io.BytesIO(); wb.save(buf)
    return buf.getvalue()
