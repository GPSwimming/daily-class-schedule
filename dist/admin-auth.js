(() => {
  "use strict";

  // This public URL identifies the project, but contains no API key or credential.
  const endpoint = "https://qflrsblacjukooikvfyx.supabase.co/functions/v1/swim-admin-gateway";
  const mobileSessionLimitMs = 60 * 60 * 1000;
  let accessToken = "";
  let expiresAt = 0;
  let role = "";
  let expiryTimer;
  let sessionRevision = 0;
  let onExpired = () => {};
  let recoveryToken = "";
  let recoveryError = "";
  // A single, short-lived same-tab handoff exists only during an app-initiated update.
  // Never persist passwords, refresh tokens or a normal login session.
  const UPDATE_HANDOFF = "swim-class-update-handoff.v1";

  function removeUpdateHandoff() {
    try { window.sessionStorage?.removeItem(UPDATE_HANDOFF); } catch {}
  }

  function armExpiry() {
    clearTimeout(expiryTimer);
    const revision = sessionRevision;
    expiryTimer = setTimeout(() => {
      if (revision !== sessionRevision) return;
      clearSession();
      onExpired();
    }, Math.max(0, expiresAt - Date.now() - 5000));
  }

  function prepareUpdate(version, module) {
    if (!accessToken || expiresAt <= Date.now() + 5000 || !window.sessionStorage) return false;
    try {
      window.sessionStorage.setItem(UPDATE_HANDOFF, JSON.stringify({
        accessToken, role, expiresAt, version, module, deadline: Math.min(Date.now() + 30000, expiresAt - 5000)
      }));
      return true;
    } catch { return false; }
  }

  async function resumeUpdate() {
    let saved;
    try {
      saved = JSON.parse(window.sessionStorage?.getItem(UPDATE_HANDOFF) || "null");
      removeUpdateHandoff(); // Consume immediately, even if validation fails.
    } catch { removeUpdateHandoff(); return null; }
    if (!saved || recoveryToken || recoveryError || new URLSearchParams(window.location?.search || "").get("__app_version") !== saved.version || typeof saved.accessToken !== "string" ||
        !["admin", "parent", "tutor"].includes(saved.role) ||
        !Number.isFinite(saved.deadline) || !Number.isFinite(saved.expiresAt) ||
        saved.deadline <= Date.now() || saved.expiresAt <= Date.now() + 5000) return null;
    const revision = sessionRevision;
    try {
      const result = await request("check", {}, saved.accessToken);
      if (revision !== sessionRevision || result.role !== saved.role || Date.now() >= saved.expiresAt - 5000) return null;
      accessToken = saved.accessToken;
      role = saved.role;
      expiresAt = saved.expiresAt;
      armExpiry();
      return { role, module: saved.module, version: saved.version };
    } catch { return null; }
  }

  if (window.location?.hash || window.location?.search) {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search.slice(1));
    const type = hash.get("type") || query.get("type");
    if ((type === "recovery" || type === "invite") && hash.get("access_token")) {
      recoveryToken = hash.get("access_token");
    } else if (hash.has("error") || query.has("error")) {
      recoveryError = "密碼設定連結無效或已過期，請重新申請並開啟最新的電郵連結。";
    }
    if (recoveryToken || recoveryError) window.history?.replaceState(null, "", window.location.pathname);
  }

  function clearSession() {
    removeUpdateHandoff();
    sessionRevision += 1;
    accessToken = "";
    expiresAt = 0;
    role = "";
    clearTimeout(expiryTimer);
  }

  async function request(action, payload = {}, token = "") {
    const response = await fetch(endpoint, {
      method: "POST",
      mode: "cors",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {})
      },
      body: JSON.stringify({ action, ...payload })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(result.message || "登入服務暫時無法使用，請稍後再試。");
      error.status = response.status;
      throw error;
    }
    return result;
  }

  async function signIn(email, password) {
    clearSession();
    const revision = sessionRevision;
    const result = await request("login", { email, password });
    if (revision !== sessionRevision) throw new Error("登入流程已重設，請重新登入。");
    if (!result.accessToken || !Number.isFinite(result.expiresIn) || result.expiresIn <= 0 || ![undefined, "admin", "tutor", "parent"].includes(result.role)) throw new Error("登入服務回應無效，請稍後再試。");
    accessToken = result.accessToken;
    role = result.role || "admin";
    const issuedForMs = result.expiresIn * 1000;
    const mobile = window.matchMedia?.("(max-width: 767px)").matches;
    expiresAt = Date.now() + (mobile ? Math.min(issuedForMs, mobileSessionLimitMs) : issuedForMs);
    armExpiry();
    return role;
  }

  async function check() {
    const token = accessToken;
    if (!token || Date.now() >= expiresAt - 5000) {
      clearSession();
      return false;
    }
    try {
      const result = await request("check", {}, token);
      if (token !== accessToken) return false;
      if ((result.role || "admin") !== role) { clearSession(); return false; }
      return true;
    } catch (error) {
      if (token !== accessToken) return false;
      if (error.status === 401 || error.status === 403) { clearSession(); return false; }
      if (Date.now() >= expiresAt - 5000) { clearSession(); return false; }
      return true;
    }
  }

  async function signOut() {
    const token = accessToken;
    clearSession();
    if (token) await request("logout", {}, token).catch(() => {});
  }

  async function getCatalog() {
    if (!accessToken) throw new Error("請先登入管理員帳戶。");
    return request("catalog", {}, accessToken);
  }

  async function readData() {
    if (role !== "admin" || !accessToken) throw new Error("請先登入管理員帳戶。");
    return request("data-read", {}, accessToken);
  }

  async function billingList() {
    if (role !== "admin" || !accessToken) throw new Error("請先登入管理員帳戶。");
    return request("billing-list", {}, accessToken);
  }

  async function billingIssue(payload) {
    if (role !== "admin" || !accessToken) throw new Error("請先登入管理員帳戶。");
    return request("billing-issue", payload, accessToken);
  }

  async function billingResetPreview() {
    if (role !== "admin" || !accessToken) throw new Error("請先登入管理員帳戶。");
    return request("billing-reset-preview", {}, accessToken);
  }
  async function billingReset(payload) {
    if (role !== "admin" || !accessToken) throw new Error("請先登入管理員帳戶。");
    return request("billing-reset", payload, accessToken);
  }
  async function readDataStatus() {
    if (role !== "admin" || !accessToken) throw new Error("請先登入管理員帳戶。");
    return request("data-status", {}, accessToken);
  }

  async function patchData(revision, changes) {
    if (role !== "admin" || !accessToken) throw new Error("請先登入管理員帳戶。");
    return request("data-patch", { revision, changes }, accessToken);
  }

  async function saveData(revision, students, suite) {
    if (role !== "admin" || !accessToken) throw new Error("請先登入管理員帳戶。");
    return request("data-save", { revision, students, suite }, accessToken);
  }

  async function getMonthPassAsset(name) {
    if (role !== "admin" || !accessToken) throw new Error("請先登入管理員帳戶。");
    const response = await fetch(endpoint, {
      method: "POST",
      mode: "cors",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + accessToken },
      body: JSON.stringify({ action: "month-pass-asset", name })
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.message || "受保護月票檔案暫時無法讀取。");
    }
    return response.blob();
  }

  async function getTutorPortal() {
    if (role !== "tutor") throw new Error("請先登入導師帳戶。");
    return request("tutor-portal", {}, accessToken);
  }

  async function getParentPortal() {
    if (role !== "parent") throw new Error("請先登入家長帳戶。");
    return request("parent-portal", {}, accessToken);
  }

  async function getParentPreview() {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("parent-preview", {}, accessToken);
  }

  async function provisionParent(familyId) {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("parent-provision", { familyId }, accessToken);
  }

  async function rotateParentPassword(familyId) {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("parent-rotate-password", { familyId }, accessToken);
  }

  async function setStudentPassword(studentId, password) {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("student-credential", { studentId, password }, accessToken);
  }

  async function setTutorPassword(email, password, oldEmail = "") {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("tutor-credential", { email, password, oldEmail }, accessToken);
  }

  async function requestTutorLeave(startDate, endDate, reason) {
    if (role !== "tutor") throw new Error("請先登入導師帳戶。");
    return request("tutor-leave", { startDate, endDate, reason }, accessToken);
  }

  async function markTutorAttendance(lessonId, studentId, status) {
    if (role !== "tutor") throw new Error("請先登入導師帳戶。");
    return request("tutor-attendance", { lessonId, studentId, status }, accessToken);
  }

  async function syncTutors(items) {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("sync-tutors", { items }, accessToken);
  }

  async function getTutorLeaveRequests() {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("tutor-leave-list", {}, accessToken);
  }

  async function updateTutorLeave(id, status) {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("tutor-leave-status", { id, status }, accessToken);
  }

  async function getAttendance() {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("attendance-list", {}, accessToken);
  }

  async function decideAttendance(id, decision, makeupDate, reason) {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("attendance-decision", { id, decision, makeupDate, reason }, accessToken);
  }

  async function markAttendanceApplied(id) {
    if (role !== "admin") throw new Error("請先登入管理員帳戶。");
    return request("attendance-applied", { id }, accessToken);
  }

  async function resetPassword(password) {
    if (!recoveryToken) throw new Error("重設連結已失效，請重新發送電郵。");
    if (password.length < 12) throw new Error("新密碼至少需要 12 個字元。");
    await request("reset-password", { password }, recoveryToken);
    recoveryToken = "";
  }

  async function checkRecovery() {
    if (!recoveryToken) return false;
    try {
      await request("check", {}, recoveryToken);
      return true;
    } catch {
      recoveryToken = "";
      recoveryError = "密碼設定連結無效或已過期，請重新申請並開啟最新的電郵連結。";
      return false;
    }
  }

  async function requestReset(email) {
    return request("request-recovery", { email: email.trim() });
  }

  window.AdminAuth = {
    brandAsset(operation, payload) { return request("brand-asset", { operation, ...payload }, accessToken); },
    signIn,
    check,
    signOut,
    getCatalog,
    readData,
    readDataStatus,
    billingList,
    billingIssue,
    billingResetPreview,
    billingReset,
    patchData,
    prepareUpdate,
    resumeUpdate,
    saveData,
    getMonthPassAsset,
    getTutorPortal,
    getParentPortal,
    getParentPreview,
    provisionParent,
    rotateParentPassword,
    setStudentPassword,
    setTutorPassword,
    requestTutorLeave,
    markTutorAttendance,
    syncTutors,
    getTutorLeaveRequests,
    updateTutorLeave,
    getAttendance,
    decideAttendance,
    markAttendanceApplied,
    getRole() { return role; },
    resetPassword,
    checkRecovery,
    requestReset,
    getRecoveryState() { return { active: Boolean(recoveryToken), error: recoveryError }; },
    setOnExpired(callback) { onExpired = callback; }
  };
})();
