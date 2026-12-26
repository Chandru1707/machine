/* API helper module for Bank Challan Filling Machine */

const API = {
  async request(url, options = {}) {
    const config = {
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      ...options,
    };
    const res = await fetch(url, config);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },

  adminMe() {
    return this.request("/api/admin/me");
  },

  adminLogin(username, password) {
    return this.request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    });
  },

  adminLogout() {
    return this.request("/api/admin/logout", { method: "POST" });
  },

  listDemoAccounts() {
    return this.request("/api/accounts/demo");
  },

  health() {
    return this.request("/api/health");
  },

  stats() {
    return this.request("/api/stats");
  },

  listAccounts(search = "") {
    const q = search ? `?search=${encodeURIComponent(search)}` : "";
    return this.request(`/api/accounts${q}`);
  },

  lookupAccount(code) {
    return this.request(`/api/accounts/lookup?code=${encodeURIComponent(code)}`);
  },

  createAccount(payload) {
    return this.request("/api/accounts", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateAccount(id, payload) {
    return this.request(`/api/accounts/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  deleteAccount(id) {
    return this.request(`/api/accounts/${id}`, { method: "DELETE" });
  },

  listChallans(type = "", search = "") {
    const params = new URLSearchParams();
    if (type) params.set("type", type);
    if (search) params.set("search", search);
    const q = params.toString() ? `?${params.toString()}` : "";
    return this.request(`/api/challans${q}`);
  },

  getChallan(challanNo) {
    return this.request(`/api/challans/${encodeURIComponent(challanNo)}`);
  },

  deleteChallan(challanNo) {
    return this.request(`/api/challans/${encodeURIComponent(challanNo)}`, {
      method: "DELETE",
    });
  },

  deleteLog(logId) {
    return this.request(`/api/logs/${logId}`, { method: "DELETE" });
  },

  clearLogs() {
    return this.request("/api/logs", { method: "DELETE" });
  },

  getSettings() {
    return this.request("/api/settings");
  },

  updateSettings(payload) {
    return this.request("/api/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  createChallan(payload) {
    return this.request("/api/challans", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  printChallan(challanNo) {
    return this.request(`/api/challans/${encodeURIComponent(challanNo)}/print`, {
      method: "POST",
    });
  },

  submitChallan(challanNo) {
    return this.request(`/api/challans/${encodeURIComponent(challanNo)}/submit`, {
      method: "POST",
    });
  },
};
