"""Thermal Printer integration for Raspberry Pi 4 (58mm / 80mm ESC/POS).

In `simulated` mode (default for web demo / laptops without a thermal printer),
receipts are formatted in 32-column thermal style and archived to
`backend/printed_challans/<challan_no>.txt`.
"""

from __future__ import annotations

import os
from datetime import datetime
from pathlib import Path

from backend.config import Config, PRINTED_DIR


def _center(text: str, width: int) -> str:
    return text.center(width)


def _wrap(text: str, width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        if not current:
            current = word
        elif len(current) + 1 + len(word) <= width:
            current += " " + word
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines or [""]


def format_thermal_receipt(challan: dict, width: int | None = None, bank_name: str | None = None) -> str:
    """Build exact 32-column thermal printer receipt matching the kiosk diagram."""
    w = width or Config.PRINTER_WIDTH
    sep = "-" * w
    dbl = "=" * w
    title_bank = (bank_name or challan.get("bank_name") or Config.BANK_NAME)[:w]
    amount_val = float(challan["amount"])
    amt_str = f"Rs. {amount_val:,.2f}" if amount_val % 1 else f"Rs. {int(amount_val):,}"

    created_at = challan.get("date_display") or datetime.now().strftime("%d-%m-%Y")
    time_at = challan.get("time_display") or datetime.now().strftime("%I:%M %p")

    denom_lines: list[str] = []
    denominations = challan.get("denominations")
    if isinstance(denominations, dict):
        active_rows = []
        for note in (500, 200, 100, 50, 20, 10):
            cnt = int(denominations.get(str(note), 0) or 0)
            if cnt > 0:
                sub = note * cnt
                left = f"Rs.{note:>3} x {cnt:<4}"
                right = f"= Rs.{sub:,}"
                active_rows.append(f"{left}{right:>{max(1, w - len(left))}}")
        if active_rows:
            denom_lines = [sep, _center("Cash Denomination", w), *active_rows]

    lines = [
        dbl,
        _center(title_bank, w),
        _center("Bank Challan", w),
        dbl,
        f"Challan No : {challan['challan_no']}",
        f"Account No : {challan['account_no']}",
        f"Name       : {challan['holder_name'][:w - 13]}",
        f"Branch     : {challan['branch_name'][:w - 13]}",
        f"IFSC       : {challan['ifsc_code']}",
        sep,
        f"Transaction: {challan['transaction_type']}",
        f"Amount     : {amt_str}",
        "In Words   :",
        *[f"  {line}" for line in _wrap(challan["amount_in_words"], w - 2)],
        *denom_lines,
        f"Date       : {created_at}",
        f"Time       : {time_at}",
        sep,
        f"New Balance: Rs. {float(challan['balance_after']):,.2f}",
        sep,
        _center("Thank you!", w),
        _center("Submit Challan to Bank", w),
        dbl,
    ]
    return "\n".join(lines)


def get_printer_status() -> dict:
    usb_exists = os.path.exists(Config.PRINTER_DEVICE)
    mode = Config.PRINTER_MODE
    if mode in {"usb", "serial"} and usb_exists:
        label = f"Connected ({Config.PRINTER_DEVICE})"
    elif mode in {"usb", "serial"}:
        label = "Device not attached (Fallback to Preview)"
    else:
        label = "Simulated Thermal Printer (Browser + File Log)"
    return {
        "mode": mode,
        "device": Config.PRINTER_DEVICE,
        "paper_width_chars": Config.PRINTER_WIDTH,
        "hardware_detected": usb_exists,
        "status": label,
    }


def print_challan_receipt(challan: dict, bank_name: str | None = None) -> dict:
    """Print receipt to ESC/POS thermal printer or save simulated receipt log."""
    receipt_text = format_thermal_receipt(challan, bank_name=bank_name)
    PRINTED_DIR.mkdir(parents=True, exist_ok=True)
    log_path: Path = PRINTED_DIR / f"{challan['challan_no']}.txt"
    log_path.write_text(receipt_text + "\n", encoding="utf-8")

    # Attempt direct USB device write on Raspberry Pi if configured & present
    if Config.PRINTER_MODE == "usb" and os.path.exists(Config.PRINTER_DEVICE):
        try:
            with open(Config.PRINTER_DEVICE, "wb") as printer:
                # ESC @ initialize + receipt bytes + feed + partial cut
                printer.write(b"\x1b@")
                printer.write(receipt_text.encode("ascii", errors="replace"))
                printer.write(b"\n\n\n\x1dV\x42\x00")
            return {
                "printed": True,
                "mode": "usb_thermal_printer",
                "device": Config.PRINTER_DEVICE,
                "receipt_text": receipt_text,
                "saved_file": str(log_path.relative_to(PRINTED_DIR.parent.parent)),
                "message": "Challan sent directly to thermal printer.",
            }
        except OSError as exc:
            return {
                "printed": False,
                "mode": "simulated_fallback",
                "device": Config.PRINTER_DEVICE,
                "receipt_text": receipt_text,
                "saved_file": str(log_path.relative_to(PRINTED_DIR.parent.parent)),
                "message": f"Thermal printer write failed ({exc}); saved preview copy instead.",
            }

    return {
        "printed": True,
        "mode": "simulated",
        "device": "Browser Print / Receipt Archive",
        "receipt_text": receipt_text,
        "saved_file": f"backend/printed_challans/{challan['challan_no']}.txt",
        "message": "Receipt generated & ready for thermal printing.",
    }
