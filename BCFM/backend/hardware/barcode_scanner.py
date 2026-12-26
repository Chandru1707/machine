"""Barcode Scanner integration for Raspberry Pi 4.

Supports two real-world modes:
1. USB HID (Keyboard Wedge) scanners - handled directly in the browser UI via
   rapid keystroke + Enter listener (zero driver setup needed).
2. USB Serial scanners (/dev/ttyACM0, /dev/ttyUSB0) - read via `pyserial`.
"""

from __future__ import annotations

import os
import re

from backend.config import Config


def normalize_scan_code(raw_code: str) -> str:
    """Clean whitespace/control characters from barcode scanner output."""
    cleaned = re.sub(r"[\r\n\t\x00-\x1f]", "", str(raw_code or "")).strip().upper()
    return cleaned


def get_scanner_status() -> dict:
    serial_exists = os.path.exists(Config.SCANNER_PORT)
    return {
        "mode": "serial" if serial_exists else "usb_hid_and_simulator",
        "port": Config.SCANNER_PORT,
        "baudrate": Config.SCANNER_BAUDRATE,
        "hardware_detected": serial_exists,
        "status": "Connected (Serial)" if serial_exists else "Ready (USB HID / Simulator)",
    }


def read_serial_scan(timeout_seconds: float = 5.0) -> str | None:
    """Read one barcode line from a serial scanner attached to Raspberry Pi."""
    try:
        import serial  # type: ignore
    except ImportError as exc:
        raise RuntimeError("pyserial is not installed. Run: pip install pyserial") from exc

    with serial.Serial(Config.SCANNER_PORT, Config.SCANNER_BAUDRATE, timeout=timeout_seconds) as ser:
        raw = ser.readline().decode("utf-8", errors="ignore")
        code = normalize_scan_code(raw)
        return code or None
