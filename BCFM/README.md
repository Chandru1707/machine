# Bank Challan Filling Machine (BCFM)

Automated smart banking kiosk web application designed for **Raspberry Pi 4** (or any desktop/laptop browser) with **Barcode Scanner**, **Touchscreen Display**, **Thermal Printer**, **Python Flask Backend**, and **MySQL Database**.

## Key Features
- **7-Step Automated Kiosk Flow:** Scan Passbook → Account Found → Fetching Account Details → Select Deposit / Withdrawal → Enter Amount → Challan Generated → Thermal Receipt Print & Submit.
- **Deposit Cash Denomination Calculator:** Real bank slip format (`₹500`, `₹200`, `₹100`, `₹50`, `₹20`, `₹10`) with auto subtotals, total notes, grand total, Indian amount-in-words, and receipt printing.
- **Withdrawal Touch Keypad:** Quick chips (`₹500`–`₹10,000`), numeric keypad, and live balance validation.
- **Multi-Language + Voice Speaker Instructions:** Top navbar supports **English (`EN`)**, **தமிழ் (`தமிழ்`)**, and **हिन्दी (`हिन्दी`)** with **`🔊 Voice ON / OFF`** spoken step-by-step guidance.
- **Separate Customer Screen (`/`) & Bank Admin Portal (`/admin`):**
  - **Customer Mode (`/`):** Only barcode scan, Deposit/Withdrawal, Cash Denomination / Amount, and Generated Challan + Print.
  - **Bank Admin Mode (`/admin`):** Protected by hashed-password login (`admin` / `admin123` default in `.env`) to **Add / Edit / Delete** passbook accounts, view/reprint/export **Challan Records**, and check **System Status**.
- **Accounts, Challan Records & System Status:** Add/edit/search/delete accounts, filter/reprint challans, CSV export, KPI dashboard, and event logs.
- **Dual Database Support:** Full MySQL 8.0 schema (`database/schema.sql`) with automatic SQLite fallback for instant local demo.

---

## Project File Structure

```text
BCFM/
├── frontend/                      # Client-side UI (HTML, CSS, JS)
│   ├── index.html                 # Customer Mode (/) - 7-step Challan Machine ONLY
│   ├── admin.html                 # Bank Admin Portal (/admin) - Login + CRUD Dashboard
│   ├── css/
│   │   ├── style.css              # Touch-friendly banking kiosk styles
│   │   └── print.css              # 58mm / 80mm thermal receipt print styles
│   └── js/
│       ├── api.js                 # REST API fetch wrapper
│       ├── i18n-voice.js          # English / Tamil / Hindi translations & speaker engine
│       ├── app.js                 # 7-step kiosk state machine, denomination & keypad
│       └── admin.js               # Accounts CRUD, challan history & system stats
├── backend/                       # Python Flask API & Hardware Drivers
│   ├── __init__.py
│   ├── app.py                     # Flask server & REST API endpoints
│   ├── config.py                  # .env & runtime configuration
│   ├── db.py                      # MySQL (primary) + SQLite auto-fallback
│   ├── models.py                  # Validation, denominations, INR amount-in-words
│   ├── hardware/
│   │   ├── __init__.py
│   │   ├── barcode_scanner.py     # USB HID / Serial barcode scanner driver
│   │   └── thermal_printer.py     # ESC/POS thermal printer driver + receipt formatter
│   └── printed_challans/          # Saved thermal receipt .txt archive (auto-created)
├── database/                      # Database Schema & Sample Data
│   ├── schema.sql                 # MySQL 8.0 schema (accounts, challans, logs, view)
│   └── seed.sql                   # Sample passbook accounts (incl. 1234567890)
├── .env.example                   # MySQL & Raspberry Pi configuration template
├── .gitignore                     # Git ignore rules
├── requirements.txt               # Python dependencies
├── run.py                         # One-command server launcher
├── start.bat                      # Windows double-click starter
└── README.md                      # Documentation
```

---

## How to Run

### Option 1: Double-Click (Windows)
Double-click **`start.bat`** inside `Desktop\BCFM`.

### Option 2: Terminal / Command Prompt
```powershell
cd C:\Users\admin\Desktop\BCFM
pip install -r requirements.txt
python run.py
```
Then open **http://127.0.0.1:5000** in your browser.

---

## MySQL Database Setup (Optional — for MySQL / XAMPP / Raspberry Pi)

1. Import schema and seed data into MySQL:
   ```bash
   mysql -u root -p < database/schema.sql
   mysql -u root -p < database/seed.sql
   ```
2. Install the MySQL driver:
   ```bash
   pip install mysql-connector-python
   ```
3. Copy `.env.example` to `.env`, set `DB_ENGINE=mysql` with your MySQL credentials, and run `python run.py`.

---

## Raspberry Pi 4 Hardware Setup
- **Power Supply:** Regulated 5V / 3A adapter
- **Barcode Scanner:** USB HID mode works automatically in the browser (or serial `/dev/ttyACM0`)
- **Touchscreen Display:** Launch kiosk browser: `chromium-browser --kiosk http://localhost:5000`
- **Thermal Printer:** Set `PRINTER_MODE=usb` and `PRINTER_DEVICE=/dev/usb/lp0` in `.env`
