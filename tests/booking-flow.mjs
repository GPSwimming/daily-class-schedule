import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import vm from "node:vm";
import { catalog } from "./catalog-fixture.mjs";

const files = await Promise.all(["location-import.js", "course-import.js", "app.js"].map((name) => readFile(new URL(`../dist/${name}`, import.meta.url), "utf8")));
const saved = new Map([
  ["swim-class-balance.v1", JSON.stringify([
    { id: "s1", name: "測試學生", roomId: "pool:%E7%94%B2%E6%B3%B3%E6%B1%A0", roomName: "甲泳池", ageGroup: "6 - 11", enrollmentStatus: "paid", status: "active", remaining: 4,
      enrollments: [{ id: "e1", courseName: "課程甲", classSize: "1:1", ageGroup: "6 - 11" }] },
    { id: "s2", name: "已有下一堂", roomId: "pool:%E7%94%B2%E6%B3%B3%E6%B1%A0", roomName: "甲泳池", ageGroup: "6 - 11", enrollmentStatus: "paid", status: "active", remaining: 4, nextDate: "2026-11-10", nextTime: "18:00",
      enrollments: [{ id: "e2", courseName: "課程甲", classSize: "1:1", ageGroup: "6 - 11" }] },
    { id: "s3", name: "另一學生", roomId: "pool:%E4%B9%99%E6%B3%B3%E6%B1%A0", roomName: "乙泳池", ageGroup: "6 - 11", enrollmentStatus: "paid", status: "active", remaining: 4,
      enrollments: [{ id: "e3", courseName: "課程甲", classSize: "1:1", ageGroup: "6 - 11" }] },
    { id: "s4", name: "不同年齡人數學生", roomId: "pool:%E7%94%B2%E6%B3%B3%E6%B1%A0", roomName: "甲泳池", ageGroup: "12 - 17", enrollmentStatus: "paid", status: "active", remaining: 4,
      enrollments: [{ id: "e4", courseName: "課程甲", classSize: "1:3", ageGroup: "12 - 17" }] },
    { id: "s5", name: "其他課程學生", roomId: "pool:%E7%94%B2%E6%B3%B3%E6%B1%A0", roomName: "甲泳池", ageGroup: "6 - 11", enrollmentStatus: "paid", status: "active", remaining: 4,
      enrollments: [{ id: "e5", courseName: "課程乙", classSize: "1:1", ageGroup: "6 - 11" }] },
    { id: "s6", name: "未繳費學生", roomId: "pool:%E7%94%B2%E6%B3%B3%E6%B1%A0", roomName: "甲泳池", ageGroup: "6 - 11", enrollmentStatus: "paid", status: "active", prepaid: 0, remaining: 0,
      enrollments: [{ id: "e6", courseName: "課程甲", classSize: "1:1", ageGroup: "6 - 11", netFee: 250 }] }
  ])],
  ["swim-class-suite.v2", JSON.stringify({ accounts: [{ id: "t1", role: "tutor", name: "測試導師", courseIds: ["reference-1"] },
    { id: "t2", role: "tutor", name: "第二導師", courseIds: ["reference-1"] }],
    poolLocations: [{ id: "p1", pool: "甲泳池", place: "甲地點", meetingPoint: "入口", cleaningDay: "星期一", maintenanceTime: "一月" },
      { id: "p2", pool: "乙泳池", place: "乙地點", meetingPoint: "入口", cleaningDay: "星期二", maintenanceTime: "二月" }] })]
]);
const nodes = new Map();
const handlers = new Map();
const scheduledTimers = [];
let coarsePointer = false;
const classList = () => ({ add() {}, remove() {}, toggle() {}, contains() { return false; } });
const node = (selector) => {
  if (!nodes.has(selector)) nodes.set(selector, { value: "", innerHTML: "", textContent: "", hidden: false, classList: classList(), style: {}, dataset: {}, isConnected: true,
    addEventListener(name, handler) { this[`on${name}`] = handler; }, removeEventListener(name, handler) { if (this[`on${name}`] === handler) this[`on${name}`] = null; },
    setAttribute() {}, querySelector() { return null; }, querySelectorAll() { return []; }, reportValidity() { return true; }, showModal() { this.open = true; }, close() { this.open = false; } });
  return nodes.get(selector);
};
const document = { documentElement: { dataset: {} }, body: { classList: classList(), dataset: {} }, querySelector: node,
  querySelectorAll: () => [], getElementById: (id) => node(`#${id}`), addEventListener: (name, handler) => handlers.set(name, handler) };
let formValues = [];
let confirmCancellation = true;
let confirmationMessage = "";
const context = { document, FormData: class {
  entries() { return formValues; }
  get(name) { return formValues.find(([key]) => key === name)?.[1] ?? null; }
  getAll(name) { return formValues.filter(([key]) => key === name).map(([, value]) => value); }
}, localStorage: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} }, window: { scrollTo() {}, confirm(message) { confirmationMessage = message; return confirmCancellation; }, AdminAuth: { signIn: async () => {}, signOut: async () => {}, check: async () => true, getCatalog: async () => catalog, setOnExpired() {} } }, crypto: { randomUUID },
  setTimeout: (callback, delay) => { if (delay === 120) scheduledTimers.push(callback); return 1; }, clearTimeout() {}, Event: class { constructor(type) { this.type = type; } }, console };
context.window.matchMedia = () => ({ matches: coarsePointer });
for (let index = 0; index < files.length; index += 1) {
  const source = index === 2 ? files[index].replace(/\n\}\)\(\);\s*$/, "\n  globalThis.bookingFlowState = state;\n})();") : files[index];
  vm.runInNewContext(source, context, { filename: ["location-import.js", "course-import.js", "app.js"][index] });
}
node("#admin-login-form").elements = { email: { value: "admin@example.com" }, password: { value: "test-only" } };
await node("#admin-login-form").onsubmit({ preventDefault() {} });
node("#tutor-form").reset = () => {};
node("#tutor-form").elements = { namedItem: (name) => node(`#tutor-${name}`) };
node("#tutor-form").querySelectorAll = () => [];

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
for (const target of ["quick-lesson-start", "quick-lesson-end", "booking-start-2026-11-02", "form-time-time"]) {
  const input = node("#" + target);
  input.value = "09:00";
  input.min = "07:00";
  input.max = "22:00";
  input.dataset = { timeEnd: String(target.endsWith("end")) };
  input.closest = (selector) => selector === ".booking-date-row" && target.startsWith("booking-") ? { dataset: { date: "2026-11-02" } } : null;
  input.dispatchEvent = () => {};
  await click({ action: "pick-lesson-time", target });
  assert.equal(node("#lesson-time-dialog").open, true, "every entry opens the shared wheel");
  assert.match(node("#lesson-time-minutes").innerHTML, /data-value="59"/, "minute wheel includes the full range for free scrolling");
  const hourHtml = node("#lesson-time-hours").innerHTML;
  const minuteHtml = node("#lesson-time-minutes").innerHTML;
  node("#lesson-time-hours").scrollTop = 8 * 42;
  node("#lesson-time-hours").onscroll();
  node("#lesson-time-minutes").scrollTop = 37 * 42;
  node("#lesson-time-minutes").onscroll();
  assert.equal(node("#lesson-time-hours").innerHTML, hourHtml, "hour scroll does not rebuild the active column or interrupt momentum");
  assert.equal(node("#lesson-time-minutes").innerHTML, minuteHtml, "minute scroll does not rebuild the active column");
  await click({ action: "confirm-lesson-time" });
  assert.equal(input.value, "15:37", "multi-row flick position is saved consistently at every entry");
}
assert.equal(node("#lesson-time-dialog").onwheel, undefined, "native wheel scrolling is not intercepted");
assert.equal(node("#lesson-time-dialog").ontouchend, undefined, "finger release no longer forces a single step");
node("#quick-lesson-end").value = "21:59";
await click({ action: "pick-lesson-time", target: "quick-lesson-end" });
node("#lesson-time-hours").scrollTop = 15 * 42;
node("#lesson-time-hours").onscroll();
assert.doesNotMatch(node("#lesson-time-minutes").innerHTML, /data-value="1"/, "closing hour limits minutes to 00");
await click({ action: "confirm-lesson-time" });
assert.equal(node("#quick-lesson-end").value, "22:00", "end wheel still respects closing hours");
node("#quick-lesson-start").value = "09:00";
node("#quick-lesson-end").value = "10:00";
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
await click({ close: "quick-lesson-dialog" });
assert.match(node("#module-content").innerHTML, /id="schedule-add-date" type="date"/, "schedule plus uses the existing native calendar picker");
assert.doesNotMatch(node("#module-content").innerHTML, /id="schedule-add-date" type="date" value=/, "picker starts empty so confirming the currently shown date also triggers quick add");
handlers.get("change")({ target: { id: "schedule-add-date", value: "2026-11-18" } });
assert.equal(node("#quick-lesson-dialog").open, true, "confirming a date from the schedule plus opens quick add");
assert.equal(node("#quick-lesson-date").value, "18-Nov-2026", "the chosen calendar date is carried into quick add");
node("#quick-lesson-start").value = "18:00";
handlers.get("input")({ target: { id: "quick-lesson-start", value: "18:00", closest: () => null } });
assert.equal(node("#quick-lesson-end").value, "19:00", "editing the start time moves the end one hour later");
await click({ close: "quick-lesson-dialog" });
coarsePointer = true;
handlers.get("change")({ target: { id: "schedule-add-date", value: "" } });
handlers.get("focusout")({ target: { id: "schedule-add-date" } });
assert.equal(node("#quick-lesson-dialog").open, false, "resetting the mobile calendar does not open quick add");
handlers.get("change")({ target: { id: "schedule-add-date", value: "2026-11-19" } });
assert.equal(node("#quick-lesson-dialog").open, false, "selecting a day keeps the native mobile calendar unobscured");
handlers.get("focusout")({ target: { id: "schedule-add-date" } });
assert.equal(node("#quick-lesson-dialog").open, false, "the quick dialog waits for the native calendar to close");
scheduledTimers.shift()();
assert.equal(node("#quick-lesson-dialog").open, true, "confirming the mobile calendar opens quick add after dismissal");
assert.equal(node("#quick-lesson-date").value, "19-Nov-2026", "the confirmed mobile date reaches quick add");
coarsePointer = false;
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
assert.equal(node("#booking-dismiss-button").hidden, false, "a new booking keeps the dismiss button");
assert.equal(node("#booking-cancel-button").hidden, true, "a new booking cannot be deleted before it exists");
const bookingState = context.bookingFlowState.bookingDraft;
bookingState.month = new Date(2026, 0, 1);
await click({ action: "booking-month", delta: "0" });
for (let offset = 0; offset < 36; offset += 1) {
  const year = 2026 + Math.floor(offset / 12), month = offset % 12;
  const html = node("#booking-calendar-days").innerHTML;
  const centre = html.split('<div class="booking-calendar-page">')[1]?.split('</div></div>')[0] || "";
  const dates = [...centre.matchAll(/data-date="(\d{4}-\d\d-\d\d)"/g)].map((match) => match[1]);
  const first = new Date(year, month, 1);
  const beginning = new Date(year, month, 1 - first.getDay());
  assert.equal(node("#booking-month-label").textContent, `${year}年${month + 1}月`, "month label follows calculated month");
  assert.equal(dates.length, 42, "every month renders six complete Sunday-to-Saturday weeks");
  assert.equal(dates[0], [beginning.getFullYear(), String(beginning.getMonth() + 1).padStart(2, "0"), String(beginning.getDate()).padStart(2, "0")].join("-"), "first visible day is the Sunday before month start");
  assert.equal(dates[first.getDay()], `${year}-${String(month + 1).padStart(2, "0")}-01`, "first day sits under its real weekday");
  if (year === 2028 && month === 1) assert.ok(dates.includes("2028-02-29"), "leap-year February includes the 29th");
  if (offset < 35) await click({ action: "booking-month", delta: "1" });
}
bookingState.month = new Date(2026, 11, 1);
await click({ action: "booking-month", delta: "0" });
const swipeTrack = node("#booking-calendar-days");
swipeTrack.getBoundingClientRect = () => ({ width: 320 });
const swipeSurface = node("#booking-calendar-viewport");
swipeSurface.querySelector = () => swipeTrack;
const swipeTarget = { closest: (selector) => selector === ".booking-calendar-viewport" ? swipeSurface : null };
const bookingDialog = node("#booking-dialog");
bookingDialog.ontouchstart({ touches: [{ clientX: 260, clientY: 200 }], target: swipeTarget });
bookingDialog.ontouchmove({ touches: [{ clientX: 100, clientY: 202 }], preventDefault() {} });
assert.match(swipeTrack.style.transform, /translate3d\(-480px/, "calendar follows the finger during the swipe");
bookingDialog.ontouchend({ touches: [] });
swipeTrack.ontransitionend({ target: swipeTrack, propertyName: "transform" });
assert.equal(node("#booking-month-label").textContent, "2027年1月", "swipe advances into the next year");
assert.equal(swipeTrack.style.transform, "", "finished swipe removes the old pixel offset");
await new Promise((resolve) => setTimeout(resolve, 110));
await click({ action: "booking-date", date: "2027-01-15" });
assert.match(node("#booking-selected-count").textContent, /2/, "a date in the swiped-to month is immediately selectable");
await click({ action: "booking-date", date: "2027-01-15" });
bookingDialog.ontouchstart({ touches: [{ clientX: 260, clientY: 200 }], target: swipeTarget });
bookingDialog.ontouchmove({ touches: [{ clientX: 100, clientY: 202 }], preventDefault() {} });
bookingDialog.ontouchend({ touches: [] });
await click({ action: "booking-month", delta: "-1" });
swipeTrack.ontransitionend({ target: swipeTrack, propertyName: "transform" });
assert.equal(node("#booking-month-label").textContent, "2026年12月", "arrow and swipe share the same calendar state");
assert.equal(swipeTrack.style.transform, "", "a pending swipe cannot move the calendar again after an arrow redraw");
await new Promise((resolve) => setTimeout(resolve, 30));
bookingState.month = new Date(2026, 10, 1);
await click({ action: "booking-month", delta: "0" });
const lessonStart = node("#booking-start-2026-11-05");
lessonStart.value = "18:00";
handlers.get("input")({ target: { id: lessonStart.id || "booking-start-2026-11-05", value: "18:00", closest: (selector) => selector === ".booking-date-row" ? { dataset: { date: "2026-11-05" } } : null } });
assert.equal(node("#booking-end-2026-11-05").value, "19:00", "editing a booked day's start time moves its end exactly one hour later");
assert.match(node("#booking-groups").innerHTML, /請先選擇導師/, "course choices wait for a tutor");
handlers.get("input")({ target: { id: "booking-search", value: "測試導師", dataset: {}, closest: () => null } });
assert.match(node("#booking-groups").innerHTML, /data-action="booking-tutor"[^>]+data-value="t1"[^>]+aria-pressed="true"/, "searching one tutor selects that tutor automatically");
assert.match(node("#booking-groups").innerHTML, /課程甲/, "searching a tutor does not hide their permitted course");
await click({ action: "booking-tutor", group: "0", value: "t1" });
handlers.get("input")({ target: { id: "booking-search", value: "", dataset: {}, closest: () => null } });
await click({ action: "booking-add-tutor" });
assert.equal(node("#tutor-dialog").open, true, "booking add tutor opens the existing tutor form");
assert.equal(node("#booking-dialog").open, true, "unfinished booking stays open beneath the tutor form");
await click({ close: "tutor-dialog" });
assert.equal(node("#booking-dialog").open, true, "canceling tutor creation returns to booking");
await click({ action: "booking-add-tutor" });
formValues = [["id", ""], ["name", "新增測試導師"], ["phone", ""], ["hourlyRate", ""], ["email", ""], ["courseIds", "reference-0"]];
node("#tutor-form").onsubmit({ preventDefault() {} });
formValues = [];
assert.equal(node("#tutor-dialog").open, false, "saving tutor closes the tutor form");
assert.equal(node("#booking-dialog").open, true, "saving tutor returns to the unfinished booking");
assert.match(node("#booking-groups").innerHTML, /新增測試導師/, "new tutor appears immediately in booking choices");
assert.match(node("#booking-selected-count").textContent, /1/, "booking date survives tutor creation");
await click({ action: "booking-tutor", group: "0", value: "t1" });
assert.match(node("#booking-groups").innerHTML, /課程甲/, "tutor's permitted course appears");
const courseChip = node("#booking-groups").innerHTML.match(/<button[^>]*data-action="booking-course"[^>]*data-value="reference-0"[^>]*>([^<]*)<\/button>/);
assert.equal(courseChip?.[1], "課程甲", "booking course choice shows only the course name");
assert.equal((node("#booking-groups").innerHTML.match(/data-action="booking-course"/g) || []).length, 1, "tutor permission for one variant displays its course name once");
await click({ action: "booking-course", group: "0", value: "reference-0" });
assert.match(node("#booking-groups").innerHTML, /請先選擇學生地區/, "student choices wait for a pool filter");
await click({ action: "booking-course", group: "0", value: "reference-0" });
assert.match(node("#booking-groups").innerHTML, /請先選擇課程/, "clicking the selected course again clears it");
assert.doesNotMatch(node("#booking-groups").innerHTML, /data-action="booking-course"[^>]+aria-pressed="true"/, "cleared course is no longer selected");
await click({ action: "booking-tutor", group: "0", value: "t1" });
assert.match(node("#booking-groups").innerHTML, /請先選擇導師/, "tutor can be cleared after clearing the course");
await click({ action: "booking-tutor", group: "0", value: "t1" });
await click({ action: "booking-course", group: "0", value: "reference-0" });
await click({ action: "booking-filter-pool", group: "0", value: "pool:%E7%94%B2%E6%B3%B3%E6%B1%A0" });
assert.match(node("#booking-groups").innerHTML, /測試學生/, "student enrolled in the selected pool appears");
assert.match(node("#booking-groups").innerHTML, /不同年齡人數學生/, "same course name remains eligible across ages and class sizes");
assert.doesNotMatch(node("#booking-groups").innerHTML, /其他課程學生/, "a different course name remains ineligible");
assert.doesNotMatch(node("#booking-groups").innerHTML, /另一學生/, "student in a different pool stays hidden");
await click({ action: "booking-student", group: "0", value: "s1" });
await click({ action: "booking-student", group: "0", value: "s4" });
assert.match(node("#booking-groups").innerHTML, /data-action="booking-remove-student"[^>]+data-value="s1"/, "selected student moves to a removable class list");
await click({ action: "booking-remove-student", group: "0", value: "s1" });
assert.match(node("#booking-groups").innerHTML, /data-action="booking-student"[^>]+data-value="s1"/, "removed student returns to the pool choices");
await click({ action: "booking-student", group: "0", value: "s1" });
await click({ action: "booking-filter-pool", group: "0", value: "pool:%E4%B9%99%E6%B3%B3%E6%B1%A0" });
assert.match(node("#booking-groups").innerHTML, /另一學生/, "a second selected pool contributes more students");
await click({ action: "booking-student", group: "0", value: "s3" });
await click({ action: "booking-location", group: "0", value: "pool:%E4%B9%99%E6%B3%B3%E6%B1%A0" });
await click({ action: "booking-add-group" });
await click({ action: "booking-tutor", group: "1", value: "t2" });
await click({ action: "booking-course", group: "1", value: "reference-0" });
await click({ action: "booking-filter-pool", group: "1", value: "pool:%E7%94%B2%E6%B3%B3%E6%B1%A0" });
await click({ action: "booking-student", group: "1", value: "s2" });
await click({ action: "booking-date", date: "2026-11-12" });
assert.match(node("#booking-selected-count").textContent, /2/, "calendar supports multiple lesson dates");
handlers.get("change")({ target: { id: "booking-repeat-enabled", checked: true, matches: () => false } });
assert.equal(node("#booking-repeat-options").hidden, false, "weekly repeat options open on request");
assert.equal(context.bookingFlowState.bookingDraft.repeat.count, 4, "weekly repeat defaults to four occurrences");
assert.equal(Object.keys(context.bookingFlowState.bookingDraft.dates).length, 4, "four weekly dates are generated without duplicating manually selected dates");
await click({ action: "booking-repeat-day", day: "1" });
assert.equal(Object.keys(context.bookingFlowState.bookingDraft.dates).length, 8, "a second weekday adds four lessons");
handlers.get("change")({ target: { id: "booking-repeat-interval", value: "2", matches: () => false } });
assert.equal(Object.keys(context.bookingFlowState.bookingDraft.dates).length, 9, "fortnightly intervals keep four occurrences per weekday plus an independently selected date");
handlers.get("change")({ target: { id: "booking-repeat-enabled", checked: false, matches: () => false } });
assert.equal(Object.keys(context.bookingFlowState.bookingDraft.dates).length, 2, "turning off repetition restores only manually selected dates");
await click({ action: "booking-student", group: "0", value: "s5" });
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
assert.match(node("#booking-error").textContent, /須已報讀該課程/, "save rejects a student enrolled in a different course name");
await click({ action: "booking-remove-student", group: "0", value: "s5" });
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
const suite = JSON.parse(saved.get("swim-class-suite.v2"));
const students = JSON.parse(saved.get("swim-class-balance.v1"));
assert.equal(suite.lessonBookings.length, 4, "each class and date is saved as its own booking");
assert.deepEqual(suite.lessonBookings.map((item) => item.date).sort(), ["2026-11-05", "2026-11-05", "2026-11-12", "2026-11-12"]);
assert.deepEqual([...new Set(suite.lessonBookings.filter((item) => item.date === "2026-11-05").map((item) => item.tutorIds[0]))].sort(), ["t1", "t2"], "simultaneous classes use different tutors");
assert.equal(suite.lessonBookings[0].studentIds.length, 3, "one class can include students from different ages, class sizes and pools when the course name matches");
assert.equal(suite.lessonBookings[0].roomName, "乙泳池", "actual class location is independent of each student's preferred pool");
assert.equal(students[0].bookingManaged, true, "student next lesson is linked to the booking");
assert.equal(students[0].nextDate, "2026-11-05", "earliest booking becomes the next lesson");
assert.equal(students[3].bookingManaged, true, "same-name course student passes save validation despite different age and class size");
assert.equal(students[1].nextDate, "2026-11-10", "an existing next lesson remains scheduled");
assert.match(node("#module-content").innerHTML, /預約課堂/, "schedule displays saved booking");
assert.match(node("#module-content").innerHTML, /timeline-lane-1/, "simultaneous lessons receive distinct week-calendar lanes");
await click({ action: "edit-booking", id: suite.lessonBookings[0].id });
assert.equal(node("#lesson-detail-dialog").open, true, "existing class opens lesson details first");
assert.match(node("#lesson-detail-content").innerHTML, /點名 \/ 堂數資料/, "lesson details include attendance and student balance information");
await click({ action: "lesson-detail-edit" });
assert.equal(node("#booking-dismiss-button").hidden, true, "editing removes the old dismiss button from the footer");
assert.equal(node("#booking-cancel-button").hidden, false, "editing exposes cancel reservation in the footer");
assert.equal(node(".booking-search").hidden, true, "existing lesson editor hides search while quick add keeps it");
for (let index = 0; index < 4; index += 1) await click({ action: "booking-add-group" });
assert.equal(node("#booking-add-group").disabled, true, "a sixth class cannot be added to one booking slot");
assert.equal((node("#booking-groups").innerHTML.match(/class="booking-group-card"/g) || []).length, 5);
await click({ action: "booking-location", group: "0", value: "other-pool" });
assert.match(node("#booking-groups").innerHTML, /其他泳池/, "other location displays a floating input");
handlers.get("input")({ target: { matches: (selector) => selector === "[data-booking-other-name]", dataset: { group: "0" }, value: "新泳池", parentElement: { classList: classList() }, closest: () => null } });
await click({ action: "booking-add-location", group: "0" });
assert.equal(node("#form-dialog").open, true, "new location shortcut opens the existing pool form");
assert.match(node("#form-fields").innerHTML, /value="新泳池"/, "typed other pool name carries into the pool form");
formValues = Object.entries({ id: "", publicPool: "", privatePool: "新泳池", place: "主池", meetingPoint: "大門", cleaningDay: "星期一", maintenanceTime: "一月" });
await node("#dynamic-form").onsubmit({ preventDefault() {} });
assert.equal(node("#form-dialog").open, false, "saving the new pool closes its form");
assert.equal(node("#booking-dialog").open, true, "saving the new pool returns to the unfinished booking");
assert.match(node("#booking-groups").innerHTML, /data-action="booking-location"[^>]+data-value="pool-private:%E6%96%B0%E6%B3%B3%E6%B1%A0"[^>]+aria-pressed="true"/, "new private pool becomes the actual class location");
assert.match(node("#booking-groups").innerHTML, /測試學生/, "selected students remain in the booking draft after returning");
const cancelledId = suite.lessonBookings[0].id;
const beforeCancel = JSON.parse(saved.get("swim-class-balance.v1"));
confirmCancellation = false;
await click({ action: "cancel-editing-booking" });
assert.match(confirmationMessage, /不能復原/, "cancel reservation warns before deletion");
assert.equal(node("#booking-dialog").open, true, "declining the warning keeps the editor open");
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.length, 4, "declining the warning keeps every booking");
confirmCancellation = true;
await click({ action: "cancel-editing-booking" });
const afterCancelSuite = JSON.parse(saved.get("swim-class-suite.v2"));
const afterCancelStudents = JSON.parse(saved.get("swim-class-balance.v1"));
assert.equal(node("#booking-dialog").open, false, "confirmed cancellation closes the editor");
assert.equal(afterCancelSuite.lessonBookings.length, 3, "confirmed cancellation deletes only one reservation");
assert.equal(afterCancelSuite.lessonBookings.some((item) => item.id === cancelledId), false, "the edited reservation is removed");
assert.deepEqual(afterCancelStudents.map((item) => item.remaining), beforeCancel.map((item) => item.remaining), "cancelling an unfinished booking never deducts or invents a refund");
assert.equal(afterCancelStudents[0].nextDate, "2026-11-12", "the next booked lesson replaces the cancelled date");
const pastBookingId = afterCancelSuite.lessonBookings.find((item) => item.studentIds.includes("s1")).id;
await click({ action: "student-history", id: "s1" });
assert.match(node("#student-history-content").innerHTML, /已買課堂[\s\S]*已編排課堂[\s\S]*已出席課堂[\s\S]*缺席課堂 \(扣堂\)[\s\S]*已請假課堂[\s\S]*剩餘課堂/, "history shows the six figures in order");
assert.match(node("#student-history-content").innerHTML, /2026-11-12/, "history includes previously booked class dates");
assert.match(node("#student-history-content").innerHTML, /student-history-row-date"><strong>2026-11-12<\/strong><span class="student-history-badge is-pending">未點名<\/span>/, "unmarked classes carry the red badge beside their date");
assert.match(node("#student-history-content").innerHTML, /data-booking-id="[^"]+" role="button"[\s\S]*data-action="history-mark-present"[\s\S]*data-action="history-mark-absent"/, "the whole row opens details while separate buttons mark pending attendance");
assert.doesNotMatch(node("#student-history-content").innerHTML, /data-action="history-open-booking"|>查看<|>點名</, "the old view button and grey status copy are removed");
await click({ action: "history-open-booking", id: pastBookingId });
const fromHistory = node("#lesson-detail-content").innerHTML;
assert.match(fromHistory, /日期[\s\S]*2026年11月12日 \(星期四\)[\s\S]*時間[\s\S]*導師[\s\S]*泳池地點[\s\S]*學生/, "lesson detail shows the weekday and tutor and pool before students");
assert.doesNotMatch(fromHistory, /id="lesson-detail-type"/, "global lesson type selector is removed");
await click({ action: "edit-booking", id: pastBookingId });
assert.equal(node("#lesson-detail-content").innerHTML, fromHistory, "history and timetable open the same lesson detail page");
await click({ action: "lesson-status", id: "s1", value: "present" });
await click({ action: "lesson-detail-save" });
const markedStudent = JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "s1");
assert.equal(markedStudent.remaining, 3, "attendance deducts one prepaid lesson");
assert.equal(markedStudent.history.filter((entry) => entry.bookingId === pastBookingId && entry.type === "completed").length, 1, "attendance adds one completed history entry");
await click({ action: "student-history", id: "s1" });
assert.match(node("#student-history-content").innerHTML, /已出席課堂<strong>1 堂/, "saved attendance immediately updates attended lesson total");
assert.match(node("#student-history-content").innerHTML, /student-history-badge is-present">出席/, "marked attendance replaces both action buttons with a green badge");
await click({ action: "history-mark-present", id: pastBookingId, studentId: "s1" });
assert.match(node("#student-history-content").innerHTML, /student-history-badge is-pending">未點名/, "clicking attended again restores unmarked status");
assert.equal(JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "s1").remaining, 4, "undoing attendance refunds the lesson once");
await click({ action: "history-mark-absent", id: pastBookingId, studentId: "s1" });
await click({ action: "history-absence-choice", value: "leave" });
assert.match(node("#student-history-content").innerHTML, /student-history-badge is-leave">請假/, "absence choice can mark leave without deduction");
await click({ action: "history-mark-absent", id: pastBookingId, studentId: "s1" });
assert.match(node("#student-history-content").innerHTML, /student-history-badge is-pending">未點名/, "clicking absence again restores unmarked status");
await click({ action: "history-mark-present", id: pastBookingId, studentId: "s1" });
await click({ action: "history-open-booking", id: pastBookingId });
await click({ action: "lesson-detail-save" });
assert.equal(node("#student-history-dialog").open, true, "saving lesson details opened from history returns to the same student's history");
await click({ action: "edit-booking", id: pastBookingId });
await click({ action: "lesson-detail-save" });
assert.equal(JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "s1").remaining, 3, "saving unchanged attendance does not deduct twice");
await click({ action: "add-lesson" });
node("#quick-lesson-date").value = "20-Nov-2026";
node("#quick-lesson-start").value = "14:00";
node("#quick-lesson-end").value = "15:00";
handlers.get("submit")({ target: { id: "quick-lesson-form" }, preventDefault() {} });
handlers.get("input")({ target: { id: "booking-search", value: "測試學生", dataset: {}, closest: () => null } });
const studentSearchHtml = node("#booking-groups").innerHTML;
assert.match(studentSearchHtml, /data-action="booking-tutor"[^>]+data-value="t1"[^>]+aria-pressed="true"/, "searching one student selects a permitted tutor");
assert.match(studentSearchHtml, /data-action="booking-course"[^>]+aria-pressed="true"/, "searching one student selects their enrolled course");
assert.match(studentSearchHtml, /data-action="booking-filter-pool"[^>]+aria-pressed="true"/, "searching one student selects their preferred pool");
assert.match(studentSearchHtml, /data-action="booking-student"[^>]+data-value="s1"/, "searching a student leaves them available for manual addition");
await click({ action: "booking-tutor", group: "0", value: "t2" });
assert.match(node("#booking-groups").innerHTML, /data-action="booking-tutor"[^>]+data-value="t2"[^>]+aria-pressed="true"/, "a second tutor can join a compatible class");
await click({ action: "booking-student", group: "0", value: "s6" });
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
const unpaidBooking = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.date === "2026-11-20");
assert.equal(unpaidBooking.tutorIds.length, 2, "a new booking saves two compatible tutors");
await click({ action: "edit-booking", id: unpaidBooking.id });
const paymentLayout = node("#lesson-detail-content").innerHTML;
assert.match(paymentLayout, /<section class="lesson-student-fees"><div class="lesson-fees-heading"><h3>課堂費用<\/h3>[\s\S]*未繳費學生[\s\S]*HK\$250/, "a single enrolled course shows its per-lesson price below attendance");
assert.match(paymentLayout.split('<section class="lesson-student-balances">')[0], /lesson-detail-student-row[\s\S]*lesson-type-badge[^>]*>正常課堂<\/span>/, "student lesson type is shown as a single read-only badge");
assert.doesNotMatch(paymentLayout, /data-action="lesson-student-type"/, "lesson type cannot be changed manually");
assert.doesNotMatch(paymentLayout.split('<section class="lesson-student-balances">')[0], /lesson-unpaid-tag|lesson-pay-button/, "payment warning and action are absent from the upper student list");
assert.match(paymentLayout, /lesson-balance-head"><div class="lesson-balance-identity">[\s\S]*未繳費學生[\s\S]*lesson-balance-actions[\s\S]*data-action="lesson-invoice" data-id="s6"/, "student name and payment action share one balance row");
assert.doesNotMatch(paymentLayout, /需繳款/, "the red payment warning no longer takes space in the attendance row");
assert.match(paymentLayout, /<section class="lesson-student-balances"><h3>點名 \/ 堂數資料<\/h3>/, "attendance and lesson balance share one heading");
assert.doesNotMatch(paymentLayout, /<section class="lesson-attendance">/, "the old attendance section is removed");
assert.match(paymentLayout, /data-action="lesson-invoice" data-id="s6"[\s\S]*lesson-attendance-segment[\s\S]*data-action="lesson-status" data-id="s6" data-value="present"[^>]*>出席<\/button><button[^>]*data-action="lesson-status" data-id="s6" data-value="absent"[^>]*>缺席<\/button>/, "payment sits left of the clean two-part attendance control in each student's balance row");
const balanceStudent = context.bookingFlowState.students.find((item) => item.id === "s6");
const originalRemaining = balanceStudent.remaining;
balanceStudent.remaining = 1;
await click({ action: "lesson-balance-toggle", id: "s6" });
assert.match(node("#lesson-detail-content").innerHTML, /data-action="lesson-invoice" data-id="s6"/, "one remaining lesson triggers the payment warning");
balanceStudent.remaining = 2;
await click({ action: "lesson-balance-toggle", id: "s6" });
assert.doesNotMatch(node("#lesson-detail-content").innerHTML, /data-action="lesson-invoice" data-id="s6"/, "two remaining lessons do not trigger the payment warning");
balanceStudent.unpaidLessons = 1;
await click({ action: "lesson-balance-toggle", id: "s6" });
assert.match(node("#lesson-detail-content").innerHTML, /data-action="lesson-invoice" data-id="s6"/, "an overdue lesson keeps the payment warning visible even with two remaining lessons");
balanceStudent.unpaidLessons = 0;
balanceStudent.remaining = originalRemaining;
await click({ action: "lesson-balance-toggle", id: "s6" });
await click({ action: "lesson-invoice", id: "s6" });
assert.match(node("#receipt-content").innerHTML, /課程甲[\s\S]*課堂日期：2026-11-20[\s\S]*建議續購 1 堂 × HK\$250[\s\S]*續費參考合計[\s\S]*HK\$250/, "renewal receipt uses the selected course, date and this student's enrolled price");
const lessonInvoice = node("#receipt-content").innerHTML;
await click({ close: "receipt-dialog" });
await click({ action: "student-invoice", id: "s6" });
assert.equal(node("#receipt-content").innerHTML, lessonInvoice, "student-card payment opens the same receipt as lesson-detail payment");
await click({ close: "receipt-dialog" });
balanceStudent.enrollments.push({ id: "e6b", courseName: "課程甲", classSize: "1:2", ageGroup: "6 - 11", netFee: 390 });
await click({ action: "edit-booking", id: unpaidBooking.id });
assert.match(node("#lesson-detail-content").innerHTML, /data-action="lesson-fee-select" data-id="s6" data-value="e6b"[^>]*>1:2 · HK\$390/, "multiple prices for the same course offer a class-size choice");
await click({ action: "lesson-fee-select", id: "s6", value: "e6b" });
assert.match(node("#lesson-detail-content").innerHTML, /HK\$390[\s\S]*data-action="lesson-fee-edit" data-id="s6"/, "selected price is shown alone with an edit button");
await click({ action: "lesson-detail-save" });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.id === unpaidBooking.id).studentFeeSelections.s6.fee, 390, "selected price persists with the booking");
await click({ action: "student-invoice", id: "s6" });
assert.match(node("#receipt-content").innerHTML, /HK\$390/, "invoice uses the chosen per-lesson price");
await click({ close: "receipt-dialog" });
await click({ action: "edit-booking", id: unpaidBooking.id });
await click({ action: "lesson-fee-edit", id: "s6" });
assert.match(node("#lesson-detail-content").innerHTML, /data-action="lesson-fee-clear"/, "edit reopens all options and permits leaving the price undecided");
await click({ action: "lesson-fee-clear", id: "s6" });
await click({ action: "lesson-detail-save" });
await click({ action: "student-invoice", id: "s6" });
assert.match(node("#receipt-content").innerHTML, /單價待確認/, "ambiguous unselected prices remain unbilled pending confirmation");
await click({ close: "receipt-dialog" });
balanceStudent.enrollments.pop();
const unbookedStudent = { id: "unbooked", name: "未編課堂學生", history: [], enrollments: [], prepaid: 0, remaining: 0 };
context.bookingFlowState.students.push(unbookedStudent);
await click({ action: "student-invoice", id: unbookedStudent.id });
assert.equal(node("#invoice-missing-class-dialog").open, true, "unbooked student sees the missing-class notice");
assert.equal(node("#receipt-dialog").open, false, "unbooked student does not open a receipt");
await click({ close: "invoice-missing-class-dialog" });
context.bookingFlowState.students.pop();
const oldHistory = balanceStudent.history.slice(), oldEnrollments = balanceStudent.enrollments.slice();
const secondCourseBooking = { ...unpaidBooking, id: "second-course-booking", date: "2026-11-21", courseId: "", courseName: "課程乙",
  studentIds: ["s6"], studentCourses: { s6: { courseId: "", courseName: "課程乙", ageGroup: "6 - 11", classSize: "1:1" } } };
context.bookingFlowState.suite.lessonBookings.push(secondCourseBooking);
balanceStudent.enrollments.push({ courseName: "課程乙", ageGroup: "6 - 11", classSize: "1:1", firstDate: "2026-11-01", netFee: 375 });
balanceStudent.history = [
  { type: "completed", bookingId: secondCourseBooking.id, lessonDate: secondCourseBooking.date, lessonTime: "14:00" },
  { type: "completed", bookingId: unpaidBooking.id, lessonDate: unpaidBooking.date, lessonTime: "14:00" }
];
balanceStudent.unpaidLessons = 2;
await click({ action: "student-invoice", id: "s6" });
const multiCourseReceipt = node("#receipt-content").innerHTML;
assert.match(multiCourseReceipt, /課程甲[\s\S]*欠 1 堂 × HK\$250/, "first unpaid course uses its own fee");
assert.match(multiCourseReceipt, /課程乙[\s\S]*欠 1 堂 × HK\$375/, "second unpaid course uses its own fee");
assert.match(multiCourseReceipt, /待繳合計[\s\S]*HK\$625/, "two course subtotals sum to the amount due");
assert.match(multiCourseReceipt, /欠堂按最近已完成課堂分配，請核對課程及日期/, "receipt discloses how aggregate overdue lessons are allocated");
await click({ close: "receipt-dialog" });
delete balanceStudent.enrollments[1].netFee;
await click({ action: "student-invoice", id: "s6" });
assert.match(node("#receipt-content").innerHTML, /課程乙[\s\S]*單價待確認[\s\S]*待繳合計[\s\S]*待確認/, "missing student-specific fee is not replaced with a generic course price");
await click({ close: "receipt-dialog" });
balanceStudent.unpaidLessons = 3;
await click({ action: "student-invoice", id: "s6" });
assert.match(node("#receipt-content").innerHTML, /未能辨識課程[\s\S]*待繳合計[\s\S]*待確認/, "unmatched older debt is flagged instead of assigned to the wrong course");
await click({ close: "receipt-dialog" });
balanceStudent.history = oldHistory;
balanceStudent.enrollments = oldEnrollments;
balanceStudent.unpaidLessons = 0;
context.bookingFlowState.suite.lessonBookings.pop();
await click({ action: "edit-booking", id: unpaidBooking.id });
await click({ action: "lesson-status", id: "s6", value: "present" });
await click({ action: "lesson-detail-save" });
const unpaidStudent = JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "s6");
assert.equal(unpaidStudent.unpaidLessons, 1, "attending without prepaid credit records one payable lesson");
assert.equal(unpaidStudent.remaining, 0, "unpaid attendance never creates a negative remaining balance");
await click({ action: "student-history", id: "s6" });
assert.match(node("#student-history-content").innerHTML, /需繳費：1 堂/, "history surfaces the unpaid lesson count");
await click({ action: "student-history", id: "s3" });
await click({ action: "history-open-booking", id: pastBookingId });
const attendanceHtml = () => node("#lesson-detail-content").innerHTML;
assert.doesNotMatch(attendanceHtml(), /data-action="lesson-student-type"/, "normal and makeup badges have no manual selection action");
await click({ action: "lesson-detail-save" });
await click({ action: "edit-booking", id: pastBookingId });
assert.doesNotMatch(attendanceHtml(), /data-lesson-note="s3"|data-lesson-deduct="s3"|data-action="lesson-makeup" data-id="s3"/, "absence options start hidden");
assert.doesNotMatch(attendanceHtml(), /lesson-attend-leave/, "redundant leave button is removed");
await click({ action: "lesson-status", id: "s3", value: "present" });
assert.match(attendanceHtml(), /lesson-attend-present is-active[^>]*data-id="s3"/, "present button remains highlighted");
await click({ action: "lesson-status", id: "s3", value: "present" });
assert.doesNotMatch(attendanceHtml(), /lesson-attend-present is-active[^>]*data-id="s3"/, "second present click restores unmarked state");
await click({ action: "lesson-status", id: "s3", value: "absent" });
assert.match(attendanceHtml(), /lesson-attend-absent is-active[^>]*data-id="s3"/, "absent button is highlighted");
assert.match(attendanceHtml(), /data-lesson-note="s3"[\s\S]*data-lesson-deduct="s3"[\s\S]*data-lesson-leave="s3"[\s\S]*data-action="lesson-makeup"/, "absence options appear below the buttons in order");
assert.doesNotMatch(attendanceHtml(), /lesson-makeup-days/, "calendar is hidden before selecting reschedule");
await click({ action: "lesson-status", id: "s3", value: "absent" });
assert.doesNotMatch(attendanceHtml(), /data-lesson-note="s3"/, "second absent click hides absence options");
await click({ action: "lesson-status", id: "s3", value: "absent" });
handlers.get("input")({ target: { id: "", dataset: { lessonNote: "s3" }, value: "請假待補" } });
handlers.get("input")({ target: { id: "", dataset: { lessonLeave: "s3" }, checked: true } });
await click({ action: "lesson-detail-save" });
let absenceStudent = JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "s3");
assert.equal(absenceStudent.remaining, 4, "absence without deduct leaves prepaid balance unchanged");
assert.equal(absenceStudent.history.filter((entry) => entry.bookingId === pastBookingId && entry.type === "completed").length, 0, "unpaid absence is not completed");
await click({ action: "edit-booking", id: pastBookingId });
handlers.get("input")({ target: { id: "", dataset: { lessonDeduct: "s3" }, checked: true } });
assert.equal(context.bookingFlowState.lessonDetail.attendance.s3.leave, false, "deducting an absence clears the leave marker before saving");
await click({ action: "lesson-detail-save" });
absenceStudent = JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "s3");
assert.equal(absenceStudent.remaining, 3, "deduct switch charges absence after clearing the leave marker");
assert.equal(absenceStudent.history.filter((entry) => entry.bookingId === pastBookingId && entry.type === "completed").length, 1, "deducted absence increments completed lessons");
await click({ action: "edit-booking", id: pastBookingId });
await click({ action: "lesson-status", id: "s3", value: "absent" });
await click({ action: "lesson-detail-save" });
absenceStudent = JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "s3");
assert.equal(absenceStudent.remaining, 4, "clearing a saved attendance mark refunds its deducted lesson");
assert.equal(absenceStudent.history.filter((entry) => entry.bookingId === pastBookingId && entry.type === "completed").length, 0, "clearing attendance removes it from completed total");
await click({ action: "edit-booking", id: pastBookingId });
await click({ action: "lesson-status", id: "s4", value: "absent" });
await click({ action: "lesson-makeup", id: "s4" });
assert.match(attendanceHtml(), /lesson-makeup-days[\s\S]*id="lesson-makeup-date"/, "reschedule button opens inline calendar above date and times");
assert.doesNotMatch(attendanceHtml(), /id="lesson-makeup-date"[^>]*type="date"/, "reschedule does not launch a native date popup");
assert.match(attendanceHtml(), /type="text" inputmode="numeric" data-time-input id="lesson-makeup-start"/, "makeup start uses a 24-hour text field");
assert.match(attendanceHtml(), /type="text" inputmode="numeric" data-time-input data-time-end="true" id="lesson-makeup-end"/, "makeup end uses a 24-hour text field");
await click({ action: "lesson-makeup-date", date: "2026-11-19" });
assert.match(attendanceHtml(), /id="lesson-makeup-date">2026-11-19/, "calendar choice updates makeup date");
handlers.get("input")({ target: { id: "lesson-makeup-start", dataset: {}, value: "12:00" } });
handlers.get("input")({ target: { id: "lesson-makeup-end", dataset: {}, value: "13:00" } });
await click({ action: "lesson-makeup", id: "s4" });
assert.doesNotMatch(attendanceHtml(), /lesson-makeup-days/, "second reschedule click hides calendar and fields");
await click({ action: "lesson-makeup", id: "s4" });
await click({ action: "lesson-makeup-date", date: "2026-11-19" });
await click({ action: "lesson-detail-save" });
let makeupBooking = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.date === "2026-11-19" && item.studentIds.includes("s4"));
assert.equal(makeupBooking?.start, "12:00", "selected date and start time create the makeup lesson");
assert.equal(makeupBooking?.end, "13:00", "selected end time is saved");
assert.deepEqual(makeupBooking?.studentDiscounts, {}, "a new makeup lesson starts without copying any discount from the original lesson");
await click({ action: "edit-booking", id: makeupBooking.id });
assert.match(attendanceHtml(), /lesson-type-badge[^>]*>補堂<\/span>/, "a lesson created by the reschedule flow automatically shows the makeup badge");
assert.doesNotMatch(attendanceHtml(), /data-action="lesson-student-type"/, "the makeup badge is also read-only");
await click({ close: "lesson-detail-dialog" });
assert.equal(JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "s4").remaining, 4, "scheduled makeup does not deduct the original absence");
await click({ action: "edit-booking", id: pastBookingId });
await click({ action: "lesson-makeup", id: "s4" });
assert.match(attendanceHtml(), /id="lesson-makeup-date">2026-11-19/, "existing makeup date can be reviewed");
await click({ action: "lesson-makeup", id: "s4" });
assert.match(confirmationMessage, /取消已安排的補堂/, "cancelling a saved makeup asks before removing its booking");
await click({ action: "lesson-detail-save" });
makeupBooking = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.date === "2026-11-19" && item.studentIds.includes("s4"));
assert.equal(makeupBooking, undefined, "confirmed makeup cancellation removes the linked booking");
await click({ action: "edit-booking", id: pastBookingId });
await click({ action: "lesson-makeup", id: "s4" });
const lessonDialog = node("#lesson-detail-dialog");
lessonDialog.ontouchstart({ touches: [{ clientX: 210, clientY: 300 }], target: { closest: (selector) => selector === ".lesson-makeup-calendar" ? {} : null } });
lessonDialog.ontouchmove({ touches: [{ clientX: 100, clientY: 302 }], preventDefault() {} });
lessonDialog.ontouchend({ touches: [] });
assert.match(attendanceHtml(), /2026年12月/, "swiping left advances the inline makeup calendar by one month");
lessonDialog.ontouchstart({ touches: [{ clientX: 100, clientY: 300 }], target: { closest: (selector) => selector === ".lesson-makeup-calendar" ? {} : null } });
lessonDialog.ontouchmove({ touches: [{ clientX: 210, clientY: 302 }], preventDefault() {} });
lessonDialog.ontouchend({ touches: [] });
assert.match(attendanceHtml(), /2026年11月/, "swiping right returns to the previous month");
await click({ close: "lesson-detail-dialog" });
const historyBaseStudent = context.bookingFlowState.students.find((item) => item.id === "s5");
const historyBaseBooking = context.bookingFlowState.suite.lessonBookings.find((item) => item.id === pastBookingId);
for (const [index, id] of ["history-present", "history-leave", "history-deduct"].entries()) {
  context.bookingFlowState.students.push({ ...historyBaseStudent, id, name: id, prepaid: 1, remaining: 1, unpaidLessons: 0, history: [] });
  context.bookingFlowState.suite.lessonBookings.push({ ...historyBaseBooking, id: "booking-" + id, date: "2026-12-0" + (index + 1), studentIds: [id], attendance: {} });
}
await click({ action: "student-history", id: "history-present" });
await handlers.get("click")({ target: { closest: (selector) => selector === "button" ? null : selector === ".student-history-row[data-booking-id]" ? { dataset: { bookingId: "booking-history-present" } } : null } });
assert.equal(node("#lesson-detail-dialog").open, true, "clicking the history card opens the shared lesson detail");
await click({ close: "lesson-detail-dialog" });
assert.equal(node("#student-history-dialog").open, true, "closing lesson details returns to the same student's history");
await click({ action: "history-mark-present", id: "booking-history-present", studentId: "history-present" });
assert.equal(node("#student-history-dialog").open, true, "quick attendance keeps the student's history open");
assert.match(node("#student-history-content").innerHTML, /已出席課堂<strong>1 堂[\s\S]*缺席課堂 \(扣堂\)<strong>0 堂[\s\S]*剩餘課堂<strong>0 堂/, "quick present mark updates attendance and remaining counts");
assert.match(node("#student-history-content").innerHTML, /student-history-badge is-present">出席/, "quick present mark replaces action buttons with the green badge");
assert.doesNotMatch(node("#student-history-content").innerHTML, /student-history-desktop-actions/, "desktop history uses the same single attendance badge as mobile");
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.id === "booking-history-present").attendance["history-present"].status, "present", "quick present mark persists to the shared lesson detail");
await click({ action: "student-history", id: "history-leave" });
await click({ action: "history-mark-absent", id: "booking-history-leave", studentId: "history-leave" });
assert.equal(node("#history-absence-dialog").open, true, "quick absence asks whether to leave or deduct");
await click({ action: "history-absence-choice", value: "leave" });
assert.match(node("#student-history-content").innerHTML, /已請假課堂<strong>1 堂[\s\S]*剩餘課堂<strong>1 堂/, "leave without deduction increments leave only");
assert.match(node("#student-history-content").innerHTML, /student-history-badge is-leave">請假/, "leave selection shows the purple badge");
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.id === "booking-history-leave").attendance["history-leave"].leave, true, "quick leave choice persists to the shared lesson detail");
await click({ action: "student-history", id: "history-deduct" });
await click({ action: "history-mark-absent", id: "booking-history-deduct", studentId: "history-deduct" });
await click({ action: "history-absence-choice", value: "deduct" });
assert.match(node("#student-history-content").innerHTML, /缺席課堂 \(扣堂\)<strong>1 堂[\s\S]*已請假課堂<strong>0 堂[\s\S]*剩餘課堂<strong>0 堂/, "deducted absence increments only its own count");
assert.match(node("#student-history-content").innerHTML, /student-history-badge is-absent">缺席/, "deducted absence shows the red badge");
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.id === "booking-history-deduct").attendance["history-deduct"].deduct, true, "quick deducted absence persists to the shared lesson detail");
await click({ action: "student-quick-add", id: "s1" });
assert.equal(node("#quick-lesson-dialog").open, true, "student card shortcut opens the shared quick add dialog");
node("#quick-lesson-date").value = "25-Nov-2026";
node("#quick-lesson-start").value = "14:00";
node("#quick-lesson-end").value = "15:00";
handlers.get("submit")({ target: { id: "quick-lesson-form" }, preventDefault() {} });
assert.match(node("#booking-groups").innerHTML, /data-action="booking-remove-student"[^>]+data-value="s1"/, "quick add preselects the card's student in the booking form");
await click({ close: "booking-dialog" });
await click({ action: "student-quick-add", id: "s1" });
const quickDefaults = [node("#quick-lesson-date").value, node("#quick-lesson-start").value, node("#quick-lesson-end").value];
await click({ close: "quick-lesson-dialog" });
const shortcutStudent = context.bookingFlowState.students.find((item) => item.id === "s1");
context.bookingFlowState.students.push({ ...shortcutStudent, id: "history-shortcut", history: [] });
for (const [date, id] of [["2026-09-15", "first"], ["2026-12-01", "last"]]) {
  context.bookingFlowState.suite.lessonBookings.push({ ...historyBaseBooking, id: "shortcut-" + id, date,
    start: "19:00", end: "20:00", studentIds: ["history-shortcut"], attendance: {} });
}
await click({ action: "student-history", id: "history-shortcut" });
await click({ action: "history-add-lesson" });
assert.equal(node("#history-add-next").textContent, "新增 2026-12-08 (星期二) 19:00-20:00 課堂", "next option follows the latest scheduled class");
assert.equal(node("#history-add-previous").textContent, "新增 2026-09-08 (星期二) 19:00-20:00 課堂", "backdate option precedes the first scheduled class");
await click({ action: "history-add-choice", value: "next" });
assert.deepEqual(Object.keys(context.bookingFlowState.bookingDraft.dates), ["2026-12-08"], "next option opens the booking form on the right date");
await click({ close: "booking-dialog" });
await click({ action: "student-history", id: "history-shortcut" });
await click({ action: "history-add-lesson" });
await click({ action: "history-add-choice", value: "previous" });
assert.deepEqual(Object.keys(context.bookingFlowState.bookingDraft.dates), ["2026-09-08"], "backdate option opens the booking form before the earliest class");
await click({ close: "booking-dialog" });
await click({ action: "student-history", id: "history-shortcut" });
await click({ action: "history-add-lesson" });
await click({ action: "history-add-choice", value: "other" });
assert.equal(node("#quick-lesson-dialog").open, true, "other date opens quick add");
assert.equal(context.bookingFlowState.quickLessonStudentId, "history-shortcut", "other date retains the same student");
assert.deepEqual([node("#quick-lesson-date").value, node("#quick-lesson-start").value, node("#quick-lesson-end").value], quickDefaults, "other date keeps quick add defaults");
const sharedLesson = { id: "shared-pool-lesson", date: "2027-01-05", start: "19:00", end: "20:00",
  courseId: "reference-0", courseName: "課程甲", tutorIds: ["t1"], studentIds: ["s1", "s2", "s4", "s6"],
  roomId: "pool:%E7%94%B2%E6%B3%B3%E6%B1%A0", roomName: "甲泳池", attendance: { s1: { status: "present" } } };
context.bookingFlowState.suite.lessonBookings.push(sharedLesson);
const makeJoiningDraft = (date, roomId) => ({ editingId: "", groups: [{ courseId: "reference-0", courseName: "課程甲",
  tutorIds: new Set(["t1"]), studentIds: new Set(["s3"]), roomId, roomName: "" }],
  dates: { [date]: { start: "19:00", end: "20:00" } } });
context.bookingFlowState.bookingDraft = makeJoiningDraft("2027-01-05", sharedLesson.roomId);
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
let joinedLessons = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.filter((item) => item.date === "2027-01-05");
assert.equal(joinedLessons.length, 1, "same tutor, time and pool joins the existing class instead of creating a second booking");
assert.deepEqual(joinedLessons[0].studentIds, ["s1", "s2", "s4", "s6", "s3"], "the fifth student joins the existing group's student list");
assert.deepEqual(joinedLessons[0].attendance.s1, { status: "present" }, "joining preserves existing attendance");
const otherCourseLesson = { ...sharedLesson, id: "other-course-lesson", date: "2027-01-06", studentIds: ["s1"], attendance: {} };
context.bookingFlowState.suite.lessonBookings.push(otherCourseLesson);
context.bookingFlowState.suite.accounts.find((item) => item.id === "t1").courseIds.push("reference-3");
context.bookingFlowState.bookingDraft = { ...makeJoiningDraft("2027-01-06", sharedLesson.roomId), groups: [{
  courseId: "reference-3", courseName: "課程乙", tutorIds: new Set(["t1"]), studentIds: new Set(["s5"]),
  roomId: sharedLesson.roomId, roomName: "甲泳池" }] };
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
const mixedCourseLessons = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.filter((item) => item.date === "2027-01-06");
assert.equal(mixedCourseLessons.length, 1, "a different enrolled course still joins the same tutor, time and pool");
assert.deepEqual(mixedCourseLessons[0].studentIds, ["s1", "s5"], "joining retains both students in one class");
const overlappingLesson = { ...sharedLesson, id: "overlapping-lesson", date: "2027-01-07", start: "10:00", end: "11:00", attendance: {} };
context.bookingFlowState.suite.lessonBookings.push(overlappingLesson);
context.bookingFlowState.bookingDraft = makeJoiningDraft("2027-01-07", sharedLesson.roomId);
context.bookingFlowState.bookingDraft.dates["2027-01-07"] = { start: "09:30", end: "10:30" };
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
const overlappingSaved = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.filter((item) => item.date === "2027-01-07");
assert.equal(overlappingSaved.length, 1, "overlapping same-tutor and same-pool slots form one class");
assert.deepEqual([overlappingSaved[0].start, overlappingSaved[0].end], ["09:30", "11:00"], "class spans all students' slots");
assert.deepEqual(overlappingSaved[0].studentSlots.s3, { start: "09:30", end: "10:30" }, "new student's own time remains intact");
assert.deepEqual(overlappingSaved[0].studentSlots.s1, { start: "10:00", end: "11:00" }, "existing students retain their own time");
await click({ action: "edit-booking", id: "overlapping-lesson" });
assert.match(node("#lesson-detail-content").innerHTML, /重疊時段[\s\S]*10:00 – 10:30：5 位學生同時上課/, "lesson detail shows the half-hour overlap");
assert.match(node("#lesson-detail-content").innerHTML, /09:30 – 10:30/, "lesson detail shows the new student's time");
await click({ close: "lesson-detail-dialog" });
context.bookingFlowState.bookingDraft = makeJoiningDraft("2027-01-05", "pool:%E4%B9%99%E6%B3%B3%E6%B1%A0");
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
assert.match(node("#booking-error").textContent, /導師已在.*甲泳池.*不同泳池/, "same tutor at another pool gives a clear scheduling warning");
joinedLessons = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.filter((item) => item.date === "2027-01-05");
assert.equal(joinedLessons.length, 1, "rejected cross-pool booking leaves the existing class intact");
const editedStudent = context.bookingFlowState.students.find((item) => item.id === "s1");
const remainingBeforeCourseEdit = editedStudent.remaining;
editedStudent.history.push({ id: "course-edit-history", bookingId: "booking-course-edit", type: "completed",
  attendanceStatus: "present", lessonDate: "2026-11-19", courseId: "reference-0", courseName: "課程甲" });
context.bookingFlowState.suite.lessonBookings.push({ id: "booking-course-edit", date: "2026-11-19", start: "11:00", end: "12:00",
  courseId: "reference-0", courseName: "課程甲", tutorIds: ["t1"], studentIds: ["s1"],
  studentCourses: { s1: { courseId: "reference-0", courseName: "課程甲" } },
  roomId: sharedLesson.roomId, roomName: "甲泳池", attendance: { s1: { status: "present", charged: true } } });
await click({ action: "edit-booking", id: "booking-course-edit" });
await click({ action: "lesson-detail-edit" });
await click({ action: "booking-course", group: "0", value: "reference-3" });
assert.match(node("#booking-groups").innerHTML, /data-action="booking-student"[^>]+data-value="s1"/, "the original student remains selectable when correcting an attended booking's course");
await click({ action: "booking-student", group: "0", value: "s1" });
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
assert.equal(node("#booking-error").textContent, "", "course correction can be saved without deleting the attended booking");
const correctedBooking = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.id === "booking-course-edit");
const correctedStudent = JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "s1");
assert.equal(correctedBooking.courseName, "課程乙", "booking uses the newly selected course");
assert.equal(correctedBooking.studentCourses.s1.courseName, "課程乙", "per-student course metadata changes with the booking");
assert.equal(correctedBooking.attendance.s1.status, "present", "course correction keeps the attendance mark");
assert.equal(correctedStudent.history.find((entry) => entry.bookingId === "booking-course-edit").courseName, "課程乙", "saved attendance history uses the corrected course");
assert.equal(correctedStudent.remaining, remainingBeforeCourseEdit, "course correction does not charge the student again");
await click({ action: "student-history", id: "s1" });
assert.match(node("#student-history-content").innerHTML, /2026-11-19[\s\S]*11:00 – 12:00 · 課程乙/, "the student history row immediately shows the corrected course");
const transferringStudent = { ...shortcutStudent, id: "transfer-student", name: "轉班學生", nextDate: "", nextTime: "",
  bookingManaged: false, history: [{ id: "transfer-history", bookingId: "transfer-old", type: "completed",
    attendanceStatus: "present", lessonDate: "2026-12-08", courseId: "reference-0", courseName: "課程甲" }],
  enrollments: [{ courseName: "課程甲" }, { courseName: "課程乙" }] };
const targetStudent = { ...shortcutStudent, id: "target-student", name: "現有班學生", nextDate: "", nextTime: "", bookingManaged: false,
  history: [], enrollments: [{ courseName: "課程乙" }] };
context.bookingFlowState.students.push(transferringStudent, targetStudent);
context.bookingFlowState.suite.accounts.find((item) => item.id === "t2").courseIds.push("reference-3");
context.bookingFlowState.suite.lessonBookings.push({ id: "transfer-old", date: "2026-12-08", start: "19:00", end: "20:00",
  courseId: "reference-0", courseName: "課程甲", tutorIds: ["t1"], studentIds: ["transfer-student"],
  studentCourses: { "transfer-student": { courseId: "reference-0", courseName: "課程甲" } },
  roomId: sharedLesson.roomId, roomName: "甲泳池", attendance: { "transfer-student": { status: "present", charged: true } } },
{ id: "transfer-target", date: "2026-12-08", start: "19:00", end: "20:00",
  courseId: "reference-3", courseName: "課程乙", tutorIds: ["t2"], studentIds: ["target-student"],
  roomId: sharedLesson.roomId, roomName: "甲泳池", attendance: { "target-student": { status: "absent", deduct: false, leave: true } } });
const transferBalance = transferringStudent.remaining;
await click({ action: "edit-booking", id: "transfer-old" });
await click({ action: "lesson-detail-edit" });
await click({ action: "booking-tutor", group: "0", value: "t1" });
await click({ action: "booking-tutor", group: "0", value: "t2" });
await click({ action: "booking-course", group: "0", value: "reference-3" });
await click({ action: "booking-student", group: "0", value: "transfer-student" });
const confirmBeforeTransfer = confirmationMessage;
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
assert.equal(node("#booking-error").textContent, "", "editing into an existing tutor, time and pool saves without a conflict error");
assert.equal(confirmationMessage, confirmBeforeTransfer, "matching class merges without a spurious overlap confirmation");
const transferredBookings = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings;
assert.equal(transferredBookings.some((item) => item.id === "transfer-old"), false, "the former one-student booking is removed after transfer");
const transferredTarget = transferredBookings.find((item) => item.id === "transfer-target");
assert.deepEqual(transferredTarget.studentIds, ["target-student", "transfer-student"], "transfer joins the existing class instead of opening another one");
assert.equal(transferredTarget.studentCourses["transfer-student"].courseName, "課程乙", "transferred student keeps the corrected course");
assert.equal(transferredTarget.attendance["transfer-student"].status, "present", "transfer retains the attendance mark");
assert.deepEqual(transferredTarget.attendance["target-student"], { status: "absent", deduct: false, leave: true }, "merge preserves the existing class's attendance");
const transferredSavedStudent = JSON.parse(saved.get("swim-class-balance.v1")).find((item) => item.id === "transfer-student");
assert.equal(transferredSavedStudent.history[0].bookingId, "transfer-target", "attendance history points to the surviving class");
assert.equal(transferredSavedStudent.history[0].courseName, "課程乙", "attendance history shows the corrected course");
assert.equal(transferredSavedStudent.remaining, transferBalance, "joining an existing class does not deduct a second lesson");
context.bookingFlowState.suite.lessonBookings.push({ id: "overlap-transfer-old", date: "2027-02-06", start: "09:30", end: "10:30",
  courseId: "reference-0", courseName: "課程甲", tutorIds: ["t1"], studentIds: ["transfer-student"],
  roomId: sharedLesson.roomId, roomName: "甲泳池" },
{ id: "overlap-transfer-target", date: "2027-02-06", start: "10:00", end: "11:00",
  courseId: "reference-3", courseName: "課程乙", tutorIds: ["t2"], studentIds: ["target-student"],
  roomId: sharedLesson.roomId, roomName: "甲泳池" });
await click({ action: "edit-booking", id: "overlap-transfer-old" });
await click({ action: "lesson-detail-edit" });
await click({ action: "booking-tutor", group: "0", value: "t1" });
await click({ action: "booking-tutor", group: "0", value: "t2" });
await click({ action: "booking-course", group: "0", value: "reference-3" });
await click({ action: "booking-student", group: "0", value: "transfer-student" });
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
const overlapTransferBookings = JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.filter((item) => item.date === "2027-02-06");
assert.equal(overlapTransferBookings.length, 1, "editing into an overlapping same-tutor, same-pool class also merges");
assert.deepEqual([overlapTransferBookings[0].start, overlapTransferBookings[0].end], ["09:30", "11:00"], "overlap transfer displays the full shared class interval");
assert.deepEqual(overlapTransferBookings[0].studentSlots["transfer-student"], { start: "09:30", end: "10:30" }, "transferred student keeps their own overlapping time");
assert.deepEqual(overlapTransferBookings[0].studentSlots["target-student"], { start: "10:00", end: "11:00" }, "existing student keeps their own overlapping time");
const feeNames = ["晉諾", "承允", "可津"];
const feeStudents = feeNames.map((name, index) => ({ ...balanceStudent, id: `fee-student-${index}`, name,
  studentNumber: `K26000${index}`, history: [], remaining: 4, unpaidLessons: 0,
  enrollments: [{ id: `fee-enrollment-${index}`, courseName: "進階游泳課程", classSize: "1:3-4", netFee: 190 }] }));
context.bookingFlowState.students.push(...feeStudents);
const feeBooking = { ...unpaidBooking, id: "fee-summary-booking", date: "2026-12-08", start: "19:00", end: "20:00",
  courseId: "", courseName: "進階游泳課程", studentIds: feeStudents.map((student) => student.id),
  studentCourses: Object.fromEntries(feeStudents.map((student) => [student.id, { courseName: "進階游泳課程" }])),
  studentFeeSelections: {}, attendance: {} };
context.bookingFlowState.suite.lessonBookings.push(feeBooking);
await click({ action: "edit-booking", id: feeBooking.id });
let feeDetail = node("#lesson-detail-content").innerHTML;
assert.match(feeDetail, /<span>導師<\/span>[\s\S]*<span>課程<\/span><div>進階游泳課程<\/div>[\s\S]*<span>泳池地點<\/span>/, "scheduled course appears between tutor and pool");
let feeSection = feeDetail.split('<section class="lesson-student-fees">')[1];
assert.doesNotMatch(feeSection, /進階游泳課程/, "course title is not repeated under each student fee");
assert.match(feeSection, /晉諾[\s\S]*承允[\s\S]*可津[\s\S]*課堂總收入[\s\S]*HK\$570/, "three chargeable students total HK$570");
assert.equal((feeSection.match(/class="lesson-fee-row"/g) || []).length, 3, "fee section lists all three students without duplicate rows");
await click({ action: "lesson-status", id: feeStudents[2].id, value: "absent" });
feeSection = node("#lesson-detail-content").innerHTML.split('<section class="lesson-student-fees">')[1];
assert.doesNotMatch(feeSection, /可津/, "absence without deduction removes the student from lesson fees immediately");
assert.match(feeSection, /課堂總收入[\s\S]*HK\$380/, "two chargeable students total HK$380");
handlers.get("input")({ target: { id: "", dataset: { lessonLeave: feeStudents[2].id }, checked: true } });
assert.equal(context.bookingFlowState.lessonDetail.attendance[feeStudents[2].id].deduct, false, "marking leave immediately clears the deduction switch");
await click({ action: "lesson-balance-toggle", id: feeStudents[2].id });
assert.doesNotMatch(node("#lesson-detail-content").innerHTML.split('<section class="lesson-student-fees">')[1], /可津/, "leave without deduction stays excluded");
handlers.get("input")({ target: { id: "", dataset: { lessonLeave: feeStudents[2].id }, checked: false } });
assert.doesNotMatch(node("#lesson-detail-content").innerHTML.split('<section class="lesson-student-fees">')[1], /可津/, "turning leave off does not charge an absence until deduction is selected");
handlers.get("input")({ target: { id: "", dataset: { lessonDeduct: feeStudents[2].id }, checked: true } });
assert.equal(context.bookingFlowState.lessonDetail.attendance[feeStudents[2].id].leave, false, "deduction immediately clears the leave switch");
feeSection = node("#lesson-detail-content").innerHTML.split('<section class="lesson-student-fees">')[1];
assert.match(feeSection, /可津[\s\S]*課堂總收入[\s\S]*HK\$570/, "deducted absence restores the student and fee");
handlers.get("input")({ target: { id: "", dataset: { lessonDeduct: feeStudents[2].id }, checked: false } });
assert.match(node("#lesson-detail-content").innerHTML, /課堂總收入<\/strong><strong>HK\$380/, "turning deduction off recalculates income immediately");
await click({ action: "lesson-status", id: feeStudents[2].id, value: "present" });
assert.match(node("#lesson-detail-content").innerHTML, /可津[\s\S]*課堂總收入<\/strong><strong>HK\$570/, "present attendance adds the student's fee immediately");
await click({ action: "lesson-status", id: feeStudents[2].id, value: "absent" });
assert.match(node("#lesson-detail-content").innerHTML, /課堂總收入<\/strong><strong>HK\$380/, "switching back to undeducted absence removes the fee again");
feeStudents[0].enrollments.push({ id: "fee-alternative", courseName: "進階游泳課程", classSize: "1:1", netFee: 250 });
await click({ action: "lesson-balance-toggle", id: feeStudents[0].id });
feeDetail = node("#lesson-detail-content").innerHTML;
assert.match(feeDetail, /課堂總收入<\/strong><strong>已知 HK\$190 · 待確認/, "ambiguous price does not enter the total until chosen");
await click({ action: "lesson-fee-select", id: feeStudents[0].id, value: "fee-alternative" });
assert.match(node("#lesson-detail-content").innerHTML, /課堂總收入<\/strong><strong>HK\$440/, "choosing a price updates the total immediately");
await click({ action: "lesson-fee-edit", id: feeStudents[0].id });
await click({ action: "lesson-fee-clear", id: feeStudents[0].id });
assert.match(node("#lesson-detail-content").innerHTML, /課堂總收入<\/strong><strong>已知 HK\$190 · 待確認/, "clearing a choice restores the pending total");
await click({ close: "lesson-detail-dialog" });
feeBooking.studentCourses[feeStudents[1].id] = { courseName: "成人技術改良游泳班" };
feeStudents[1].enrollments = [{ id: "fee-adult", courseName: "成人技術改良游泳班", netFee: 220 }];
await click({ action: "edit-booking", id: feeBooking.id });
assert.match(node("#lesson-detail-content").innerHTML, /<span>課程<\/span><div>進階游泳課程、成人技術改良游泳班<\/div>/, "a merged class lists each distinct scheduled course once");
await click({ close: "lesson-detail-dialog" });
const discountStudent = { ...balanceStudent, id: "discount-charlotte", name: "Charlotte", studentNumber: "K260006",
  history: [], remaining: 4, unpaidLessons: 0, enrollments: [{ id: "charlotte-course", courseName: "感統改良課程", netFee: 330 }] };
context.bookingFlowState.students.push(discountStudent);
const discountBooking = { ...unpaidBooking, id: "discount-booking", date: "2026-12-02", start: "09:00", end: "10:00",
  courseId: "", courseName: "感統改良課程", studentIds: [discountStudent.id],
  studentCourses: { [discountStudent.id]: { courseName: "感統改良課程" } }, studentFeeSelections: {}, studentDiscounts: {}, attendance: {} };
context.bookingFlowState.suite.lessonBookings.push(discountBooking);
await click({ action: "edit-booking", id: discountBooking.id });
assert.match(node("#lesson-detail-content").innerHTML, /lesson-discount-button[^>]*data-action="lesson-discount-open"[^>]*>折扣<\/button>/, "lesson fee heading contains the requested discount button");
await click({ action: "lesson-discount-open" });
assert.equal(node("#lesson-discount-dialog").open, true, "discount opens a separate dialog");
assert.match(node("#lesson-discount-content").innerHTML, /Charlotte[\s\S]*課堂費用 HK\$330[\s\S]*<span>\$<\/span><input[^>]*data-lesson-discount-amount="discount-charlotte"/, "discount row shows student's price and a currency-prefixed amount box");
assert.match(node("#lesson-discount-content").innerHTML, /id="lesson-discount-reason-discount-charlotte" hidden/, "reason choices stay hidden without an amount");
handlers.get("input")({ target: { id: "", dataset: { lessonDiscountAmount: discountStudent.id }, value: "331" } });
assert.equal(node("#lesson-discount-reason-discount-charlotte").hidden, false, "entering an amount immediately reveals both reasons");
assert.match(node("#lesson-discount-warning-discount-charlotte").textContent, /不能超過/, "over-price discount warns immediately");
await click({ action: "lesson-discount-confirm" });
assert.match(node("#lesson-discount-error").textContent, /不能超過/, "over-price discount cannot be confirmed");
handlers.get("input")({ target: { id: "", dataset: { lessonDiscountAmount: discountStudent.id }, value: "165" } });
await click({ action: "lesson-discount-confirm" });
assert.match(node("#lesson-discount-error").textContent, /請選擇/, "a positive discount requires one of the two reasons");
await click({ action: "lesson-discount-reason", id: discountStudent.id, value: "class" });
await click({ action: "lesson-discount-confirm" });
assert.equal(node("#lesson-discount-dialog").open, false, "valid discount returns to lesson detail");
assert.match(node("#lesson-detail-content").innerHTML, /課堂費用[\s\S]*Charlotte[\s\S]*HK\$330[\s\S]*課堂折扣[\s\S]*Charlotte[\s\S]*-HK\$165[\s\S]*課堂總收入[\s\S]*HK\$165/, "class discount is itemized and immediately deducted from revenue");
await click({ action: "lesson-detail-save" });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.id === discountBooking.id).studentDiscounts[discountStudent.id].amount, 165, "discount persists with the booking");
await click({ action: "student-history", id: discountStudent.id });
assert.match(node("#student-history-content").innerHTML, /2026-12-02<\/strong><span class="student-history-badge is-pending">未點名<\/span><span class="student-history-badge is-discount">50% off<\/span>/, "history shows a 50% off badge beside the lesson date");
await click({ close: "student-history-dialog" });
for (const [amount, reason, label] of [[264, "trial", "80% off"], [110, "class", "33.3% off"], [330, "class", "free"]]) {
  await click({ action: "edit-booking", id: discountBooking.id });
  await click({ action: "lesson-discount-open" });
  handlers.get("input")({ target: { id: "", dataset: { lessonDiscountAmount: discountStudent.id }, value: String(amount) } });
  await click({ action: "lesson-discount-reason", id: discountStudent.id, value: reason });
  await click({ action: "lesson-discount-confirm" });
  assert.match(node("#lesson-detail-content").innerHTML, new RegExp(reason === "trial" ? "試堂優惠" : "課堂折扣"), "selected discount reason is shown in lesson detail");
  await click({ action: "lesson-detail-save" });
  await click({ action: "student-history", id: discountStudent.id });
  assert.match(node("#student-history-content").innerHTML, new RegExp(label), "history shows " + label + " after saving");
  await click({ close: "student-history-dialog" });
}
await click({ action: "edit-booking", id: discountBooking.id });
await click({ action: "lesson-status", id: discountStudent.id, value: "absent" });
handlers.get("input")({ target: { id: "", dataset: { lessonLeave: discountStudent.id }, checked: true } });
const leaveFeeSection = node("#lesson-detail-content").innerHTML.split('<section class="lesson-student-fees">')[1];
assert.doesNotMatch(leaveFeeSection, /lesson-fee-name[^>]*>[\s\S]*Charlotte/, "leave without deduction excludes the student's fee and discount");
assert.match(leaveFeeSection, /課堂總收入<\/strong><strong>HK\$0/, "leave without deduction reduces net revenue to zero immediately");
await click({ action: "lesson-detail-save" });
await click({ action: "student-history", id: discountStudent.id });
assert.doesNotMatch(node("#student-history-content").innerHTML, /student-history-badge is-discount/, "an uncharged leave does not advertise a discount in history");
await click({ close: "student-history-dialog" });
await click({ action: "edit-booking", id: discountBooking.id });
await click({ action: "lesson-status", id: discountStudent.id, value: "present" });
assert.match(node("#lesson-detail-content").innerHTML, /課堂總收入<\/strong><strong>HK\$0/, "restoring attendance reapplies the saved free lesson discount immediately");
await click({ action: "lesson-detail-save" });
await click({ action: "edit-booking", id: discountBooking.id });
await click({ action: "lesson-discount-open" });
handlers.get("input")({ target: { id: "", dataset: { lessonDiscountAmount: discountStudent.id }, value: "" } });
assert.equal(node("#lesson-discount-reason-discount-charlotte").hidden, true, "clearing an amount hides the reason choices immediately");
await click({ action: "lesson-discount-confirm" });
assert.doesNotMatch(node("#lesson-detail-content").innerHTML, /lesson-discount-summary/, "no discount produces no discount line");
assert.match(node("#lesson-detail-content").innerHTML, /課堂總收入<\/strong><strong>HK\$330/, "removing discount restores full revenue before saving");
await click({ action: "lesson-detail-save" });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.id === discountBooking.id).studentDiscounts[discountStudent.id], undefined, "empty amount removes the saved discount");
await click({ action: "edit-booking", id: discountBooking.id });
await click({ action: "lesson-discount-open" });
handlers.get("input")({ target: { id: "", dataset: { lessonDiscountAmount: discountStudent.id }, value: "165" } });
await click({ action: "lesson-discount-reason", id: discountStudent.id, value: "class" });
await click({ action: "lesson-discount-confirm" });
await click({ action: "lesson-detail-save" });
await click({ action: "edit-booking", id: discountBooking.id });
await click({ action: "lesson-detail-edit" });
await handlers.get("submit")({ target: { id: "booking-form" }, preventDefault() {} });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.id === discountBooking.id).studentDiscounts[discountStudent.id].amount, 165, "editing the booking keeps its student-specific discount");
const mixedTypeBooking = { ...feeBooking, id: "mixed-makeup-class", date: "2027-03-04", lessonType: "makeup",
  studentIds: [feeStudents[0].id, feeStudents[1].id], attendance: {
    [feeStudents[0].id]: { lessonType: "makeup", status: "pending" },
    [feeStudents[1].id]: { lessonType: "normal", status: "pending" }
  } };
context.bookingFlowState.suite.lessonBookings.push(mixedTypeBooking);
await click({ action: "edit-booking", id: mixedTypeBooking.id });
assert.match(node("#lesson-detail-content").innerHTML, /晉諾[\s\S]*lesson-type-badge[^>]*>補堂<\/span>[\s\S]*承允[\s\S]*lesson-type-badge[^>]*>正常課堂<\/span>/, "a merged class derives each student's makeup badge from its own booking record");
await click({ action: "lesson-detail-save" });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).lessonBookings.find((item) => item.id === mixedTypeBooking.id).attendance[feeStudents[1].id].lessonType, "normal", "saving a mixed class does not relabel a normal student as makeup");
console.log("Booking flow tests passed: course matching, pool filtering, new and edited class merging, attendance history, overlap slots and cancellation.");
