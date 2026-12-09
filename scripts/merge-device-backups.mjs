import { readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";

const LISTS = ["courses", "rooms", "poolLocations", "lessonBookings", "payments", "manualItems", "accounts", "products", "announcements"];
const DEFAULTS = {
  settings: { brandName: "Genius Pro Swimming", coachName: "教練", accountType: "個人教練", lowBalance: 2, contactEmail: "", contactPhone: "", theme: "light" },
  bookingOptions: { onlineBooking: true, preventOverlap: true, bufferMinutes: 10, openHour: 7, closeHour: 22 }
};

const same = isDeepStrictEqual;
const label = (item) => String(item?.name || item?.studentNumber || item?.email || item?.id || "(沒有名稱)");

function validBackup(value, source) {
  if (!value || !Array.isArray(value.students) || !value.suite || typeof value.suite !== "object" || Array.isArray(value.suite)) {
    throw new Error(`${source} 不是泳堂管家 JSON 備份。`);
  }
  for (const key of LISTS) if (value.suite[key] != null && !Array.isArray(value.suite[key])) throw new Error(`${source} 的 ${key} 格式不正確。`);
  return value;
}

function mergeList(left, right, path, conflicts) {
  const result = [];
  const byId = new Map();
  const add = (item, source) => {
    if (!item || typeof item !== "object") { conflicts.push(`${path}: ${source} 含無效項目`); return; }
    const id = typeof item.id === "string" && item.id ? item.id : "";
    if (!id) { conflicts.push(`${path}: ${source} 的 ${label(item)} 缺少 ID，須人手核對`); return; }
    if (byId.has(id)) {
      if (!same(byId.get(id), item)) conflicts.push(`${path}: ID ${id} 在兩邊內容不同（${label(item)}）`);
      return;
    }
    byId.set(id, item);
    result.push(item);
  };
  left.forEach((item) => add(item, "手機"));
  right.forEach((item) => add(item, "電腦"));
  return result;
}

function mergeFields(left = {}, right = {}, defaults = {}, path, conflicts) {
  const result = {};
  for (const key of new Set([...Object.keys(defaults), ...Object.keys(left), ...Object.keys(right)])) {
    const a = left[key] ?? defaults[key];
    const b = right[key] ?? defaults[key];
    if (same(a, b)) result[key] = a;
    else if (same(a, defaults[key])) result[key] = b;
    else if (same(b, defaults[key])) result[key] = a;
    else conflicts.push(`${path}.${key}: 手機與電腦設定不同，須人手選擇`);
  }
  return result;
}

export function previewMerge(phoneInput, desktopInput) {
  const phone = validBackup(phoneInput, "手機");
  const desktop = validBackup(desktopInput, "電腦");
  const conflicts = [];
  const students = mergeList(phone.students, desktop.students, "students", conflicts);
  const suite = {};
  for (const key of LISTS) suite[key] = mergeList(phone.suite[key] || [], desktop.suite[key] || [], `suite.${key}`, conflicts);
  suite.settings = mergeFields(phone.suite.settings, desktop.suite.settings, DEFAULTS.settings, "settings", conflicts);
  suite.bookingOptions = mergeFields(phone.suite.bookingOptions, desktop.suite.bookingOptions, DEFAULTS.bookingOptions, "bookingOptions", conflicts);
  suite.hiddenReferenceCourses = [...new Set([...(phone.suite.hiddenReferenceCourses || []), ...(desktop.suite.hiddenReferenceCourses || [])])];
  suite.studentNumberCounters = {};
  for (const key of new Set([...Object.keys(phone.suite.studentNumberCounters || {}), ...Object.keys(desktop.suite.studentNumberCounters || {})])) {
    suite.studentNumberCounters[key] = Math.max(Number(phone.suite.studentNumberCounters?.[key]) || 0, Number(desktop.suite.studentNumberCounters?.[key]) || 0);
  }
  const known = new Set([...LISTS, "settings", "bookingOptions", "hiddenReferenceCourses", "studentNumberCounters"]);
  for (const key of new Set([...Object.keys(phone.suite), ...Object.keys(desktop.suite)])) {
    if (known.has(key)) continue;
    if (same(phone.suite[key], desktop.suite[key])) suite[key] = phone.suite[key];
    else conflicts.push(`suite.${key}: 未知欄位在兩邊不同，須人手核對`);
  }
  const numbers = new Map();
  for (const student of students) {
    const number = String(student.studentNumber || "").trim();
    if (number && numbers.has(number) && numbers.get(number) !== student.id) conflicts.push(`students: 學生編號 ${number} 對應兩個 ID`);
    if (number) numbers.set(number, student.id);
  }
  return {
    counts: {
      phone: { students: phone.students.length, tutors: (phone.suite.accounts || []).filter((x) => x.role === "tutor").length, bookings: (phone.suite.lessonBookings || []).length },
      desktop: { students: desktop.students.length, tutors: (desktop.suite.accounts || []).filter((x) => x.role === "tutor").length, bookings: (desktop.suite.lessonBookings || []).length },
      merged: { students: students.length, tutors: suite.accounts.filter((x) => x.role === "tutor").length, bookings: suite.lessonBookings.length }
    },
    conflicts,
    merged: conflicts.length ? null : { version: 2, exportedAt: new Date().toISOString(), students, suite }
  };
}

if (process.argv[1] && import.meta.url === new URL(`file:///${process.argv[1].replaceAll("\\", "/")}`).href) {
  const [, , phonePath, desktopPath, outputPath] = process.argv;
  if (!phonePath || !desktopPath) throw new Error("用法：node scripts/merge-device-backups.mjs <手機備份.json> <電腦備份.json> [合併輸出.json]");
  const result = previewMerge(JSON.parse(await readFile(phonePath, "utf8")), JSON.parse(await readFile(desktopPath, "utf8")));
  process.stdout.write(JSON.stringify({ counts: result.counts, conflicts: result.conflicts }, null, 2) + "\n");
  if (outputPath && result.merged) await writeFile(outputPath, JSON.stringify(result.merged, null, 2), { flag: "wx" });
  if (result.conflicts.length) process.exitCode = 2;
}
