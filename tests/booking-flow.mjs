import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import vm from "node:vm";
import { catalog } from "./catalog-fixture.mjs";

const files = await Promise.all(["location-import.js", "course-import.js", "app.js"].map((name) => readFile(new URL(`../dist/${name}`, import.meta.url), "utf8")));
const saved = new Map([
  ["swim-class-balance.v1", JSON.stringify([
    { id: "s1", name: "測試學生", ageGroup: "6 - 11", enrollmentStatus: "paid", status: "active", remaining: 4, roomId: "pool:%E6%B8%AC%E8%A9%A6%E6%B3%B3%E6%B1%A0", roomName: "測試泳池",
      enrollments: [{ id: "e1", courseName: "課程甲", classSize: "1:1", ageGroup: "6 - 11" }] },
    { id: "s2", name: "已有下一堂", ageGroup: "6 - 11", enrollmentStatus: "paid", status: "active", remaining: 4, nextDate: "2026-11-10", nextTime: "18:00",
      enrollments: [{ id: "e2", courseName: "課程甲", classSize: "1:1", ageGroup: "6 - 11" }] },
    { id: "s3", name: "另一學生", ageGroup: "6 - 11", enrollmentStatus: "paid", status: "active", remaining: 4,
      enrollments: [{ id: "e3", courseName: "課程甲", classSize: "1:1", ageGroup: "6 - 11" }] }
  ])],
  ["swim-class-suite.v2", JSON.stringify({ accounts: [{ id: "t1", role: "tutor", name: "測試導師", courseIds: ["reference-1"] },
    { id: "t2", role: "tutor", name: "第二導師", courseIds: ["reference-1"] }] })]
]);
const nodes = new Map();
const handlers = new Map();
const classList = () => ({ add() {}, remove() {}, toggle() {} });
const node = (selector) => {
  if (!nodes.has(selector)) nodes.set(selector, { value: "", innerHTML: "", textContent: "", hidden: false, classList: classList(),
    addEventListener(name, handler) { this[`on${name}`] = handler; }, setAttribute() {}, showModal() { this.open = true; }, close() { this.open = false; } });
  return nodes.get(selector);
};
const document = { documentElement: { dataset: {} }, body: { classList: classList(), dataset: {} }, querySelector: node,
  querySelectorAll: () => [], getElementById: (id) => node(`#${id}`), addEventListener: (name, handler) => handlers.set(name, handler) };
const context = { document, localStorage: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, window: { scrollTo() {}, confirm: () => true, AdminAuth: { signIn: async () => {}, signOut: async () => {}, check: async () => true, getCatalog: async () => catalog, setOnExpired() {} } }, crypto: { randomUUID },
  setTimeout: () => 1, clearTimeout() {}, Event: class { constructor(type) { this.type = type; } }, console };
for (let index = 0; index < files.length; index += 1) vm.runInNewContext(files[index], context, { filename: ["location-import.js", "course-import.js", "app.js"][index] });
node("#admin-login-form").elements = { email: { value: "admin@example.com" }, password: { value: "test-only" } };
await node("#admin-login-form").onsubmit({ preventDefault() {} });

const click = async (dataset) => handlers.get("click")({ target: { closest: () => ({ dataset }) } });
await click({ module: "schedule" });
const timelineCard = { dataset: { openHour: "7", totalHours: "15" } };
const blankMondayCell = { dataset: { date: "2026-11-02" }, getBoundingClientRect: () => ({ top: 100, height: 600 }),
  closest: (selector) => selector === ".timeline-card" ? timelineCard : null };
await handlers.get("click")({ clientY: 196, target: { closest: (selector) => selector === ".timeline-day-column" ? blankMondayCell : null } });
assert.equal(node("#quick-lesson-dialog").open, true, "clicking anywhere in a blank calendar cell opens quick add");
assert.equal(node("#quick-lesson-date").value, "02-Nov-2026", "clicked column supplies the date");
assert.equal(node("#quick-lesson-start").value, "09:00", "clicked row supplies the start time");
assert.equal(node("#quick-lesson-end").value, "10:00", "clicked row defaults to a one-hour lesson");
await click({ close: "quick-lesson-dialog" });
for (let index = 0; index < 3; index += 1) await click({ action: "schedule-zoom", delta: "10" });
await handlers.get("click")({ clientY: 205, target: { closest: (selector) => selector === ".timeline-day-column" ? blankMondayCell : null } });
assert.equal(node("#quick-lesson-start").value, "09:30", "30-minute zoom maps the clicked half-hour cell");
await click({ close: "quick-lesson-dialog" });
for (let index = 0; index < 5; index += 1) await click({ action: "schedule-zoom", delta: "10" });
await handlers.get("click")({ clientY: 191, target: { closest: (selector) => selector === ".timeline-day-column" ? blankMondayCell : null } });
assert.equal(node("#quick-lesson-start").value, "09:15", "15-minute zoom maps the clicked quarter-hour cell");
await click({ close: "quick-lesson-dialog" });
await click({ action: "add-lesson" });
assert.equal(node("#quick-lesson-dialog").open, true, "green plus opens quick add");
assert.match(node("#quick-lesson-date").value, /^\d{2}-[A-Z][a-z]{2}-\d{4}$/, "quick date uses the student date format");
assert.equal(Number(node("#quick-lesson-end").value.slice(0, 2)) - Number(node("#quick-lesson-start").value.slice(0, 2)), 1, "quick end defaults one hour later");
node("#quick-lesson-start").value = "18:00";
handlers.get("input")({ target: { id: "quick-lesson-start", value: "18:00", closest: () => null } });
assert.equal(node("#quick-lesson-end").value, "19:00", "editing the start time moves the end one hour later");
for (const [typed, expected] of [["2", "02:00"], ["12", "12:00"], ["16", "16:00"], ["1230", "12:30"], ["2:5", "02:05"]]) {
  const input = { value: typed, dataset: {}, matches: () => true, dispatchEvent() {}, name: "" };
  handlers.get("focusout")({ target: input });
  assert.equal(input.value, expected, `typed time ${typed} gains a valid colon`);
}

node("#quick-lesson-date").value = "31/12/2026";
handlers.get("submit")({ target: { id: "quick-lesson-form" }, preventDefault() {} });
assert.match(node("#quick-lesson-date-error").textContent, /日期格式錯誤/, "invalid manual date is rejected");
node("#quick-lesson-date").value = "05-Nov-2026";
node("#quick-lesson-start").value = "21:00";
node("#quick-lesson-end").value = "20:00";
handlers.get("submit")({ target: { id: "quick-lesson-form" }, preventDefault() {} });
assert.match(node("#quick-lesson-error").textContent, /結束時間必須遲於/, "end time must follow start time");
node("#quick-lesson-end").value = "22:00";
handlers.get("submit")({ target: { id: "quick-lesson-form" }, preventDefault() {} });
assert.equal(node("#booking-dialog").open, true, "quick add opens booking page");
assert.match(node("#booking-groups").innerHTML, /請先選擇導師/, "course choices wait for a tutor");
await click({ action: "booking-tutor", group: "0", value: "t1" });
assert.match(node("#booking-groups").innerHTML, /課程甲/, "tutor's permitted course appears");
await click({ action: "booking-course", group: "0", value: "reference-1" });
assert.match(node("#booking-groups").innerHTML, /測試學生/, "enrolled student appears for matching course combination");
assert.match(node("#booking-groups").innerHTML, /booking-group-desktop[\s\S]*學生地區[\s\S]*可選學生[\s\S]*課堂學生[\s\S]*課堂地點/, "desktop class shows the mobile selection sequence");
await click({ action: "booking-student-area", group: "0", value: "pool:%E6%B8%AC%E8%A9%A6%E6%B3%B3%E6%B1%A0" });
assert.match(node("#booking-groups").innerHTML, /booking-group-desktop[\s\S]*可選學生[\s\S]*測試學生/, "area selection exposes matching students");
await click({ action: "booking-room", group: "0", value: "pool:%E6%B8%AC%E8%A9%A6%E6%B3%B3%E6%B1%A0" });
assert.match(node("#booking-groups").innerHTML, /data-action="booking-room"[^>]*aria-pressed="true"/, "desktop pool chip selects the class location");
await click({ action: "booking-course", group: "0", value: "reference-1" });
assert.match(node("#booking-groups").innerHTML, /請先選擇小組課堂/, "clicking the chosen course again clears it");
assert.doesNotMatch(node("#booking-groups").innerHTML, /aria-pressed="true">課程甲/, "cleared course chip is no longer pressed");
await click({ action: "booking-tutor", group: "0", value: "t1" });
assert.match(node("#booking-groups").innerHTML, /請先選擇導師/, "tutor can be cleared after unselecting a course");
await click({ action: "booking-tutor", group: "0", value: "t1" });
await click({ action: "booking-course", group: "0", value: "reference-1" });
await click({ action: "booking-student", group: "0", value: "s1" });
await click({ action: "booking-add-group" });
await click({ action: "booking-tutor", group: "1", value: "t2" });
await click({ action: "booking-course", group: "1", value: "reference-1" });
await click({ action: "booking-student", group: "1", value: "s3" });
await click({ action: "booking-date", date: "2026-11-12" });
assert.match(node("#booking-selected-count").textContent, /2/, "calendar supports multiple lesson dates");
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
const suite = JSON.parse(saved.get("swim-class-suite.v2"));
const students = JSON.parse(saved.get("swim-class-balance.v1"));
assert.equal(suite.lessonBookings.length, 4, "each class and date is saved as its own booking");
assert.deepEqual(suite.lessonBookings.map((item) => item.date).sort(), ["2026-11-05", "2026-11-05", "2026-11-12", "2026-11-12"]);
assert.deepEqual([...new Set(suite.lessonBookings.filter((item) => item.date === "2026-11-05").map((item) => item.tutorIds[0]))].sort(), ["t1", "t2"], "simultaneous classes use different tutors");
assert.equal(students[0].bookingManaged, true, "student next lesson is linked to the booking");
assert.equal(students[0].nextDate, "2026-11-05", "earliest booking becomes the next lesson");
assert.equal(students[1].nextDate, "2026-11-10", "an existing next lesson remains scheduled");
assert.match(node("#module-content").innerHTML, /預約課堂/, "schedule displays saved booking");
assert.match(node("#module-content").innerHTML, /timeline-lane-1/, "simultaneous lessons receive distinct week-calendar lanes");
await click({ action: "edit-booking", id: suite.lessonBookings[0].id });
for (let index = 0; index < 4; index += 1) await click({ action: "booking-add-group" });
assert.equal(node("#booking-add-group").disabled, true, "a sixth class cannot be added to one booking slot");
assert.equal((node("#booking-groups").innerHTML.match(/class="booking-group-card"/g) || []).length, 5);
await click({ action: "add-lesson" });
node("#quick-lesson-date").value = "31-Dec-2026";
node("#quick-lesson-start").value = "20:30";
node("#quick-lesson-end").value = "21:30";
handlers.get("submit")({ target: { id: "quick-lesson-form" }, preventDefault() {} });
assert.equal(node("#booking-month-label").textContent, "2026年12月");
await click({ action: "booking-month", delta: "1" });
assert.equal(node("#booking-month-label").textContent, "2027年1月", "month arrows from the 31st must reach the adjacent month");
assert.match(node("#booking-calendar-days").innerHTML, /data-date="2027-01-01"[^>]*>1<\/button>/, "January 1 stays in its correct calendar cell");
await click({ action: "booking-month", delta: "-1" });
assert.equal(node("#booking-month-label").textContent, "2026年12月");
await click({ action: "booking-date", date: "2026-12-31" });
await click({ action: "booking-date", date: "2026-11-05" });
await click({ action: "booking-tutor", group: "0", value: "t1" });
await click({ action: "booking-course", group: "0", value: "reference-1" });
await click({ action: "booking-student", group: "0", value: "s2" });
let overlapPrompt = "";
context.window.confirm = (message) => { overlapPrompt = message; return false; };
handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
assert.match(overlapPrompt, /測試導師.*21:00.*22:00/, "overlap prompt identifies the tutor and existing time");
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.length, 4, "canceling overlap confirmation does not save");
context.window.confirm = () => true;
handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.length, 5, "confirmed overlapping class is saved independently");
assert.match(node("#module-content").innerHTML, /timeline-lane-1/, "overlapping classes have separate calendar lanes");
await click({ action: "student-lesson-history", id: "s1" });
assert.equal((node("#student-history-content").innerHTML.match(/student-history-metric"/g) || []).length, 6, "history displays all six lesson totals");
assert.match(node("#student-history-content").innerHTML, /已編排課堂/, "history lists scheduled classes");
assert.match(node("#student-history-content").innerHTML, /student-history-date-line[^>]*>[\s\S]*status-unmarked[^>]*>未點名/, "unmarked status sits beside the date");
await click({ action: "student-history-mark", studentId: "s1", bookingId: suite.lessonBookings[0].id, status: "present" });
assert.equal(node("#lesson-detail-dialog").open, true, "attendance opens the lesson detail dialog");
assert.match(node("#lesson-detail-content").innerHTML, /泳池地點[\s\S]*正常課堂[\s\S]*補堂[\s\S]*出席[\s\S]*缺席/, "detail exposes pool, lesson type and attendance");
let detailFields = new Map([["attendance", "present"], ["kind", "normal"]]);
context.FormData = class { get(key) { return detailFields.get(key) ?? null; } has(key) { return detailFields.has(key); } };
node("#lesson-detail-form").onsubmit({ preventDefault() {} });
assert.equal(JSON.parse(saved.get("swim-class-balance.v1"))[0].remaining, 3, "present attendance deducts one lesson once");
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings[0].attendance.s1.status, "present");
await click({ action: "student-history-mark", studentId: "s1", bookingId: suite.lessonBookings[0].id, status: "absent" });
detailFields = new Map([["attendance", "absent"], ["kind", "makeup"], ["leave", "on"]]);
node("#lesson-detail-form").onsubmit({ preventDefault() {} });
assert.equal(JSON.parse(saved.get("swim-class-balance.v1"))[0].remaining, 4, "changing attendance to leave restores the deducted lesson");
assert.match(node("#student-history-content").innerHTML, /請假/, "leave status appears in lesson history");
node("#student-history-content").querySelector = () => ({ focus() {} });
const quickTarget = { action: "student-history-quick-mark", studentId: "s1", bookingId: suite.lessonBookings[0].id };
await click({ ...quickTarget, status: "present" });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings[0].attendance.s1.status, "present", "desktop quick mark updates a previously marked class");
assert.equal(JSON.parse(saved.get("swim-class-balance.v1"))[0].remaining, 3, "quick present deducts one class");
await click({ ...quickTarget, status: "present" });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings[0].attendance.s1.status, "", "repeated present restores unmarked");
assert.equal(JSON.parse(saved.get("swim-class-balance.v1"))[0].remaining, 4, "unmarking restores the class balance");
await click({ ...quickTarget, status: "absent" });
assert.match(node("#student-history-content").innerHTML, /請假唔扣堂[\s\S]*缺席扣堂/, "absent opens both decisions in the history list");
await click({ action: "student-history-absence-choice", studentId: "s1", bookingId: suite.lessonBookings[0].id, value: "absent" });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings[0].attendance.s1.status, "absent");
assert.equal(JSON.parse(saved.get("swim-class-balance.v1"))[0].remaining, 3, "absent with deduction consumes one class");
await click({ ...quickTarget, status: "absent" });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings[0].attendance.s1.status, "", "repeated absent restores unmarked");
await click({ ...quickTarget, status: "absent" });
await click({ action: "student-history-absence-choice", studentId: "s1", bookingId: suite.lessonBookings[0].id, value: "leave" });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings[0].attendance.s1.status, "leave");
assert.equal(JSON.parse(saved.get("swim-class-balance.v1"))[0].remaining, 4, "leave does not deduct a class");
assert.match(node("#student-history-content").innerHTML, /desktop-history-status status-leave[^>]*>請假/, "desktop history shows the purple leave badge");
console.log("Booking flow tests passed: quick date, course matching, multi-date save, schedule integration.");
