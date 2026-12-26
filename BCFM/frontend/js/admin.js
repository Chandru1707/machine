/* Bank Admin Portal: Login, Add/Edit/Delete Passbooks, Records & System Status */

const DENOM_ORDER = [500, 200, 100, 50, 20, 10];

function showToast(message, type = "") {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 3200);
}

function switchAdminView(viewName) {
  document.querySelectorAll("#adminNavTabs .nav-tab").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === viewName)
  );
  document.querySelectorAll("#adminDashboard .view").forEach((v) =>
    v.classList.toggle("active", v.id === `view-${viewName}`)
  );
  if (viewName === "accounts") loadAccountsTable();
  if (viewName === "records") loadChallansTable();
  if (viewName === "system") loadSystemStats();
}

function setAuthenticatedUI(admin) {
  const isAuth = Boolean(admin);
  document.getElementById("adminLoginSection").classList.toggle("hidden", isAuth);
  document.getElementById("adminDashboard").classList.toggle("hidden", !isAuth);
  document.getElementById("adminNavTabs").classList.toggle("hidden", !isAuth);
  document.getElementById("adminUserPill").classList.toggle("hidden", !isAuth);
  document.getElementById("btnAdminLogout").classList.toggle("hidden", !isAuth);
  if (isAuth) {
    document.getElementById("adminUserName").textContent = admin.full_name || admin.username;
    loadBankSettings();
    loadAccountsTable();
  }
}

async function handleUnauthorized(err) {
  if (err && err.status === 401) {
    showToast("Session expired. Please log in again.", "error");
    setAuthenticatedUI(null);
    return true;
  }
  return false;
}

let currentBankSettings = {
  bank_name: "State Bank Self-Service",
  bank_tagline: "Automated Challan System",
  default_branch: "Main Branch, Chennai",
  default_ifsc: "SBIN0001234",
};

function openAddAccountForm() {
  document.getElementById("accountForm").reset();
  document.getElementById("editAccountId").value = "";
  document.getElementById("accountFormTitle").textContent = "Register New Customer Passbook Account";
  document.getElementById("btnSaveAccount").textContent = "Save Passbook";
  document.getElementById("fStatusWrap").classList.add("hidden");
  document.getElementById("fBranch").value = currentBankSettings.default_branch || "Main Branch, Chennai";
  document.getElementById("fIfsc").value = currentBankSettings.default_ifsc || "SBIN0001234";
  document.getElementById("fBalance").value = "10000";
  document.getElementById("accountFormError").classList.add("hidden");
  document.getElementById("accountFormCard").classList.remove("hidden");
  document.getElementById("fAccNo").focus();
}

function openEditAccountForm(acc) {
  document.getElementById("editAccountId").value = acc.id;
  document.getElementById("accountFormTitle").textContent = `Edit Passbook Account (${acc.account_no})`;
  document.getElementById("btnSaveAccount").textContent = "Update Passbook";
  document.getElementById("fAccNo").value = acc.account_no;
  document.getElementById("fHolder").value = acc.holder_name;
  document.getElementById("fType").value = acc.account_type;
  document.getElementById("fMobile").value = acc.mobile;
  document.getElementById("fBranch").value = acc.branch_name;
  document.getElementById("fIfsc").value = acc.ifsc_code;
  document.getElementById("fBalance").value = acc.balance;
  document.getElementById("fBarcode").value = acc.barcode;
  document.getElementById("fStatus").value = acc.status;
  document.getElementById("fStatusWrap").classList.remove("hidden");
  document.getElementById("accountFormError").classList.add("hidden");
  document.getElementById("accountFormCard").classList.remove("hidden");
  document.getElementById("accountFormCard").scrollIntoView({ behavior: "smooth", block: "start" });
}

let cachedAccounts = [];

async function loadAccountsTable() {
  const q = (document.getElementById("accountSearch").value || "").trim();
  const tbody = document.getElementById("accountsTableBody");
  try {
    const data = await API.listAccounts(q);
    cachedAccounts = data.accounts || [];
    if (!cachedAccounts.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#64748b;">No matching passbook accounts found.</td></tr>`;
      return;
    }
    tbody.innerHTML = cachedAccounts.map((acc) => {
      const stCls = acc.status === "Active" ? "badge-deposit" : acc.status === "Frozen" ? "badge-withdrawal" : "badge-generated";
      return `
        <tr>
          <td><strong>${acc.account_no}</strong></td>
          <td><code>${acc.barcode}</code></td>
          <td>${acc.holder_name}</td>
          <td>${acc.account_type}</td>
          <td>${acc.branch_name}<br/><small style="color:#64748b">${acc.ifsc_code}</small></td>
          <td><strong>${acc.balance_formatted}</strong></td>
          <td><span class="badge ${stCls}">${acc.status}</span></td>
          <td class="action-cell">
            <button class="btn btn-outline btn-sm" data-edit-acc="${acc.id}">Edit</button>
            <button class="btn btn-danger btn-sm" data-del-acc="${acc.id}" data-del-name="${acc.holder_name}">Delete</button>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll("[data-edit-acc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const acc = cachedAccounts.find((a) => String(a.id) === btn.dataset.editAcc);
        if (acc) openEditAccountForm(acc);
      });
    });

    tbody.querySelectorAll("[data-del-acc]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const name = btn.dataset.delName;
        if (!confirm(`Delete passbook account for "${name}"?`)) return;
        try {
          await API.deleteAccount(btn.dataset.delAcc);
          showToast("Passbook account deleted.", "success");
          loadAccountsTable();
        } catch (err) {
          if (!(await handleUnauthorized(err))) showToast(err.message, "error");
        }
      });
    });
  } catch (err) {
    if (!(await handleUnauthorized(err))) {
      tbody.innerHTML = `<tr><td colspan="8" class="inline-error">${err.message}</td></tr>`;
    }
  }
}

async function loadChallansTable() {
  const type = document.getElementById("challanTypeFilter").value;
  const q = (document.getElementById("challanSearch").value || "").trim();
  const tbody = document.getElementById("challansTableBody");
  try {
    const data = await API.listChallans(type, q);
    const rows = data.challans || [];
    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#64748b;">No challans found.</td></tr>`;
      return;
    }
    tbody.innerHTML = rows.map((c) => {
      const typeCls = c.transaction_type === "Deposit" ? "badge-deposit" : "badge-withdrawal";
      const stCls = `badge-${c.status.toLowerCase()}`;
      return `
        <tr>
          <td><strong>${c.challan_no}</strong></td>
          <td>${c.date_display} <small style="color:#64748b">${c.time_display}</small></td>
          <td>${c.account_no}</td>
          <td>${c.holder_name}</td>
          <td><span class="badge ${typeCls}">${c.transaction_type}</span></td>
          <td><strong>${c.amount_formatted}</strong></td>
          <td><span class="badge ${stCls}">${c.status}</span></td>
          <td class="action-cell">
            <button class="btn btn-outline btn-sm" data-view-challan="${c.challan_no}">View / Print</button>
            <button class="btn btn-danger btn-sm" data-del-challan="${c.challan_no}">Delete</button>
          </td>
        </tr>
      `;
    }).join("");

    tbody.querySelectorAll("[data-view-challan]").forEach((btn) => {
      btn.addEventListener("click", () => openReceiptModal(btn.dataset.viewChallan));
    });

    tbody.querySelectorAll("[data-del-challan]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const cno = btn.dataset.delChallan;
        if (!confirm(`Delete challan record "${cno}" from history? (Account balance will not change.)`)) return;
        try {
          await API.deleteChallan(cno);
          showToast(`Challan ${cno} deleted.`, "success");
          loadChallansTable();
        } catch (err) {
          if (!(await handleUnauthorized(err))) showToast(err.message, "error");
        }
      });
    });
  } catch (err) {
    if (!(await handleUnauthorized(err))) {
      tbody.innerHTML = `<tr><td colspan="8" class="inline-error">${err.message}</td></tr>`;
    }
  }
}

async function openReceiptModal(challanNo) {
  try {
    const res = await API.getChallan(challanNo);
    const c = res.challan;
    document.getElementById("mrChallanNo").textContent = c.challan_no;
    document.getElementById("mrAccNo").textContent = c.account_no;
    document.getElementById("mrName").textContent = c.holder_name;
    document.getElementById("mrBranch").textContent = c.branch_name;
    document.getElementById("mrIfsc").textContent = c.ifsc_code;
    document.getElementById("mrType").textContent = c.transaction_type;
    document.getElementById("mrAmount").textContent = c.amount_formatted;
    document.getElementById("mrWords").textContent = c.amount_in_words;
    document.getElementById("mrDate").textContent = c.date_display;
    document.getElementById("mrTime").textContent = c.time_display;
    document.getElementById("mrNewBalance").textContent = c.balance_after_formatted;

    const dSec = document.getElementById("mrDenomSection");
    const dRows = document.getElementById("mrDenomRows");
    if (c.denominations && typeof c.denominations === "object") {
      const html = DENOM_ORDER.map((n) => {
        const cnt = Number(c.denominations[String(n)] || 0);
        if (cnt <= 0) return "";
        return `<div class="receipt-row"><span>₹${n} × ${cnt}</span><span>= ₹ ${(n * cnt).toLocaleString("en-IN")}</span></div>`;
      }).join("");
      dRows.innerHTML = html;
      dSec.classList.toggle("hidden", !html);
    } else {
      dSec.classList.add("hidden");
    }

    document.getElementById("receiptModal").classList.remove("hidden");
  } catch (err) {
    showToast(err.message, "error");
  }
}

async function loadBankSettings() {
  try {
    const res = await API.getSettings();
    currentBankSettings = res.settings;
    document.getElementById("sBankName").value = currentBankSettings.bank_name || "";
    document.getElementById("sBankTagline").value = currentBankSettings.bank_tagline || "";
    document.getElementById("sDefaultBranch").value = currentBankSettings.default_branch || "";
    document.getElementById("sDefaultIfsc").value = currentBankSettings.default_ifsc || "";
    document.getElementById("mrBankName").textContent = currentBankSettings.bank_name || "Bank Self-Service";
    document.getElementById("adminHeaderSub").textContent = `${currentBankSettings.bank_name} · Management Console`;
  } catch (err) {
    await handleUnauthorized(err);
  }
}

async function loadSystemStats() {
  loadBankSettings();
  try {
    const s = await API.stats();
    document.getElementById("kpiAccounts").textContent = s.total_accounts;
    document.getElementById("kpiChallans").textContent = s.total_challans;
    document.getElementById("kpiDeposits").textContent = s.total_deposits_formatted;
    document.getElementById("kpiWithdrawals").textContent = s.total_withdrawals_formatted;

    const db = s.database;
    document.getElementById("dbStatusList").innerHTML = `
      <div class="kv-row"><span>Active Engine</span><strong>${db.engine_label}</strong></div>
      <div class="kv-row"><span>MySQL Target</span><strong>${db.mysql_target}</strong></div>
      <div class="kv-row"><span>MySQL Driver Installed</span><strong>${db.mysql_driver_installed ? "Yes" : "No"}</strong></div>
      <div class="kv-row"><span>Schema File</span><strong>${db.schema_file}</strong></div>
      <div class="kv-row"><span>Note</span><strong style="max-width:60%;font-weight:500;">${db.note}</strong></div>
    `;

    const hw = s.hardware;
    document.getElementById("hwStatusList").innerHTML = `
      <div class="kv-row"><span>Main Controller</span><strong>Raspberry Pi 4 (Flask REST API)</strong></div>
      <div class="kv-row"><span>Barcode Scanner</span><strong>${hw.barcode_scanner.status}</strong></div>
      <div class="kv-row"><span>Scanner Port</span><strong>${hw.barcode_scanner.port}</strong></div>
      <div class="kv-row"><span>Thermal Printer</span><strong>${hw.thermal_printer.status}</strong></div>
      <div class="kv-row"><span>Printer Device</span><strong>${hw.thermal_printer.device}</strong></div>
    `;

    const logsBody = document.getElementById("logsTableBody");
    const logs = s.recent_logs || [];
    logsBody.innerHTML = logs.length
      ? logs.map((l) => `
          <tr>
            <td><small>${l.created_at}</small></td>
            <td><code>${l.event_type}</code></td>
            <td>${l.source}</td>
            <td>${l.message}</td>
            <td>
              <button class="btn btn-danger btn-sm" data-del-log="${l.id}">Delete</button>
            </td>
          </tr>
        `).join("")
      : `<tr><td colspan="5" style="text-align:center;color:#64748b;">No logs yet.</td></tr>`;

    logsBody.querySelectorAll("[data-del-log]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Delete this system log entry?")) return;
        try {
          await API.deleteLog(btn.dataset.delLog);
          showToast("Log entry deleted.", "success");
          loadSystemStats();
        } catch (err) {
          if (!(await handleUnauthorized(err))) showToast(err.message, "error");
        }
      });
    });
  } catch (err) {
    if (!(await handleUnauthorized(err))) {
      showToast("Failed to load system stats: " + err.message, "error");
    }
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  // Check if already logged in
  try {
    const me = await API.adminMe();
    setAuthenticatedUI(me.admin);
  } catch (_) {
    setAuthenticatedUI(null);
  }

  // Show / Hide password eye toggle
  document.getElementById("btnTogglePassword").addEventListener("click", () => {
    const inp = document.getElementById("loginPassword");
    const openIcon = document.getElementById("eyeIconOpen");
    const closedIcon = document.getElementById("eyeIconClosed");
    const btn = document.getElementById("btnTogglePassword");
    const showing = inp.type === "text";
    inp.type = showing ? "password" : "text";
    openIcon.classList.toggle("hidden", !showing);
    closedIcon.classList.toggle("hidden", showing);
    btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
  });

  // Login form submit
  document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("loginError");
    errEl.classList.add("hidden");
    const btn = document.getElementById("btnLoginSubmit");
    btn.disabled = true;
    btn.textContent = "Signing in...";
    try {
      const username = document.getElementById("loginUsername").value.trim();
      const password = document.getElementById("loginPassword").value;
      const res = await API.adminLogin(username, password);
      e.target.reset();
      showToast("Welcome, " + res.admin.full_name, "success");
      setAuthenticatedUI(res.admin);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Sign In";
    }
  });

  // Logout
  document.getElementById("btnAdminLogout").addEventListener("click", async () => {
    await API.adminLogout().catch(() => {});
    setAuthenticatedUI(null);
    showToast("Logged out.", "success");
  });

  // Nav tabs
  document.querySelectorAll("#adminNavTabs .nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchAdminView(btn.dataset.view));
  });

  // Add / Edit Account Form
  document.getElementById("btnToggleAddAccount").addEventListener("click", openAddAccountForm);
  document.getElementById("btnCancelAccountForm").addEventListener("click", () => {
    document.getElementById("accountFormCard").classList.add("hidden");
  });

  document.getElementById("accountForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("accountFormError");
    errEl.classList.add("hidden");
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    const editId = payload.edit_id;
    delete payload.edit_id;

    try {
      if (editId) {
        await API.updateAccount(editId, payload);
        showToast("Passbook account updated!", "success");
      } else {
        await API.createAccount(payload);
        showToast("New passbook account added!", "success");
      }
      e.target.reset();
      document.getElementById("accountFormCard").classList.add("hidden");
      loadAccountsTable();
    } catch (err) {
      if (!(await handleUnauthorized(err))) {
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    }
  });

  // Search / filters / modal
  document.getElementById("accountSearch").addEventListener("input", loadAccountsTable);
  document.getElementById("challanSearch").addEventListener("input", loadChallansTable);
  document.getElementById("challanTypeFilter").addEventListener("change", loadChallansTable);
  document.getElementById("btnRefreshStats").addEventListener("click", loadSystemStats);
  document.getElementById("bankSettingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("settingsError");
    errEl.classList.add("hidden");
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    try {
      const res = await API.updateSettings(payload);
      currentBankSettings = res.settings;
      document.getElementById("mrBankName").textContent = currentBankSettings.bank_name;
      document.getElementById("adminHeaderSub").textContent = `${currentBankSettings.bank_name} · Management Console`;
      showToast("Bank name saved! Customer screen updated.", "success");
    } catch (err) {
      if (!(await handleUnauthorized(err))) {
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    }
  });
  document.getElementById("btnClearLogs").addEventListener("click", async () => {
    if (!confirm("Clear ALL system event logs?")) return;
    try {
      await API.clearLogs();
      showToast("All system logs cleared.", "success");
      loadSystemStats();
    } catch (err) {
      if (!(await handleUnauthorized(err))) showToast(err.message, "error");
    }
  });
  document.getElementById("btnCloseModal").addEventListener("click", () => {
    document.getElementById("receiptModal").classList.add("hidden");
  });
  document.getElementById("receiptModal").addEventListener("click", (e) => {
    if (e.target.id === "receiptModal") e.target.classList.add("hidden");
  });
});
