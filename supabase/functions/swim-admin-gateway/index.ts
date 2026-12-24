// Public entry point for password login. Every authenticated action checks
// the Supabase Auth session and a role-specific RLS-protected record.
const projectUrl = Deno.env.get("SUPABASE_URL") || "";
const apiKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const recoveryReturnUrl = "https://gpswimming.github.io/daily-class-schedule/";
const allowedOrigins = new Set([
  "https://gpswimming.github.io",
  "http://127.0.0.1:4173",
  "http://localhost:4173"
]);

function headers(origin) {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    ...(allowedOrigins.has(origin) ? {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, content-type"
    } : {})
  };
}

function reply(status, body, origin) {
  return new Response(JSON.stringify(body), { status, headers: headers(origin) });
}

async function credentialFailure(response, origin, accountName) {
  const error = await response.json().catch(() => ({}));
  const detail = String(error.msg || error.message || error.error_description || "");
  if (error.code === "weak_password" || /password should contain|password.*(weak|short|at least)/i.test(detail))
    return reply(400, { message: "密碼未符合 Supabase 規則：須為 8–128 字元，並包含大寫英文字母、小寫英文字母、數字及符號（例如 !、@、#、$）。" }, origin);
  if (error.code === "email_exists" || /already (registered|exists)|email.*exists/i.test(detail))
    return reply(409, { message: accountName + "登入電郵已被使用，請核對現有帳戶。" }, origin);
  return reply(response.status >= 500 ? 503 : 400, { message: accountName + "登入暫時未能設定，請稍後再試。" }, origin);
}

function hongKongToday() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Hong_Kong", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return values.year + "-" + values.month + "-" + values.day;
}

async function roleForToken(token) {
  const commonHeaders = { apikey: apiKey, Authorization: "Bearer " + token };
  const [user, allowlist, tutor, parent] = await Promise.all([
    fetch(projectUrl + "/auth/v1/user", { headers: commonHeaders }),
    fetch(projectUrl + "/rest/v1/swim_app_admin?select=user_id&limit=1", { headers: commonHeaders }),
    fetch(projectUrl + "/rest/v1/swim_tutor_portal?select=email,user_id&active=eq.true&limit=1", { headers: commonHeaders }),
    fetch(projectUrl + "/rest/v1/swim_parent_portal?select=user_id&active=eq.true&limit=1", { headers: commonHeaders })
  ]);
  if (!user.ok || !allowlist.ok) return "";
  const profile = await user.json();
  const admins = await allowlist.json();
  const tutors = tutor.ok ? await tutor.json() : [];
  const parents = parent.ok ? await parent.json() : [];
  if (profile.id && Array.isArray(admins) && admins.some((row) => row.user_id === profile.id)) return "admin";
  if (profile.id && Array.isArray(tutors) && tutors.some((row) => row.user_id === profile.id)) return "tutor";
  if (profile.id && Array.isArray(parents) && parents.some((row) => row.user_id === profile.id)) return "parent";
  return "";
}

// The DB remains one existing RLS-protected row. The client transmits only changed
// records/fields; the conditional revision PATCH atomically commits the whole transaction.
function isPlainRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function canonicalSyncValue(value) {
  if (Array.isArray(value)) return value.map(canonicalSyncValue);
  if (isPlainRecord(value)) return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalSyncValue(value[key])]));
  return value;
}
function sameSyncValue(a, b) {
  return JSON.stringify(canonicalSyncValue(a)) === JSON.stringify(canonicalSyncValue(b));
}
const syncCollections = new Set(["courses", "rooms", "poolLocations", "lessonBookings", "payments", "manualItems", "accounts", "products", "announcements", "invoices", "officialReceipts"]);
const syncFields = new Set(["settings", "hiddenReferenceCourses", "bookingOptions", "studentNumberCounters"]);
function syncRecordMap(records) {
  if (!Array.isArray(records) || records.length > 50000) throw new Error("同步集合格式錯誤。");
  const map = new Map();
  for (const row of records) {
    if (!isPlainRecord(row) || typeof row.id !== "string" || !row.id || map.has(row.id))
      throw new Error("資料有無效或重複 ID；請先核對。");
    map.set(row.id, row);
  }
  return map;
}
function applyRecordChanges(records, change) {
  if (!isPlainRecord(change) || !Array.isArray(change.remove) || !Array.isArray(change.upsert) ||
      !Array.isArray(change.order) || change.order.length > 50000)
    throw new Error("紀錄變更格式錯誤。");
  const map = syncRecordMap(records || []);
  const upsert = syncRecordMap(change.upsert);
  const remove = new Set(change.remove);
  if (remove.size !== change.remove.length || [...remove].some(id => typeof id !== "string" || !map.has(id) || upsert.has(id)))
    throw new Error("刪除紀錄識別碼錯誤。");
  for (const id of remove) map.delete(id);
  for (const [id, row] of upsert) map.set(id, row);
  if (change.order.length !== map.size || new Set(change.order).size !== map.size || change.order.some(id => !map.has(id)))
    throw new Error("紀錄排序識別碼錯誤。");
  return change.order.map(id => map.get(id));
}
function applySyncChanges(existing, changes) {
  if (!isPlainRecord(changes) || Object.keys(changes).some(key => !["students", "collections", "fields"].includes(key)))
    throw new Error("同步變更格式錯誤。");
  const suite = { ...existing.suite };
  const students = changes.students ? applyRecordChanges(existing.students, changes.students) : existing.students;
  const collections = changes.collections || {};
  const fields = changes.fields || {};
  if (!isPlainRecord(collections) || !isPlainRecord(fields)) throw new Error("同步變更格式錯誤。");
  for (const [key, change] of Object.entries(collections)) {
    if (!syncCollections.has(key)) throw new Error("不支援的同步集合。");
    suite[key] = applyRecordChanges(suite[key] || [], change);
  }
  for (const [key, value] of Object.entries(fields)) {
    if (!syncFields.has(key) || (key === "hiddenReferenceCourses" ? !Array.isArray(value) : !isPlainRecord(value)))
      throw new Error("不支援的同步設定。");
    suite[key] = value;
  }
  return { students, suite };
}
function validateSyncRecords(existing, next) {
  syncRecordMap(next.students);
  const unique = (records, field) => {
    const values = new Set();
    for (const row of records) {
      const value = String(row[field] || "").trim().toUpperCase();
      if (value && values.has(value)) throw new Error("編號重複；請核對學生或單據編號。");
      if (value) values.add(value);
    }
  };
  unique(next.students, "studentNumber");
  for (const key of syncCollections) {
    if (next.suite[key] !== undefined) syncRecordMap(next.suite[key]);
  }
  // Financial records are append-only here; a correction must be implemented as an
  // authorized reversal, not a sync overwrite. Old issued numbers are never renumbered.
  for (const [key, field] of [["payments", "receiptNo"], ["invoices", "invoiceNo"], ["officialReceipts", "receiptNo"]]) {
    const after = next.suite[key] || [];
    unique(after, field);
    const map = syncRecordMap(after);
    for (const row of existing.suite?.[key] || []) {
      if (!map.has(row.id) || !sameSyncValue(map.get(row.id), row)) throw new Error("不得透過同步移除或改寫既有財務紀錄。");
    }
    for (const row of after) {
      if (!String(row[field] || "").trim()) throw new Error("財務紀錄缺少單據編號。");
    }
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin") || "";
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(origin) });
  if (request.method !== "POST") return reply(405, { message: "不支援此操作。" }, origin);
  if (!projectUrl || !apiKey) return reply(503, { message: "登入服務尚未完成設定。" }, origin);
  if (Number(request.headers.get("content-length")) > 5242880) return reply(413, { message: "要求過大。" }, origin);

  try {
    const raw = await request.text();
    if (raw.length > 5242880) return reply(413, { message: "要求過大。" }, origin);
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object") return reply(400, { message: "要求格式錯誤。" }, origin);
    if (!["sync-tutors", "data-save", "data-patch", "brand-asset"].includes(body.action) && raw.length > 8192) return reply(413, { message: "要求過大。" }, origin);

    if (body.action === "request-recovery") {
      if (typeof body.email !== "string" || body.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
        return reply(400, { message: "請輸入有效電郵地址。" }, origin);
      }
      const response = await fetch(projectUrl + "/auth/v1/recover?redirect_to=" + encodeURIComponent(recoveryReturnUrl), {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: apiKey },
        body: JSON.stringify({ email: body.email.trim().toLowerCase() })
      });
      if (response.status === 429) return reply(429, { message: "重設郵件發送次數已達上限，請稍後再試。" }, origin);
      if (!response.ok) return reply(503, { message: "暫時無法發送重設郵件。請檢查 Supabase 發信設定後再試。" }, origin);
      return reply(200, { ok: true }, origin);
    }

    if (body.action === "login") {
      if (typeof body.email !== "string" || typeof body.password !== "string" || body.email.length > 254 || body.password.length > 1024) {
        return reply(400, { message: "請輸入有效的電郵及密碼。" }, origin);
      }
      const authResponse = await fetch(projectUrl + "/auth/v1/token?grant_type=password", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: apiKey },
        body: JSON.stringify({ email: body.email, password: body.password })
      });
      if (!authResponse.ok) return reply(401, { message: "電郵或密碼錯誤，或帳戶尚未確認。" }, origin);
      const session = await authResponse.json();
      const role = session.access_token ? await roleForToken(session.access_token) : "";
      if (!role) {
        return reply(403, { message: "此帳戶沒有網站使用權限。" }, origin);
      }
      return reply(200, { accessToken: session.access_token, expiresIn: session.expires_in, role }, origin);
    }

    const token = (request.headers.get("Authorization") || "").match(/^Bearer ([^\s]+)$/)?.[1];
    const role = token ? await roleForToken(token) : "";
    if (!role) return reply(401, { message: "登入已失效，請重新登入。" }, origin);
    if (body.action === "check") return reply(200, { ok: true, role }, origin);
    if (body.action === "brand-asset") {
      if (role !== "admin") return reply(403, { message: "只有管理員可管理公司圖片。" }, origin);
      if (!serviceKey) return reply(503, { message: "圖片儲存尚未啟用。" }, origin);
      const bucket = "swim-brand-private";
      const id = String(body.id || "");
      const validId = /^[a-f0-9-]{36}\.(jpg|png|webp|heic|heif)$/.test(id);
      const base = projectUrl + "/storage/v1/object/" + bucket + "/";
      const authHeaders = { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
      if (body.operation === "upload") {
        const mime = String(body.mime || "");
        const suffix = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" })[mime];
        const group = String(body.group || "");
        if (!suffix || !["companyLogos", "stamps", "centerLogos"].includes(group) || typeof body.image !== "string" || body.image.length > 1400000)
          return reply(400, { message: "圖片格式或大小無效；每張最多 1MB。" }, origin);
        let bytes;
        try { bytes = Uint8Array.from(atob(body.image), (char) => char.charCodeAt(0)); }
        catch { return reply(400, { message: "圖片資料無效。" }, origin); }
        if (bytes.length > 1024 * 1024) return reply(413, { message: "圖片不可超過 1MB。" }, origin);
        const newId = crypto.randomUUID() + "." + suffix;
        const saved = await fetch(base + newId, { method: "POST", headers: { ...authHeaders, "Content-Type": mime, "x-upsert": "false" }, body: bytes });
        if (!saved.ok) return reply(503, { message: "無法上載圖片；請確認私有圖片庫已啟用。" }, origin);
        return reply(200, { id: newId }, origin);
      }
      if (!validId) return reply(400, { message: "圖片識別碼無效。" }, origin);
      if (body.operation === "read") {
        const response = await fetch(base + id, { headers: authHeaders });
        if (!response.ok) return reply(404, { message: "找不到圖片。" }, origin);
        const bytes = new Uint8Array(await response.arrayBuffer());
        const mime = response.headers.get("content-type") || "image/jpeg";
        let binary = "";
        for (let index = 0; index < bytes.length; index += 16384) binary += String.fromCharCode(...bytes.subarray(index, index + 16384));
        return reply(200, { mime, image: btoa(binary) }, origin);
      }
      if (body.operation === "delete") {
        const response = await fetch(projectUrl + "/storage/v1/object/" + bucket, { method: "DELETE", headers: { ...authHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [id] }) });
        if (!response.ok) return reply(503, { message: "無法刪除圖片。" }, origin);
        return reply(200, { ok: true }, origin);
      }
      return reply(400, { message: "圖片操作無效。" }, origin);
    }
    if (role === "parent" && body.action === "parent-portal") {
      if (!serviceKey) return reply(503, { message: "家長工作台尚未啟用。" }, origin);
      const parentResponse = await fetch(projectUrl + "/rest/v1/swim_parent_portal?select=family_id,login_email&active=eq.true&limit=1", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!parentResponse.ok) return reply(503, { message: "暫時無法核對家長帳戶。" }, origin);
      const parent = (await parentResponse.json())[0];
      if (!parent) return reply(403, { message: "家長帳戶尚未啟用。" }, origin);
      const dataResponse = await fetch(projectUrl + "/rest/v1/swim_app_data?singleton=eq.true&select=students,suite&limit=1", {
        headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey }
      });
      if (!dataResponse.ok) return reply(503, { message: "暫時無法讀取課堂資料。" }, origin);
      const data = (await dataResponse.json())[0];
      const own = (Array.isArray(data?.students) ? data.students : []).filter((student) =>
        (student.parentFamilyId || student.id) === parent.family_id);
      const ids = new Set(own.map((student) => student.id));
      const students = own.map((student) => ({ id: student.id, name: student.name, studentNumber: student.studentNumber,
        guardianName: student.guardianName, remaining: student.remaining, unpaidLessons: student.unpaidLessons,
        enrollments: student.enrollments, history: student.history }));
      const bookings = (Array.isArray(data?.suite?.lessonBookings) ? data.suite.lessonBookings : [])
        .filter((booking) => Array.isArray(booking.studentIds) && booking.studentIds.some((id) => ids.has(id)))
        .map((booking) => ({ id: booking.id, date: booking.date, start: booking.start, end: booking.end,
          courseName: booking.courseName, locationName: booking.locationName || booking.poolName || booking.roomName || "",
          studentIds: booking.studentIds.filter((id) => ids.has(id)) }));
      const announcements = (Array.isArray(data?.suite?.announcements) ? data.suite.announcements : [])
        .filter((item) => item.status === "active").map((item) => ({ title: item.title, content: item.content || item.body || "" }));
      return reply(200, { loginEmail: parent.login_email, students, bookings, announcements }, origin);
    }
    if (body.action === "month-pass-asset") {
      if (role !== "admin") return reply(403, { message: "月票只限管理員查閱。" }, origin);
      const assets = new Map([
        ["facilities.jpg", "image/jpeg"],
        ["choose-type.jpg", "image/jpeg"],
        ["monthly-passes.jpg", "image/jpeg"],
        ["background.png", "image/png"],
        ["ring.png", "image/png"],
        ["pool-motion-15s.mp4", "video/mp4"]
      ]);
      const mime = typeof body.name === "string" ? assets.get(body.name) : undefined;
      if (!mime) return reply(400, { message: "月票檔案無效。" }, origin);
      const asset = await fetch(projectUrl + "/storage/v1/object/authenticated/swim-month-pass-private/" + encodeURIComponent(body.name), {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!asset.ok) return reply(503, { message: "受保護月票檔案暫時無法讀取。" }, origin);
      return new Response(asset.body, {
        status: 200,
        headers: {
          ...headers(origin),
          "Content-Type": mime,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
    if (body.action === "reset-password") {
      if (typeof body.password !== "string" || body.password.length < 12 || body.password.length > 1024) {
        return reply(400, { message: "新密碼至少需要 12 個字元。" }, origin);
      }
      const response = await fetch(projectUrl + "/auth/v1/user", {
        method: "PUT",
        headers: { "Content-Type": "application/json", apikey: apiKey, Authorization: "Bearer " + token },
        body: JSON.stringify({ password: body.password })
      });
      if (!response.ok) return reply(400, { message: "無法更新密碼。請重新發送重設電郵，並使用最新連結。" }, origin);
      return reply(200, { ok: true }, origin);
    }
    if (role === "tutor" && body.action === "tutor-portal") {
      const response = await fetch(projectUrl + "/rest/v1/swim_tutor_portal?select=email,snapshot&active=eq.true&limit=1", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!response.ok) return reply(503, { message: "暫時無法讀取導師資料。" }, origin);
      const rows = await response.json();
      if (!rows[0]) return reply(404, { message: "尚未有獲授權的導師資料。" }, origin);
      const leaveResponse = await fetch(projectUrl + "/rest/v1/swim_tutor_leave?select=id,start_date,end_date,reason,status,created_at&order=created_at.desc&limit=50", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!leaveResponse.ok) return reply(503, { message: "暫時無法讀取請假申請。" }, origin);
      const attendanceResponse = await fetch(projectUrl + "/rest/v1/swim_tutor_attendance?select=id,lesson_id,student_id,status,decision,makeup_date,applied_at&limit=500", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!attendanceResponse.ok) return reply(503, { message: "暫時無法讀取點名資料。" }, origin);
      return reply(200, { email: rows[0].email, snapshot: rows[0].snapshot, leaveRequests: await leaveResponse.json(), attendance: await attendanceResponse.json() }, origin);
    }
    if (role === "tutor" && body.action === "tutor-attendance") {
      if (typeof body.lessonId !== "string" || typeof body.studentId !== "string" ||
        body.lessonId.length > 500 || body.studentId.length > 100 || !["present", "absent"].includes(body.status)) {
        return reply(400, { message: "點名資料格式錯誤。" }, origin);
      }
      const portalResponse = await fetch(projectUrl + "/rest/v1/swim_tutor_portal?select=email,user_id,snapshot&active=eq.true&limit=1", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!portalResponse.ok) return reply(503, { message: "暫時無法核對導師帳戶。" }, origin);
      const portal = (await portalResponse.json())[0];
      const lesson = portal?.snapshot?.assignments?.find((item) => item.id === body.lessonId);
      if (!lesson || !lesson.students?.some((student) => student.id === body.studentId) || lesson.date > hongKongToday()) {
        return reply(403, { message: "此課堂尚未可點名，或學生並非獲編配班別成員。" }, origin);
      }
      const url = projectUrl + "/rest/v1/swim_tutor_attendance?lesson_id=eq." + encodeURIComponent(body.lessonId) + "&student_id=eq." + encodeURIComponent(body.studentId);
      const existingResponse = await fetch(url + "&select=id,decision,applied_at", { headers: { apikey: apiKey, Authorization: "Bearer " + token } });
      if (!existingResponse.ok) return reply(503, { message: "暫時無法核對點名紀錄。" }, origin);
      const existing = (await existingResponse.json())[0];
      if (existing?.decision || existing?.applied_at) return reply(409, { message: "管理員已處理這筆點名，不能再修改。" }, origin);
      const response = await fetch(existing ? projectUrl + "/rest/v1/swim_tutor_attendance?id=eq." + existing.id : projectUrl + "/rest/v1/swim_tutor_attendance", {
        method: existing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=representation", apikey: apiKey, Authorization: "Bearer " + token },
        body: JSON.stringify(existing ? { status: body.status } : { lesson_id: body.lessonId, student_id: body.studentId,
          tutor_email: portal.email, user_id: portal.user_id, status: body.status })
      });
      if (!response.ok) return reply(409, { message: "未能儲存點名；請更新班別後再試。" }, origin);
      return reply(200, { attendance: (await response.json())[0] }, origin);
    }
    if (role === "tutor" && body.action === "tutor-leave") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.startDate || "") || !/^\d{4}-\d{2}-\d{2}$/.test(body.endDate || "") || body.endDate < body.startDate ||
        typeof body.reason !== "string" || !body.reason.trim() || body.reason.length > 500) {
        return reply(400, { message: "請檢查請假日期及原因。" }, origin);
      }
      const portal = await fetch(projectUrl + "/rest/v1/swim_tutor_portal?select=email,user_id&active=eq.true&limit=1", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!portal.ok) return reply(503, { message: "暫時無法核對導師帳戶。" }, origin);
      const row = (await portal.json())[0];
      if (!row) return reply(403, { message: "沒有導師權限。" }, origin);
      const response = await fetch(projectUrl + "/rest/v1/swim_tutor_leave", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: apiKey, Authorization: "Bearer " + token },
        body: JSON.stringify({ user_id: row.user_id, tutor_email: row.email, start_date: body.startDate, end_date: body.endDate, reason: body.reason.trim(), status: "pending" })
      });
      if (!response.ok) return reply(400, { message: "請假申請未能送出，請稍後再試。" }, origin);
      return reply(200, { ok: true }, origin);
    }
    if (role !== "admin") return reply(403, { message: "此操作只限管理員。" }, origin);
    if (["billing-list", "billing-issue", "billing-reset-preview", "billing-reset"].includes(body.action)) {
      // The gateway remains disabled until the isolated migration and permission tests pass.
      if (!serviceKey || Deno.env.get("BILLING_INVOICE_ENABLED") !== "true")
        return reply(503, { message: "正式 Invoice 服務尚未啟用。" }, origin);
      const authHeaders = { apikey: serviceKey, Authorization: "Bearer " + serviceKey, "Content-Type": "application/json" };
      if (body.action === "billing-list") {
        const rows = [];
        for (let offset=0; offset<100000; offset+=500) {
          const response = await fetch(projectUrl + "/rest/v1/swim_billing_invoice?select=document&order=created_at.desc,id.desc&limit=500&offset="+offset, {headers:authHeaders});
          if (!response.ok) return reply(503,{message:"Invoice 紀錄未能讀取。"},origin);
          const batch=await response.json();
          if (!Array.isArray(batch)) return reply(503,{message:"Invoice 紀錄未能讀取。"},origin);
          rows.push(...batch.map(row=>row.document));
          if(batch.length<500) {
            let backdateReady=false;
            if(Deno.env.get("BILLING_BACKDATE_ENABLED")!=="false"){
              const capability=await fetch(projectUrl+"/rest/v1/rpc/swim_billing_backdate_ready",{method:"POST",headers:authHeaders,body:"{}"});
              backdateReady=capability.ok&&await capability.json()===true;
            }
            const status=await fetch(projectUrl+"/rest/v1/rpc/swim_billing_history_status",{method:"POST",headers:authHeaders,body:"{}"});
            if(!status.ok)return reply(503,{message:"財務接口版本未確認。"},origin);
            return reply(200,{ready:true,backdateReady,invoices:rows,...await status.json()},origin);
          }
        }
        return reply(503,{message:"Invoice 紀錄超過讀取上限，請聯絡管理員。"},origin);
      }
      if (["billing-reset-preview","billing-reset"].includes(body.action)) {
        const user=await fetch(projectUrl+"/auth/v1/user",{headers:{apikey:apiKey,Authorization:"Bearer "+token}});
        if(!user.ok)return reply(401,{message:"請重新登入。"},origin);
        const actor=(await user.json()).id;
        const resetting=body.action==="billing-reset";
        if(resetting&&(!/^[0-9a-f-]{36}$/i.test(String(body.confirmation||""))||body.phrase!=="確認剷除測試財務資料"))return reply(400,{message:"須再次確認重置。"},origin);
        const result=await fetch(projectUrl+"/rest/v1/rpc/swim_billing_reset",{method:"POST",headers:authHeaders,body:JSON.stringify({actor,confirmation:resetting?body.confirmation:null,phrase:resetting?body.phrase:null})});
        if(!result.ok)return reply(409,{message:"重置未獲確認；請重新核對，沒有確認任何資料已刪除。"},origin);
        return reply(200,await result.json(),origin);
      }
      if (typeof body.requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.requestId) || !isPlainRecord(body.input))
        return reply(400,{message:"Invalid invoice request."},origin);
      const user=await fetch(projectUrl+"/auth/v1/user",{headers:{apikey:apiKey,Authorization:"Bearer "+token}});
      if(!user.ok) return reply(401,{message:"請重新登入。"},origin);
      const actor=(await user.json()).id;
      const issueDate=String(body.input.issueDate||"");
      const currentDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Hong_Kong",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
      const yearFor=(value)=>Number(value.slice(0,4))+(Number(value.slice(5,7))>=4?1:0);
      if(yearFor(issueDate)!==yearFor(currentDate)){
        if(Deno.env.get("BILLING_BACKDATE_ENABLED")==="false")return reply(409,{message:"舊年度開單待啟用。"},origin);
        const capability=await fetch(projectUrl+"/rest/v1/rpc/swim_billing_backdate_ready",{method:"POST",headers:authHeaders,body:"{}"});
        if(!capability.ok||await capability.json()!==true)return reply(409,{message:"舊年度開單待啟用。"},origin);
      }
      const response=await fetch(projectUrl+"/rest/v1/rpc/swim_billing_issue_invoice_v2",{method:"POST",headers:authHeaders,body:JSON.stringify({actor,request_id:body.requestId,input:body.input})});
      if(!response.ok) { await response.text(); return reply(response.status===403?403:409,{message:"Invoice 未獲確認：請重新讀取學生資料、檢查堂數及既有單據後重試。"},origin); }
      return reply(200,{invoice:await response.json()},origin);
    }
    if (["parent-preview", "parent-provision", "parent-rotate-password", "student-credential"].includes(body.action)) {
      if (!serviceKey) return reply(503, { message: "家長帳戶服務尚未設定。" }, origin);
      const dataResponse = await fetch(projectUrl + "/rest/v1/swim_app_data?singleton=eq.true&select=students&limit=1", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!dataResponse.ok) return reply(503, { message: "暫時無法核對學生資料。" }, origin);
      const students = (await dataResponse.json())[0]?.students;
      if (!Array.isArray(students)) return reply(503, { message: "雲端學生資料尚未上載。" }, origin);
      const groups = new Map();
      for (const student of students) {
        if (!student || !student.id || !/^[KA]\d{6}$/.test(student.studentNumber || "")) continue;
        const familyId = student.parentFamilyId || student.id;
        if (!groups.has(familyId)) groups.set(familyId, []);
        groups.get(familyId).push(student);
      }
      const families = [...groups].map(([familyId, members]) => {
        const anchor = students.find((student) => student.id === familyId) || members[0];
        return { familyId, email: anchor.studentNumber + "@gpswimming.com",
          guardian: anchor.guardianName || anchor.name, students: members.map((student) => ({ id: student.id, name: student.name, number: student.studentNumber })) };
      });
      const linkedResponse = await fetch(projectUrl + "/rest/v1/swim_parent_portal?select=user_id,family_id,login_email,active", {
        headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey }
      });
      if (!linkedResponse.ok) return reply(503, { message: "家長帳戶資料表尚未啟用。" }, origin);
      const linked = await linkedResponse.json();
      if (body.action === "parent-preview") return reply(200, { families: families.map((family) => ({
        ...family, active: linked.some((row) => row.family_id === family.familyId && row.active)
      })) }, origin);
      const requestedStudent = body.action === "student-credential" ? students.find((item) => item.id === body.studentId) : null;
      const family = families.find((item) => item.familyId === (requestedStudent ? requestedStudent.parentFamilyId || requestedStudent.id : body.familyId));
      if (!family) return reply(400, { message: "找不到合資格的家長資料。" }, origin);
      if (body.action === "student-credential" && (!requestedStudent || typeof body.password !== "string" || body.password.length < 8 || body.password.length > 128))
        return reply(400, { message: "請為已編號學生設定 8 至 128 字元密碼。" }, origin);
      if (body.action === "parent-rotate-password" || (body.action === "student-credential" && linked.some((row) => row.family_id === family.familyId && row.active))) {
        const account = linked.find((row) => row.family_id === family.familyId && row.active);
        if (!account) return reply(404, { message: "呢個家庭未有已啟用帳戶。" }, origin);
        const bytes = crypto.getRandomValues(new Uint8Array(24));
        const password = body.action === "student-credential" ? body.password : btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
        const changed = await fetch(projectUrl + "/auth/v1/admin/users/" + account.user_id, {
          method: "PUT", headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: "Bearer " + serviceKey },
          body: JSON.stringify({ password })
        });
        if (!changed.ok) return credentialFailure(changed, origin, "家長");
        return reply(200, body.action === "student-credential" ? { email: family.email, students: family.students, created: false } : { email: family.email, password, students: family.students }, origin);
      }
      if (linked.some((row) => row.family_id === family.familyId || row.login_email === family.email))
        return reply(409, { message: "呢個家庭已經有登入帳戶；請先核對現有帳戶。" }, origin);
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      const password = body.action === "student-credential" ? body.password : btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
      const created = await fetch(projectUrl + "/auth/v1/admin/users", {
        method: "POST", headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: "Bearer " + serviceKey },
        body: JSON.stringify({ email: family.email, password, email_confirm: true })
      });
      if (!created.ok) return credentialFailure(created, origin, "家長");
      const user = await created.json();
      const linkedUser = await fetch(projectUrl + "/rest/v1/swim_parent_portal", {
        method: "POST", headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: "Bearer " + serviceKey },
        body: JSON.stringify({ user_id: user.id, family_id: family.familyId, login_email: family.email, active: true })
      });
      if (!linkedUser.ok) return reply(503, { message: "登入名稱已建立，但未能連結學生；此帳戶目前無權讀取資料，請聯絡管理員核對。" }, origin);
      return reply(200, body.action === "student-credential" ? { email: family.email, students: family.students, created: true } : { email: family.email, password, students: family.students }, origin);
    }
    if (body.action === "tutor-credential") {
      if (!serviceKey) return reply(503, { message: "導師帳戶服務尚未設定。" }, origin);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const oldEmail = typeof body.oldEmail === "string" ? body.oldEmail.trim().toLowerCase() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
        typeof body.password !== "string" || body.password.length < 8 || body.password.length > 128)
        return reply(400, { message: "請輸入有效導師電郵及 8 至 128 字元密碼。" }, origin);
      const response = await fetch(projectUrl + "/rest/v1/swim_tutor_portal?select=email,user_id,active", {
        headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey }
      });
      if (!response.ok) return reply(503, { message: "無法核對導師資料。" }, origin);
      const rows = await response.json();
      const target = rows.find((row) => row.email === email && row.active);
      if (!target) return reply(400, { message: "請先儲存並同步導師資料，再設定密碼。" }, origin);
      const old = rows.find((row) => row.email === oldEmail && row.user_id);
      if (target.user_id) {
        const changed = await fetch(projectUrl + "/auth/v1/admin/users/" + target.user_id, {
          method: "PUT", headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: "Bearer " + serviceKey },
          body: JSON.stringify({ password: body.password })
        });
        if (!changed.ok) return credentialFailure(changed, origin, "導師");
        return reply(200, { email, created: false }, origin);
      }
      if (old && !old.active && oldEmail !== email) {
        const changed = await fetch(projectUrl + "/auth/v1/admin/users/" + old.user_id, {
          method: "PUT", headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: "Bearer " + serviceKey },
          body: JSON.stringify({ email, email_confirm: true, password: body.password })
        });
        if (!changed.ok) return credentialFailure(changed, origin, "導師");
        return reply(200, { email, created: false }, origin);
      }
      const created = await fetch(projectUrl + "/auth/v1/admin/users", {
        method: "POST", headers: { "Content-Type": "application/json", apikey: serviceKey, Authorization: "Bearer " + serviceKey },
        body: JSON.stringify({ email, password: body.password, email_confirm: true })
      });
      if (!created.ok) return credentialFailure(created, origin, "導師");
      return reply(200, { email, created: true }, origin);
    }
    if (body.action === "data-status") {
      if (role !== "admin") return reply(403, { message: "只有管理員可以核對雲端資料。" }, origin);
      const current = await fetch(projectUrl + "/rest/v1/swim_app_data?singleton=eq.true&select=revision,updated_at", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!current.ok) return reply(503, { message: "暫時無法核對雲端版本。" }, origin);
      const existing = (await current.json())[0];
      if (!existing) return reply(503, { message: "雲端資料表尚未初始化。" }, origin);
      return reply(200, { revision: existing.revision, updatedAt: existing.updated_at, syncProtocol: 2 }, origin);
    }
    if (body.action === "data-read" || body.action === "data-save" || body.action === "data-patch") {
      const dataUrl = projectUrl + "/rest/v1/swim_app_data?singleton=eq.true&select=students,suite,revision,updated_at";
      const authHeaders = { apikey: apiKey, Authorization: "Bearer " + token };
      const current = await fetch(dataUrl, { headers: authHeaders });
      if (!current.ok) return reply(503, { message: "暫時無法讀取雲端資料。" }, origin);
      const rows = await current.json();
      const existing = rows[0];
      if (!existing) return reply(503, { message: "雲端資料表尚未初始化。" }, origin);
      if (body.action === "data-read") return reply(200, { data: existing, syncProtocol: 2 }, origin);
      if (!Number.isSafeInteger(body.revision) || body.revision < 0)
        return reply(400, { message: "同步版本格式錯誤。" }, origin);
      if (existing.revision !== body.revision) return reply(409, { message: "另一裝置已更新資料；請先核對新版本。", revision: existing.revision }, origin);
      let students, suite;
      try {
        if (body.action === "data-patch") {
          ({ students, suite } = applySyncChanges(existing, body.changes));
        } else {
          // Legacy and explicitly chosen recovery path; never bypass financial checks.
          students = body.students;
          if (!isPlainRecord(body.suite)) throw new Error("同步資料格式錯誤。");
          // Older clients cannot know new collections. Keep omitted fields and protect the server catalog.
          suite = { ...existing.suite, ...body.suite };
          if (Object.hasOwn(existing.suite, "catalog")) suite.catalog = existing.suite.catalog;
          else delete suite.catalog;
        }
        if (!Array.isArray(students) || students.length > 10000 || !isPlainRecord(suite))
          throw new Error("同步資料格式錯誤。");
        validateSyncRecords(existing, { students, suite });
      } catch (error) {
        return reply(400, { message: error.message || "同步資料格式錯誤。" }, origin);
      }
      if (sameSyncValue(students, existing.students) && sameSyncValue(suite, existing.suite))
        return reply(200, { revision: existing.revision, updatedAt: existing.updated_at }, origin);
      const saved = await fetch(projectUrl + "/rest/v1/swim_app_data?singleton=eq.true&revision=eq." + body.revision + "&select=revision,updated_at", {
        method: "PATCH",
        headers: { ...authHeaders, "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ students, suite, revision: body.revision + 1, updated_at: new Date().toISOString() })
      });
      if (!saved.ok) return reply(503, { message: "雲端未能儲存資料，本機資料仍然保留。" }, origin);
      const updated = await saved.json();
      if (!updated.length) return reply(409, { message: "另一裝置剛更新資料；本機資料仍然保留。" }, origin);
      return reply(200, { revision: updated[0].revision, updatedAt: updated[0].updated_at }, origin);
    }
    if (body.action === "sync-tutors") {
      if (!Array.isArray(body.items) || body.items.length > 200) return reply(400, { message: "導師資料格式錯誤。" }, origin);
      const response = await fetch(projectUrl + "/rest/v1/rpc/swim_sync_tutor_portals", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: apiKey, Authorization: "Bearer " + token },
        body: JSON.stringify({ items: body.items })
      });
      if (!response.ok) return reply(503, { message: "導師資料未能同步，雲端資料未更新。" }, origin);
      return reply(200, { ok: true, count: await response.json() }, origin);
    }
    if (body.action === "tutor-leave-list") {
      const response = await fetch(projectUrl + "/rest/v1/swim_tutor_leave?select=id,tutor_email,start_date,end_date,reason,status,created_at&order=created_at.desc&limit=100", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!response.ok) return reply(503, { message: "暫時無法讀取導師請假資料。" }, origin);
      return reply(200, { leaveRequests: await response.json() }, origin);
    }
    if (body.action === "tutor-leave-status") {
      if (!/^[0-9a-f-]{36}$/i.test(body.id || "") || !["approved", "rejected"].includes(body.status)) return reply(400, { message: "請假狀態格式錯誤。" }, origin);
      const response = await fetch(projectUrl + "/rest/v1/swim_tutor_leave?id=eq." + body.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", apikey: apiKey, Authorization: "Bearer " + token },
        body: JSON.stringify({ status: body.status })
      });
      if (!response.ok) return reply(503, { message: "未能更新請假狀態。" }, origin);
      return reply(200, { ok: true }, origin);
    }
    if (body.action === "attendance-list") {
      const response = await fetch(projectUrl + "/rest/v1/swim_tutor_attendance?select=id,lesson_id,student_id,tutor_email,status,decision,absence_reason,makeup_date,applied_at,created_at&applied_at=is.null&order=created_at.asc&limit=500", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!response.ok) return reply(503, { message: "暫時無法讀取點名紀錄。" }, origin);
      return reply(200, { attendance: await response.json() }, origin);
    }
    if (body.action === "attendance-decision") {
      if (!/^[0-9a-f-]{36}$/i.test(body.id || "") || !["makeup", "no_makeup"].includes(body.decision) ||
        (body.decision === "makeup" && !/^\d{4}-\d{2}-\d{2}$/.test(body.makeupDate || "")) ||
        typeof body.reason !== "string" || !body.reason.trim() || body.reason.length > 500) {
        return reply(400, { message: "請選擇有效的補堂決定及日期。" }, origin);
      }
      const response = await fetch(projectUrl + "/rest/v1/swim_tutor_attendance?id=eq." + body.id + "&status=eq.absent&applied_at=is.null", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation", apikey: apiKey, Authorization: "Bearer " + token },
        body: JSON.stringify({ decision: body.decision, absence_reason: body.reason.trim(), makeup_date: body.decision === "makeup" ? body.makeupDate : null })
      });
      if (!response.ok) return reply(503, { message: "未能儲存管理員決定。" }, origin);
      const rows = await response.json();
      if (!rows.length) return reply(409, { message: "點名已處理或狀態已改變，請重新整理。" }, origin);
      return reply(200, { attendance: rows[0] }, origin);
    }
    if (body.action === "attendance-applied") {
      if (!/^[0-9a-f-]{36}$/i.test(body.id || "")) return reply(400, { message: "點名紀錄格式錯誤。" }, origin);
      const response = await fetch(projectUrl + "/rest/v1/swim_tutor_attendance?id=eq." + body.id + "&applied_at=is.null", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation", apikey: apiKey, Authorization: "Bearer " + token },
        body: JSON.stringify({ applied_at: new Date().toISOString() })
      });
      if (!response.ok) return reply(503, { message: "本機已記錄，但未能標記雲端點名；請重新整理並重試，系統不會重複扣堂。" }, origin);
      return reply(200, { ok: true }, origin);
    }
    if (body.action === "catalog") {
      const response = await fetch(projectUrl + "/rest/v1/swim_app_data?select=suite&limit=1", {
        headers: { apikey: apiKey, Authorization: "Bearer " + token }
      });
      if (!response.ok) return reply(503, { message: "暫時無法讀取受保護資料。" }, origin);
      const rows = await response.json();
      const catalog = rows[0]?.suite?.catalog;
      if (!Array.isArray(catalog?.courses) || !Array.isArray(catalog?.locations)) {
        return reply(503, { message: "受保護課程及地點資料尚未完成遷移。" }, origin);
      }
      return reply(200, { courses: catalog.courses, locations: catalog.locations }, origin);
    }
    if (body.action === "logout") {
      await fetch(projectUrl + "/auth/v1/logout", { method: "POST", headers: { apikey: apiKey, Authorization: "Bearer " + token } });
      return reply(200, { ok: true }, origin);
    }
    return reply(400, { message: "不支援此操作。" }, origin);
  } catch {
    return reply(503, { message: "登入服務暫時無法使用，請稍後再試。" }, origin);
  }
});
