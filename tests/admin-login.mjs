import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const edgeSource = await readFile(new URL("../supabase/functions/swim-admin-gateway/index.ts", import.meta.url), "utf8");
const browserSource = await readFile(new URL("../dist/admin-auth.js", import.meta.url), "utf8");
let handler;
let logoutCalls = 0;
let recoveryCalls = 0;
let recoveryUrl = "";
let recoveryLimited = false;
const parentLinks = [{ user_id: "parent-id", family_id: "family-1", login_email: "K260001@gpswimming.com", active: true }];
let createdParentPassword = "";
let cloudData = { revision: 1, updated_at: "2026-12-15T00:00:00Z", students: [
  { id: "family-1", name: "小明", studentNumber: "K260001", parentFamilyId: "family-1" },
  { id: "family-2", name: "另一家庭", studentNumber: "K260002", parentFamilyId: "family-2" }
], suite: { futureSetting: { enabled: true }, catalog: { courses: [{ name: "課程甲", ageGroup: "6 - 11", classSize: "1:1", duration: 60, fee: 100 }], locations: [] },
  lessonBookings: [{ id: "lesson-1", date: "2026-12-15", start: "10:00", end: "11:00", studentIds: ["family-1", "family-2"], courseName: "進階游泳課程" }] } };
const fetchMock = async (url, options = {}) => {
  if (url.includes("/auth/v1/recover?")) {
    recoveryCalls += 1;
    recoveryUrl = url;
    assert.match(JSON.parse(options.body).email, /@/);
    return recoveryLimited ? Response.json({ message: "rate limit" }, { status: 429 }) : Response.json({});
  }
  if (url.includes("grant_type=password")) {
    const { email, password } = JSON.parse(options.body);
    if (password !== "test-password") return new Response("{}", { status: 400 });
    return Response.json({ access_token: email === "admin@example.com" ? "admin-token" : email === "coach@example.com" ? "coach-token" : email === "parent@example.com" ? "parent-token" : "other-token", expires_in: 3600 });
  }
  if (url.endsWith("/auth/v1/user")) {
    if (options.method === "PUT") return Response.json({ id: "admin-id" });
    return Response.json({ id: options.headers.Authorization === "Bearer admin-token" ? "admin-id" : options.headers.Authorization === "Bearer coach-token" ? "coach-id" : options.headers.Authorization === "Bearer parent-token" ? "parent-id" : "other-id" });
  }
  if (url.includes("swim_app_admin?")) {
    return Response.json(options.headers.Authorization === "Bearer admin-token" ? [{ user_id: "admin-id" }] : []);
  }
  if (url.includes("swim_tutor_portal?")) {
    return Response.json(options.headers.Authorization === "Bearer coach-token" ? [{ email: "coach@example.com", user_id: "coach-id", snapshot: { profiles: [{ name: "Alex 感統" }, { name: "Alex 進階" }], summary: { classes: 2, hours: 1 }, assignments: [{ id: "lesson-1", date: "2026-11-12", students: [{ id: "student-1", name: "小明" }] }] } }] : []);
  }
  if (url.includes("swim_parent_portal?")) {
    return Response.json(options.headers.Authorization === "Bearer service-only-test-key" ? parentLinks :
      options.headers.Authorization === "Bearer parent-token" ? parentLinks.filter((row) => row.user_id === "parent-id") : []);
  }
  if (url.endsWith("/rest/v1/swim_parent_portal") && options.method === "POST") {
    parentLinks.push(JSON.parse(options.body));
    return Response.json({});
  }
  if (url.endsWith("/auth/v1/admin/users") && options.method === "POST") {
    const body = JSON.parse(options.body);
    createdParentPassword = body.password;
    assert.equal(body.email_confirm, true, "synthetic login does not require email delivery");
    return Response.json({ id: "parent-2-id" });
  }
  if (url.endsWith("/auth/v1/admin/users/parent-2-id") && options.method === "PUT") {
    createdParentPassword = JSON.parse(options.body).password;
    return Response.json({ id: "parent-2-id" });
  }
  if (url.includes("swim_tutor_leave?")) return Response.json([]);
  if (url.endsWith("/rest/v1/swim_tutor_leave")) return Response.json({});
  if (url.includes("swim_tutor_attendance?")) return Response.json([]);
  if (url.endsWith("/rest/v1/swim_tutor_attendance")) return Response.json([{ id: "att-1", status: JSON.parse(options.body).status }]);
  if (url.endsWith("/rest/v1/rpc/swim_sync_tutor_portals")) return Response.json(1);
  if (url.includes("swim_app_data?")) {
    if (options.method === "PATCH") {
      if (!url.includes("revision=eq." + cloudData.revision)) return Response.json([]);
      cloudData = { ...cloudData, ...JSON.parse(options.body) };
      return Response.json([{ revision: cloudData.revision, updated_at: cloudData.updated_at }]);
    }
    return Response.json([cloudData]);
  }
  if (url.endsWith("/auth/v1/logout")) { logoutCalls += 1; return Response.json({}); }
  throw new Error("Unexpected URL: " + url);
};
vm.runInNewContext(edgeSource, {
  Deno: { env: { get: (name) => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "server-only-test-key", SUPABASE_SERVICE_ROLE_KEY: "service-only-test-key" })[name] }, serve: (callback) => { handler = callback; } },
  fetch: fetchMock, Response, console, crypto: webcrypto, btoa
});
const send = (body, token) => handler(new Request("https://example.supabase.co/functions/v1/swim-admin-gateway", {
  method: "POST",
  headers: { Origin: "https://gpswimming.github.io", "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body)
}));

const wrongPassword = await send({ action: "login", email: "admin@example.com", password: "wrong" });
assert.equal(wrongPassword.status, 401, "wrong password is denied");
assert.equal((await send({ action: "request-recovery", email: "invalid" })).status, 400, "invalid recovery email is rejected");
assert.equal((await send({ action: "request-recovery", email: "other@example.com" })).status, 200, "other addresses receive a non-enumerating response");
assert.equal(recoveryCalls, 1, "coach addresses can request a recovery email without revealing account membership");
assert.equal((await send({ action: "request-recovery", email: "admin@gpswimming.com" })).status, 200, "admin can request a password reset");
assert.equal(recoveryCalls, 2);
assert.equal(new URL(recoveryUrl).searchParams.get("redirect_to"), "https://gpswimming.github.io/daily-class-schedule/", "email link returns to the deployed login page");
recoveryLimited = true;
assert.equal((await send({ action: "request-recovery", email: "admin@gpswimming.com" })).status, 429, "mail quota error is explained");
recoveryLimited = false;
const outsider = await send({ action: "login", email: "other@example.com", password: "test-password" });
assert.equal(outsider.status, 403, "valid Auth account without admin allowlist is denied");
assert.equal((await outsider.json()).accessToken, undefined, "outsider never receives an access token");
const admin = await send({ action: "login", email: "admin@example.com", password: "test-password" });
assert.equal(admin.status, 200, "allowlisted administrator can log in");
assert.equal(admin.headers.get("Access-Control-Allow-Origin"), "https://gpswimming.github.io", "deployed site is allowed by CORS");
assert.equal((await admin.json()).accessToken, "admin-token");
const coach = await send({ action: "login", email: "coach@example.com", password: "test-password" });
assert.equal(coach.status, 200, "linked coach can log in");
assert.equal((await coach.json()).role, "tutor");
const parentLogin = await send({ action: "login", email: "parent@example.com", password: "test-password" });
assert.equal((await parentLogin.json()).role, "parent", "linked family account can log in");
assert.equal((await send({ action: "data-read" }, "parent-token")).status, 403, "parent cannot read the complete cloud dataset");
const parentPortal = await send({ action: "parent-portal" }, "parent-token");
assert.equal(parentPortal.status, 200);
const parentView = await parentPortal.json();
assert.deepEqual(parentView.students.map((student) => student.id), ["family-1"], "parent sees only own students");
assert.deepEqual(parentView.bookings[0].studentIds, ["family-1"], "parent booking excludes other family IDs");
assert.equal((await send({ action: "parent-portal" }, "coach-token")).status, 403, "coach cannot read parent portal");
assert.equal((await send({ action: "catalog" }, "coach-token")).status, 403, "coach cannot read admin catalog");
const portal = await send({ action: "tutor-portal" }, "coach-token");
assert.equal(portal.status, 200, "coach can read only own portal");
assert.equal((await portal.json()).snapshot.summary.hours, 1);
assert.equal((await send({ action: "tutor-attendance", lessonId: "lesson-1", studentId: "student-1", status: "present" }, "coach-token")).status, 200, "coach can mark an assigned student present");
assert.equal((await send({ action: "tutor-attendance", lessonId: "lesson-1", studentId: "someone-else", status: "present" }, "coach-token")).status, 403, "coach cannot mark an unassigned student");
assert.equal((await send({ action: "attendance-list" }, "coach-token")).status, 403, "coach cannot see administrator attendance queue");
assert.equal((await send({ action: "attendance-list" }, "admin-token")).status, 200, "admin can review attendance");
assert.equal((await send({ action: "sync-tutors", items: [] }, "coach-token")).status, 403, "coach cannot write portal snapshots");
assert.equal((await send({ action: "tutor-leave", startDate: "2026-11-20", endDate: "2026-11-21", reason: "請假" }, "coach-token")).status, 200, "coach can submit leave request");
assert.equal((await send({ action: "sync-tutors", items: [{ email: "coach@example.com", snapshot: {} }] }, "admin-token")).status, 200, "admin can sync coach snapshots");
assert.equal((await send({ action: "check" })).status, 401, "anonymous session cannot pass check");
assert.equal((await send({ action: "check" }, "admin-token")).status, 200, "administrator session is accepted");
assert.equal((await send({ action: "catalog" })).status, 401, "anonymous visitor cannot read catalog");
const catalogResponse = await send({ action: "catalog" }, "admin-token");
assert.equal(catalogResponse.status, 200, "administrator can read catalog");
assert.equal((await catalogResponse.json()).courses[0].name, "課程甲");
assert.equal((await send({ action: "data-read" }, "admin-token")).status, 200, "admin can read complete cloud data");
const familiesBefore = await (await send({ action: "parent-preview" }, "admin-token")).json();
assert.equal(familiesBefore.families.length, 2, "confirmed families get separate parent accounts");
assert.equal(familiesBefore.families[0].active, true);
assert.equal(familiesBefore.families[1].active, false);
assert.equal((await send({ action: "parent-preview" }, "parent-token")).status, 403, "parent cannot list other families");
const provision = await send({ action: "parent-provision", familyId: "family-2" }, "admin-token");
assert.equal(provision.status, 200, "admin can create one login for a confirmed family");
const newParent = await provision.json();
assert.equal(newParent.email, "K260002@gpswimming.com");
assert.equal(newParent.password, createdParentPassword, "new password is returned once for handoff");
assert.equal(parentLinks.length, 2, "new Auth account is linked to exactly one family");
assert.equal((await send({ action: "parent-provision", familyId: "family-2" }, "admin-token")).status, 409, "duplicate family login is blocked");
const rotated = await (await send({ action: "parent-rotate-password", familyId: "family-2" }, "admin-token")).json();
assert.equal(rotated.password, createdParentPassword, "password rotation returns the new password once");
assert.notEqual(rotated.password, newParent.password, "password rotation replaces the prior credential");
assert.equal((await send({ action: "data-save", revision: 0, students: [], suite: {} }, "admin-token")).status, 409, "stale revision is rejected");
assert.equal((await send({ action: "data-save", revision: 1, students: cloudData.students, suite: { lessonBookings: [] } }, "admin-token")).status, 200, "admin can save current revision");
assert.equal(cloudData.revision, 2);
assert.ok(cloudData.suite.catalog.courses.length, "protected catalog survives a full data save");
assert.deepEqual(cloudData.suite.futureSetting, { enabled: true }, "legacy full save preserves new fields omitted by older clients");
assert.equal((await send({ action: "data-save", revision: 2, students: [], suite: {} }, "parent-token")).status, 403, "parent cannot replace cloud data");
// New protocol transmits record deltas and enforces revision and financial uniqueness.
const statusResponse = await send({ action: "data-status" }, "admin-token");
assert.equal(statusResponse.status, 200);
assert.deepEqual(Object.keys(await statusResponse.json()).sort(), ["revision", "syncProtocol", "updatedAt"]);
assert.equal((await send({ action: "data-status" }, "parent-token")).status, 403);
const firstPayment = { id: "pay-1", receiptNo: "R-20261221-001", amount: 100 };
const paymentPatch = { collections: { payments: { remove: [], upsert: [firstPayment], order: ["pay-1"] } } };
assert.equal((await send({ action: "data-patch", revision: 2, changes: paymentPatch }, "admin-token")).status, 200);
assert.equal(cloudData.revision, 3);
assert.equal(cloudData.students.length, 2);
assert.ok(cloudData.suite.catalog.courses.length);
assert.equal((await send({ action: "data-patch", revision: 2, changes: paymentPatch }, "admin-token")).status, 409);
assert.equal((await send({ action: "data-patch", revision: 3, changes: { collections: { payments: { remove: [], upsert: [{ id: "pay-2", receiptNo: firstPayment.receiptNo }], order: ["pay-1", "pay-2"] } } } }, "admin-token")).status, 400);
assert.equal((await send({ action: "data-patch", revision: 3, changes: { collections: { payments: { remove: ["pay-1"], upsert: [], order: [] } } } }, "admin-token")).status, 400);
assert.equal((await send({ action: "data-patch", revision: 3, changes: { fields: { catalog: {} } } }, "admin-token")).status, 400);
assert.equal((await send({ action: "data-patch", revision: 3, changes: { students: { remove: [], upsert: [{ id: "family-3", studentNumber: "K260001" }], order: ["family-1", "family-2", "family-3"] } } }, "admin-token")).status, 400);
assert.equal((await send({ action: "data-patch", revision: 3, changes: {} }, "parent-token")).status, 403);
assert.equal((await send({ action: "data-patch", revision: 3, changes: {} }, "admin-token")).status, 200);
assert.equal(cloudData.revision, 3, "no-op does not inflate revision");
assert.equal((await send({ action: "reset-password", password: "new-secure-password" })).status, 401, "anonymous user cannot change password");
assert.equal((await send({ action: "reset-password", password: "short" }, "admin-token")).status, 400, "weak replacement password is rejected");
assert.equal((await send({ action: "reset-password", password: "new-secure-password" }, "admin-token")).status, 200, "verified admin recovery session can change password");
assert.equal((await send({ action: "logout" }, "admin-token")).status, 200, "administrator can log out");
assert.equal(logoutCalls, 1, "logout revokes the Supabase session");
assert.doesNotMatch(browserSource, /SUPABASE_ANON_KEY|SUPABASE_PUBLISHABLE_KEY|service_role|sb_secret_/, "frontend contains no API key");
assert.doesNotMatch(browserSource, /localStorage/, "normal authentication never persists a token in local storage");
for (const mobile of [true, false]) {
  let auth;
  let now = 1_000_000;
  let scheduledDelay;
  vm.runInNewContext(browserSource, {
    window: {
      location: { hash: "", search: "" },
      matchMedia: () => ({ matches: mobile }),
      set AdminAuth(value) { auth = value; }
    },
    Date: { now: () => now }, URLSearchParams,
    setTimeout: (_callback, delay) => { scheduledDelay = delay; }, clearTimeout: () => {},
    fetch: async (_url, options) => {
      assert.equal(JSON.parse(options.body).action, "login");
      return Response.json({ accessToken: "test-token", expiresIn: 7200, role: "admin" });
    }
  });
  assert.equal(await auth.signIn("admin@example.com", "test-password"), "admin");
  assert.equal(scheduledDelay, (mobile ? 3600 : 7200) * 1000 - 5000, "mobile login is capped at one hour");
  now += 3600 * 1000;
  if (mobile) assert.equal(await auth.check(), false, "mobile token is rejected at the one-hour deadline");
}
let raceAuth;
let finishOldCheck;
const expiryCallbacks = [];
vm.runInNewContext(browserSource, {
  window: {
    location: { hash: "", search: "" },
    matchMedia: () => ({ matches: true }),
    set AdminAuth(value) { raceAuth = value; }
  },
  URLSearchParams, setTimeout: (callback) => { expiryCallbacks.push(callback); }, clearTimeout: () => {},
  fetch: async (_url, options) => {
    const action = JSON.parse(options.body).action;
    if (action === "login") return Response.json({ accessToken: JSON.parse(options.body).email, expiresIn: 7200, role: "admin" });
    if (options.headers.Authorization === "Bearer first@example.com") return new Promise((resolve) => { finishOldCheck = resolve; });
    return Response.json({ role: "admin" });
  }
});
await raceAuth.signIn("first@example.com", "test-password");
const oldCheck = raceAuth.check();
await raceAuth.signIn("second@example.com", "test-password");
finishOldCheck(Response.json({ message: "old session expired" }, { status: 401 }));
assert.equal(await oldCheck, false, "old session check returns false after a newer login");
expiryCallbacks[0]();
assert.equal(await raceAuth.check(), true, "a late old check or timer cannot clear the new login");
let cancelledAuth;
let finishPendingLogin;
vm.runInNewContext(browserSource, {
  window: { location: { hash: "", search: "" }, set AdminAuth(value) { cancelledAuth = value; } },
  URLSearchParams, setTimeout, clearTimeout,
  fetch: async () => new Promise((resolve) => { finishPendingLogin = resolve; })
});
const pendingLogin = cancelledAuth.signIn("admin@example.com", "test-password");
await cancelledAuth.signOut();
finishPendingLogin(Response.json({ accessToken: "late-token", expiresIn: 3600, role: "admin" }));
await assert.rejects(pendingLogin, /登入流程已重設/, "closing the page cancels a pending login response");
let browserAuth;
let scrubbedUrl = "";
vm.runInNewContext(browserSource, {
  window: {
    location: { hash: "#access_token=admin-token&type=recovery", search: "", pathname: "/daily-class-schedule/" },
    history: { replaceState: (_state, _title, url) => { scrubbedUrl = url; } },
    set AdminAuth(value) { browserAuth = value; }
  },
  URLSearchParams, setTimeout, clearTimeout,
  fetch: async (_url, options) => {
    assert.equal(JSON.parse(options.body).action, "check");
    assert.equal(options.headers.Authorization, "Bearer admin-token");
    return Response.json({ ok: true });
  }
});
assert.equal(browserAuth.getRecoveryState().active, true, "recovery link opens the set-password flow");
assert.equal(scrubbedUrl, "/daily-class-schedule/", "secret link fragment is removed from browser history");
assert.equal(await browserAuth.checkRecovery(), true, "recovery token is validated before showing the form");
let expiredAuth;
let expiredUrl = "";
vm.runInNewContext(browserSource, {
  window: {
    location: { hash: "#error=access_denied&error_code=otp_expired", search: "", pathname: "/daily-class-schedule/" },
    history: { replaceState: (_state, _title, url) => { expiredUrl = url; } },
    set AdminAuth(value) { expiredAuth = value; }
  },
  URLSearchParams, setTimeout, clearTimeout,
  fetch: async () => { throw new Error("expired link must not be sent to the gateway"); }
});
assert.equal(expiredAuth.getRecoveryState().active, false, "expired links do not open the set-password form");
assert.match(expiredAuth.getRecoveryState().error, /已過期/, "expired links show a clear message");
assert.equal(expiredUrl, "/daily-class-schedule/", "invalid link details are removed from browser history");
console.log("Admin login tests passed: password, recovery link, allowlist, session and logout.");

const updateStorage = new Map();
const updateVersion = "1".repeat(40);
let updateNow = 1_000_000;
function createUpdateAuth(search = "") {
  let auth;
  vm.runInNewContext(browserSource, {
    window: {
      location: { hash: "", search },
      matchMedia: () => ({ matches: true }),
      sessionStorage: { getItem: key => updateStorage.get(key), setItem: (key,value) => updateStorage.set(key,value), removeItem: key => updateStorage.delete(key) },
      set AdminAuth(value) { auth = value; }
    },
    Date: { now: () => updateNow }, URLSearchParams,
    setTimeout: () => 0, clearTimeout: () => {},
    fetch: async (_url, options) => {
      const action = JSON.parse(options.body).action;
      if (action === "login") return Response.json({ accessToken: "test-token", expiresIn: 7200, role: "admin" });
      assert.equal(action, "check");
      assert.equal(options.headers.Authorization, "Bearer test-token");
      return Response.json({ role: "admin" });
    }
  });
  return auth;
}
const handoffAuth = createUpdateAuth();
await handoffAuth.signIn("admin@example.com", "test-password");
assert.equal(updateStorage.size, 0, "normal login is memory-only");
assert.equal(handoffAuth.prepareUpdate(updateVersion, "settings"), true);
assert.equal(updateStorage.size, 1);
const restoredAuth = createUpdateAuth("?__app_version=" + updateVersion);
assert.equal((await restoredAuth.resumeUpdate()).module, "settings");
assert.equal(updateStorage.size, 0, "handoff is consumed before server verification");
assert.equal(await restoredAuth.resumeUpdate(), null, "handoff cannot be replayed");
assert.equal(restoredAuth.prepareUpdate(updateVersion, "settings"), true);
updateNow += 31000;
assert.equal(await createUpdateAuth("?__app_version=" + updateVersion).resumeUpdate(), null, "expired handoff cannot restore login");
console.log("Update handoff and delta authorization tests passed.");
