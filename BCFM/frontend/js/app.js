/* Main 7-step Bank Challan Kiosk State Machine */

const DENOM_VALUES = [500, 200, 100, 50, 20, 10];

const state = {
  step: 1,
  bankName: "State Bank Self-Service",
  limits: { min_amount: 1, max_amount: 200000 },
  account: null,
  transactionType: "Deposit",
  amountStr: "",
  denominations: { 500: 0, 200: 0, 100: 0, 50: 0, 20: 0, 10: 0 },
  challan: null,
  timers: [],
  scanBuffer: "",
  lastKeyTime: 0,
};

function clearTimers() {
  state.timers.forEach((t) => clearTimeout(t));
  state.timers = [];
}

function showToast(message, type = "") {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 3200);
}

function formatINR(num) {
  const val = Number(num || 0);
  return "₹ " + val.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function numberToIndianWords(num) {
  const n = Math.floor(Number(num || 0));
  if (!n) return "Enter an amount using the keypad or quick buttons";
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x) => x < 20 ? ones[x] : `${tens[Math.floor(x / 10)]} ${ones[x % 10]}`.trim();
  const three = (x) => {
    const h = Math.floor(x / 100), r = x % 100;
    return `${h ? ones[h] + " Hundred " : ""}${r ? two(r) : ""}`.trim();
  };
  let rem = n;
  const parts = [];
  const cr = Math.floor(rem / 10000000); rem %= 10000000;
  const lk = Math.floor(rem / 100000); rem %= 100000;
  const th = Math.floor(rem / 1000); rem %= 1000;
  if (cr) parts.push(`${three(cr)} Crore`);
  if (lk) parts.push(`${two(lk)} Lakh`);
  if (th) parts.push(`${two(th)} Thousand`);
  if (rem) parts.push(three(rem));
  return `${parts.join(" ")} Rupee${n === 1 ? "" : "s"} Only`;
}

function setStep(stepNumber) {
  state.step = stepNumber;
  document.querySelectorAll(".kiosk-panel").forEach((p) => p.classList.remove("active"));
  const target = document.getElementById(`step-${stepNumber}`);
  if (target) target.classList.add("active");

  document.querySelectorAll("#kioskStepper .step-item").forEach((item) => {
    const s = Number(item.dataset.step);
    item.classList.toggle("active", s === stepNumber);
    item.classList.toggle("done", s < stepNumber);
  });

  if (window.VoiceAssistant && document.getElementById("view-kiosk").classList.contains("active")) {
    const amt = state.challan ? state.challan.amount : 0;
    window.VoiceAssistant.speakStep(stepNumber, state.transactionType, amt);
  }
}

function switchView(viewName) {
  document.querySelectorAll(".nav-tab").forEach((b) =>
    b.classList.toggle("active", b.dataset.view === viewName)
  );
  document.querySelectorAll(".view").forEach((v) =>
    v.classList.toggle("active", v.id === `view-${viewName}`)
  );
  if (viewName === "accounts" && window.loadAccountsTable) window.loadAccountsTable();
  if (viewName === "records" && window.loadChallansTable) window.loadChallansTable();
  if (viewName === "system" && window.loadSystemStats) window.loadSystemStats();
}

function resetDenominations() {
  DENOM_VALUES.forEach((n) => { state.denominations[n] = 0; });
}

function getDenomTotals() {
  let totalAmount = 0;
  let totalNotes = 0;
  DENOM_VALUES.forEach((n) => {
    const cnt = Number(state.denominations[n] || 0);
    totalNotes += cnt;
    totalAmount += n * cnt;
  });
  return { totalAmount, totalNotes };
}

function renderDenominationRows() {
  const container = document.getElementById("denomRows");
  container.innerHTML = DENOM_VALUES.map((note) => {
    const cnt = Number(state.denominations[note] || 0);
    const sub = note * cnt;
    return `
      <div class="denom-row ${cnt > 0 ? "has-value" : ""}" data-note-row="${note}">
        <span class="denom-note">₹ ${note}</span>
        <span class="denom-op">×</span>
        <div class="denom-stepper">
          <button type="button" class="denom-btn" data-denom-dec="${note}" aria-label="Decrease ${note} notes">−</button>
          <input type="number" min="0" max="9999" inputmode="numeric" class="denom-input" data-denom-input="${note}" value="${cnt || ""}" placeholder="0" aria-label="Number of ${note} rupee notes" />
          <button type="button" class="denom-btn" data-denom-inc="${note}" aria-label="Increase ${note} notes">+</button>
        </div>
        <span class="denom-op">=</span>
        <span class="denom-sub" data-denom-sub="${note}">₹ ${sub.toLocaleString("en-IN")}</span>
      </div>
    `;
  }).join("");

  container.querySelectorAll("[data-denom-dec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const note = Number(btn.dataset.denomDec);
      state.denominations[note] = Math.max(0, Number(state.denominations[note] || 0) - 1);
      updateDenomRowUI(note);
    });
  });

  container.querySelectorAll("[data-denom-inc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const note = Number(btn.dataset.denomInc);
      state.denominations[note] = Math.min(9999, Number(state.denominations[note] || 0) + 1);
      updateDenomRowUI(note);
    });
  });

  container.querySelectorAll("[data-denom-input]").forEach((inp) => {
    const note = Number(inp.dataset.denomInput);
    // Open touch numeric keypad popup when clicking/tapping the count box
    inp.addEventListener("click", (e) => {
      e.preventDefault();
      inp.blur();
      openDenomKeypad(note);
    });
    inp.addEventListener("input", () => {
      const val = parseInt(inp.value, 10);
      state.denominations[note] = Number.isFinite(val) && val > 0 ? Math.min(9999, val) : 0;
      updateDenomRowUI(note, true);
    });
  });

  updateDenomTotalsUI();
}

const denomPad = {
  note: null,
  str: "",
};

function renderDenomKeypad() {
  const cnt = Number(denomPad.str || 0);
  const sub = denomPad.note * cnt;
  document.getElementById("dkCountText").textContent = String(cnt);
  document.getElementById("dkCalcText").textContent =
    `₹ ${denomPad.note} × ${cnt} = ₹ ${sub.toLocaleString("en-IN")}`;
}

function openDenomKeypad(note) {
  denomPad.note = note;
  const current = Number(state.denominations[note] || 0);
  denomPad.str = current > 0 ? String(current) : "";
  document.getElementById("dkNoteBadge").textContent = `₹ ${note} NOTES`;
  document.getElementById("dkTitle").textContent = `Enter Count for ₹ ${note}`;
  renderDenomKeypad();
  document.getElementById("denomKeypadModal").classList.remove("hidden");
}

function closeDenomKeypad() {
  denomPad.note = null;
  document.getElementById("denomKeypadModal").classList.add("hidden");
}

function confirmDenomKeypad() {
  if (denomPad.note === null) return;
  const note = denomPad.note;
  const val = Math.min(9999, Math.max(0, parseInt(denomPad.str || "0", 10) || 0));
  state.denominations[note] = val;
  updateDenomRowUI(note);
  closeDenomKeypad();
}

function updateDenomRowUI(note, skipInput = false) {
  const cnt = Number(state.denominations[note] || 0);
  const sub = note * cnt;
  const row = document.querySelector(`[data-note-row="${note}"]`);
  const subEl = document.querySelector(`[data-denom-sub="${note}"]`);
  const inp = document.querySelector(`[data-denom-input="${note}"]`);
  if (row) row.classList.toggle("has-value", cnt > 0);
  if (subEl) subEl.textContent = `₹ ${sub.toLocaleString("en-IN")}`;
  if (inp && !skipInput) inp.value = cnt > 0 ? String(cnt) : "";
  document.getElementById("denomError").classList.add("hidden");
  updateDenomTotalsUI();
}

function updateDenomTotalsUI() {
  const { totalAmount, totalNotes } = getDenomTotals();
  document.getElementById("denomGrandTotal").textContent = `₹ ${totalAmount.toLocaleString("en-IN")}`;
  document.getElementById("denomTotalNotes").textContent = String(totalNotes);
  document.getElementById("denomWords").textContent = totalAmount > 0
    ? numberToIndianWords(totalAmount)
    : "Enter note counts to calculate total";
}

function resetKiosk() {
  clearTimers();
  state.account = null;
  state.transactionType = "Deposit";
  state.amountStr = "";
  resetDenominations();
  state.challan = null;
  document.getElementById("scanInput").value = "";
  document.getElementById("step1Error").classList.add("hidden");
  document.getElementById("step5Error").classList.add("hidden");
  document.getElementById("denomError").classList.add("hidden");
  document.getElementById("printerFeedback").textContent = "";
  setStep(1);
  loadSamplePassbooks();
}

async function loadHealth() {
  try {
    const data = await API.health();
    state.bankName = data.bank_name || state.bankName;
    const tagline = data.bank_tagline || "Automated Challan System";
    if (data.limits) state.limits = data.limits;
    document.getElementById("headerBankName").textContent =
      `${state.bankName} · ${tagline}`;
    const rBank = document.getElementById("rBankName");
    if (rBank) rBank.textContent = state.bankName;
    const dbText = document.getElementById("dbBadgeText");
    if (dbText) dbText.textContent = `DB: ${data.database.engine_label}`;
  } catch (err) {
    const dbText = document.getElementById("dbBadgeText");
    if (dbText) dbText.textContent = "DB: Offline";
  }
}

async function loadSamplePassbooks() {
  const list = document.getElementById("samplePassbooks");
  const count = document.getElementById("sampleCount");
  try {
    const data = await API.listDemoAccounts();
    const accounts = data.accounts || [];
    count.textContent = `${accounts.length} account${accounts.length === 1 ? "" : "s"}`;
    list.innerHTML = accounts.map((acc) => `
      <button type="button" class="passbook-card" data-code="${acc.barcode}">
        <div>
          <div class="pb-bank">PASSBOOK · ${acc.account_type}</div>
          <div class="pb-name">${acc.holder_name}</div>
          <div class="pb-meta">A/C ${acc.account_no} · ${acc.balance_formatted}</div>
        </div>
        <div class="pb-barcode">
          <div class="pb-bars"></div>
          <div class="pb-code">${acc.barcode}</div>
        </div>
      </button>
    `).join("");

    list.querySelectorAll(".passbook-card").forEach((btn) => {
      btn.addEventListener("click", () => handleScan(btn.dataset.code));
    });
  } catch (err) {
    list.innerHTML = `<div class="inline-error">Could not load accounts from backend.</div>`;
  }
}

async function handleScan(rawCode) {
  const code = String(rawCode || "").trim();
  const errEl = document.getElementById("step1Error");
  errEl.classList.add("hidden");
  if (!code) {
    errEl.textContent = "Please scan a passbook barcode or enter an account number.";
    errEl.classList.remove("hidden");
    return;
  }

  try {
    const data = await API.lookupAccount(code);
    state.account = data.account;
    clearTimers();

    // STEP 2: Barcode Read -> Account Found
    document.getElementById("step2Code").textContent = state.account.barcode;
    setStep(2);

    // Auto-advance to STEP 3: Raspberry Pi Fetching Account Details
    const t1 = setTimeout(() => {
      populateStep3(state.account);
      setStep(3);

      // Auto-advance to STEP 4: Select Transaction
      const t2 = setTimeout(() => {
        populateStep4(state.account);
        setStep(4);
      }, 1250);
      state.timers.push(t2);
    }, 950);
    state.timers.push(t1);
  } catch (err) {
    errEl.textContent = err.message || "Account not found.";
    errEl.classList.remove("hidden");
    showToast(err.message, "error");
    if (window.VoiceAssistant) window.VoiceAssistant.speakError(err.message);
  }
}

function populateStep3(acc) {
  document.getElementById("s3Name").textContent = acc.holder_name;
  document.getElementById("s3AccNo").textContent = acc.account_no;
  document.getElementById("s3Branch").textContent = acc.branch_name;
  document.getElementById("s3Type").textContent = acc.account_type;
}

function populateStep4(acc) {
  document.getElementById("s4Avatar").textContent = (acc.holder_name || "A")[0].toUpperCase();
  document.getElementById("s4Holder").textContent = acc.holder_name;
  document.getElementById("s4AccNo").textContent = acc.account_no;
  document.getElementById("s4Branch").textContent = acc.branch_name;
  document.getElementById("s4Ifsc").textContent = acc.ifsc_code;
  document.getElementById("s4Balance").textContent = acc.balance_formatted;
}

function openStep5(txnType) {
  state.transactionType = txnType;
  state.amountStr = "";
  resetDenominations();
  const pill = document.getElementById("s5TxnPill");
  pill.textContent = txnType;
  pill.className = `txn-pill ${txnType === "Withdrawal" ? "withdrawal" : ""}`;
  document.getElementById("s5Holder").textContent = state.account.holder_name;
  document.getElementById("s5AccNo").textContent = state.account.account_no;
  document.getElementById("s5Balance").textContent = state.account.balance_formatted;
  document.getElementById("step5Error").classList.add("hidden");
  document.getElementById("denomError").classList.add("hidden");

  const isDeposit = txnType === "Deposit";
  document.getElementById("depositDenomWrap").classList.toggle("hidden", !isDeposit);
  document.getElementById("withdrawKeypadWrap").classList.toggle("hidden", isDeposit);

  if (isDeposit) {
    renderDenominationRows();
  } else {
    renderAmount();
  }
  setStep(5);
}

function renderAmount() {
  const num = Number(state.amountStr || 0);
  document.getElementById("amountText").textContent = state.amountStr
    ? num.toLocaleString("en-IN")
    : "0";
  document.getElementById("amountWords").textContent = numberToIndianWords(num);
}

async function generateChallan() {
  const isDeposit = state.transactionType === "Deposit";
  const errEl = document.getElementById(isDeposit ? "denomError" : "step5Error");
  errEl.classList.add("hidden");

  let amount = 0;
  let denomPayload = null;
  if (isDeposit) {
    const { totalAmount } = getDenomTotals();
    amount = totalAmount;
    denomPayload = {};
    DENOM_VALUES.forEach((n) => {
      denomPayload[String(n)] = Number(state.denominations[n] || 0);
    });
  } else {
    amount = Number(state.amountStr || 0);
  }

  if (!amount || amount < state.limits.min_amount) {
    errEl.textContent = isDeposit
      ? "Please enter at least one currency note count."
      : `Please enter an amount of at least ${formatINR(state.limits.min_amount)}.`;
    errEl.classList.remove("hidden");
    if (window.VoiceAssistant) window.VoiceAssistant.speakError(errEl.textContent);
    return;
  }
  if (amount > state.limits.max_amount) {
    errEl.textContent = `Maximum single challan amount is ${formatINR(state.limits.max_amount)}.`;
    errEl.classList.remove("hidden");
    if (window.VoiceAssistant) window.VoiceAssistant.speakError(errEl.textContent);
    return;
  }
  if (!isDeposit && amount > state.account.balance) {
    errEl.textContent = `Insufficient balance. Available: ${state.account.balance_formatted}.`;
    errEl.classList.remove("hidden");
    if (window.VoiceAssistant) window.VoiceAssistant.speakError(errEl.textContent);
    return;
  }

  const okBtn = document.getElementById(isDeposit ? "btnDenomOk" : "btnAmountOk");
  const prevText = okBtn.textContent;
  okBtn.disabled = true;
  okBtn.textContent = "Generating...";
  try {
    const body = {
      account_no: state.account.account_no,
      transaction_type: state.transactionType,
      amount,
    };
    if (denomPayload) body.denominations = denomPayload;
    const res = await API.createChallan(body);
    state.challan = res.challan;
    state.account.balance = res.challan.balance_after;
    state.account.balance_formatted = res.challan.balance_after_formatted;

    // STEP 6: Challan Generated Successfully!
    document.getElementById("s6ChallanNo").textContent = state.challan.challan_no;
    document.getElementById("s6Type").textContent = state.challan.transaction_type;
    document.getElementById("s6Amount").textContent = state.challan.amount_formatted;
    document.getElementById("s6NewBalance").textContent = state.challan.balance_after_formatted;
    setStep(6);
    showToast("Challan Generated Successfully!", "success");

    // Smooth auto-advance to STEP 7 thermal printer view
    clearTimers();
    const t = setTimeout(() => {
      openStep7(state.challan, true);
    }, 1450);
    state.timers.push(t);
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove("hidden");
  } finally {
    okBtn.disabled = false;
    okBtn.textContent = prevText;
  }
}

function populateReceipt(challan) {
  document.getElementById("rBankName").textContent = state.bankName;
  document.getElementById("rChallanNo").textContent = challan.challan_no;
  document.getElementById("rAccNo").textContent = challan.account_no;
  document.getElementById("rName").textContent = challan.holder_name;
  document.getElementById("rBranch").textContent = challan.branch_name;
  document.getElementById("rIfsc").textContent = challan.ifsc_code;
  document.getElementById("rType").textContent = challan.transaction_type;
  document.getElementById("rAmount").textContent = challan.amount_formatted;
  document.getElementById("rWords").textContent = challan.amount_in_words;
  document.getElementById("rDate").textContent = challan.date_display;
  document.getElementById("rTime").textContent = challan.time_display;
  document.getElementById("rNewBalance").textContent = challan.balance_after_formatted;

  // Populate cash denomination breakdown on receipt for Deposits
  const rDenomSection = document.getElementById("rDenomSection");
  const rDenomRows = document.getElementById("rDenomRows");
  const d = challan.denominations;
  if (d && typeof d === "object") {
    let notes = 0;
    const html = DENOM_VALUES.map((note) => {
      const cnt = Number(d[String(note)] || 0);
      if (cnt <= 0) return "";
      notes += cnt;
      const sub = note * cnt;
      return `<div class="receipt-row"><span>₹${note} × ${cnt}</span><span>= ₹ ${sub.toLocaleString("en-IN")}</span></div>`;
    }).join("");
    if (html) {
      rDenomRows.innerHTML = html;
      document.getElementById("rDenomNotes").textContent = String(notes);
      rDenomSection.classList.remove("hidden");
    } else {
      rDenomSection.classList.add("hidden");
    }
  } else {
    rDenomSection.classList.add("hidden");
  }

  const badgeCard = document.getElementById("submitBadgeCard");
  const submitBtn = document.getElementById("btnMarkSubmitted");
  const va = window.VoiceAssistant;
  if (challan.status === "Submitted") {
    badgeCard.classList.add("submitted");
    document.getElementById("submitTitle").textContent = va ? va.t("s7SubmittedTitle") : "Challan Submitted to Bank!";
    document.getElementById("submitDesc").textContent =
      `Reference ${challan.challan_no} has been confirmed as submitted.`;
    submitBtn.disabled = true;
    submitBtn.textContent = va ? va.t("s7SubmittedBtn") : "✓ Submitted";
  } else {
    badgeCard.classList.remove("submitted");
    document.getElementById("submitTitle").textContent = va ? va.t("s7SubmitTitle") : "Submit Challan to Bank";
    document.getElementById("submitDesc").textContent =
      va ? va.t("s7SubmitDesc") : "Print your receipt and hand it to the bank teller counter to complete the transaction.";
    submitBtn.disabled = false;
    submitBtn.textContent = va ? va.t("s7ConfirmSubmit") : "✓ Confirm Submitted to Bank";
  }
}

async function openStep7(challan, autoSendToPrinter = false) {
  clearTimers();
  state.challan = challan;
  populateReceipt(challan);
  setStep(7);
  if (autoSendToPrinter) {
    try {
      const res = await API.printChallan(challan.challan_no);
      state.challan = res.challan;
      document.getElementById("printerFeedback").textContent =
        `${res.printer.message} (Archived: ${res.printer.saved_file})`;
    } catch (err) {
      document.getElementById("printerFeedback").textContent = err.message;
    }
  }
}

// Expose helper for Challan Records "Reprint" button
window.viewAndPrintChallan = async (challanNo) => {
  try {
    const res = await API.getChallan(challanNo);
    switchView("kiosk");
    openStep7(res.challan, false);
  } catch (err) {
    showToast(err.message, "error");
  }
};

function setupEvents() {
  // Navigation tabs
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  // Step 1 form
  document.getElementById("scanForm").addEventListener("submit", (e) => {
    e.preventDefault();
    handleScan(document.getElementById("scanInput").value);
  });

  // Step 2 & 3 manual skip buttons
  document.getElementById("step2SkipBtn").addEventListener("click", () => {
    clearTimers();
    populateStep3(state.account);
    setStep(3);
  });
  document.getElementById("step3SkipBtn").addEventListener("click", () => {
    clearTimers();
    populateStep4(state.account);
    setStep(4);
  });

  // Step 4 transaction type
  document.getElementById("btnDeposit").addEventListener("click", () => openStep5("Deposit"));
  document.getElementById("btnWithdraw").addEventListener("click", () => openStep5("Withdrawal"));
  document.getElementById("step4CancelBtn").addEventListener("click", resetKiosk);

  // Step 5 quick amount chips & keypad
  document.querySelectorAll(".chip[data-amt]").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.amountStr = chip.dataset.amt;
      document.getElementById("step5Error").classList.add("hidden");
      renderAmount();
    });
  });

  document.querySelectorAll(".key[data-key]").forEach((key) => {
    key.addEventListener("click", () => {
      const k = key.dataset.key;
      if (k === "clear") state.amountStr = "";
      else if (k === "back") state.amountStr = state.amountStr.slice(0, -1);
      else if (state.amountStr.length < 7) {
        if (state.amountStr === "" && k === "0") return;
        state.amountStr += k;
      }
      document.getElementById("step5Error").classList.add("hidden");
      renderAmount();
    });
  });

  document.getElementById("btnAmountOk").addEventListener("click", generateChallan);
  document.getElementById("step5BackBtn").addEventListener("click", () => setStep(4));
  document.getElementById("btnResetKiosk5").addEventListener("click", resetKiosk);

  // Step 5 Deposit Denomination controls
  document.getElementById("btnDenomOk").addEventListener("click", generateChallan);
  document.getElementById("btnClearDenoms").addEventListener("click", () => {
    resetDenominations();
    renderDenominationRows();
  });
  document.getElementById("denomBackBtn").addEventListener("click", () => setStep(4));
  document.getElementById("denomCancelBtn").addEventListener("click", resetKiosk);

  // Deposit Denomination Touch Keypad Modal events
  document.getElementById("dkCloseBtn").addEventListener("click", closeDenomKeypad);
  document.getElementById("dkDoneBtn").addEventListener("click", confirmDenomKeypad);
  document.getElementById("denomKeypadModal").addEventListener("click", (e) => {
    if (e.target.id === "denomKeypadModal") closeDenomKeypad();
  });
  document.querySelectorAll("[data-dk-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.dkKey;
      if (k === "clear") denomPad.str = "";
      else if (k === "back") denomPad.str = denomPad.str.slice(0, -1);
      else if (denomPad.str.length < 4) {
        if (denomPad.str === "" && k === "0") return;
        denomPad.str += k;
      }
      renderDenomKeypad();
    });
  });
  document.querySelectorAll("[data-dk-add]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const add = Number(btn.dataset.dkAdd || 0);
      const next = Math.min(9999, (Number(denomPad.str || 0) || 0) + add);
      denomPad.str = next > 0 ? String(next) : "";
      renderDenomKeypad();
    });
  });

  // Step 6 button
  document.getElementById("step6PrintBtn").addEventListener("click", () => {
    if (state.challan) openStep7(state.challan, true);
  });

  // Step 7 actions
  document.getElementById("btnPrintReceipt").addEventListener("click", async () => {
    if (!state.challan) return;
    try {
      const res = await API.printChallan(state.challan.challan_no);
      state.challan = res.challan;
      document.getElementById("printerFeedback").textContent =
        `${res.printer.message} (Archived: ${res.printer.saved_file})`;
    } catch (err) {
      showToast(err.message, "error");
    }
    window.print();
  });

  document.getElementById("btnMarkSubmitted").addEventListener("click", async () => {
    if (!state.challan) return;
    try {
      const res = await API.submitChallan(state.challan.challan_no);
      state.challan = res.challan;
      populateReceipt(state.challan);
      showToast("Challan submitted to bank counter!", "success");
      if (window.VoiceAssistant) window.VoiceAssistant.speakSubmitted();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Language switcher buttons (English / Tamil / Hindi)
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (window.VoiceAssistant) window.VoiceAssistant.setLanguage(btn.dataset.lang);
    });
  });

  // Voice ON/OFF toggle
  document.getElementById("btnVoiceToggle").addEventListener("click", () => {
    if (window.VoiceAssistant) window.VoiceAssistant.toggleEnabled();
  });

  // Manual Listen / Replay Speaker button for current step
  document.getElementById("btnSpeakInstruction").addEventListener("click", () => {
    if (window.VoiceAssistant) {
      const amt = state.challan ? state.challan.amount : 0;
      window.VoiceAssistant.speakStep(state.step, state.transactionType, amt, { force: true });
    }
  });

  document.getElementById("btnNewTransaction").addEventListener("click", resetKiosk);

  // Global keyboard listener for USB HID barcode scanners (Step 1) + numeric typing (Step 5)
  document.addEventListener("keydown", (e) => {
    // Handle keyboard while Deposit Denomination Keypad modal is open
    if (denomPad.note !== null) {
      if (/^[0-9]$/.test(e.key) && denomPad.str.length < 4) {
        if (denomPad.str === "" && e.key === "0") return;
        denomPad.str += e.key;
        renderDenomKeypad();
      } else if (e.key === "Backspace") {
        denomPad.str = denomPad.str.slice(0, -1);
        renderDenomKeypad();
      } else if (e.key === "Enter") {
        e.preventDefault();
        confirmDenomKeypad();
      } else if (e.key === "Escape") {
        closeDenomKeypad();
      }
      return;
    }

    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (!document.getElementById("view-kiosk").classList.contains("active")) return;

    if (state.step === 1) {
      const now = Date.now();
      if (now - state.lastKeyTime > 200) state.scanBuffer = "";
      state.lastKeyTime = now;
      if (e.key === "Enter" && state.scanBuffer.length >= 4) {
        handleScan(state.scanBuffer);
        state.scanBuffer = "";
      } else if (/^[a-zA-Z0-9]$/.test(e.key)) {
        state.scanBuffer += e.key;
      }
    } else if (state.step === 5 && state.transactionType === "Withdrawal") {
      if (/^[0-9]$/.test(e.key) && state.amountStr.length < 7) {
        if (state.amountStr === "" && e.key === "0") return;
        state.amountStr += e.key;
        renderAmount();
      } else if (e.key === "Backspace") {
        state.amountStr = state.amountStr.slice(0, -1);
        renderAmount();
      } else if (e.key === "Enter") {
        generateChallan();
      }
    }
  });
}

function startClock() {
  const tick = () => {
    const now = new Date();
    document.getElementById("liveClock").textContent = now.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  };
  tick();
  setInterval(tick, 1000);
}

document.addEventListener("DOMContentLoaded", () => {
  startClock();
  setupEvents();
  if (window.VoiceAssistant) window.VoiceAssistant.init();
  loadHealth();
  loadSamplePassbooks();
});
