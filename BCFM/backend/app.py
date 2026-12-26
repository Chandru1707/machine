"""Flask application and REST API for the Bank Challan Filling Machine."""

from __future__ import annotations

import csv
import io
import json
import logging
import platform
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from functools import wraps

from flask import Flask, Response, jsonify, request, send_from_directory, session
from flask_cors import CORS
from werkzeug.security import check_password_hash

from backend import db
from backend.config import Config, FRONTEND_DIR, PRINTED_DIR
from backend.hardware.barcode_scanner import get_scanner_status, normalize_scan_code
from backend.hardware.thermal_printer import (
    format_thermal_receipt,
    get_printer_status,
    print_challan_receipt,
)
from backend.models import (
    amount_to_indian_words,
    format_inr,
    normalize_denominations,
    serialize_account,
    serialize_challan,
    validate_account_payload,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)


def _generate_challan_no(conn, engine: str) -> str:
    """Generate sequential daily challan ID like CHL-20261226-0003."""
    date_tag = datetime.now().strftime("%Y%m%d")
    prefix = f"CHL-{date_tag}-"
    sql = db._adapt_sql(
        "SELECT challan_no FROM challans WHERE challan_no LIKE ? ORDER BY id DESC LIMIT 1",
        engine,
    )
    if engine == "mysql":
        cur = conn.cursor(dictionary=True)
        cur.execute(sql, (f"{prefix}%",))
        row = cur.fetchone()
        cur.close()
    else:
        row = conn.execute(sql, (f"{prefix}%",)).fetchone()

    seq = 1
    if row:
        last_no = row["challan_no"] if isinstance(row, dict) else row[0]
        try:
            seq = int(str(last_no).split("-")[-1]) + 1
        except (ValueError, IndexError):
            seq = 1
    return f"{prefix}{seq:04d}"


def create_app() -> Flask:
    app = Flask(
        __name__,
        static_folder=str(FRONTEND_DIR),
        static_url_path="",
    )
    app.secret_key = Config.SECRET_KEY
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    CORS(app, supports_credentials=True)

    db.init_db()

    def admin_required(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            if not session.get("admin_id"):
                return jsonify({"error": "Admin login required."}), 401
            return fn(*args, **kwargs)
        return wrapper

    # ------------------------------------------------------------------
    # Frontend Static Routes
    # ------------------------------------------------------------------
    @app.route("/")
    def index():
        return send_from_directory(FRONTEND_DIR, "index.html")

    @app.route("/admin")
    @app.route("/admin/")
    def admin_page():
        return send_from_directory(FRONTEND_DIR, "admin.html")

    # ------------------------------------------------------------------
    # Bank Admin Authentication (Session-based with hashed password)
    # ------------------------------------------------------------------
    @app.route("/api/admin/login", methods=["POST"])
    def admin_login():
        payload = request.get_json(silent=True) or {}
        username = str(payload.get("username", "")).strip()
        password = str(payload.get("password", ""))
        if not username or not password:
            return jsonify({"error": "Username and password are required."}), 400

        admin = db.fetch_one("SELECT * FROM admins WHERE username = ? LIMIT 1", (username,))
        if not admin or not check_password_hash(admin["password_hash"], password):
            db.log_event("ADMIN_LOGIN_FAIL", f"Failed admin login attempt for '{username}'.", source="admin")
            return jsonify({"error": "Invalid username or password."}), 401

        session["admin_id"] = int(admin["id"])
        session["admin_username"] = admin["username"]
        session["admin_name"] = admin["full_name"]
        session["admin_role"] = admin["role"]
        db.log_event("ADMIN_LOGIN", f"Admin '{admin['username']}' logged in.", source="admin")
        return jsonify({
            "admin": {
                "id": int(admin["id"]),
                "username": admin["username"],
                "full_name": admin["full_name"],
                "role": admin["role"],
            },
            "message": "Login successful.",
        })

    @app.route("/api/admin/logout", methods=["POST"])
    def admin_logout():
        username = session.get("admin_username")
        session.clear()
        if username:
            db.log_event("ADMIN_LOGOUT", f"Admin '{username}' logged out.", source="admin")
        return jsonify({"message": "Logged out successfully."})

    @app.route("/api/admin/me", methods=["GET"])
    def admin_me():
        if not session.get("admin_id"):
            return jsonify({"authenticated": False}), 401
        return jsonify({
            "authenticated": True,
            "admin": {
                "id": int(session["admin_id"]),
                "username": session.get("admin_username"),
                "full_name": session.get("admin_name"),
                "role": session.get("admin_role"),
            },
        })

    # ------------------------------------------------------------------
    # System Health & Dashboard Stats
    # ------------------------------------------------------------------
    @app.route("/api/health", methods=["GET"])
    def health():
        settings = db.get_bank_settings()
        return jsonify({
            "status": "ok",
            "app": "Bank Challan Filling Machine",
            "bank_name": settings["bank_name"],
            "bank_tagline": settings["bank_tagline"],
            "default_branch": settings["default_branch"],
            "default_ifsc": settings["default_ifsc"],
            "limits": {
                "min_amount": Config.MIN_TRANSACTION_AMOUNT,
                "max_amount": Config.MAX_TRANSACTION_AMOUNT,
            },
            "database": db.get_db_status(),
            "hardware": {
                "controller": f"Raspberry Pi 4 Ready ({platform.system()} {platform.machine()})",
                "barcode_scanner": get_scanner_status(),
                "thermal_printer": get_printer_status(),
            },
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        })

    @app.route("/api/settings", methods=["GET"])
    @admin_required
    def get_settings_api():
        return jsonify({"settings": db.get_bank_settings()})

    @app.route("/api/settings", methods=["PUT"])
    @admin_required
    def update_settings_api():
        payload = request.get_json(silent=True) or {}
        bank_name = str(payload.get("bank_name", "")).strip()
        bank_tagline = str(payload.get("bank_tagline", "")).strip()
        default_branch = str(payload.get("default_branch", "")).strip()
        default_ifsc = str(payload.get("default_ifsc", "")).strip().upper()

        if len(bank_name) < 2 or len(bank_name) > 80:
            return jsonify({"error": "Bank name must be between 2 and 80 characters."}), 400
        if len(bank_tagline) > 80:
            return jsonify({"error": "Subtitle/tagline must be 80 characters or fewer."}), 400

        db.set_setting("bank_name", bank_name)
        db.set_setting("bank_tagline", bank_tagline or "Automated Challan System")
        if default_branch:
            db.set_setting("default_branch", default_branch[:120])
        if default_ifsc:
            db.set_setting("default_ifsc", default_ifsc[:20])

        db.log_event("SETTINGS_UPDATED", f"Bank name updated to '{bank_name}'.", source="admin")
        return jsonify({
            "settings": db.get_bank_settings(),
            "message": "Bank settings saved successfully!",
        })

    @app.route("/api/stats", methods=["GET"])
    @admin_required
    def stats():
        today = datetime.now().strftime("%Y-%m-%d")
        accounts_count = db.fetch_one("SELECT COUNT(*) AS cnt FROM accounts") or {"cnt": 0}
        totals = db.fetch_one(
            """
            SELECT
                COUNT(*) AS total_challans,
                COALESCE(SUM(CASE WHEN transaction_type = 'Deposit' THEN 1 ELSE 0 END), 0) AS deposit_count,
                COALESCE(SUM(CASE WHEN transaction_type = 'Withdrawal' THEN 1 ELSE 0 END), 0) AS withdrawal_count,
                COALESCE(SUM(CASE WHEN transaction_type = 'Deposit' THEN amount ELSE 0 END), 0) AS total_deposits,
                COALESCE(SUM(CASE WHEN transaction_type = 'Withdrawal' THEN amount ELSE 0 END), 0) AS total_withdrawals
            FROM challans
            WHERE status <> 'Cancelled'
            """
        ) or {}
        today_row = db.fetch_one(
            """
            SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS amt
            FROM challans
            WHERE substr(created_at, 1, 10) = ? AND status <> 'Cancelled'
            """ if db.ACTIVE_ENGINE == "sqlite" else
            """
            SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS amt
            FROM challans
            WHERE DATE(created_at) = ? AND status <> 'Cancelled'
            """,
            (today,),
        ) or {"cnt": 0, "amt": 0}

        recent_logs = db.fetch_all(
            "SELECT id, event_type, source, message, created_at FROM system_logs ORDER BY id DESC LIMIT 12"
        )
        return jsonify({
            "total_accounts": int(accounts_count["cnt"]),
            "total_challans": int(totals.get("total_challans", 0) or 0),
            "deposit_count": int(totals.get("deposit_count", 0) or 0),
            "withdrawal_count": int(totals.get("withdrawal_count", 0) or 0),
            "total_deposits": round(float(totals.get("total_deposits", 0) or 0), 2),
            "total_deposits_formatted": format_inr(float(totals.get("total_deposits", 0) or 0)),
            "total_withdrawals": round(float(totals.get("total_withdrawals", 0) or 0), 2),
            "total_withdrawals_formatted": format_inr(float(totals.get("total_withdrawals", 0) or 0)),
            "today_challans": int(today_row.get("cnt", 0) or 0),
            "today_volume_formatted": format_inr(float(today_row.get("amt", 0) or 0)),
            "database": db.get_db_status(),
            "hardware": {
                "barcode_scanner": get_scanner_status(),
                "thermal_printer": get_printer_status(),
            },
            "recent_logs": recent_logs,
        })

    # ------------------------------------------------------------------
    # Accounts & Barcode Lookup
    # ------------------------------------------------------------------
    @app.route("/api/accounts/demo", methods=["GET"])
    def list_demo_accounts():
        """Public minimal list of active accounts so customers can test passbook scanning."""
        rows = db.fetch_all(
            "SELECT id, account_no, barcode, holder_name, account_type, branch_name, ifsc_code, mobile, balance, status FROM accounts WHERE status = 'Active' ORDER BY id ASC LIMIT 20"
        )
        return jsonify({
            "accounts": [
                {
                    "account_no": r["account_no"],
                    "barcode": r["barcode"],
                    "holder_name": r["holder_name"],
                    "account_type": r["account_type"],
                    "balance_formatted": format_inr(float(r["balance"])),
                }
                for r in rows
            ]
        })

    @app.route("/api/accounts", methods=["GET"])
    @admin_required
    def list_accounts():
        search = (request.args.get("search") or "").strip()
        if search:
            like = f"%{search}%"
            rows = db.fetch_all(
                """
                SELECT * FROM accounts
                WHERE account_no LIKE ? OR barcode LIKE ? OR holder_name LIKE ? OR branch_name LIKE ?
                ORDER BY id ASC
                """,
                (like, like, like, like),
            )
        else:
            rows = db.fetch_all("SELECT * FROM accounts ORDER BY id ASC")
        return jsonify({"accounts": [serialize_account(r) for r in rows]})

    @app.route("/api/accounts/lookup", methods=["GET"])
    def lookup_account():
        raw_code = request.args.get("code") or request.args.get("account_no") or ""
        code = normalize_scan_code(raw_code)
        if not code:
            return jsonify({"error": "Please scan a passbook barcode or enter an account number."}), 400

        row = db.fetch_one(
            "SELECT * FROM accounts WHERE UPPER(barcode) = ? OR account_no = ? LIMIT 1",
            (code, code),
        )
        if not row:
            db.log_event("SCAN_MISS", f"No account found for barcode/input: {code}", source="barcode_scanner")
            return jsonify({
                "found": False,
                "error": f"No customer account found for '{code}'. Please check the passbook and try again.",
            }), 404

        if row["status"] != "Active":
            return jsonify({
                "found": True,
                "error": f"Account {row['account_no']} is currently {row['status']}. Please contact the bank desk.",
            }), 403

        db.log_event("SCAN_OK", f"Passbook scanned: {code} -> Account {row['account_no']}", source="barcode_scanner")
        return jsonify({"found": True, "account": serialize_account(row)})

    @app.route("/api/accounts", methods=["POST"])
    @admin_required
    def create_account():
        payload = request.get_json(silent=True) or {}
        cleaned, err = validate_account_payload(payload)
        if err:
            return jsonify({"error": err}), 400

        existing = db.fetch_one(
            "SELECT id FROM accounts WHERE account_no = ? OR UPPER(barcode) = ?",
            (cleaned["account_no"], cleaned["barcode"]),
        )
        if existing:
            return jsonify({"error": "An account with this Account No or Barcode already exists."}), 409

        new_id = db.execute(
            """
            INSERT INTO accounts
                (account_no, barcode, holder_name, branch_name, ifsc_code, account_type, mobile, balance, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                cleaned["account_no"], cleaned["barcode"], cleaned["holder_name"],
                cleaned["branch_name"], cleaned["ifsc_code"], cleaned["account_type"],
                cleaned["mobile"], cleaned["balance"], cleaned["status"],
            ),
        )
        row = db.fetch_one("SELECT * FROM accounts WHERE id = ?", (new_id,))
        db.log_event("ACCOUNT_CREATED", f"New account {cleaned['account_no']} ({cleaned['holder_name']}) added.", source="admin")
        return jsonify({"account": serialize_account(row), "message": "Account created successfully."}), 201

    @app.route("/api/accounts/<int:account_id>", methods=["PUT"])
    @admin_required
    def update_account(account_id: int):
        existing = db.fetch_one("SELECT * FROM accounts WHERE id = ?", (account_id,))
        if not existing:
            return jsonify({"error": "Account not found."}), 404

        payload = request.get_json(silent=True) or {}
        merged = {
            "account_no": payload.get("account_no", existing["account_no"]),
            "barcode": payload.get("barcode", existing["barcode"]),
            "holder_name": payload.get("holder_name", existing["holder_name"]),
            "branch_name": payload.get("branch_name", existing["branch_name"]),
            "ifsc_code": payload.get("ifsc_code", existing["ifsc_code"]),
            "account_type": payload.get("account_type", existing["account_type"]),
            "mobile": payload.get("mobile", existing["mobile"]),
            "balance": payload.get("balance", existing["balance"]),
            "status": payload.get("status", existing["status"]),
        }
        cleaned, err = validate_account_payload(merged)
        if err:
            return jsonify({"error": err}), 400

        dup = db.fetch_one(
            "SELECT id FROM accounts WHERE (account_no = ? OR UPPER(barcode) = ?) AND id <> ?",
            (cleaned["account_no"], cleaned["barcode"], account_id),
        )
        if dup:
            return jsonify({"error": "Another account already uses this Account No or Barcode."}), 409

        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        db.execute(
            """
            UPDATE accounts
            SET account_no = ?, barcode = ?, holder_name = ?, branch_name = ?,
                ifsc_code = ?, account_type = ?, mobile = ?, balance = ?, status = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                cleaned["account_no"], cleaned["barcode"], cleaned["holder_name"],
                cleaned["branch_name"], cleaned["ifsc_code"], cleaned["account_type"],
                cleaned["mobile"], cleaned["balance"], cleaned["status"], now_str, account_id,
            ),
        )
        updated = db.fetch_one("SELECT * FROM accounts WHERE id = ?", (account_id,))
        db.log_event("ACCOUNT_UPDATED", f"Updated account {cleaned['account_no']} ({cleaned['holder_name']}).", source="admin")
        return jsonify({"account": serialize_account(updated), "message": "Account updated successfully."})

    @app.route("/api/accounts/<int:account_id>", methods=["DELETE"])
    @admin_required
    def delete_account(account_id: int):
        row = db.fetch_one("SELECT * FROM accounts WHERE id = ?", (account_id,))
        if not row:
            return jsonify({"error": "Account not found."}), 404
        linked = db.fetch_one("SELECT COUNT(*) AS cnt FROM challans WHERE account_id = ?", (account_id,))
        if linked and int(linked["cnt"]) > 0:
            return jsonify({"error": "Cannot delete an account that already has challan history."}), 409
        db.execute("DELETE FROM accounts WHERE id = ?", (account_id,))
        db.log_event("ACCOUNT_DELETED", f"Deleted account {row['account_no']}", source="admin")
        return jsonify({"message": "Account deleted."})

    # ------------------------------------------------------------------
    # Challan Generation, Printing, Submission & History
    # ------------------------------------------------------------------
    @app.route("/api/challans", methods=["GET"])
    @admin_required
    def list_challans():
        txn_type = (request.args.get("type") or "").strip().title()
        search = (request.args.get("search") or "").strip()
        conditions = []
        params: list = []

        if txn_type in {"Deposit", "Withdrawal"}:
            conditions.append("transaction_type = ?")
            params.append(txn_type)
        if search:
            like = f"%{search}%"
            conditions.append("(challan_no LIKE ? OR account_no LIKE ? OR holder_name LIKE ?)")
            params.extend([like, like, like])

        where = f"WHERE {' AND '.join(conditions)}" if conditions else ""
        rows = db.fetch_all(
            f"SELECT * FROM challans {where} ORDER BY id DESC LIMIT 200",
            tuple(params),
        )
        return jsonify({"challans": [serialize_challan(r) for r in rows]})

    @app.route("/api/challans/<challan_no>", methods=["GET"])
    def get_challan(challan_no: str):
        row = db.fetch_one("SELECT * FROM challans WHERE challan_no = ?", (challan_no.strip().upper(),))
        if not row:
            return jsonify({"error": "Challan not found."}), 404
        return jsonify({"challan": serialize_challan(row)})

    @app.route("/api/challans/<challan_no>", methods=["DELETE"])
    @admin_required
    def delete_challan(challan_no: str):
        code = challan_no.strip().upper()
        row = db.fetch_one("SELECT * FROM challans WHERE challan_no = ?", (code,))
        if not row:
            return jsonify({"error": "Challan not found."}), 404
        db.execute("DELETE FROM challans WHERE id = ?", (int(row["id"]),))
        # Clean up archived receipt txt file if it exists
        txt_path = PRINTED_DIR / f"{code}.txt"
        if txt_path.exists():
            try:
                txt_path.unlink()
            except OSError:
                pass
        db.log_event("CHALLAN_DELETED", f"Admin deleted challan record {code}.", source="admin")
        return jsonify({"message": f"Challan {code} deleted."})

    @app.route("/api/logs/<int:log_id>", methods=["DELETE"])
    @admin_required
    def delete_log(log_id: int):
        row = db.fetch_one("SELECT id FROM system_logs WHERE id = ?", (log_id,))
        if not row:
            return jsonify({"error": "Log entry not found."}), 404
        db.execute("DELETE FROM system_logs WHERE id = ?", (log_id,))
        return jsonify({"message": "Log entry deleted."})

    @app.route("/api/logs", methods=["DELETE"])
    @admin_required
    def clear_all_logs():
        db.execute("DELETE FROM system_logs")
        return jsonify({"message": "All system logs cleared."})

    @app.route("/api/challans", methods=["POST"])
    def create_challan():
        payload = request.get_json(silent=True) or {}
        account_code = normalize_scan_code(payload.get("account_no") or payload.get("barcode") or "")
        txn_type = str(payload.get("transaction_type", "")).strip().title()

        if not account_code:
            return jsonify({"error": "Account number or barcode is required."}), 400
        if txn_type not in {"Deposit", "Withdrawal"}:
            return jsonify({"error": "Transaction type must be 'Deposit' or 'Withdrawal'."}), 400

        denominations, denom_total, denom_err = normalize_denominations(payload.get("denominations"))
        if denom_err:
            return jsonify({"error": denom_err}), 400

        raw_amount = payload.get("amount", "")
        if (raw_amount in ("", None)) and denominations is not None:
            raw_amount = denom_total

        try:
            amount_dec = Decimal(str(raw_amount)).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
        except Exception:
            return jsonify({"error": "Please enter a valid transaction amount."}), 400

        if txn_type == "Deposit" and denominations is not None and denom_total > 0:
            if float(amount_dec) != denom_total:
                return jsonify({
                    "error": f"Total amount ({format_inr(amount_dec)}) does not match cash denomination total ({format_inr(denom_total)})."
                }), 400

        denominations_json = json.dumps(denominations) if (txn_type == "Deposit" and denominations) else None

        amount = float(amount_dec)
        if amount < Config.MIN_TRANSACTION_AMOUNT:
            return jsonify({"error": f"Minimum amount is {format_inr(Config.MIN_TRANSACTION_AMOUNT)}."}), 400
        if amount > Config.MAX_TRANSACTION_AMOUNT:
            return jsonify({"error": f"Maximum single challan limit is {format_inr(Config.MAX_TRANSACTION_AMOUNT)}."}), 400

        # Atomic transaction: verify balance, update balance, insert challan
        with db.get_connection() as (conn, engine):
            sql_acc = db._adapt_sql(
                "SELECT * FROM accounts WHERE account_no = ? OR UPPER(barcode) = ? LIMIT 1",
                engine,
            )
            if engine == "mysql":
                sql_acc += " FOR UPDATE"
                cur = conn.cursor(dictionary=True)
                cur.execute(sql_acc, (account_code, account_code))
                acc = cur.fetchone()
            else:
                cur = conn.cursor()
                acc_row = conn.execute(sql_acc, (account_code, account_code)).fetchone()
                acc = dict(acc_row) if acc_row else None

            if not acc:
                return jsonify({"error": "Account not found."}), 404
            if acc["status"] != "Active":
                return jsonify({"error": f"Account is {acc['status']} and cannot process transactions."}), 403

            bal_before = Decimal(str(acc["balance"])).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if txn_type == "Withdrawal" and amount_dec > bal_before:
                return jsonify({
                    "error": f"Insufficient balance! Available balance is {format_inr(bal_before)}."
                }), 400

            bal_after = bal_before + amount_dec if txn_type == "Deposit" else bal_before - amount_dec
            challan_no = _generate_challan_no(conn, engine)
            words = amount_to_indian_words(amount_dec)
            now_dt = datetime.now()
            created_str = now_dt.strftime("%Y-%m-%d %H:%M:%S")

            preview_data = {
                "challan_no": challan_no,
                "account_no": acc["account_no"],
                "holder_name": acc["holder_name"],
                "branch_name": acc["branch_name"],
                "ifsc_code": acc["ifsc_code"],
                "transaction_type": txn_type,
                "amount": float(amount_dec),
                "amount_in_words": words,
                "denominations": denominations if (txn_type == "Deposit" and denominations) else None,
                "balance_after": float(bal_after),
                "date_display": now_dt.strftime("%d-%m-%Y"),
                "time_display": now_dt.strftime("%I:%M %p"),
            }
            live_bank_name = db.get_setting("bank_name", Config.BANK_NAME)
            receipt_text = format_thermal_receipt(preview_data, bank_name=live_bank_name)

            update_sql = db._adapt_sql(
                "UPDATE accounts SET balance = ?, updated_at = ? WHERE id = ?",
                engine,
            )
            insert_sql = db._adapt_sql(
                """
                INSERT INTO challans (
                    challan_no, account_id, account_no, holder_name,
                    transaction_type, amount, amount_in_words,
                    balance_before, balance_after, branch_name, ifsc_code,
                    status, print_count, denominations_json, receipt_text, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                engine,
            )
            params_insert = (
                challan_no, int(acc["id"]), acc["account_no"], acc["holder_name"],
                txn_type, float(amount_dec), words,
                float(bal_before), float(bal_after), acc["branch_name"], acc["ifsc_code"],
                "Generated", 0, denominations_json, receipt_text, created_str,
            )

            if engine == "mysql":
                cur.execute(update_sql, (float(bal_after), created_str, int(acc["id"])))
                cur.execute(insert_sql, params_insert)
                cur.close()
            else:
                conn.execute(update_sql, (float(bal_after), created_str, int(acc["id"])))
                conn.execute(insert_sql, params_insert)

        row = db.fetch_one("SELECT * FROM challans WHERE challan_no = ?", (challan_no,))
        db.log_event(
            "CHALLAN_CREATED",
            f"{challan_no}: {txn_type} {format_inr(amount_dec)} for A/C {acc['account_no']}",
            source="kiosk",
        )
        return jsonify({
            "challan": serialize_challan(row),
            "message": "Challan Generated Successfully!",
        }), 201

    @app.route("/api/challans/<challan_no>/print", methods=["POST"])
    def print_challan(challan_no: str):
        row = db.fetch_one("SELECT * FROM challans WHERE challan_no = ?", (challan_no.strip().upper(),))
        if not row:
            return jsonify({"error": "Challan not found."}), 404

        challan = serialize_challan(row)
        live_bank_name = db.get_setting("bank_name", Config.BANK_NAME)
        print_result = print_challan_receipt(challan, bank_name=live_bank_name)
        new_status = row["status"] if row["status"] == "Submitted" else "Printed"

        db.execute(
            "UPDATE challans SET print_count = print_count + 1, status = ?, receipt_text = ? WHERE id = ?",
            (new_status, print_result["receipt_text"], int(row["id"])),
        )
        updated = db.fetch_one("SELECT * FROM challans WHERE id = ?", (int(row["id"]),))
        db.log_event(
            "CHALLAN_PRINTED",
            f"{challan['challan_no']} printed ({print_result['mode']}).",
            source="thermal_printer",
        )
        return jsonify({
            "challan": serialize_challan(updated),
            "printer": print_result,
        })

    @app.route("/api/challans/<challan_no>/submit", methods=["POST"])
    def submit_challan(challan_no: str):
        row = db.fetch_one("SELECT * FROM challans WHERE challan_no = ?", (challan_no.strip().upper(),))
        if not row:
            return jsonify({"error": "Challan not found."}), 404

        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        db.execute(
            "UPDATE challans SET status = 'Submitted', submitted_at = ? WHERE id = ?",
            (now_str, int(row["id"])),
        )
        updated = db.fetch_one("SELECT * FROM challans WHERE id = ?", (int(row["id"]),))
        db.log_event("CHALLAN_SUBMITTED", f"{row['challan_no']} marked submitted to bank.", source="kiosk")
        return jsonify({
            "challan": serialize_challan(updated),
            "message": "Challan submitted to bank counter!",
        })

    @app.route("/api/challans/export", methods=["GET"])
    @admin_required
    def export_challans_csv():
        rows = db.fetch_all("SELECT * FROM challans ORDER BY id DESC")
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow([
            "Challan No", "Account No", "Account Holder", "Transaction Type",
            "Amount (INR)", "Balance Before", "Balance After", "Branch", "IFSC",
            "Status", "Print Count", "Created At",
        ])
        for r in rows:
            writer.writerow([
                r["challan_no"], r["account_no"], r["holder_name"], r["transaction_type"],
                f"{float(r['amount']):.2f}", f"{float(r['balance_before']):.2f}",
                f"{float(r['balance_after']):.2f}", r["branch_name"], r["ifsc_code"],
                r["status"], r["print_count"], r["created_at"],
            ])
        csv_data = output.getvalue()
        return Response(
            csv_data,
            mimetype="text/csv",
            headers={"Content-Disposition": "attachment; filename=bank_challans.csv"},
        )

    return app


app = create_app()
