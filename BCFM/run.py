"""One-command launcher for the Bank Challan Filling Machine web application."""

from backend.app import app
from backend.config import Config
from backend.db import get_db_status


def main() -> None:
    db_info = get_db_status()
    print("=" * 64)
    print("  Bank Challan Filling Machine - Smart Kiosk Server")
    print("=" * 64)
    print(f"  Database : {db_info['engine_label']}")
    print(f"  Note     : {db_info['note']}")
    print(f"  URL      : http://127.0.0.1:{Config.APP_PORT}")
    print("=" * 64)
    app.run(
        host=Config.APP_HOST,
        port=Config.APP_PORT,
        debug=Config.FLASK_DEBUG,
        use_reloader=False,
    )


if __name__ == "__main__":
    main()
