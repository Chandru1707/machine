"""Validation, formatting, and Indian-numbering helpers for challan models."""

from __future__ import annotations

import json
import re
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP

DENOMINATION_VALUES = [500, 200, 100, 50, 20, 10]

_ONES = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
]
_TENS = [
    "", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety",
]


def _two_digit_words(n: int) -> str:
    if n < 20:
        return _ONES[n]
    tens, ones = divmod(n, 10)
    return f"{_TENS[tens]} {_ONES[ones]}".strip()


def _three_digit_words(n: int) -> str:
    hundreds, rem = divmod(n, 100)
    parts = []
    if hundreds:
        parts.append(f"{_ONES[hundreds]} Hundred")
    if rem:
        parts.append(_two_digit_words(rem))
    return " ".join(parts)


def amount_to_indian_words(amount: float | Decimal) -> str:
    """Convert an INR amount into Indian-style words (Lakhs / Crores)."""
    dec = Decimal(str(amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    rupees = int(dec)
    paise = int((dec - rupees) * 100)

    if rupees == 0:
        words = "Zero"
    else:
        parts = []
        crore, rupees = divmod(rupees, 10_000_000)
        lakh, rupees = divmod(rupees, 100_000)
        thousand, rupees = divmod(rupees, 1_000)
        if crore:
            parts.append(f"{_three_digit_words(crore)} Crore")
        if lakh:
            parts.append(f"{_two_digit_words(lakh)} Lakh")
        if thousand:
            parts.append(f"{_two_digit_words(thousand)} Thousand")
        if rupees:
            parts.append(_three_digit_words(rupees))
        words = " ".join(parts)

    result = f"{words} Rupee{'s' if int(dec) != 1 else ''}"
    if paise:
        result += f" and {_two_digit_words(paise)} Paise"
    return f"{result} Only"


def format_inr(value: float | Decimal) -> str:
    """Format a number in Indian rupee grouping (e.g. 1,50,000.00)."""
    dec = Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    sign = "-" if dec < 0 else ""
    whole, frac = f"{abs(dec):.2f}".split(".")
    if len(whole) > 3:
        last3 = whole[-3:]
        rest = whole[:-3]
        groups = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        whole = ",".join(reversed(groups)) + "," + last3
    return f"{sign}₹ {whole}.{frac}"


def mask_mobile(mobile: str) -> str:
    digits = re.sub(r"\D", "", str(mobile or ""))
    if len(digits) < 4:
        return "******"
    return f"{'*' * (len(digits) - 4)}{digits[-4:]}"


def serialize_account(row: dict) -> dict:
    """Convert raw DB account row into a JSON-safe dictionary."""
    created_at = row.get("created_at")
    updated_at = row.get("updated_at")
    balance = float(row.get("balance", 0))
    return {
        "id": int(row["id"]),
        "account_no": str(row["account_no"]),
        "barcode": str(row["barcode"]),
        "holder_name": str(row["holder_name"]),
        "branch_name": str(row["branch_name"]),
        "ifsc_code": str(row["ifsc_code"]),
        "account_type": str(row["account_type"]),
        "mobile": str(row["mobile"]),
        "mobile_masked": mask_mobile(row["mobile"]),
        "balance": round(balance, 2),
        "balance_formatted": format_inr(balance),
        "status": str(row["status"]),
        "created_at": str(created_at) if created_at else None,
        "updated_at": str(updated_at) if updated_at else None,
    }


def normalize_denominations(raw: object) -> tuple[dict[str, int] | None, float, str | None]:
    """Validate and normalize cash denomination counts (e.g. {'500': 4, '200': 2})."""
    if raw is None:
        return None, 0.0, None
    if not isinstance(raw, dict):
        return None, 0.0, "Denominations must be an object mapping note value to count."

    cleaned: dict[str, int] = {}
    total = 0
    for note in DENOMINATION_VALUES:
        key = str(note)
        val = raw.get(key, 0)
        if val in ("", None):
            count = 0
        else:
            try:
                count_f = float(val)
                if not count_f.is_integer() or count_f < 0:
                    return None, 0.0, f"Note count for ₹{note} must be a non-negative whole number."
                count = int(count_f)
            except (TypeError, ValueError):
                return None, 0.0, f"Invalid count for ₹{note} notes."
        if count > 9999:
            return None, 0.0, f"Note count for ₹{note} is too large."
        cleaned[key] = count
        total += note * count

    return cleaned, float(total), None


def serialize_challan(row: dict) -> dict:
    """Convert raw DB challan row into a JSON-safe dictionary."""
    created_at = row.get("created_at")
    if isinstance(created_at, datetime):
        created_str = created_at.strftime("%Y-%m-%d %H:%M:%S")
        date_display = created_at.strftime("%d-%m-%Y")
        time_display = created_at.strftime("%I:%M %p")
    else:
        created_str = str(created_at) if created_at else ""
        try:
            dt = datetime.fromisoformat(created_str.replace("Z", ""))
            date_display = dt.strftime("%d-%m-%Y")
            time_display = dt.strftime("%I:%M %p")
        except ValueError:
            date_display = created_str[:10]
            time_display = created_str[11:16]

    raw_denom = row.get("denominations_json")
    denominations = None
    if raw_denom:
        if isinstance(raw_denom, dict):
            denominations = raw_denom
        else:
            try:
                denominations = json.loads(raw_denom)
            except (TypeError, ValueError):
                denominations = None

    amount = float(row.get("amount", 0))
    bal_before = float(row.get("balance_before", 0))
    bal_after = float(row.get("balance_after", 0))
    return {
        "id": int(row["id"]),
        "challan_no": str(row["challan_no"]),
        "account_id": int(row["account_id"]),
        "account_no": str(row["account_no"]),
        "holder_name": str(row["holder_name"]),
        "transaction_type": str(row["transaction_type"]),
        "amount": round(amount, 2),
        "amount_formatted": format_inr(amount),
        "amount_in_words": str(row["amount_in_words"]),
        "denominations": denominations,
        "balance_before": round(bal_before, 2),
        "balance_after": round(bal_after, 2),
        "balance_after_formatted": format_inr(bal_after),
        "branch_name": str(row["branch_name"]),
        "ifsc_code": str(row["ifsc_code"]),
        "status": str(row["status"]),
        "print_count": int(row.get("print_count", 0)),
        "receipt_text": row.get("receipt_text") or "",
        "created_at": created_str,
        "date_display": date_display,
        "time_display": time_display,
        "submitted_at": str(row["submitted_at"]) if row.get("submitted_at") else None,
    }


def validate_account_payload(payload: dict) -> tuple[dict | None, str | None]:
    account_no = re.sub(r"\s+", "", str(payload.get("account_no", "")))
    holder_name = str(payload.get("holder_name", "")).strip()
    branch_name = str(payload.get("branch_name", "Main Branch, Chennai")).strip()
    ifsc_code = str(payload.get("ifsc_code", "SBIN0001234")).strip().upper()
    account_type = str(payload.get("account_type", "Savings")).strip().title()
    mobile = re.sub(r"\D", "", str(payload.get("mobile", "")))
    barcode = str(payload.get("barcode", "")).strip().upper() or f"BC{account_no}"

    if not re.fullmatch(r"\d{8,20}", account_no):
        return None, "Account number must be 8 to 20 digits."
    if len(holder_name) < 2 or len(holder_name) > 120:
        return None, "Account holder name must be between 2 and 120 characters."
    if account_type not in {"Savings", "Current", "Salary"}:
        return None, "Account type must be Savings, Current, or Salary."
    if not re.fullmatch(r"\d{10}", mobile):
        return None, "Mobile number must be exactly 10 digits."
    if not re.fullmatch(r"[A-Z0-9]{4}0[A-Z0-9]{6}", ifsc_code):
        return None, "IFSC code must follow standard format (e.g., SBIN0001234)."

    try:
        balance = round(float(payload.get("balance", 0)), 2)
    except (TypeError, ValueError):
        return None, "Initial balance must be a valid number."
    if balance < 0:
        return None, "Initial balance cannot be negative."

    status = str(payload.get("status", "Active")).strip().title()
    if status not in {"Active", "Frozen", "Closed"}:
        return None, "Account status must be Active, Frozen, or Closed."

    return {
        "account_no": account_no,
        "barcode": barcode,
        "holder_name": holder_name,
        "branch_name": branch_name or "Main Branch, Chennai",
        "ifsc_code": ifsc_code,
        "account_type": account_type,
        "mobile": mobile,
        "balance": balance,
        "status": status,
    }, None
