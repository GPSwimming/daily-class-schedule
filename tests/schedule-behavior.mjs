import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { catalog } from "./catalog-fixture.mjs";

const source = await readFile(new URL("../dist/app.js", import.meta.url), "utf8");
const phoneSource = await readFile(new URL("../dist/phone.js", import.meta.url), "utf8");
const phoneLibrary = await readFile(new URL("../dist/vendor/libphonenumber-min.js", import.meta.url), "utf8");
const locationSource = await readFile(new URL("../dist/location-import.js", import.meta.url), "utf8");
const courseSource = await readFile(new URL("../dist/course-import.js", import.meta.url), "utf8");
const saved = new Map([
  ["swim-class-balance.v1", JSON.stringify([{ id: "student-1", name: "Rajinder Afghan", nextDate: "2026-10-19", nextTime: "08:00", time: "08:00", status: "active", remaining: 4, roomId: "old-room", courseId: "old-course", enrollments: [{ courseId: "old-course" }], history: [{ type: "completed", courseId: "old-course", lessonDate: "2026-10-19" }] }])],
  ["swim-class-suite.v2", JSON.stringify({ rooms: [{ id: "old-room", name: "主池 A 線" }], courses: [{ id: "old-course", name: "兒童游泳初階", duration: 90, fee: 320 }, { id: "complete-course", name: "進階游泳課程", ageGroup: "6 - 11", classSize: "1:1", duration: 60, fee: 700 }], accounts: [{ id: "tutor-1", courseIds: ["old-course", "complete-course"] }], products: [{ id: "product-1", courseId: "old-course" }] })]
]);
const nodes = new Map();
const handlers = new Map();
const nodeHandlers = new Map();
const classList = () => ({ add() {}, remove() {}, toggle() {} });
const node = (selector) => {
  if (!nodes.has(selector)) nodes.set(selector, { dataset: {}, innerHTML: "", textContent: "", hidden: false, classList: classList(), addEventListener(name, handler) {
    const key = selector + ":" + name;
    const previous = nodeHandlers.get(key);
    nodeHandlers.set(key, previous ? (event) => { previous(event); handler(event); } : handler);
  }, setAttribute() {}, showModal() { this.open = true; }, close() { this.open = false; } });
  return nodes.get(selector);
};
const document = {
  documentElement: { dataset: {} },
  body: { classList: classList(), dataset: {} },
  querySelector: node,
  querySelectorAll: () => [],
  addEventListener: (name, handler) => handlers.set(name, handler)
};
const context = {
  document,
  localStorage: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  window: { scrollTo() {}, confirm: () => true, AdminAuth: { signIn: async () => {}, signOut: async () => {}, check: async () => true, getCatalog: async () => catalog, setOnExpired() {} } },
  FormData: class { constructor(form) { this.form = form; } entries() { return Object.entries(this.form.fields); } },
  setTimeout: () => 1,
  clearTimeout() {},
  console
};
const phoneContext = { Intl };
phoneContext.window = phoneContext;
vm.runInNewContext(phoneLibrary, phoneContext);
vm.runInNewContext(phoneSource, phoneContext);
context.window.SwimPhone = phoneContext.SwimPhone;
vm.runInNewContext(locationSource, context, { filename: "dist/location-import.js" });
vm.runInNewContext(courseSource, context, { filename: "dist/course-import.js" });
vm.runInNewContext(source, context, { filename: "dist/app.js" });
node("#admin-login-form").elements = { email: { value: "admin@example.com" }, password: { value: "test-only" } };
await nodeHandlers.get("#admin-login-form:submit")({ preventDefault() {} });
assert.deepEqual(JSON.parse(saved.get("swim-class-suite.v2")).rooms, [], "old room list is removed from browser storage");
assert.equal(JSON.parse(saved.get("swim-class-balance.v1"))[0].roomName, "主池 A 線", "student keeps the recorded location name");
// Regression: preserve the unzoomed viewport width across module transitions,
 // and never adopt the much smaller width while the user is pinch-zoomed.
const viewportStyles = new Map([["--app-mobile-viewport-width", "332px"]]);
document.documentElement.style = {
  getPropertyValue: (key) => viewportStyles.get(key) || "",
  setProperty: (key, value) => viewportStyles.set(key, value),
  removeProperty: (key) => viewportStyles.delete(key)
};
context.window.matchMedia = (query) => ({ matches: query === "(max-width: 759px)" });
context.window.visualViewport = { width: 390, scale: 1 };
context.window.innerWidth = 390;
const cleanedSuite = JSON.parse(saved.get("swim-class-suite.v2"));
const cleanedStudent = JSON.parse(saved.get("swim-class-balance.v1"))[0];
assert.deepEqual(cleanedSuite.courses.map((course) => course.id), ["complete-course"], "only incomplete legacy courses are removed");
assert.equal(cleanedStudent.courseId, "", "student no longer links to a removed course");
assert.equal(cleanedStudent.enrollments[0].courseName, "兒童游泳初階", "existing enrollment retains its course snapshot");
assert.equal(cleanedStudent.history[0].durationMinutes, 90, "completed lesson keeps its original duration for payroll");
assert.equal(cleanedStudent.history[0].courseId, "", "completed lesson no longer links to a removed course");
assert.deepEqual(cleanedSuite.accounts[0].courseIds, ["complete-course"], "tutor keeps valid course links");
assert.equal(cleanedSuite.products[0].courseId, "", "product no longer links to a removed course");

const click = async (dataset) => {
  const button = { dataset };
  await handlers.get("click")({ target: { closest: () => button } });
};
const content = () => node("#module-content").innerHTML;

await click({ module: "courses" });
assert.doesNotMatch(content(), /待補資料的舊課程/, "course page no longer displays the legacy section");

await click({ module: "schedule" });
assert.equal(viewportStyles.get("--app-mobile-viewport-width"), "390px", "module navigation restores stale mobile shell width");
context.window.visualViewport = { width: 325, scale: 1.2 };
await click({ module: "people" });
assert.equal(viewportStyles.get("--app-mobile-viewport-width"), "390px", "pinch zoom does not narrow the application shell");
context.window.visualViewport = { width: 390, scale: 1 };
await click({ module: "schedule" });
assert.equal(viewportStyles.get("--app-mobile-viewport-width"), "390px", "schedule returns with full mobile width");

assert.match(content(), /timeline-body/, "week timeline renders");
assert.match(content(), /50%/, "zoom starts at 50%");
assert.doesNotMatch(content(), /07:30/, "50 percent displays only whole hours");

await click({ action: "schedule-zoom", delta: "10" });
assert.match(content(), /60%/, "desktop zoom button changes the grid by ten percent");
assert.doesNotMatch(content(), /07:30/, "60 percent displays only whole hours");
for (let index = 0; index < 2; index++) await click({ action: "schedule-zoom", delta: "10" });
assert.match(content(), /07:30/, "80 percent displays half hours");
assert.doesNotMatch(content(), /07:15/, "80 percent hides quarter hours");
for (let index = 0; index < 5; index++) await click({ action: "schedule-zoom", delta: "10" });
assert.match(content(), /07:15/, "121–200 percent uses quarter-hour slots");
for (let index = 0; index < 7; index++) await click({ action: "schedule-zoom", delta: "10" });
assert.match(content(), /200%/, "zoom reaches 200 percent");
assert.match(content(), /aria-label="放大時間格" disabled/, "zoom cannot pass 200 percent");
for (let index = 0; index < 12; index++) await click({ action: "schedule-zoom", delta: "-10" });
assert.match(content(), /80%/, "zoom returns to 80 percent");
let ctrlWheelPrevented = false;
nodeHandlers.get("#module-content:wheel")({ ctrlKey: true, deltaY: -100, target: { closest: (selector) => selector === ".timeline-card" ? {} : null }, preventDefault() { ctrlWheelPrevented = true; } });
assert.equal(ctrlWheelPrevented, true, "Control and wheel handles zoom inside the week grid");
assert.match(content(), /90%/, "one upward wheel event increases the grid by ten percent");
nodeHandlers.get("#module-content:wheel")({ ctrlKey: true, deltaY: 100, target: { closest: (selector) => selector === ".timeline-card" ? {} : null }, preventDefault() {} });
assert.match(content(), /80%/, "one downward wheel event decreases the grid by ten percent");

handlers.get("change")({ target: { id: "schedule-date", value: "2026-10-18", dataset: {} } });
await click({ action: "schedule-mode", value: "month" });
await click({ action: "schedule-display" });
assert.match(content(), /2026-10-19/, "monthly list includes another date in the selected month");
assert.match(content(), /Rajinder Afghan/, "monthly list includes the lesson");
assert.doesNotMatch(content(), /month-grid/, "list mode hides the calendar grid");

await click({ action: "schedule-hours" });
assert.equal(node("#schedule-hours-dialog").open, true, "opening-hours dialog opens");
const hoursBeforeInvalidSubmit = saved.get("swim-class-suite.v2");
handlers.get("submit")({ target: { id: "schedule-hours-form", fields: { openHour: "20", closeHour: "8" } }, preventDefault() {} });
assert.match(node("#schedule-hours-error").textContent, /必須遲於/, "invalid hours are rejected");
assert.equal(saved.get("swim-class-suite.v2"), hoursBeforeInvalidSubmit, "invalid hours are not persisted");
handlers.get("submit")({ target: { id: "schedule-hours-form", fields: { openHour: "8", closeHour: "20" } }, preventDefault() {} });
assert.equal(JSON.parse(saved.get("swim-class-suite.v2")).bookingOptions.openHour, 8, "opening hour is persisted");
assert.match(content(), /08:00 – 20:00/, "monthly list reflects saved hours");

await click({ action: "schedule-display" });
assert.match(content(), /month-swipe-track/, "month calendar has a draggable track");
assert.equal((content().match(/class="month-swipe-page"/g) || []).length, 3, "month swipe includes previous, current and next pages");
const swipeTrack = { style: {}, isConnected: true, getBoundingClientRect: () => ({ width: 320 }),
  addEventListener(name, handler) { if (name === "transitionend") this.ontransitionend = handler; }, removeEventListener() {} };
const swipeCalendar = { querySelector: () => swipeTrack };
const swipeTarget = { closest: (selector) => selector === ".month-calendar" ? swipeCalendar : null };
let swipePrevented = false;
nodeHandlers.get("#module-content:touchstart")({ target: swipeTarget, touches: [{ clientX: 100, clientY: 100 }] });
nodeHandlers.get("#module-content:touchmove")({ touches: [{ clientX: 220, clientY: 101 }], preventDefault() { swipePrevented = true; } });
assert.equal(swipePrevented, true, "horizontal month drag prevents browser navigation");
assert.equal(swipeTrack.style.transform, "translate3d(-200px, 0, 0)", "month calendar follows the finger before release");
nodeHandlers.get("#module-content:touchend")({ touches: [] });
swipeTrack.ontransitionend();
assert.match(content(), /2026年9月/, "swiping right advances to the previous month after animation");
swipePrevented = false;
nodeHandlers.get("#module-content:touchstart")({ target: swipeTarget, touches: [{ clientX: 100, clientY: 100 }] });
nodeHandlers.get("#module-content:touchmove")({ touches: [{ clientX: 102, clientY: 150 }], preventDefault() { swipePrevented = true; } });
assert.equal(swipePrevented, false, "vertical scroll on the month calendar remains available");
await click({ action: "schedule-mode", value: "day" });
assert.match(content(), /08:00/, "day grid begins at the new opening hour");
assert.match(content(), /20:00/, "day grid ends at the new closing hour");
assert.match(content(), /height:739\.2px/, "day timeline height uses saved hours and 80% zoom");
await click({ action: "schedule-mode", value: "week" });
assert.match(content(), /height:739\.2px/, "week timeline uses the same saved hour range");
let prevented = false;
handlers.get("touchstart")({ touches: [{}], preventDefault() { prevented = true; } });
assert.equal(prevented, false, "one-finger scrolling remains available on the timetable");
handlers.get("touchstart")({ touches: [{}, {}], preventDefault() { prevented = true; } });
assert.equal(prevented, true, "second touch is cancelled before iOS can start page zoom");
prevented = false;
handlers.get("gesturestart")({ preventDefault() { prevented = true; } });
assert.equal(prevented, true, "native page pinch is blocked on the timetable");
prevented = false;
handlers.get("gestureend")({ preventDefault() { prevented = true; } });
assert.equal(prevented, true, "ending a pinch cannot commit native page zoom");
prevented = false;
handlers.get("touchmove")({ touches: [{}, {}], preventDefault() { prevented = true; } });
assert.equal(prevented, true, "two-finger movement cannot resize the page itself");
const pinchBody = { style: {} }, pinchLabel = { textContent: "" };
const pinchCard = { isConnected: true, dataset: { totalHours: "12" }, style: { setProperty() {} }, getBoundingClientRect: () => ({ left: 0, right: 200, top: 0, bottom: 200 }), querySelector: (selector) => selector === ".timeline-body" ? pinchBody : pinchLabel };
const touches = [{ clientX: 20, clientY: 50 }, { clientX: 120, clientY: 50 }];
const movedTouches = [{ clientX: 20, clientY: 50 }, { clientX: 160, clientY: 50 }];
let gridPrevented = false;
nodeHandlers.get("#module-content:touchstart")({ target: { closest: () => null }, touches });
nodeHandlers.get("#module-content:touchmove")({ touches: movedTouches, preventDefault() { gridPrevented = true; } });
assert.equal(gridPrevented, false, "a pinch starting outside the weekly grid cannot zoom it");
assert.match(content(), /80%/, "outside pinch leaves grid zoom unchanged");
nodeHandlers.get("#module-content:touchstart")({ target: { closest: () => pinchCard }, touches: [touches[0], { clientX: 220, clientY: 50 }] });
nodeHandlers.get("#module-content:touchmove")({ touches: movedTouches, preventDefault() { gridPrevented = true; } });
assert.equal(gridPrevented, false, "both fingers must start inside the weekly grid");
nodeHandlers.get("#module-content:touchstart")({ target: { closest: () => pinchCard }, touches });
nodeHandlers.get("#module-content:touchmove")({ touches: [touches[0], { clientX: 220, clientY: 50 }], preventDefault() { gridPrevented = true; } });
assert.equal(pinchLabel.textContent, "", "moving outside the weekly grid cannot change its zoom");
nodeHandlers.get("#module-content:touchmove")({ touches: movedTouches, preventDefault() { gridPrevented = true; } });
assert.equal(gridPrevented, true, "weekly grid handles its own two-finger gesture");
assert.equal(pinchLabel.textContent, "90%", "grid pinch updates the 50–200 percent zoom control");
nodeHandlers.get("#module-content:touchend")({ touches: [] });
assert.match(content(), /90%/, "weekly grid redraws at the selected zoom");
await click({ action: "schedule-zoom", delta: "10" });
assert.match(content(), /100%/, "zoom buttons remain available after a grid gesture");

await click({ module: "people" });
prevented = false;
handlers.get("touchstart")({ touches: [{}, {}], preventDefault() { prevented = true; } });
assert.equal(prevented, false, "timetable gesture guard does not affect other pages");
assert.doesNotMatch(content(), /新增課程/, "people header no longer has a course action");
assert.match(content(), /匯入學生/, "people header has the clearly labelled student import action");
assert.match(content(), /新增導師/, "people header has separate tutor action");
assert.match(content(), /新增學生/, "people header has separate student action");
assert.equal((content().match(/people-metric-icon/g) || []).length, 4, "four people metrics render matching SVG icons without a duplicate tutor tile");
assert.match(content(), /待確認學員/, "pending student filter is available");
assert.equal(node("#module-actions").innerHTML, "", "people heading does not duplicate the add-student action");
assert.equal(node("#theme-toggle").hidden, true, "theme control is hidden outside the homepage");
assert.equal(node("#logout-button").hidden, true, "logout control is hidden outside the homepage");
assert.match(content(), /Rajinder Afghan/, "existing student remains visible");
context.window.SwimStudentImport = { parse: async () => [{ rowNumber: 2, values: ["Excel 測試學生", "6 - 11", "11 月", "2017", "男", "已付款", "14-11-26", "2026", "進階游泳課程", "1:1", "陳太", "+852 9123 4567", "太子", "", "student@example.com", ""] }] };
await click({ action: "import-students" });
node("#student-import-file").files = [{ name: "students.xlsx" }];
nodeHandlers.get("#student-import-file:change")();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(node("#student-import-confirm").disabled, false, "valid v2 student rows can be confirmed");
assert.match(node("#student-import-preview").innerHTML, /可處理 1 位學員/, "student import previews the validated batch");
nodeHandlers.get("#student-import-confirm:click")();
const importedStudent = JSON.parse(saved.get("swim-class-balance.v1")).find((student) => student.name === "Excel 測試學生");
assert.match(importedStudent.studentNumber, /^K26\d{4}$/, "paid minor receives a fiscal-year student number");
assert.equal(importedStudent.enrollments.length, 1, "Excel import creates exactly one enrollment");
assert.equal(importedStudent.enrollments[0].firstDate, "", "first lesson date remains blank for later completion");
assert.equal(importedStudent.enrollments[0].discount, 0, "Excel import defaults the discount to zero");
const importRow = (name, whatsapp) => ({ rowNumber: 2, values: [name, "6 - 11", "11 月", "2017", "男", "待確認，未付款", "14-11-26", "2026", "進階游泳課程", "1:1", "陳太", whatsapp, "太子", "", "", ""] });
const duplicateExisting = importRow("現有號碼重複學生", "+85291234567");
const batchOriginal = { ...importRow("同批原學生", "+85298887777"), rowNumber: 3 };
const duplicateBatch = { ...importRow("同批重複學生", "+852 9888 7777"), rowNumber: 4 };
context.window.SwimStudentImport = { parse: async () => [duplicateExisting, batchOriginal, duplicateBatch] };
await click({ action: "import-students" });
node("#student-import-file").files = [{ name: "duplicates.xlsx" }];
nodeHandlers.get("#student-import-file:change")();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(node("#student-import-confirm").disabled, true, "duplicate WhatsApp numbers require an explicit editor choice");
assert.equal(node("#student-import-duplicate-warning").hidden, false, "duplicate warning box is shown");
assert.match(node("#student-import-duplicate-list").innerHTML, /現有號碼重複學生[\s\S]*Excel 測試學生/, "warning names the import row and matching existing student");
assert.match(node("#student-import-duplicate-list").innerHTML, /同批重複學生[\s\S]*第 3 行「同批原學生」/, "warning names both students in the current batch");
nodeHandlers.get("#student-import-skip-duplicates:click")();
assert.equal(node("#student-import-confirm").disabled, false, "editor can choose to omit duplicate rows");
assert.match(node("#student-import-duplicate-choice").textContent, /略過 2 個重複項目.*其餘 1 位學生/, "skip choice states exactly what will be imported");
nodeHandlers.get("#student-import-confirm:click")();
const afterSkip = JSON.parse(saved.get("swim-class-balance.v1"));
assert.ok(afterSkip.some((student) => student.name === "同批原學生"), "non-duplicate row is imported");
assert.ok(!afterSkip.some((student) => student.name === "現有號碼重複學生" || student.name === "同批重複學生"), "duplicate rows are omitted");
context.window.SwimStudentImport = { parse: async () => [importRow("確認重複學生", "+85291234567")] };
await click({ action: "import-students" });
node("#student-import-file").files = [{ name: "confirmed-duplicate.xlsx" }];
nodeHandlers.get("#student-import-file:change")();
await new Promise((resolve) => setImmediate(resolve));
nodeHandlers.get("#student-import-include-duplicates:click")();
assert.match(node("#student-import-duplicate-choice").textContent, /確認保留重複項目/, "editor can explicitly keep duplicate rows");
nodeHandlers.get("#student-import-confirm:click")();
assert.ok(JSON.parse(saved.get("swim-class-balance.v1")).some((student) => student.name === "確認重複學生"), "confirmed duplicate row is imported");
context.window.SwimStudentImport = { parse: async () => [{ rowNumber: 2, values: ["密碼錯誤學生", "18 - 29", "", "", "女", "待確認，未付款", "14-11-26", "2026", "成人初階(保證)游泳班", "1:1", "朋友", "91234567", "中環", "", "adult@example.com", "plain-text-password"] }] };
await click({ action: "import-students" });
node("#student-import-file").files = [{ name: "unsafe.xlsx" }];
nodeHandlers.get("#student-import-file:change")();
await new Promise((resolve) => setImmediate(resolve));
assert.equal(node("#student-import-confirm").disabled, true, "a row containing a password blocks the whole batch");
assert.match(node("#student-import-preview").innerHTML, /密碼必須留空/, "unsafe password input gets a row-specific error");
await handlers.get("click")({ target: { closest: (selector) => selector === ".student-profile-trigger" ? { dataset: { studentId: "student-1" } } : null } });
assert.equal(node("#student-profile-dialog").open, true, "clicking a non-button part of the student card opens the read-only profile");
assert.match(node("#student-profile-content").innerHTML, /學生資料|基本資料[\s\S]*聯絡與登入資料/, "profile summarizes stored student fields");
assert.match(content(), /id="people-pool-filter"/, "student location filter sits below search");
assert.match(content(), /主池 A 線/, "legacy student location appears as a filter option");
handlers.get("change")({ target: { id: "people-pool-filter", value: "old-room" } });
assert.match(node("#people-results").innerHTML, /Rajinder Afghan/, "student appears under the original location");
handlers.get("change")({ target: { id: "people-pool-filter", value: "pool:another" } });
assert.doesNotMatch(node("#people-results").innerHTML, /Rajinder Afghan/, "unrelated location excludes the student");
handlers.get("change")({ target: { id: "people-pool-filter", value: "" } });
await click({ action: "people-layout" });
assert.match(content(), /people-table/, "desktop table toggle renders a table");
await click({ action: "people-filter", value: "tutors" });
assert.match(content(), /未有導師資料/, "tutor filter renders tutor list");
assert.match(content(), /導師總數/, "the blue metric changes to tutor count in the tutor tab");
assert.doesNotMatch(content(), /學生總數/, "the separate student count tile is removed in the tutor tab");
await click({ action: "people-menu" });
assert.doesNotMatch(content(), /新增課程|切換顯示模式|登出/, "personal information mobile menu contains only the three requested shortcuts");
await click({ module: "rooms" });
assert.match(content(), /課堂泳池/, "swimming location page uses the new pool selector");
assert.match(content(), /泳池地點/, "swimming location page uses the place selector");
assert.match(content(), /location-summary-grid/, "swimming location page has the matching information cards");
assert.doesNotMatch(content(), /舊有地點清單|使用中但未列入的泳班地點|主池 A 線/, "retired location sections and values are absent");
assert.equal(node(".module-heading").hidden, true, "swimming location page starts with the public pool box");
assert.equal(node("#location-top-actions").hidden, false, "swimming location top actions are visible");
await click({ action: "select-location-pool", value: "測試泳池" });
await click({ action: "select-location-place", value: "室內池" });
assert.match(content(), /入口/, "selected combination shows its meeting point");
assert.match(content(), /星期一/, "selected combination shows its cleaning day");
assert.match(content(), /一月/, "selected combination shows its maintenance period");
await click({ action: "go-home" });
assert.equal(node("#theme-toggle").hidden, false, "theme control returns on the homepage");
assert.equal(node("#logout-button").hidden, false, "logout control returns on the homepage");

console.log("Schedule and people behavior tests passed: calendar, opening hours, profiles and actions.");
