"""Configuration loader for Bank Challan Filling Machine."""

from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
DATABASE_DIR = BASE_DIR / "database"
PRINTED_DIR = BASE_DIR / "backend" / "printed_challans"

# Load `.env` if python-dotenv is installed; otherwise parse simple KEY=VALUE lines.
ENV_PATH = BASE_DIR / ".env"
if ENV_PATH.exists():
    try:
        from dotenv import load_dotenv

        load_dotenv(ENV_PATH)
    except ImportError:
        for raw_line in ENV_PATH.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            os.environ.setdefault(key.strip(), val.strip())


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


class Config:
    APP_HOST = os.getenv("APP_HOST", "0.0.0.0")
    APP_PORT = int(os.getenv("APP_PORT", "5000"))
    FLASK_DEBUG = _as_bool(os.getenv("FLASK_DEBUG"), default=False)
    SECRET_KEY = os.getenv("SECRET_KEY", "bcfm-local-dev-secret-key-change-in-production")

    # Default admin account (password is hashed before storing in database)
    ADMIN_DEFAULT_USER = os.getenv("ADMIN_DEFAULT_USER", "admin").strip()
    ADMIN_DEFAULT_PASSWORD = os.getenv("ADMIN_DEFAULT_PASSWORD", "admin123")
    ADMIN_DEFAULT_NAME = os.getenv("ADMIN_DEFAULT_NAME", "Bank Branch Manager")

    # Database settings
    DB_ENGINE = os.getenv("DB_ENGINE", "auto").strip().lower()
    SQLITE_PATH = DATABASE_DIR / "bank_challan.db"

    MYSQL_HOST = os.getenv("MYSQL_HOST", "127.0.0.1")
    MYSQL_PORT = int(os.getenv("MYSQL_PORT", "3306"))
    MYSQL_USER = os.getenv("MYSQL_USER", "root")
    MYSQL_PASSWORD = os.getenv("MYSQL_PASSWORD", "")
    MYSQL_DATABASE = os.getenv("MYSQL_DATABASE", "bank_challan_db")

    # Branding
    BANK_NAME = os.getenv("BANK_NAME", "State Bank Self-Service")
    BANK_BRANCH = os.getenv("BANK_BRANCH", "Main Branch, Chennai")
    BANK_IFSC = os.getenv("BANK_IFSC", "SBIN0001234")

    # Limits
    MIN_TRANSACTION_AMOUNT = float(os.getenv("MIN_TRANSACTION_AMOUNT", "1"))
    MAX_TRANSACTION_AMOUNT = float(os.getenv("MAX_TRANSACTION_AMOUNT", "200000"))

    # Hardware (Raspberry Pi 4)
    PRINTER_MODE = os.getenv("PRINTER_MODE", "simulated").strip().lower()
    PRINTER_DEVICE = os.getenv("PRINTER_DEVICE", "/dev/usb/lp0")
    PRINTER_WIDTH = int(os.getenv("PRINTER_WIDTH", "32"))
    SCANNER_PORT = os.getenv("SCANNER_PORT", "/dev/ttyACM0")
    SCANNER_BAUDRATE = int(os.getenv("SCANNER_BAUDRATE", "9600"))
