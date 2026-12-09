import assert from "node:assert/strict";
import { previewMerge } from "../scripts/merge-device-backups.mjs";

const fixture = (students, suite = {}) => ({ version: 2, students, suite: { courses: [], accounts: [], lessonBookings: [], ...suite } });
const phone = fixture([{ id: "student-1", name: "測試學生", studentNumber: "K260001" }], {
  lessonBookings: [{ id: "booking-1", studentIds: ["student-1"], tutorId: "tutor-1" }]
});
const desktop = fixture([], { courses: [{ id: "course-1", name: "測試課程" }], accounts: [{ id: "tutor-1", name: "測試導師", role: "tutor" }] });
const result = previewMerge(phone, desktop);
assert.deepEqual(result.conflicts, []);
assert.deepEqual(result.counts.merged, { students: 1, tutors: 1, bookings: 1 });
assert.equal(result.merged.students[0].name, "測試學生");
assert.equal(result.merged.suite.courses[0].name, "測試課程");

const collision = previewMerge(phone, fixture([{ id: "student-1", name: "另一名稱", studentNumber: "K260001" }]));
assert.equal(collision.merged, null, "same ID with different contents must stop migration");
assert.match(collision.conflicts.join(" "), /內容不同/);
const duplicateNumber = previewMerge(phone, fixture([{ id: "student-2", name: "另一學生", studentNumber: "K260001" }]));
assert.equal(duplicateNumber.merged, null, "student numbers must stay unique");
assert.match(duplicateNumber.conflicts.join(" "), /學生編號/);
console.log("Device backup merge preview passed: non-overlapping records retained, collisions stopped.");
