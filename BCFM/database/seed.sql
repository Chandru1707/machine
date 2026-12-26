-- =====================================================================
-- Bank Challan Filling Machine - Sample Seed Data (MySQL)
-- Usage: mysql -u root -p < database/seed.sql
-- =====================================================================

USE bank_challan_db;

INSERT INTO accounts (account_no, barcode, holder_name, branch_name, ifsc_code, account_type, mobile, balance, status)
VALUES
    ('1234567890', 'BC1234567890', 'Arun Kumar S',       'Main Branch, Chennai',     'SBIN0001234', 'Savings', '9840123456', 45000.00, 'Active'),
    ('2045891234', 'BC2045891234', 'Priya Dharshini M',  'T. Nagar Branch, Chennai', 'SBIN0002045', 'Savings', '9444234567', 82500.50, 'Active'),
    ('3089124567', 'BC3089124567', 'Karthik Raj R',      'Adyar Branch, Chennai',    'SBIN0003089', 'Current', '9790345678', 150000.00,'Active'),
    ('4123567891', 'BC4123567891', 'Meena Lakshmi V',    'Anna Nagar Branch',        'SBIN0004123', 'Savings', '9940456789', 12750.00, 'Active'),
    ('5234678912', 'BC5234678912', 'Vigneshwaran P',     'Velachery Branch',         'SBIN0005234', 'Salary',  '9884567890', 64300.00, 'Active')
ON DUPLICATE KEY UPDATE holder_name = VALUES(holder_name);

INSERT INTO challans (
    challan_no, account_id, account_no, holder_name,
    transaction_type, amount, amount_in_words,
    balance_before, balance_after, branch_name, ifsc_code,
    status, print_count, receipt_text
)
SELECT
    'CHL-20261226-0001',
    id, account_no, holder_name,
    'Deposit', 5000.00, 'Five Thousand Rupees Only',
    40000.00, 45000.00, branch_name, ifsc_code,
    'Submitted', 1,
    '================================\n          Bank Challan\n================================\nChallan No  : CHL-20261226-0001\nAccount No  : 1234567890\nName        : Arun Kumar S\nTransaction : Deposit\nAmount      : Rs. 5000.00\n--------------------------------\n           Thank you!\n================================'
FROM accounts WHERE account_no = '1234567890'
ON DUPLICATE KEY UPDATE status = VALUES(status);

INSERT INTO challans (
    challan_no, account_id, account_no, holder_name,
    transaction_type, amount, amount_in_words,
    balance_before, balance_after, branch_name, ifsc_code,
    status, print_count, receipt_text
)
SELECT
    'CHL-20261226-0002',
    id, account_no, holder_name,
    'Withdrawal', 2000.00, 'Two Thousand Rupees Only',
    84500.50, 82500.50, branch_name, ifsc_code,
    'Printed', 1,
    '================================\n          Bank Challan\n================================\nChallan No  : CHL-20261226-0002\nAccount No  : 2045891234\nName        : Priya Dharshini M\nTransaction : Withdrawal\nAmount      : Rs. 2000.00\n--------------------------------\n           Thank you!\n================================'
FROM accounts WHERE account_no = '2045891234'
ON DUPLICATE KEY UPDATE status = VALUES(status);

INSERT INTO system_logs (event_type, source, message)
VALUES
    ('SYSTEM_BOOT', 'raspberry_pi', 'Bank Challan Filling Machine initialized with MySQL database.'),
    ('CHALLAN_CREATED', 'kiosk', 'Seed challan CHL-20261226-0001 created for account 1234567890.');
