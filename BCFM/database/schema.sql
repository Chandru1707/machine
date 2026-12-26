-- =====================================================================
-- Bank Challan Filling Machine - MySQL Database Schema
-- Target: MySQL 8.0+ / MariaDB 10.5+
-- Usage:  mysql -u root -p < database/schema.sql
-- =====================================================================

CREATE DATABASE IF NOT EXISTS bank_challan_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE bank_challan_db;

-- ---------------------------------------------------------------------
-- 1. Customer Accounts Table
-- Stores passbook barcode mapping and current account balance.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS accounts (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    account_no      VARCHAR(20)     NOT NULL UNIQUE,
    barcode         VARCHAR(64)     NOT NULL UNIQUE,
    holder_name     VARCHAR(120)    NOT NULL,
    branch_name     VARCHAR(120)    NOT NULL DEFAULT 'Main Branch, Chennai',
    ifsc_code       VARCHAR(20)     NOT NULL DEFAULT 'SBIN0001234',
    account_type    ENUM('Savings', 'Current', 'Salary') NOT NULL DEFAULT 'Savings',
    mobile          VARCHAR(15)     NOT NULL,
    balance         DECIMAL(12, 2)  NOT NULL DEFAULT 0.00,
    status          ENUM('Active', 'Frozen', 'Closed') NOT NULL DEFAULT 'Active',
    created_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_accounts_barcode (barcode),
    INDEX idx_accounts_holder (holder_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 2. Bank Challans Table
-- Records every deposit and withdrawal challan generated & printed.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS challans (
    id                INT AUTO_INCREMENT PRIMARY KEY,
    challan_no        VARCHAR(32)     NOT NULL UNIQUE,
    account_id        INT             NOT NULL,
    account_no        VARCHAR(20)     NOT NULL,
    holder_name       VARCHAR(120)    NOT NULL,
    transaction_type  ENUM('Deposit', 'Withdrawal') NOT NULL,
    amount            DECIMAL(12, 2)  NOT NULL,
    amount_in_words   VARCHAR(255)    NOT NULL,
    balance_before    DECIMAL(12, 2)  NOT NULL,
    balance_after     DECIMAL(12, 2)  NOT NULL,
    branch_name       VARCHAR(120)    NOT NULL,
    ifsc_code         VARCHAR(20)     NOT NULL,
    status            ENUM('Generated', 'Printed', 'Submitted', 'Cancelled') NOT NULL DEFAULT 'Generated',
    print_count       INT             NOT NULL DEFAULT 0,
    denominations_json TEXT           NULL,
    receipt_text      TEXT            NULL,
    created_at        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    submitted_at      TIMESTAMP       NULL DEFAULT NULL,
    CONSTRAINT fk_challans_account
        FOREIGN KEY (account_id) REFERENCES accounts(id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    INDEX idx_challans_account_no (account_no),
    INDEX idx_challans_type (transaction_type),
    INDEX idx_challans_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 3. System / Hardware Event Logs
-- Tracks barcode scans, challan generations, and thermal printer events.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS system_logs (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    event_type  VARCHAR(40)   NOT NULL,
    source      VARCHAR(40)   NOT NULL DEFAULT 'kiosk',
    message     VARCHAR(255)  NOT NULL,
    created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_logs_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 4. Bank Admin / Staff Accounts Table
-- Passwords are stored as salted cryptographic hashes (never plain text).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admins (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    username        VARCHAR(60)     NOT NULL UNIQUE,
    password_hash   VARCHAR(255)    NOT NULL,
    full_name       VARCHAR(120)    NOT NULL DEFAULT 'Bank Admin',
    role            ENUM('admin', 'staff') NOT NULL DEFAULT 'admin',
    created_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 5. Application Settings Table (Bank Name, Tagline, Default Branch)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS app_settings (
    setting_key     VARCHAR(64)     PRIMARY KEY,
    setting_value   VARCHAR(255)    NOT NULL,
    updated_at      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- 6. Daily Summary View (used by Admin & System Status dashboard)
-- ---------------------------------------------------------------------
CREATE OR REPLACE VIEW v_daily_challan_summary AS
SELECT
    DATE(created_at) AS txn_date,
    COUNT(*) AS total_challans,
    SUM(CASE WHEN transaction_type = 'Deposit' THEN 1 ELSE 0 END) AS deposit_count,
    SUM(CASE WHEN transaction_type = 'Withdrawal' THEN 1 ELSE 0 END) AS withdrawal_count,
    COALESCE(SUM(CASE WHEN transaction_type = 'Deposit' THEN amount ELSE 0 END), 0.00) AS total_deposit_amount,
    COALESCE(SUM(CASE WHEN transaction_type = 'Withdrawal' THEN amount ELSE 0 END), 0.00) AS total_withdrawal_amount
FROM challans
WHERE status <> 'Cancelled'
GROUP BY DATE(created_at)
ORDER BY txn_date DESC;
