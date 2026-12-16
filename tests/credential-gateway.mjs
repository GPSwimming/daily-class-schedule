import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../supabase/functions/swim-admin-gateway/index.ts", import.meta.url), "utf8");
const studentA = { id: "student-a", studentNumber: "K260001", name: "甲", parentFamilyId: "student-a" };
const studentB = { id: "student-b", studentNumber: "K260010", name: "乙", parentFamilyId: "student-a" };
const studentC = { id: "student-c", studentNumber: "K260020", name: "丙", parentFamilyId: "student-c" };
const linkedParents = [];
const tutors = [{ email: "coach@example.com", user_id: null, active: true }];
const authMutations = [];
let handler;

function json(data, status = 200) { return Response.json(data, { status }); }
async function fakeFetch(url, options = {}) {
  const path = new URL(url).pathname;
  const method = options.method || "GET";
  if (path === "/auth/v1/user") return json({ id: "admin-id" });
  if (path === "/rest/v1/swim_app_admin") return json([{ user_id: "admin-id" }]);
  if (path === "/rest/v1/swim_tutor_portal") return json(url.includes("limit=1") ? [] : tutors);
  if (path === "/rest/v1/swim_parent_portal" && method === "GET") return json(url.includes("limit=1") ? [] : linkedParents);
  if (path === "/rest/v1/swim_app_data") return json([{ students: [studentA, studentB, studentC] }]);
  if (path === "/auth/v1/admin/users" && method === "POST") {
    const body = JSON.parse(options.body);
    authMutations.push({ method, body });
    return json({ id: "auth-" + authMutations.length });
  }
  if (path.startsWith("/auth/v1/admin/users/") && method === "PUT") {
    authMutations.push({ method, body: JSON.parse(options.body) });
    return json({ id: path.split("/").at(-1) });
  }
  if (path === "/rest/v1/swim_parent_portal" && method === "POST") {
    linkedParents.push(JSON.parse(options.body));
    return json({});
  }
  throw new Error("Unexpected fetch " + method + " " + url);
}

vm.runInNewContext(source, {
  Deno: { env: { get: (name) => ({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "test-publishable", SUPABASE_SERVICE_ROLE_KEY: "test-server-only" })[name] }, serve: (callback) => { handler = callback; } },
  fetch: fakeFetch, Response, Request, URL, crypto, btoa, Intl, Date, JSON, Map, Set, Number, String, Array, Object, RegExp
}, { filename: "swim-admin-gateway/index.ts" });

async function action(body, auth = true) {
  const response = await handler(new Request("https://example.supabase.co/functions/v1/swim-admin-gateway", {
    method: "POST", headers: auth ? { Authorization: "Bearer admin-token", Origin: "http://127.0.0.1:4173" } : {}, body: JSON.stringify(body)
  }));
  return { status: response.status, body: await response.json() };
}

let result = await action({ action: "student-credential", studentId: "student-b", password: "test-only-password" });
assert.equal(result.status, 200, "admin can create a family account from any child in the family");
assert.equal(result.body.email, "K260001@gpswimming.com", "all siblings use the earliest student account");
assert.equal(result.body.password, undefined, "the gateway does not echo a chosen password");
assert.equal(linkedParents[0].family_id, "student-a", "the account is linked to the whole family");

result = await action({ action: "student-credential", studentId: "student-a", password: "next-test-password" });
assert.equal(result.status, 200);
assert.equal(result.body.created, false, "an existing family credential is rotated");
assert.equal(authMutations.at(-1).method, "PUT");
assert.equal(linkedParents.length, 1, "rotation does not create another family account");

result = await action({ action: "student-credential", studentId: "student-c", password: "short" });
assert.equal(result.status, 400, "short passwords are rejected by the server");
result = await action({ action: "student-credential", studentId: "unknown", password: "test-only-password" });
assert.equal(result.status, 400, "unknown students cannot be provisioned");
result = await action({ action: "student-credential", studentId: "student-c", password: "test-only-password" }, false);
assert.equal(result.status, 401, "unauthenticated requests cannot change credentials");

result = await action({ action: "tutor-credential", email: "coach@example.com", password: "test-only-password" });
assert.equal(result.status, 200, "admin can create a linked tutor account");
assert.equal(authMutations.at(-1).body.email, "coach@example.com");
result = await action({ action: "tutor-credential", email: "not-a-tutor@example.com", password: "test-only-password" });
assert.equal(result.status, 400, "accounts require an active tutor record");

console.log("Credential gateway tests passed: family scope, rotation, tutor scope and authorization.");
