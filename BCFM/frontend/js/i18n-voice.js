/* =====================================================================
   Multi-Language (English, Tamil, Hindi) UI & Voice Speaker Assistant
   Uses the Web Speech API (speechSynthesis) with smart voice selection.
   ===================================================================== */

const LANG_CONFIG = {
  en: { label: "English", short: "EN", locale: "en-IN", altPrefix: "en" },
  ta: { label: "தமிழ்", short: "தமிழ்", locale: "ta-IN", altPrefix: "ta" },
  hi: { label: "हिन्दी", short: "हिन्दी", locale: "hi-IN", altPrefix: "hi" },
};

const UI_TEXT = {
  en: {
    brandTitle: "Bank Challan Filling Machine",
    navKiosk: "Challan Machine",
    navAccounts: "Accounts",
    navRecords: "Challan Records",
    navSystem: "System Status",
    voiceOn: "Voice ON",
    voiceOff: "Voice OFF",
    speakBtn: "Listen",
    step1Short: "Scan Passbook",
    step2Short: "Account Found",
    step3Short: "Fetch Details",
    step4Short: "Select Type",
    step5Short: "Enter Amount",
    step6Short: "Generated",
    step7Short: "Print & Submit",
    s1Title: "Place Your Passbook Near the Barcode Scanner",
    s1Desc: "Hold your passbook barcode in front of the scanner slot, type an account number, or tap a sample passbook below to test.",
    s1Ready: "READY TO SCAN",
    s1Listening: "USB Barcode Scanner Listening · Press Enter after scan",
    s1Placeholder: "Enter Barcode (e.g. BC1234567890) or Account No",
    s1ScanBtn: "Scan",
    s1TrayTitle: "Tap a Sample Passbook to Simulate Scan",
    s2Title: "Barcode Scanner Read Successfully",
    s2Desc: "Account information captured from your passbook barcode.",
    s2Found: "Account Found",
    s2Continue: "Continue →",
    s3Title: "Fetching Account Details...",
    s3Desc: "Raspberry Pi 4 controller is retrieving your verified record from the database.",
    s3Pill: "Fetching Account Details...",
    s3Proceed: "Proceed to Transaction →",
    s4Title: "Select Transaction",
    s4Desc: "Choose whether you would like to deposit cash or withdraw cash from this account.",
    s4Deposit: "Deposit",
    s4DepositDesc: "Add cash into account",
    s4Withdraw: "Withdrawal",
    s4WithdrawDesc: "Withdraw cash from account",
    s4Back: "← Scan Another Passbook",
    availBalance: "Available Balance",
    balanceLbl: "Balance",
    s5DepTitle: "Enter Cash Denomination",
    s5DepDesc: "Enter the number of notes for each denomination to auto-calculate the total deposit.",
    s5ClearAll: "Clear All",
    s5NoteCol: "Note (₹)",
    s5CountCol: "Count",
    s5SubCol: "Subtotal (₹)",
    s5TotalLabel: "Total Deposit Amount",
    s5TotalNotes: "Total Notes",
    s5OkDeposit: "OK · Generate Challan",
    s5WTitle: "Enter Amount (₹)",
    s5ChangeType: "← Change Type",
    s5Cancel: "Cancel",
    s6Title: "Challan Generated Successfully!",
    s6Desc: "Saved to database and queued for the thermal printer.",
    s6PrintBtn: "Print Challan →",
    s7Title: "Completed Challan Ready for Submission",
    s7Desc: "Collect the printed thermal challan below and submit it at the bank counter.",
    s7SubmitTitle: "Submit Challan to Bank",
    s7SubmitDesc: "Print your receipt and hand it to the bank teller counter to complete the transaction.",
    s7SubmittedTitle: "Challan Submitted to Bank!",
    s7PrintReceipt: "🖨 Print Challan Receipt",
    s7ConfirmSubmit: "✓ Confirm Submitted to Bank",
    s7SubmittedBtn: "✓ Submitted",
    s7NewTxn: "+ Start New Transaction",
    rBankChallan: "Bank Challan",
    rDenomTitle: "Cash Denomination",
    rThankYou: "Thank you!",
  },
  ta: {
    brandTitle: "வங்கி சலான் நிரப்பும் இயந்திரம்",
    navKiosk: "இயந்திரம்",
    navAccounts: "கணக்குகள்",
    navRecords: "சலான் பதிவுகள்",
    navSystem: "கணினி நிலை",
    voiceOn: "குரல் ON",
    voiceOff: "குரல் OFF",
    speakBtn: "கேட்க",
    step1Short: "பாஸ்புக் ஸ்கேன்",
    step2Short: "கணக்கு கிடைத்தது",
    step3Short: "விவரம் பெறுதல்",
    step4Short: "பரிவர்த்தனை",
    step5Short: "தொகை உள்ளீடு",
    step6Short: "உருவானது",
    step7Short: "அச்சு & சமர்ப்பி",
    s1Title: "உங்கள் பாஸ்புக்கை பார்கோடு ஸ்கேனருக்கு அருகில் வைக்கவும்",
    s1Desc: "உங்கள் பாஸ்புக் பார்கோடை ஸ்கேனரில் காட்டவும், கணக்கு எண்ணை உள்ளிடவும் அல்லது கீழே உள்ள மாதிரி பாஸ்புக்கை தட்டவும்.",
    s1Ready: "ஸ்கேன் செய்ய தயார்",
    s1Listening: "USB பார்கோடு ஸ்கேனர் தயாராக உள்ளது · Enter அழுத்தவும்",
    s1Placeholder: "பார்கோடு (எ.கா. BC1234567890) அல்லது கணக்கு எண்",
    s1ScanBtn: "ஸ்கேன்",
    s1TrayTitle: "ஸ்கேன் செய்ய ஒரு மாதிரி பாஸ்புக்கை தட்டவும்",
    s2Title: "பார்கோடு வெற்றிகரமாக படிக்கப்பட்டது",
    s2Desc: "உங்கள் பாஸ்புக்கிலிருந்து கணக்கு தகவல் பெறப்பட்டது.",
    s2Found: "கணக்கு கிடைத்தது",
    s2Continue: "தொடரவும் →",
    s3Title: "கணக்கு விவரங்கள் பெறப்படுகின்றன...",
    s3Desc: "தரவுத்தளத்திலிருந்து உங்கள் கணக்கு விவரங்கள் சரிபார்க்கப்படுகின்றன.",
    s3Pill: "கணக்கு விவரங்கள் பெறப்படுகின்றன...",
    s3Proceed: "பரிவர்த்தனைக்குச் செல்லவும் →",
    s4Title: "பரிவர்த்தனையைத் தேர்ந்தெடுக்கவும்",
    s4Desc: "பணம் செலுத்தவா (Deposit) அல்லது பணம் எடுக்கவா (Withdrawal) என்பதைத் தேர்ந்தெடுக்கவும்.",
    s4Deposit: "பணம் செலுத்துதல்",
    s4DepositDesc: "கணக்கில் பணம் சேர்க்க",
    s4Withdraw: "பணம் எடுத்தல்",
    s4WithdrawDesc: "கணக்கிலிருந்து பணம் எடுக்க",
    s4Back: "← வேறு பாஸ்புக் ஸ்கேன்",
    availBalance: "கிடைக்கும் இருப்பு",
    balanceLbl: "இருப்பு",
    s5DepTitle: "நோட்டு எண்ணிக்கையை உள்ளிடவும்",
    s5DepDesc: "மொத்த தொகையை தானாகக் கணக்கிட ஒவ்வொரு நோட்டின் எண்ணிக்கையை உள்ளிடவும்.",
    s5ClearAll: "அனைத்தையும் அழி",
    s5NoteCol: "நோட்டு (₹)",
    s5CountCol: "எண்ணிக்கை",
    s5SubCol: "தொகை (₹)",
    s5TotalLabel: "மொத்த செலுத்தும் தொகை",
    s5TotalNotes: "மொத்த நோட்டுகள்",
    s5OkDeposit: "சரி · சலான் உருவாக்கு",
    s5WTitle: "தொகையை உள்ளிடவும் (₹)",
    s5ChangeType: "← வகையை மாற்று",
    s5Cancel: "ரத்து செய்",
    s6Title: "சலான் வெற்றிகரமாக உருவாக்கப்பட்டது!",
    s6Desc: "தரவுத்தளத்தில் சேமிக்கப்பட்டு அச்சிட தயாராக உள்ளது.",
    s6PrintBtn: "சலான் அச்சிடு →",
    s7Title: "முடிக்கப்பட்ட சலான் சமர்ப்பிக்கத் தயார்",
    s7Desc: "கீழே அச்சிடப்பட்ட சலானை எடுத்து வங்கி கவுண்டரில் சமர்ப்பிக்கவும்.",
    s7SubmitTitle: "சலானை வங்கியில் சமர்ப்பிக்கவும்",
    s7SubmitDesc: "ரசீதை அச்சிட்டு வங்கி கவுண்டரில் வழங்கி பரிவர்த்தனையை முடிக்கவும்.",
    s7SubmittedTitle: "சலான் வங்கியில் சமர்ப்பிக்கப்பட்டது!",
    s7PrintReceipt: "🖨 சலான் அச்சிடு",
    s7ConfirmSubmit: "✓ சமர்ப்பித்ததை உறுதிப்படுத்து",
    s7SubmittedBtn: "✓ சமர்ப்பிக்கப்பட்டது",
    s7NewTxn: "+ புதிய பரிவர்த்தனை",
    rBankChallan: "வங்கி சலான்",
    rDenomTitle: "பண விவரம்",
    rThankYou: "நன்றி!",
  },
  hi: {
    brandTitle: "बैंक चालान भरने की मशीन",
    navKiosk: "चालान मशीन",
    navAccounts: "खाते",
    navRecords: "चालान रिकॉर्ड",
    navSystem: "सिस्टम स्थिति",
    voiceOn: "आवाज़ ON",
    voiceOff: "आवाज़ OFF",
    speakBtn: "सुनें",
    step1Short: "पासबुक स्कैन",
    step2Short: "खाता मिला",
    step3Short: "विवरण प्राप्त",
    step4Short: "लेनदेन चुनें",
    step5Short: "राशि दर्ज करें",
    step6Short: "चालान बना",
    step7Short: "प्रिंट व जमा",
    s1Title: "अपनी पासबुक बारकोड स्कैनर के पास रखें",
    s1Desc: "पासबुक का बारकोड स्कैनर के सामने रखें, खाता संख्या लिखें या नीचे नमूना पासबुक पर टैप करें।",
    s1Ready: "स्कैन करने के लिए तैयार",
    s1Listening: "USB बारकोड स्कैनर तैयार है · स्कैन के बाद Enter दबाएँ",
    s1Placeholder: "बारकोड (जैसे BC1234567890) या खाता संख्या",
    s1ScanBtn: "स्कैन",
    s1TrayTitle: "स्कैन के लिए किसी नमूना पासबुक पर टैप करें",
    s2Title: "बारकोड सफलतापूर्वक पढ़ा गया",
    s2Desc: "आपकी पासबुक से खाता जानकारी प्राप्त हो गई है।",
    s2Found: "खाता मिल गया",
    s2Continue: "आगे बढ़ें →",
    s3Title: "खाता विवरण प्राप्त किया जा रहा है...",
    s3Desc: "रास्पबेरी पाई कंट्रोलर डेटाबेस से आपका सत्यापित रिकॉर्ड ला रहा है।",
    s3Pill: "खाता विवरण प्राप्त हो रहा है...",
    s3Proceed: "लेनदेन पर जाएँ →",
    s4Title: "लेनदेन चुनें",
    s4Desc: "चुनें कि आप नकद जमा करना चाहते हैं या निकालना चाहते हैं।",
    s4Deposit: "जमा (Deposit)",
    s4DepositDesc: "खाते में नकद जमा करें",
    s4Withdraw: "निकासी (Withdrawal)",
    s4WithdrawDesc: "खाते से नकद निकालें",
    s4Back: "← दूसरी पासबुक स्कैन करें",
    availBalance: "उपलब्ध शेष राशि",
    balanceLbl: "शेष",
    s5DepTitle: "नोटों की संख्या दर्ज करें",
    s5DepDesc: "कुल जमा राशि स्वतः गणना करने के लिए प्रत्येक नोट की संख्या दर्ज करें।",
    s5ClearAll: "सब साफ करें",
    s5NoteCol: "नोट (₹)",
    s5CountCol: "संख्या",
    s5SubCol: "योग (₹)",
    s5TotalLabel: "कुल जमा राशि",
    s5TotalNotes: "कुल नोट",
    s5OkDeposit: "OK · चालान बनाएँ",
    s5WTitle: "राशि दर्ज करें (₹)",
    s5ChangeType: "← प्रकार बदलें",
    s5Cancel: "रद्द करें",
    s6Title: "चालान सफलतापूर्वक बन गया!",
    s6Desc: "डेटाबेस में सुरक्षित और थर्मल प्रिंटर के लिए तैयार।",
    s6PrintBtn: "चालान प्रिंट करें →",
    s7Title: "पूर्ण चालान जमा करने के लिए तैयार",
    s7Desc: "नीचे प्रिंट किया गया थर्मल चालान लें और बैंक काउंटर पर जमा करें।",
    s7SubmitTitle: "चालान बैंक में जमा करें",
    s7SubmitDesc: "अपनी रसीद प्रिंट करें और लेनदेन पूरा करने के लिए बैंक काउंटर पर दें।",
    s7SubmittedTitle: "चालान बैंक में जमा हो गया!",
    s7PrintReceipt: "🖨 चालान प्रिंट करें",
    s7ConfirmSubmit: "✓ जमा पुष्टि करें",
    s7SubmittedBtn: "✓ जमा हो गया",
    s7NewTxn: "+ नया लेनदेन शुरू करें",
    rBankChallan: "बैंक चालान",
    rDenomTitle: "नकद विवरण",
    rThankYou: "धन्यवाद!",
  },
};

const VOICE_TEXT = {
  en: {
    step1: "Welcome to the Bank Challan Filling Machine. Please place your passbook near the barcode scanner.",
    step2: "Account found. Barcode read successfully.",
    step3: "Fetching your account details. Please wait.",
    step4: "Please select Deposit or Withdrawal on the touchscreen.",
    step5Deposit: "Enter the number of notes for each denomination. For example, five hundred, two hundred, or one hundred rupee notes. Then press OK to generate your challan.",
    step5Withdrawal: "Please enter the withdrawal amount using the touchscreen keypad, then press OK.",
    step6: (amount) => `Challan generated successfully for rupees ${amount}.`,
    step7: "Your completed challan is printed. Please collect it and submit it to the bank counter. Thank you.",
    submitted: "Your challan has been submitted to the bank. Thank you for banking with us.",
    errorPrefix: "Attention: ",
  },
  ta: {
    step1: "வங்கி சலான் நிரப்பும் இயந்திரத்திற்கு வரவேற்கிறோம். தயவுசெய்து உங்கள் பாஸ்புக்கை பார்கோடு ஸ்கேனருக்கு அருகில் வைக்கவும்.",
    step2: "கணக்கு கிடைத்தது. பார்கோடு வெற்றிகரமாக படிக்கப்பட்டது.",
    step3: "உங்கள் கணக்கு விவரங்கள் பெறப்படுகின்றன. தயவுசெய்து காத்திருக்கவும்.",
    step4: "தொடுதிரையில் பணம் செலுத்துதல் அல்லது பணம் எடுத்தல் என்பதைத் தேர்ந்தெடுக்கவும்.",
    step5Deposit: "ஒவ்வொரு நோட்டின் எண்ணிக்கையையும் உள்ளிடவும். உதாரணமாக ஐநூறு, இருநூறு, நூறு ரூபாய் நோட்டுகள். பின்னர் சலான் உருவாக்க சரி என்பதை அழுத்தவும்.",
    step5Withdrawal: "விசைப்பலகையைப் பயன்படுத்தி எடுக்கும் தொகையை உள்ளிட்டு, சரி என்பதை அழுத்தவும்.",
    step6: (amount) => `${amount} ரூபாய்க்கு சலான் வெற்றிகரமாக உருவாக்கப்பட்டது.`,
    step7: "உங்கள் சலான் அச்சிடப்பட்டுள்ளது. இதை எடுத்து வங்கி கவுண்டரில் சமர்ப்பிக்கவும். நன்றி.",
    submitted: "உங்கள் சலான் வங்கியில் சமர்ப்பிக்கப்பட்டது. நன்றி.",
    errorPrefix: "கவனம்: ",
  },
  hi: {
    step1: "बैंक चालान भरने की मशीन में आपका स्वागत है। कृपया अपनी पासबुक बारकोड स्कैनर के पास रखें।",
    step2: "खाता मिल गया। बारकोड सफलतापूर्वक पढ़ा गया।",
    step3: "आपके खाते का विवरण प्राप्त किया जा रहा है। कृपया प्रतीक्षा करें।",
    step4: "कृपया टचस्क्रीन पर जमा या निकासी चुनें।",
    step5Deposit: "कृपया प्रत्येक नोट की संख्या दर्ज करें। जैसे पांच सौ, दो सौ, और सौ रुपये के नोट। फिर चालान बनाने के लिए ओके दबाएं।",
    step5Withdrawal: "कृपया कीपैड से निकासी राशि दर्ज करें और ओके दबाएं।",
    step6: (amount) => `${amount} रुपये का चालान सफलतापूर्वक बन गया है।`,
    step7: "आपका चालान प्रिंट हो गया है। कृपया इसे लेकर बैंक काउंटर पर जमा करें। धन्यवाद।",
    submitted: "आपका चालान बैंक में जमा कर दिया गया है। धन्यवाद।",
    errorPrefix: "ध्यान दें: ",
  },
};

const VoiceAssistant = {
  lang: localStorage.getItem("kiosk_lang") || "en",
  enabled: localStorage.getItem("kiosk_voice_enabled") !== "false",
  voices: [],
  supported: "speechSynthesis" in window,
  currentUtterance: null,
  lastSpokenStepKey: null,

  init() {
    if (!LANG_CONFIG[this.lang]) this.lang = "en";
    if (this.supported) {
      const load = () => { this.voices = window.speechSynthesis.getVoices() || []; };
      load();
      window.speechSynthesis.onvoiceschanged = load;
    }
    this.syncControls();
    this.applyLanguage(this.lang);
  },

  t(key) {
    return (UI_TEXT[this.lang] && UI_TEXT[this.lang][key]) || UI_TEXT.en[key] || key;
  },

  pickVoice(langCode) {
    const cfg = LANG_CONFIG[langCode] || LANG_CONFIG.en;
    if (!this.voices.length && this.supported) {
      this.voices = window.speechSynthesis.getVoices() || [];
    }
    return (
      this.voices.find((v) => v.lang.toLowerCase() === cfg.locale.toLowerCase()) ||
      this.voices.find((v) => v.lang.toLowerCase().startsWith(cfg.altPrefix)) ||
      null
    );
  },

  stop() {
    if (this.supported) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    this.setSpeakingUI(false);
  },

  setSpeakingUI(isSpeaking) {
    document.querySelectorAll(".speak-btn, #btnVoiceToggle").forEach((el) => {
      el.classList.toggle("is-speaking", isSpeaking);
    });
  },

  speak(text, { force = false } = {}) {
    if (!this.supported || (!this.enabled && !force) || !text) return;
    const cfg = LANG_CONFIG[this.lang] || LANG_CONFIG.en;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = cfg.locale;
      utter.rate = this.lang === "en" ? 0.96 : 0.92;
      utter.pitch = 1.0;

      const matched = this.pickVoice(this.lang);
      if (matched) {
        utter.voice = matched;
      } else if (force && this.lang !== "en") {
        // Inform user gently if the device lacks a Tamil/Hindi TTS voice pack
        if (typeof showToast === "function") {
          showToast(
            `${cfg.label} voice pack not installed on this device — browser will use default audio.`,
            ""
          );
        }
      }

      utter.onstart = () => this.setSpeakingUI(true);
      utter.onend = () => this.setSpeakingUI(false);
      utter.onerror = () => this.setSpeakingUI(false);
      this.currentUtterance = utter;
      window.speechSynthesis.speak(utter);
    } catch (_) {
      this.setSpeakingUI(false);
    }
  },

  getStepInstruction(step, txnType = "Deposit", amount = 0) {
    const v = VOICE_TEXT[this.lang] || VOICE_TEXT.en;
    if (step === 1) return v.step1;
    if (step === 2) return v.step2;
    if (step === 3) return v.step3;
    if (step === 4) return v.step4;
    if (step === 5) return txnType === "Deposit" ? v.step5Deposit : v.step5Withdrawal;
    if (step === 6) return v.step6(Math.round(Number(amount || 0)));
    if (step === 7) return v.step7;
    return "";
  },

  speakStep(step, txnType = "Deposit", amount = 0, { force = false } = {}) {
    const key = `${this.lang}:${step}:${txnType}:${amount}`;
    if (!force && this.lastSpokenStepKey === key) return;
    this.lastSpokenStepKey = key;
    const text = this.getStepInstruction(step, txnType, amount);
    this.speak(text, { force });
  },

  speakError(msg) {
    const v = VOICE_TEXT[this.lang] || VOICE_TEXT.en;
    this.speak(`${v.errorPrefix}${msg}`);
  },

  speakSubmitted() {
    const v = VOICE_TEXT[this.lang] || VOICE_TEXT.en;
    this.speak(v.submitted);
  },

  setLanguage(lang, { speakCurrent = true } = {}) {
    if (!LANG_CONFIG[lang]) return;
    this.lang = lang;
    localStorage.setItem("kiosk_lang", lang);
    this.lastSpokenStepKey = null;
    this.applyLanguage(lang);
    this.syncControls();

    if (speakCurrent && typeof state !== "undefined") {
      const amt = state.challan ? state.challan.amount : 0;
      this.speakStep(state.step, state.transactionType, amt, { force: this.enabled });
    }
  },

  toggleEnabled() {
    this.enabled = !this.enabled;
    localStorage.setItem("kiosk_voice_enabled", String(this.enabled));
    this.syncControls();
    if (!this.enabled) {
      this.stop();
    } else if (typeof state !== "undefined") {
      const amt = state.challan ? state.challan.amount : 0;
      this.speakStep(state.step, state.transactionType, amt, { force: true });
    }
  },

  syncControls() {
    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lang === this.lang);
    });
    const toggle = document.getElementById("btnVoiceToggle");
    if (toggle) {
      toggle.classList.toggle("muted", !this.enabled);
      const icon = toggle.querySelector(".voice-icon");
      const label = toggle.querySelector(".voice-label");
      if (icon) icon.textContent = this.enabled ? "🔊" : "🔇";
      if (label) label.textContent = this.enabled ? this.t("voiceOn") : this.t("voiceOff");
    }
  },

  applyLanguage(lang) {
    const dict = UI_TEXT[lang] || UI_TEXT.en;
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.dataset.i18n;
      if (dict[key]) el.textContent = dict[key];
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.dataset.i18nPlaceholder;
      if (dict[key]) el.setAttribute("placeholder", dict[key]);
    });
    // Refresh dynamic submit button label if on step 7
    if (typeof state !== "undefined" && state.challan && typeof populateReceipt === "function") {
      populateReceipt(state.challan);
    }
  },
};

window.VoiceAssistant = VoiceAssistant;
