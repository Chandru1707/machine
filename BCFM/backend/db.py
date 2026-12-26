"""Dual-engine database layer supporting MySQL (primary) and SQLite (fallback)."""

from __future__ import annotations

import logging
import sqlite3
from contextlib import contextmanager
from datetime import datetime
from typing import Any, Iterator
from werkzeug.security import generate_password_hash

from backend.config import Config, DATABASE_DIR

logger = logging.getLogger(__name__)

try:
    import mysql.connector  # type: ignore

    HAS_MYSQL_DRIVER = True
except ImportError:
    mysql = None
    HAS_MYSQL_DRIVER = False

ACTIVE_ENGINE: str = "sqlite"
LAST_ENGINE_NOTE: str = ""

_SQLITE_SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    account_no      TEXT NOT NULL UNIQUE,
    barcode         TEXT NOT NULL UNIQUE,
    holder_name     TEXT NOT NULL,
    branch_name     TEXT NOT NULL DEFAULT 'Main Branch, Chennai',
    ifsc_code       TEXT NOT NULL DEFAULT 'SBIN0001234',
    account_type    TEXT NOT NULL DEFAULT 'Savings'
                    CHECK (account_type IN ('Savings', 'Current', 'Salary')),
    mobile          TEXT NOT NULL,
    balance         REAL NOT NULL DEFAULT 0.0,
    status          TEXT NOT NULL DEFAULT 'Active'
                    CHECK (status IN ('Active', 'Frozen', 'Closed')),
    created_at      TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS challans (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    challan_no        TEXT NOT NULL UNIQUE,
    account_id        INTEGER NOT NULL,
    account_no        TEXT NOT NULL,
    holder_name       TEXT NOT NULL,
    transaction_type  TEXT NOT NULL
                      CHECK (transaction_type IN ('Deposit', 'Withdrawal')),
    amount            REAL NOT NULL,
    amount_in_words   TEXT NOT NULL,
    balance_before    REAL NOT NULL,
    balance_after     REAL NOT NULL,
    branch_name       TEXT NOT NULL,
    ifsc_code         TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'Generated'
                      CHECK (status IN ('Generated', 'Printed', 'Submitted', 'Cancelled')),
    print_count       INTEGER NOT NULL DEFAULT 0,
    denominations_json TEXT,
    receipt_text      TEXT,
    created_at        TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    submitted_at      TEXT,
    FOREIGN KEY (account_id) REFERENCES accounts(id)
);

CREATE TABLE IF NOT EXISTS system_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type  TEXT NOT NULL,
    source      TEXT NOT NULL DEFAULT 'kiosk',
    message     TEXT NOT NULL,
    created_at  TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS admins (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    username        TEXT NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    full_name       TEXT NOT NULL DEFAULT 'Bank Admin',
    role            TEXT NOT NULL DEFAULT 'admin'
                    CHECK (role IN ('admin', 'staff')),
    created_at      TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS app_settings (
    setting_key     TEXT PRIMARY KEY,
    setting_value   TEXT NOT NULL,
    updated_at      TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_accounts_barcode ON accounts(barcode);
CREATE INDEX IF NOT EXISTS idx_challans_account_no ON challans(account_no);
CREATE INDEX IF NOT EXISTS idx_challans_created_at ON challans(created_at);
"""

_SEED_ACCOUNTS = [
    ("1234567890", "BC1234567890", "Arun Kumar S",      "Main Branch, Chennai",     "SBIN0001234", "Savings", "9840123456", 45000.00,  "Active"),
    ("2045891234", "BC2045891234", "Priya Dharshini M", "T. Nagar Branch, Chennai", "SBIN0002045", "Savings", "9444234567", 82500.50,  "Active"),
    ("3089124567", "BC3089124567", "Karthik Raj R",     "Adyar Branch, Chennai",    "SBIN0003089", "Current", "9790345678", 150000.00, "Active"),
    ("4123567891", "BC4123567891", "Meena Lakshmi V",   "Anna Nagar Branch",        "SBIN0004123", "Savings", "9940456789", 12750.00,  "Active"),
    ("5234678912", "BC5234678912", "Vigneshwaran P",    "Velachery Branch",         "SBIN0005234", "Salary",  "9884567890", 64300.00,  "Active"),
]


def _placeholder(engine: str) -> str:
    return "%s" if engine == "mysql" else "?"


def _adapt_sql(sql: str, engine: str) -> str:
    """Queries in this module are written using `?` placeholders and adapted for MySQL."""
    if engine == "mysql":
        return sql.replace("?", "%s")
    return sql


def _try_connect_mysql() -> Any:
    if not HAS_MYSQL_DRIVER:
        raise RuntimeError(
            "mysql-connector-python is not installed. Run: pip install mysql-connector-python"
        )
    return mysql.connector.connect(
        host=Config.MYSQL_HOST,
        port=Config.MYSQL_PORT,
        user=Config.MYSQL_USER,
        password=Config.MYSQL_PASSWORD,
        database=Config.MYSQL_DATABASE,
        connection_timeout=3,
    )


def _init_mysql() -> None:
    if not HAS_MYSQL_DRIVER:
        raise RuntimeError(
            "mysql-connector-python is not installed (run: pip install mysql-connector-python)"
        )
    # Ensure database exists if possible
    admin_conn = mysql.connector.connect(
        host=Config.MYSQL_HOST,
        port=Config.MYSQL_PORT,
        user=Config.MYSQL_USER,
        password=Config.MYSQL_PASSWORD,
        connection_timeout=3,
    )
    try:
        schema_sql = (DATABASE_DIR / "schema.sql").read_text(encoding="utf-8")
        seed_sql = (DATABASE_DIR / "seed.sql").read_text(encoding="utf-8")
        cur = admin_conn.cursor()
        for statement in schema_sql.split(";"):
            stmt = statement.strip()
            if stmt:
                cur.execute(stmt)
        admin_conn.commit()
        cur.execute(f"SELECT COUNT(*) FROM `{Config.MYSQL_DATABASE}`.accounts")
        if cur.fetchone()[0] == 0:
            for statement in seed_sql.split(";"):
                stmt = statement.strip()
                if stmt:
                    cur.execute(stmt)
            admin_conn.commit()
        cur.execute(f"SELECT COUNT(*) FROM `{Config.MYSQL_DATABASE}`.admins")
        if cur.fetchone()[0] == 0:
            cur.execute(
                f"INSERT INTO `{Config.MYSQL_DATABASE}`.admins (username, password_hash, full_name, role) VALUES (%s, %s, %s, %s)",
                (
                    Config.ADMIN_DEFAULT_USER,
                    generate_password_hash(Config.ADMIN_DEFAULT_PASSWORD),
                    Config.ADMIN_DEFAULT_NAME,
                    "admin",
                ),
            )
            admin_conn.commit()
        cur.close()
    finally:
        admin_conn.close()


def _init_sqlite() -> None:
    DATABASE_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(Config.SQLITE_PATH)
    try:
        conn.executescript(_SQLITE_SCHEMA)
        # Safe migration for existing SQLite databases created before denominations support
        cols = {r[1] for r in conn.execute("PRAGMA table_info(challans)").fetchall()}
        if "denominations_json" not in cols:
            conn.execute("ALTER TABLE challans ADD COLUMN denominations_json TEXT")
        count = conn.execute("SELECT COUNT(*) FROM accounts").fetchone()[0]
        if count == 0:
            conn.executemany(
                """
                INSERT INTO accounts
                    (account_no, barcode, holder_name, branch_name, ifsc_code, account_type, mobile, balance, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                _SEED_ACCOUNTS,
            )
            now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            date_tag = datetime.now().strftime("%Y%m%d")
            # Insert two realistic sample challans
            arun = conn.execute(
                "SELECT id, branch_name, ifsc_code FROM accounts WHERE account_no = ?",
                ("1234567890",),
            ).fetchone()
            priya = conn.execute(
                "SELECT id, branch_name, ifsc_code FROM accounts WHERE account_no = ?",
                ("2045891234",),
            ).fetchone()
            if arun:
                conn.execute(
                    """
                    INSERT INTO challans (
                        challan_no, account_id, account_no, holder_name,
                        transaction_type, amount, amount_in_words,
                        balance_before, balance_after, branch_name, ifsc_code,
                        status, print_count, receipt_text, created_at, submitted_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f"CHL-{date_tag}-0001", arun[0], "1234567890", "Arun Kumar S",
                        "Deposit", 5000.00, "Five Thousand Rupees Only",
                        40000.00, 45000.00, arun[1], arun[2],
                        "Submitted", 1,
                        f"================================\n          Bank Challan\n================================\nChallan No  : CHL-{date_tag}-0001\nAccount No  : 1234567890\nName        : Arun Kumar S\nTransaction : Deposit\nAmount      : Rs. 5000.00\n--------------------------------\n           Thank you!\n================================",
                        now_str, now_str,
                    ),
                )
            if priya:
                conn.execute(
                    """
                    INSERT INTO challans (
                        challan_no, account_id, account_no, holder_name,
                        transaction_type, amount, amount_in_words,
                        balance_before, balance_after, branch_name, ifsc_code,
                        status, print_count, receipt_text, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        f"CHL-{date_tag}-0002", priya[0], "2045891234", "Priya Dharshini M",
                        "Withdrawal", 2000.00, "Two Thousand Rupees Only",
                        84500.50, 82500.50, priya[1], priya[2],
                        "Printed", 1,
                        f"================================\n          Bank Challan\n================================\nChallan No  : CHL-{date_tag}-0002\nAccount No  : 2045891234\nName        : Priya Dharshini M\nTransaction : Withdrawal\nAmount      : Rs. 2000.00\n--------------------------------\n           Thank you!\n================================",
                        now_str,
                    ),
                )
            conn.execute(
                "INSERT INTO system_logs (event_type, source, message) VALUES (?, ?, ?)",
                ("SYSTEM_BOOT", "kiosk", "Bank Challan Filling Machine initialized with local SQLite database."),
            )
        admin_count = conn.execute("SELECT COUNT(*) FROM admins").fetchone()[0]
        if admin_count == 0:
            conn.execute(
                "INSERT INTO admins (username, password_hash, full_name, role) VALUES (?, ?, ?, ?)",
                (
                    Config.ADMIN_DEFAULT_USER,
                    generate_password_hash(Config.ADMIN_DEFAULT_PASSWORD),
                    Config.ADMIN_DEFAULT_NAME,
                    "admin",
                ),
            )
        conn.commit()
    finally:
        conn.close()


def init_db() -> str:
    """Initialize database according to DB_ENGINE (auto | mysql | sqlite)."""
    global ACTIVE_ENGINE, LAST_ENGINE_NOTE
    mode = Config.DB_ENGINE

    if mode == "mysql":
        _init_mysql()
        ACTIVE_ENGINE = "mysql"
        LAST_ENGINE_NOTE = f"Connected to MySQL ({Config.MYSQL_HOST}:{Config.MYSQL_PORT}/{Config.MYSQL_DATABASE})"
        logger.info(LAST_ENGINE_NOTE)
        return ACTIVE_ENGINE

    if mode == "auto":
        try:
            _init_mysql()
            ACTIVE_ENGINE = "mysql"
            LAST_ENGINE_NOTE = f"Connected to MySQL ({Config.MYSQL_HOST}:{Config.MYSQL_PORT}/{Config.MYSQL_DATABASE})"
            logger.info(LAST_ENGINE_NOTE)
            return ACTIVE_ENGINE
        except Exception as exc:
            logger.warning("MySQL unavailable (%s). Falling back to SQLite.", exc)
            _init_sqlite()
            ACTIVE_ENGINE = "sqlite"
            LAST_ENGINE_NOTE = (
                f"Running on local SQLite ({Config.SQLITE_PATH.name}). "
                f"MySQL schema is ready at database/schema.sql ({exc})"
            )
            return ACTIVE_ENGINE

    # Explicit sqlite mode
    _init_sqlite()
    ACTIVE_ENGINE = "sqlite"
    LAST_ENGINE_NOTE = f"Running on local SQLite ({Config.SQLITE_PATH.name})"
    return ACTIVE_ENGINE


@contextmanager
def get_connection() -> Iterator[tuple[Any, str]]:
    """Yield (connection, engine) with automatic commit/rollback and close."""
    if ACTIVE_ENGINE == "mysql":
        conn = _try_connect_mysql()
        try:
            yield conn, "mysql"
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()
    else:
        conn = sqlite3.connect(Config.SQLITE_PATH, timeout=10)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn, "sqlite"
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def fetch_one(sql: str, params: tuple = ()) -> dict | None:
    with get_connection() as (conn, engine):
        q = _adapt_sql(sql, engine)
        if engine == "mysql":
            cur = conn.cursor(dictionary=True)
            cur.execute(q, params)
            row = cur.fetchone()
            cur.close()
            return dict(row) if row else None
        row = conn.execute(q, params).fetchone()
        return dict(row) if row else None


def fetch_all(sql: str, params: tuple = ()) -> list[dict]:
    with get_connection() as (conn, engine):
        q = _adapt_sql(sql, engine)
        if engine == "mysql":
            cur = conn.cursor(dictionary=True)
            cur.execute(q, params)
            rows = cur.fetchall()
            cur.close()
            return [dict(r) for r in rows]
        rows = conn.execute(q, params).fetchall()
        return [dict(r) for r in rows]


def execute(sql: str, params: tuple = ()) -> int:
    with get_connection() as (conn, engine):
        q = _adapt_sql(sql, engine)
        if engine == "mysql":
            cur = conn.cursor()
            cur.execute(q, params)
            last_id = cur.lastrowid
            cur.close()
            return int(last_id or 0)
        cur = conn.execute(q, params)
        return int(cur.lastrowid or 0)


def get_setting(key: str, default: str = "") -> str:
    try:
        row = fetch_one(
            "SELECT setting_value FROM app_settings WHERE setting_key = ? LIMIT 1",
            (key,),
        )
        if row and row.get("setting_value") is not None:
            return str(row["setting_value"])
    except Exception:
        logger.debug("Setting lookup failed for %s", key, exc_info=True)
    return default


def set_setting(key: str, value: str) -> None:
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    with get_connection() as (conn, engine):
        if engine == "mysql":
            cur = conn.cursor()
            cur.execute(
                """
                INSERT INTO app_settings (setting_key, setting_value, updated_at)
                VALUES (%s, %s, %s)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = VALUES(updated_at)
                """,
                (key, value, now_str),
            )
            cur.close()
        else:
            conn.execute(
                """
                INSERT INTO app_settings (setting_key, setting_value, updated_at)
                VALUES (?, ?, ?)
                ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at
                """,
                (key, value, now_str),
            )


def get_bank_settings() -> dict:
    return {
        "bank_name": get_setting("bank_name", Config.BANK_NAME),
        "bank_tagline": get_setting("bank_tagline", "Automated Challan System"),
        "default_branch": get_setting("default_branch", Config.BANK_BRANCH),
        "default_ifsc": get_setting("default_ifsc", Config.BANK_IFSC),
    }


def log_event(event_type: str, message: str, source: str = "kiosk") -> None:
    try:
        execute(
            "INSERT INTO system_logs (event_type, source, message) VALUES (?, ?, ?)",
            (event_type[:40], source[:40], message[:255]),
        )
    except Exception:
        logger.debug("Failed to record system log", exc_info=True)


def get_db_status() -> dict:
    return {
        "engine": ACTIVE_ENGINE,
        "engine_label": "MySQL 8.0" if ACTIVE_ENGINE == "mysql" else "SQLite (MySQL-ready)",
        "mysql_driver_installed": HAS_MYSQL_DRIVER,
        "mysql_target": f"{Config.MYSQL_HOST}:{Config.MYSQL_PORT}/{Config.MYSQL_DATABASE}",
        "note": LAST_ENGINE_NOTE,
        "schema_file": "database/schema.sql",
        "seed_file": "database/seed.sql",
    }
