(() => {
  "use strict";

  const LEGACY_KEY = "swim-class-balance.v1";
  const SUITE_KEY = "swim-class-suite.v2";
  const CLOUD_KEY = "swim-class-cloud.v1";
  let hadLocalDataAtStartup = Boolean(localStorage.getItem(LEGACY_KEY) || localStorage.getItem(SUITE_KEY));
  const OTHER_POOL_OPTION = "other-pool";
  const LOW_DEFAULT = 2;
  const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
  const FEATURES = [
    { id: "schedule", icon: "🗓️", title: "時間表/編排課堂", description: "日・週・月課堂", accent: "var(--blue-soft)" },
    { id: "courses", icon: "🎟️", title: "課程設定", description: "課程・年齡・人數", accent: "#f5e6d2" },
    { id: "people", icon: "👤", title: "個人資訊", description: "學生資料・導師資料・學業狀態", accent: "var(--blue-soft)" },
    { id: "rooms", icon: "🚪", title: "泳班地點", description: "泳池・地點・集合位置", accent: "#f2ded4" },
    { id: "payments", icon: "💰", title: "付款", description: "付款・收據・月結", accent: "var(--yellow-soft)" },
    { id: "manual", icon: "📖", title: "數位手冊", description: "功課・筆記・相片", accent: "var(--purple-soft)" },
    { id: "accounts", icon: "🧑‍🏫", title: "帳戶管理", description: "導師資料・時薪與人工", accent: "var(--pink-soft)" },
    { id: "products", icon: "📦", title: "產品管理", description: "上架課程・定價與產品圖片", accent: "#e1e7ea" },
    { id: "announcements", icon: "📣", title: "公告欄", description: "活動・課程・停課通告", accent: "#f9edca" },
    { id: "settings", icon: "⚙️", title: "設定", description: "帳戶類別等設定", accent: "#e1e5e7" },
    { id: "contact", icon: "✉️", title: "聯絡我們", description: "有任何查詢，歡迎聯絡我們", accent: "var(--green-soft)" },
    { id: "help", icon: "❓", title: "說明中心", description: "開台流程與常見問題", accent: "#dceafd" }
  ];

  const moduleMeta = {
    ...Object.fromEntries(FEATURES.map((item) => [item.id, item])),
    "month-pass": { id: "month-pass", title: "月票", description: "公眾游泳池月票與動畫詳情" }
  };
  const todayYmd = () => formatYmd(startOfToday());
  const makeId = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  const hadPoolLocationsAtStartup = (() => {
    try { return Array.isArray(JSON.parse(localStorage.getItem(SUITE_KEY))?.poolLocations); }
    catch { return false; }
  })();

  const state = {
    students: loadStudents(),
    suite: loadSuite(),
    currentModule: null,
    scheduleMode: "week",
    scheduleDisplay: "calendar",
    scheduleZoom: 50,
    scheduleDate: todayYmd(),
    quickLesson: null,
    bookingDraft: null,
    bookingStudentReturn: false,
    lessonDetail: null,
    lessonDetailReturnStudentId: "",
    bookingReturnStudentId: "",
    historyStudentId: "",
    historyPendingAbsence: null,
    bookingLocationReturn: null,
    timePicker: null,
    peopleTab: "students",
    peopleFilter: "all",
    peopleSearch: "",
    peoplePool: "",
    peopleLayout: "cards",
    peopleMenuOpen: false,
    courseMenuOpen: false,
    selectedStudentId: null,
    expandedStudentId: null,
    studentFormPhoto: "",
    pendingStudentImport: null,
    pendingStudentImportCounters: null,
    pendingStudentImportOptions: null,
    pendingCourseImport: null,
    courseSelection: { name: "", ageGroup: "", classSize: "" },
    pendingLocationImport: null,
    locationSelection: { pool: "", poolType: "public", place: "" },
    locationMenuOpen: false,
    locationManagePool: "",
    locationManagePoolType: "public",
    manualFilter: "all",
    messageStudentId: null,
    messageType: "lesson",
    phoneCountryPending: null,
    formHandler: null,
    announcementImages: [],
    announcementViewer: null,
    loggedIn: false,
    role: "",
    tutorPortal: null,
    parentPortal: null,
    parentFamilies: [],
    parentCredential: null,
    tutorSyncStatus: "",
    tutorLeaveRequests: [],
    tutorAttendance: []
  };
  let suppressTimelineClickUntil = 0;
  let tutorDuplicateConfirmations = { email: "", phone: "" };
  let studentTemplateFile = null;
  let studentTemplateShareFailed = false;
  let courseTemplateShareFailed = false;
  let templateDownloadPending = false;
  let templateWasHidden = false;
  let loginGeneration = 0;
  let loginAttemptActive = false;
  let pendingScheduleAddDate = "";
  let cloudRevision = null;
  let cloudStatus = "登入後可核對雲端資料。";
  let cloudEnabled = false;
  let cloudBusy = false;
  let cloudSaveTimer;
  let suppressCloudSave = false;
  let cloudBase = null;
  let cloudProtocol = 0;
  let cloudDeferred = false;
  let settingsDraft = false;
  let versionBusy = false;
  let versionReloading = false;
  let pendingAppVersion = "";
  let versionStatus = "";
  const APP_VERSION = document.querySelector('meta[name="swim-app-version"]')?.content || "local";
  const AUTO_KEY = "swim-class-sync-preferences.v1";
  const syncPreferences = (() => {
    try { return { upload: true, download: true, update: true, ...JSON.parse(localStorage.getItem(AUTO_KEY) || "{}") }; }
    catch { return { upload: true, download: true, update: true }; }
  })();
  const cloudCollections = new Set(["courses", "rooms", "poolLocations", "lessonBookings", "payments", "manualItems", "accounts", "products", "announcements", "invoices", "officialReceipts"]);
  const cloudFields = new Set(["settings", "hiddenReferenceCourses", "bookingOptions", "studentNumberCounters"]);
  let cloudMarker = (() => {
    try { return JSON.parse(localStorage.getItem(CLOUD_KEY)) || null; }
    catch { return null; }
  })();

  for (const student of state.students) {
    const match = String(student.studentNumber || "").match(/^([KA]\d{2})(\d{4})$/);
    if (match) state.suite.studentNumberCounters[match[1]] = Math.max(Number(state.suite.studentNumberCounters[match[1]]) || 0, Number(match[2]));
  }
  clearLegacyRooms();
  clearIncompleteCourses();
  reconcileExistingFamilies();

  const elements = {
    homeView: document.querySelector("#home-view"),
    moduleView: document.querySelector("#module-view"),
    loggedOutView: document.querySelector("#logged-out-view"),
    adminLoginForm: document.querySelector("#admin-login-form"),
    adminLoginError: document.querySelector("#admin-login-error"),
    adminLoginSubmit: document.querySelector("#admin-login-submit"),
    adminResetForm: document.querySelector("#admin-reset-form"),
    adminResetError: document.querySelector("#admin-reset-error"),
    adminResetSubmit: document.querySelector("#admin-reset-submit"),
    pageLabel: document.querySelector("#page-label"),
    brandName: document.querySelector("#brand-name"),
    coachName: document.querySelector("#coach-name"),
    profileAvatar: document.querySelector("#profile-avatar"),
    featureGrid: document.querySelector("#feature-grid"),
    moduleKicker: document.querySelector("#module-kicker"),
    moduleTitle: document.querySelector("#module-title"),
    moduleDescription: document.querySelector("#module-description"),
    moduleHeading: document.querySelector(".module-heading"),
    moduleActions: document.querySelector("#module-actions"),
    moduleContent: document.querySelector("#module-content"),
    bottomNav: document.querySelector(".bottom-nav"),
    themeToggle: document.querySelector("#theme-toggle"),
    logoutButton: document.querySelector("#logout-button"),
    peopleTopActions: document.querySelector("#people-top-actions"),
    peopleMoreButton: document.querySelector("#people-more-button"),
    courseMoreButton: document.querySelector("#course-more-button"),
    courseTopMenu: document.querySelector("#course-top-menu"),
    locationTopActions: document.querySelector("#location-top-actions"),
    locationMoreButton: document.querySelector("#location-more-button"),
    formDialog: document.querySelector("#form-dialog"),
    dynamicForm: document.querySelector("#dynamic-form"),
    formKicker: document.querySelector("#form-kicker"),
    formTitle: document.querySelector("#form-title"),
    formFields: document.querySelector("#form-fields"),
    formSubmit: document.querySelector("#form-submit"),
    formError: document.querySelector("#form-error"),
    announcementImageDialog: document.querySelector("#announcement-image-dialog"),
    announcementImageFull: document.querySelector("#announcement-image-full"),
    announcementImagePosition: document.querySelector("#announcement-image-position"),
    announcementImagePrevious: document.querySelector("#announcement-image-previous"),
    announcementImageNext: document.querySelector("#announcement-image-next"),
    studentHistoryDialog: document.querySelector("#student-history-dialog"),
    studentHistoryContent: document.querySelector("#student-history-content"),
    lessonDetailDialog: document.querySelector("#lesson-detail-dialog"),
    lessonDetailContent: document.querySelector("#lesson-detail-content"),
    studentBookingPromptDialog: document.querySelector("#student-booking-prompt-dialog"),
    studentProfileDialog: document.querySelector("#student-profile-dialog"),
    studentProfileContent: document.querySelector("#student-profile-content"),
    messageDialog: document.querySelector("#message-dialog"),
    messageTitle: document.querySelector("#message-title"),
    messageText: document.querySelector("#message-text"),
    receiptDialog: document.querySelector("#receipt-dialog"),
    receiptContent: document.querySelector("#receipt-content"),
    scheduleHoursDialog: document.querySelector("#schedule-hours-dialog"),
    scheduleHoursForm: document.querySelector("#schedule-hours-form"),
    quickLessonDialog: document.querySelector("#quick-lesson-dialog"),
    bookingDialog: document.querySelector("#booking-dialog"),
    timePickerDialog: document.querySelector("#lesson-time-dialog"),
    tutorDialog: document.querySelector("#tutor-dialog"),
    tutorForm: document.querySelector("#tutor-form"),
    studentImportDialog: document.querySelector("#student-import-dialog"),
    studentImportFile: document.querySelector("#student-import-file"),
    studentImportConfirm: document.querySelector("#student-import-confirm"),
    studentImportDuplicateWarning: document.querySelector("#student-import-duplicate-warning"),
    studentImportDuplicateList: document.querySelector("#student-import-duplicate-list"),
    studentImportSkipDuplicates: document.querySelector("#student-import-skip-duplicates"),
    studentImportIncludeDuplicates: document.querySelector("#student-import-include-duplicates"),
    studentImportDuplicateChoice: document.querySelector("#student-import-duplicate-choice"),
    courseImportDialog: document.querySelector("#course-import-dialog"),
    courseImportFile: document.querySelector("#course-import-file"),
    courseImportConfirm: document.querySelector("#course-import-confirm"),
    locationImportDialog: document.querySelector("#location-import-dialog"),
    locationImportFile: document.querySelector("#location-import-file"),
    locationImportConfirm: document.querySelector("#location-import-confirm"),
    locationManageDialog: document.querySelector("#location-manage-dialog"),
    importData: document.querySelector("#import-data"),
    toast: document.querySelector("#toast")
  };

  const pageThemeColor = document.querySelector('meta[name="theme-color"]');
  const defaultThemeColor = pageThemeColor?.content || "#fbfaf6";
  function setMonthPassChrome(modalOpen = false) {
    const inMonthPass = state.currentModule === "month-pass" && state.loggedIn;
    document.body.classList.toggle("month-pass-modal-open", inMonthPass && modalOpen);
    if (pageThemeColor) pageThemeColor.content = inMonthPass ? (modalOpen ? "#757575" : "#ffffff") : defaultThemeColor;
  }

  function defaultSuite() {
    return {
      settings: {
        brandName: "Genius Pro Swimming",
        coachName: "教練",
        accountType: "個人教練",
        lowBalance: LOW_DEFAULT,
        contactEmail: "",
        contactPhone: "",
        theme: "light"
      },
      courses: [],
      hiddenReferenceCourses: [],
      rooms: [],
      poolLocations: [],
      bookingOptions: { onlineBooking: true, preventOverlap: true, bufferMinutes: 10, openHour: 7, closeHour: 22 },
      lessonBookings: [],
      payments: [],
      studentNumberCounters: {},
      manualItems: [],
      accounts: [],
      products: [],
      announcements: []
    };
  }

  function loadSuite() {
    const fallback = defaultSuite();
    try {
      const saved = JSON.parse(localStorage.getItem(SUITE_KEY));
      if (!saved || typeof saved !== "object") return fallback;
      return {
        ...saved,
        settings: { ...fallback.settings, ...(saved.settings || {}) },
        courses: Array.isArray(saved.courses) ? saved.courses : fallback.courses,
        hiddenReferenceCourses: Array.isArray(saved.hiddenReferenceCourses) ? saved.hiddenReferenceCourses : [],
        rooms: Array.isArray(saved.rooms) ? saved.rooms : fallback.rooms,
        poolLocations: Array.isArray(saved.poolLocations) ? saved.poolLocations : fallback.poolLocations,
        bookingOptions: {
          ...fallback.bookingOptions,
          ...(saved.bookingOptions || {}),
          openHour: clampWhole(saved.bookingOptions && saved.bookingOptions.openHour, 0, 22, fallback.bookingOptions.openHour),
          closeHour: clampWhole(saved.bookingOptions && saved.bookingOptions.closeHour, 1, 23, fallback.bookingOptions.closeHour)
        },
        lessonBookings: Array.isArray(saved.lessonBookings) ? saved.lessonBookings : [],
        payments: Array.isArray(saved.payments) ? saved.payments : [],
        studentNumberCounters: saved.studentNumberCounters && typeof saved.studentNumberCounters === "object" ? saved.studentNumberCounters : {},
        manualItems: Array.isArray(saved.manualItems) ? saved.manualItems : [],
        accounts: Array.isArray(saved.accounts) ? saved.accounts : [],
        products: Array.isArray(saved.products) ? saved.products : [],
        announcements: Array.isArray(saved.announcements) ? saved.announcements : []
      };
    } catch {
      return fallback;
    }
  }

  function loadStudents() {
    try {
      const saved = JSON.parse(localStorage.getItem(LEGACY_KEY));
      if (!Array.isArray(saved)) return [];
      return saved.filter((item) => item && typeof item.name === "string").map((item) => ({
        ...item,
        id: String(item.id || makeId()),
        name: item.name.trim().slice(0, 60),
        weekday: normalizeWeekday(item.weekday),
        time: validTime(item.time) ? item.time : "18:00",
        nextTime: validTime(item.nextTime) ? item.nextTime : validTime(item.time) ? item.time : "18:00",
        prepaid: clampWhole(item.prepaid, 0, 999, 8),
        remaining: clampWhole(item.remaining, 0, 999, 0),
        unpaidLessons: clampWhole(item.unpaidLessons, 0, 999, 0),
        nextDate: validDate(item.nextDate) ? item.nextDate : item.enrollmentStatus ? "" : formatYmd(nextDateForWeekday(normalizeWeekday(item.weekday))),
        bookingManaged: Boolean(item.bookingManaged),
        bookingFallbackDate: validDate(item.bookingFallbackDate) ? item.bookingFallbackDate : "",
        bookingFallbackTime: validTime(item.bookingFallbackTime) ? item.bookingFallbackTime : "",
        courseId: item.courseId || "",
        roomId: item.roomId || "",
        roomName: item.roomName || "",
        initialRoomId: item.initialRoomId || item.roomId || "",
        initialRoomName: item.initialRoomName || item.roomName || "",
        tutorId: item.tutorId || "",
        status: item.status || "active",
        ageGroup: String(item.ageGroup || ""),
        gender: String(item.gender || ""),
        recordDate: validDate(item.recordDate) ? item.recordDate : "",
        enrollmentStatus: item.enrollmentStatus === "pending" ? "pending" : item.enrollmentStatus === "paid" ? "paid" : "legacy",
        studentNumber: String(item.studentNumber || ""),
        enrollmentYear: item.enrollmentYear != null && item.enrollmentYear !== "" && Number.isInteger(Number(item.enrollmentYear)) ? Number(item.enrollmentYear) :
          /^[KA]\d{2}\d{4}$/.test(String(item.studentNumber || "")) ? 2000 + Number(String(item.studentNumber).slice(1, 3)) : null,
        birthDate: validDate(item.birthDate) ? item.birthDate : "",
        birthMonth: String(item.birthMonth || ""),
        birthYear: String(item.birthYear || ""),
        guardianName: String(item.guardianName || ""),
        whatsapp: String(item.whatsapp || ""),
        email: String(item.email || ""),
        parentAccountEmail: String(item.parentAccountEmail || ""),
        parentFamilyId: String(item.parentFamilyId || ""),
        originalStudentEmail: String(item.originalStudentEmail || ""),
        homeMtr: String(item.homeMtr || ""),
        schoolMtr: String(item.schoolMtr || ""),
        workMtr: String(item.workMtr || ""),
        photo: typeof item.photo === "string" && /^data:image\/(png|jpeg|webp|gif);base64,/.test(item.photo) ? item.photo : "",
        enrollments: Array.isArray(item.enrollments) ? item.enrollments.slice(0, 4) : [],
        history: Array.isArray(item.history) ? item.history : [],
        createdAt: item.createdAt || new Date().toISOString()
      }));
    } catch {
      return [];
    }
  }

  function saveAll() {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(state.students));
    localStorage.setItem(SUITE_KEY, JSON.stringify(state.suite));
    if (state.loggedIn && state.role === "admin") state.tutorSyncStatus = "本機資料已變更，請重新同步導師工作台。";
    if (state.loggedIn && state.role === "admin" && !suppressCloudSave) {
      hadLocalDataAtStartup = true;
      if (syncPreferences.upload) queueCloudSave();
    }
  }

  window.SwimCompanyProfile = {
    get() { return state.suite.settings.companyProfile || {}; },
    save(profile) { state.suite.settings.companyProfile = profile; saveAll(); },
    openPayment() { openBillingForStudent(); }
  };

  function cloudPayload() {
    const { catalog, ...suite } = state.suite;
    return { students: state.students, suite };
  }

  function canonicalCloud(value) {
    if (Array.isArray(value)) return value.map(canonicalCloud);
    if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalCloud(value[key])]));
    return value;
  }
  function cloudEqual(a, b) {
    return JSON.stringify(canonicalCloud(a)) === JSON.stringify(canonicalCloud(b));
  }
  function cloudHash(legacy = false) {
    const value = JSON.stringify(legacy ? cloudPayload() : canonicalCloud(cloudPayload()));
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return value.length + ":" + (hash >>> 0).toString(16);
  }
  function cloudLocalClean() {
    return Boolean(cloudMarker && cloudHash(!cloudMarker.canonical) === cloudMarker.hash);
  }
  function normalizeCloud(data) {
    if (!data || !Number.isSafeInteger(data.revision) || !Array.isArray(data.students) || !data.suite || typeof data.suite !== "object" || Array.isArray(data.suite)) throw new Error("雲端資料格式不正確。");
    const { catalog, ...suite } = data.suite;
    return { students: data.students, suite: { ...defaultSuite(), ...suite, settings: { ...defaultSuite().settings, ...(suite.settings || {}) } } };
  }
  function cloudClone(value) { return JSON.parse(JSON.stringify(value)); }
  function collectionDelta(before, after) {
    const map = new Map((before || []).map(row => [row.id, row]));
    const ids = after.map(row => row.id);
    const idSet = new Set(ids);
    return { remove: [...map.keys()].filter(id => !idSet.has(id)),
      upsert: after.filter(row => !map.has(row.id) || !cloudEqual(row, map.get(row.id))),
      order: ids };
  }
  function cloudDelta(base, payload) {
    const changes = {};
    if (!cloudEqual(base.students, payload.students)) changes.students = collectionDelta(base.students, payload.students);
    for (const key of new Set([...Object.keys(base.suite), ...Object.keys(payload.suite)])) {
      if (cloudEqual(base.suite[key], payload.suite[key])) continue;
      if (cloudCollections.has(key)) {
        (changes.collections ||= {})[key] = collectionDelta(base.suite[key] || [], payload.suite[key] || []);
      } else if (cloudFields.has(key)) {
        (changes.fields ||= {})[key] = payload.suite[key];
      } else {
        // Future modules must explicitly register sync fields, not erase unknown data.
        throw new Error("有未註冊雲端同步欄位：" + key + "；資料保留於本機。");
      }
    }
    return changes;
  }
  function updateCloudStatus() {
    const box = document.querySelector("#cloud-sync-status");
    if (state.currentModule === "settings" && box) box.innerHTML = cloudStatusHtml();
  }
  function setCloudStatus(message) {
    const changed = cloudStatus !== message;
    cloudStatus = message;
    updateCloudStatus();
    return changed;
  }
  function setCloudMarker(revision, hash, base, updatedAt) {
    cloudRevision = revision;
    cloudBase = cloudClone(base);
    cloudMarker = { revision, hash, canonical: true, syncedAt: new Date().toISOString(), cloudUpdatedAt: updatedAt || null };
    localStorage.setItem(CLOUD_KEY, JSON.stringify(cloudMarker));
    cloudEnabled = true;
    cloudDeferred = false;
    setCloudStatus("已同步雲端版本 " + revision + "。");
  }
  function cloudCounts(data) {
    return (data.students?.length || 0) + " 位學生、" + (data.suite?.lessonBookings?.length || 0) + " 堂課";
  }
  function hasOpenDraft() {
    return settingsDraft || Boolean(document.querySelectorAll("dialog[open]").length) ||
      Boolean(document.activeElement?.matches?.("input:not([type=button]):not([type=submit]), textarea, select, [contenteditable=true]"));
  }
  function applyCloudData(data) {
    const normalized = normalizeCloud(data);
    const previousStudents = state.students;
    const previousSuite = state.suite;
    suppressCloudSave = true;
    try {
      state.students = cloudClone(normalized.students);
      state.suite = cloudClone(normalized.suite);
      saveAll();
      setCloudMarker(data.revision, cloudHash(), normalized, data.updated_at);
    } catch (error) {
      state.students = previousStudents;
      state.suite = previousSuite;
      try { saveAll(); } catch {}
      throw error;
    } finally { suppressCloudSave = false; }
    settingsDraft = false;
    renderShell();
  }
  function activeCloudSession(generation) {
    return state.loggedIn && state.role === "admin" && generation === loginGeneration;
  }
  function handleCloudError(error) {
    cloudEnabled = false;
    if (error.status === 401 || error.status === 403) {
      setCloudStatus("登入已失效，待同步資料仍保留；請重新登入。");
      showLoggedOut(true);
      elements.adminLoginError.textContent = "登入已失效，請重新登入。";
    } else {
      const message = error.status === 409 ? "另一裝置已更新；本機資料保留，請先核對。" :
        (error.message || "雲端連線失敗") + "；本機資料保留，系統會重新檢查。";
      if (setCloudStatus(message)) showToast(message);
    }
  }

  async function uploadCloudData(revision = cloudRevision, strict = false, verifiedRecoveryBase = null) {
    if (!state.loggedIn || state.role !== "admin" || cloudBusy || !cloudEnabled ||
        (!verifiedRecoveryBase && (!cloudBase || revision !== cloudMarker?.revision)) || cloudProtocol !== 2 || !Number.isSafeInteger(revision)) {
      if (strict) throw new Error("雲端未完成核對，暫不能上載。");
      return false;
    }
    if (!verifiedRecoveryBase && cloudLocalClean()) return true;
    const generation = loginGeneration;
    const payload = cloudClone(cloudPayload());
    const snapshotHash = cloudHash();
    cloudBusy = true;
    let successful = false;
    try {
      const changes = cloudDelta(verifiedRecoveryBase || cloudBase, payload);
      if (!Object.keys(changes).length) {
        setCloudMarker(revision, snapshotHash, payload, cloudMarker?.cloudUpdatedAt);
      } else {
        setCloudStatus("正在上載變更…");
        const result = await window.AdminAuth.patchData(revision, changes);
        if (!activeCloudSession(generation)) return false;
        setCloudMarker(result.revision, snapshotHash, payload, result.updatedAt);
      }
      successful = true;
      return true;
    } catch (error) {
      if (activeCloudSession(generation)) handleCloudError(error);
      if (strict) throw error;
      return false;
    } finally {
      cloudBusy = false;
      // A save during the request is based on the accepted snapshot, not the old full dataset.
      if (successful && activeCloudSession(generation) && !cloudLocalClean() && syncPreferences.upload) queueCloudSave();
      updateCloudStatus();
    }
  }

  async function syncBeforeAccountChange() {
    if (!cloudEnabled || !Number.isSafeInteger(cloudRevision)) throw new Error("先喺設定確認雲端同步正常，再建立登入帳戶。");
    clearTimeout(cloudSaveTimer);
    for (let attempt = 0; cloudBusy && attempt < 100; attempt++) await new Promise((resolve) => setTimeout(resolve, 100));
    if (cloudBusy) throw new Error("雲端資料正在同步，請稍後重試密碼設定。");
    if (!cloudLocalClean()) await uploadCloudData(cloudRevision, true);
    if (!cloudEnabled || !cloudLocalClean()) throw new Error("雲端資料未同步，登入帳戶尚未修改。");
  }

  async function checkStudentCredentialTarget(student) {
    if (cloudEnabled) {
      await syncBeforeAccountChange();
      return true;
    }
    const { data } = await window.AdminAuth.readData();
    const cloudStudent = Array.isArray(data?.students) ? data.students.find((item) => item.id === student.id) : null;
    if (!cloudStudent || cloudStudent.studentNumber !== student.studentNumber) {
      throw new Error("雲端尚未有相同編號嘅學生；請先核對並同步資料，避免建立錯誤帳戶。");
    }
    if ((cloudStudent.parentFamilyId || cloudStudent.id) !== (student.parentFamilyId || student.id)) {
      throw new Error("雲端家庭關聯與此裝置不同；請先核對資料，暫時唔會修改登入密碼。");
    }
    return false;
  }

  function queueCloudSave() {
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(() => {
      if (!state.loggedIn || state.role !== "admin" || !syncPreferences.upload) return;
      if (cloudEnabled) uploadCloudData();
      else checkCloudData();
    }, 800);
  }

  async function checkCloudData(force = false) {
    if (!state.loggedIn || state.role !== "admin" || !window.AdminAuth?.readData || cloudBusy) return;
    if (!force && !syncPreferences.download && !syncPreferences.upload) return;
    const generation = loginGeneration;
    const startHash = cloudHash();
    let uploadAfter = false;
    cloudBusy = true;
    try {
      // Probe just metadata when possible; full dataset is downloaded only upon a revision change,
      // an initial connection or a pending conflict. Requires the upgraded gateway.
      let status;
      if (cloudBase && cloudProtocol === 2 && window.AdminAuth.readDataStatus) {
        status = await window.AdminAuth.readDataStatus();
        if (!activeCloudSession(generation)) return;
        if (status.revision === cloudMarker?.revision && !cloudDeferred) {
          cloudRevision = status.revision;
          cloudEnabled = true;
          if (cloudLocalClean()) setCloudStatus("已同步雲端版本 " + cloudRevision + "。");
          else if (syncPreferences.upload || force) uploadAfter = true;
          else setCloudStatus("本機有未上載變更；自動上載已暫停。");
          return;
        }
      }
      const result = await window.AdminAuth.readData();
      if (!activeCloudSession(generation)) return;
      const { data } = result;
      const remote = normalizeCloud(data);
      cloudProtocol = result.syncProtocol || 0;
      cloudRevision = data.revision;
      if (cloudProtocol !== 2) {
        cloudEnabled = false;
        setCloudStatus("雲端同步服務尚未升級；本機資料保留，暫不自動上載。");
        return;
      }
      if (cloudMarker && data.revision < cloudMarker.revision) {
        cloudEnabled = false;
        setCloudStatus("雲端版本比本機舊；已停止同步，請核對備份。");
        return;
      }
      // The server may already have committed an upload whose response was lost.
      if (cloudEqual(cloudPayload(), remote)) {
        setCloudMarker(data.revision, cloudHash(), remote, data.updated_at);
      } else if ((!cloudMarker && !hadLocalDataAtStartup && !localStorage.getItem(CLOUD_KEY) && startHash === cloudHash() && !cloudBase) ||
                 (cloudLocalClean() && cloudMarker && data.revision > cloudMarker.revision)) {
        if ((!syncPreferences.download && !force) || hasOpenDraft()) {
          cloudEnabled = false;
          cloudDeferred = true;
          setCloudStatus("雲端有新版本；待完成編輯或啟用下載後更新。");
        } else applyCloudData(data);
      } else if (cloudMarker && data.revision === cloudMarker.revision) {
        cloudBase = cloudClone(remote);
        cloudEnabled = true;
        cloudDeferred = false;
        if (cloudLocalClean()) setCloudStatus("已同步雲端版本 " + data.revision + "。");
        else if (syncPreferences.upload || force) uploadAfter = true;
        else setCloudStatus("本機有未上載變更；自動上載已暫停。");
      } else {
        cloudEnabled = false;
        cloudDeferred = false;
        setCloudStatus(cloudMarker ? "雲端及本機都有不同變更；已停止覆蓋，請先匯出備份再核對。" :
          "雲端現有 " + cloudCounts(data) + "；請先核對首次同步。");
      }
    } catch (error) {
      if (activeCloudSession(generation)) handleCloudError(error);
    } finally {
      cloudBusy = false;
      if (uploadAfter && activeCloudSession(generation)) await uploadCloudData();
      updateCloudStatus();
    }
  }

  // Bounded local recovery snapshot: both sides before a manual replacement.
  // IndexedDB keeps this out of Git and avoids a second full localStorage copy.
  function saveRecoverySnapshot(remote) {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error("無法建立安全備份；請先匯出備份並核對。"));
      const request = window.indexedDB.open("swim-cloud-recovery", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
      request.onerror = () => reject(new Error("未能建立本機復原備份。"));
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("snapshots", "readwrite");
        tx.objectStore("snapshots").put({ savedAt: new Date().toISOString(), local: cloudClone(cloudPayload()), remote: cloudClone(remote) }, "latest");
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = tx.onerror = () => { db.close(); reject(new Error("未能安全備份；取消覆蓋。")); };
      };
    });
  }
  async function exportRecoverySnapshot() {
    if (!window.indexedDB) return showToast("此裝置不支援復原備份。");
    const request = window.indexedDB.open("swim-cloud-recovery", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
    request.onerror = () => showToast("未能讀取復原備份。");
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("snapshots", "readonly");
      const get = tx.objectStore("snapshots").get("latest");
      get.onsuccess = () => {
        db.close();
        if (!get.result) return showToast("尚無手動同步復原備份。");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([JSON.stringify(get.result, null, 2)], { type: "application/json" }));
        link.download = "swim-sync-recovery-" + todayYmd() + ".json";
        document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      };
      get.onerror = () => { db.close(); showToast("未能讀取復原備份。"); };
    };
  }
  async function manualCloudSync(direction) {
    if (state.role !== "admin" || cloudBusy) return;
    if (hasOpenDraft()) return showToast("請先儲存或關閉編輯視窗，再同步。");
    const generation = loginGeneration;
    const startHash = cloudHash();
    cloudBusy = true;
    try {
      const result = await window.AdminAuth.readData();
      if (!activeCloudSession(generation)) return;
      const { data } = result;
      const remote = normalizeCloud(data);
      const divergent = direction === "upload" && (!cloudMarker || data.revision !== cloudMarker.revision);
      if (divergent) {
        // This is never a background last-writer-wins operation. The administrator
        // must explicitly identify the audited cloud revision, after merging backups.
        if (!window.prompt || window.prompt("兩端沒有共同版本！只可在已逐筆核對/合併兩端備份後執行。此操作可能移除雲端獨有學生或課堂；財務紀錄仍受伺服器保護。若確認，輸入：復原 " + data.revision) !== "復原 " + data.revision) {
          setCloudStatus("未確認復原版本；取消上載，資料保留。");
          return;
        }
      }
      if (result.syncProtocol !== 2) return showToast("請先升級雲端同步服務。");
      const message = direction === "download" ? "下載會取代本機資料。" : "將目前裝置已確認的變更上載雲端。";
      if (!window.confirm(message + " 雲端：" + cloudCounts(data) + "、本機：" + cloudCounts(cloudPayload()) + "。系統會先保留雙方復原備份。確定繼續？")) return;
      await saveRecoverySnapshot(data);
      if (!activeCloudSession(generation) || startHash !== cloudHash() || hasOpenDraft()) return showToast("資料剛有改變；取消同步，請重試。");
      cloudProtocol = 2;
      if (direction === "download") applyCloudData(data);
      else {
        cloudBase = cloudClone(remote);
        cloudRevision = data.revision;
        cloudEnabled = true;
        cloudBusy = false;
        await uploadCloudData(data.revision, true, divergent ? remote : null);
      }
      showToast(cloudStatus);
    } catch (error) {
      if (activeCloudSession(generation)) handleCloudError(error);
    } finally { cloudBusy = false; updateCloudStatus(); }
  }

  async function checkAppVersion() {
    if (versionBusy || versionReloading || APP_VERSION === "local" || !state.loggedIn || !syncPreferences.update) return;
    if (typeof fetch !== "function" || !window.location?.href) return;
    versionBusy = true;
    const generation = loginGeneration;
    try {
      const manifestUrl = new URL("./version.json", window.location.href);
      manifestUrl.searchParams.set("check", String(Date.now()));
      const response = await fetch(manifestUrl, { cache: "no-store" });
      if (!response.ok) return;
      const manifest = await response.json();
      if (generation !== loginGeneration || !state.loggedIn || !/^[0-9a-f]{40}$/.test(manifest.version)) return;
      if (manifest.version === APP_VERSION) { pendingAppVersion = ""; versionStatus = ""; return; }
      pendingAppVersion = manifest.version;
      if (hasOpenDraft() || cloudBusy || (state.role === "admin" && !cloudLocalClean())) {
        versionStatus = "有新程式版本，完成編輯及同步後自動更新。";
        return;
      }
      const target = new URL(window.location.href);
      if (target.searchParams.get("__app_version") === pendingAppVersion) {
        versionStatus = "新版本仍在發佈或快取中；本次不重複重新整理。";
        return;
      }
      // Only reload after the actual entry has caught up with the manifest.
      target.searchParams.set("__app_version", pendingAppVersion);
      const html = await fetch(target, { cache: "no-store" });
      if (!html.ok || !(await html.text()).includes('name="swim-app-version" content="' + pendingAppVersion + '"')) return;
      if (!state.loggedIn || generation !== loginGeneration || hasOpenDraft() || cloudBusy ||
          (state.role === "admin" && !cloudLocalClean())) return;
      if (!window.AdminAuth.prepareUpdate?.(pendingAppVersion, state.currentModule)) {
        versionStatus = "新程式已發佈；此裝置無法安全保留登入，請稍後重新登入更新。";
        return;
      }
      versionReloading = true;
      window.location.replace(target.href);
    } catch { /* Offline/partial deployment: never reload blindly. */ }
    finally { versionBusy = false; updateCloudStatus(); }
  }

  function clearLegacyRooms() {
    const rooms = Array.isArray(state.suite.rooms) ? state.suite.rooms : [];
    if (!rooms.length) { state.suite.rooms = []; return; }
    const roomNames = new Map(rooms.map((room) => [room.id, room.name]));
    const keepRecordedName = (record, idKey, nameKey) => {
      if (record && !record[nameKey] && roomNames.has(record[idKey])) record[nameKey] = roomNames.get(record[idKey]);
    };
    state.students.forEach((student) => {
      keepRecordedName(student, "roomId", "roomName");
      (student.history || []).forEach((record) => {
        keepRecordedName(record, "roomId", "roomName");
        keepRecordedName(record, "newRoomId", "newRoomName");
      });
    });
    (state.suite.lessonBookings || []).forEach((booking) => keepRecordedName(booking, "roomId", "roomName"));
    state.suite.rooms = [];
    saveAll();
  }

  function clearIncompleteCourses() {
    const courses = Array.isArray(state.suite.courses) ? state.suite.courses : [];
    const obsolete = courses.filter((course) => !String(course.ageGroup || "").trim() || !String(course.classSize || "").trim());
    if (!obsolete.length) return;
    const byId = new Map(obsolete.map((course) => [course.id, course]));
    state.students.forEach((student) => {
      if (byId.has(student.courseId)) student.courseId = "";
      (student.enrollments || []).forEach((row) => {
        const course = byId.get(row.courseId);
        if (!course) return;
        if (!row.courseName) row.courseName = course.name;
        if (!Number(row.duration)) row.duration = Number(course.duration) || 60;
        if (!Number(row.originalFee)) row.originalFee = Number(course.fee) || 0;
        row.courseId = "";
      });
      (student.history || []).forEach((record) => {
        const course = byId.get(record.courseId);
        if (!course) return;
        if (!record.courseName) record.courseName = course.name;
        if (record.type === "completed" && !Number(record.durationMinutes)) record.durationMinutes = Number(course.duration) || 60;
        record.courseId = "";
      });
    });
    (state.suite.accounts || []).forEach((account) => {
      if (Array.isArray(account.courseIds)) account.courseIds = account.courseIds.filter((id) => !byId.has(id));
    });
    (state.suite.products || []).forEach((product) => {
      if (byId.has(product.courseId)) product.courseId = "";
    });
    state.suite.courses = courses.filter((course) => !obsolete.includes(course));
    saveAll();
  }

  function clampWhole(value, min, max, fallback) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function normalizeWeekday(value) {
    const number = Number(value);
    return Number.isInteger(number) && number >= 0 && number <= 6 ? number : 1;
  }

  function validDate(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) && !Number.isNaN(parseDate(value).getTime());
  }

  function validTime(value) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ""));
  }

  function normalizeEnteredTime(value, allowMidnight = false) {
    const raw = String(value || "").trim();
    const match = raw.match(/^(\d{1,2})(?:[:.](\d{1,2}))?$/);
    const compact = raw.match(/^(\d{3,4})$/);
    const hour = match ? Number(match[1]) : compact ? Number(raw.slice(0, -2)) : NaN;
    const minute = match ? Number(match[2] || 0) : compact ? Number(raw.slice(-2)) : NaN;
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute > 59 || hour > 24 || (hour === 24 && (!allowMidnight || minute !== 0))) return "";
    return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
  }

  function normalizeTimeInput(input) {
    if (!input?.matches?.("[data-time-input]")) return;
    const normalized = normalizeEnteredTime(input.value, input.dataset.timeEnd === "true");
    if (normalized && normalized !== input.value) {
      input.value = normalized;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function startOfToday() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }

  function parseDate(value) {
    const parts = String(value).split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function formatYmd(date) {
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
  }

  function addDays(date, days) {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  }

  function nextDateForWeekday(weekday) {
    const today = startOfToday();
    return addDays(today, (weekday - today.getDay() + 7) % 7);
  }

  function nextRecurringAfter(dateString, weekday) {
    let candidate = addDays(parseDate(dateString), 1);
    if (candidate < startOfToday()) candidate = startOfToday();
    return formatYmd(addDays(candidate, (weekday - candidate.getDay() + 7) % 7));
  }

  function dateDistance(dateString) {
    return Math.round((parseDate(dateString) - startOfToday()) / 86400000);
  }

  function formatLongDate(value) {
    return new Intl.DateTimeFormat("zh-HK", { month: "long", day: "numeric", weekday: "long" }).format(parseDate(value));
  }

  function formatShortDate(value) {
    return new Intl.DateTimeFormat("zh-HK", { month: "numeric", day: "numeric" }).format(parseDate(value));
  }

  function formatMoney(value, maximumFractionDigits = 0) {
    return new Intl.NumberFormat("zh-HK", { style: "currency", currency: "HKD", minimumFractionDigits: 0, maximumFractionDigits }).format(Number(value) || 0);
  }

  function formatTime(value) {
    if (!validTime(value)) return value || "";
    const parts = value.split(":").map(Number);
    const period = parts[0] < 12 ? "上午" : parts[0] < 18 ? "下午" : "晚上";
    return period + (parts[0] % 12 || 12) + ":" + String(parts[1]).padStart(2, "0");
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function findById(collection, id) {
    return collection.find((item) => item.id === id);
  }

  function lowBalance() {
    return clampWhole(state.suite.settings.lowBalance, 0, 50, LOW_DEFAULT);
  }

  function renderShell() {
    const settings = state.suite.settings;
    document.querySelector(".month-pass-link").hidden = !state.loggedIn || state.role !== "admin";
    document.documentElement.dataset.theme = settings.theme === "dark" ? "dark" : "light";
    elements.themeToggle.textContent = settings.theme === "dark" ? "☀" : "☾";
    elements.brandName.textContent = settings.brandName || "泳堂管家";
    elements.coachName.textContent = settings.coachName || "教練";
    elements.profileAvatar.textContent = [...(settings.brandName || "G")][0].toUpperCase();
    elements.featureGrid.innerHTML = FEATURES.map(featureCardHtml).join("");
    if (!state.loggedIn) showLoggedOut();
    else if (state.role === "tutor") renderTutorPortal();
    else if (state.role === "parent") renderParentPortal();
    else if (state.currentModule) renderModule();
    else showHome();
  }

  // R6 is the sole payments entry. The opaque iframe never receives session credentials.
  let billingWorkbenchFrame = null;
  let billingStudentContext = "";
  let billingIssuing = false;
  let billingContacts = new Map();
  let billingIssuedDocuments = new Map();
  let billingPdfUrl=null;
  function closeBillingShare(){
    document.getElementById?.("billing-share-dialog")?.remove?.();
    if(billingPdfUrl){URL.revokeObjectURL(billingPdfUrl);billingPdfUrl=null;}
  }
  function closeBillingWorkbench() {
    closeBillingShare();billingContacts.clear();billingIssuedDocuments.clear();
    document.getElementById?.("billing-reset-dialog")?.remove?.();
    billingWorkbenchFrame?.remove();
    billingWorkbenchFrame = null;
    document.body.classList.remove("billing-workbench-inline");
  }
  function openBillingForStudent(student) {
    if (!state.loggedIn || state.role !== "admin") return;
    billingStudentContext = student?.id || "";
    document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
    document.body.classList.remove("modal-open");
    openModule("payments");
  }
  function mountBillingWorkbench() {
    if (!state.loggedIn || state.role !== "admin" || state.currentModule !== "payments") return;
    document.body.classList.add("billing-workbench-inline");
    if (billingWorkbenchFrame?.parentNode === elements.moduleContent) return;
    const frame = document.createElement("iframe");
    frame.title = "收費、付款及會計工作台";
    frame.className = "billing-workbench-frame";
    frame.setAttribute("sandbox", "allow-scripts allow-modals allow-downloads");
    const billingUrl = new URL("billing-workbench/index.html?embedded=1", document.baseURI);
    billingUrl.searchParams.set("v", APP_VERSION);
    frame.src = billingUrl.href;
    billingWorkbenchFrame = frame;
    elements.moduleContent.replaceChildren(frame);
  }
  function currentBillingFrame(frame) {
    return frame === billingWorkbenchFrame && state.loggedIn && state.role === "admin" && state.currentModule === "payments";
  }
  // Read-only billing projection: match the same saved attendance/history as student history.
  // Never infer paid status from aggregate balances, nor infer a fee from headcount.
  function projectBillingLessons(students, bookings) {
    const norm = x => String(x ?? "").trim().toLowerCase();
    const money = x => x !== null && x !== undefined && x !== "" && Number.isFinite(Number(x)) && Number(x) >= 0 && Math.abs(Number(x)*100-Math.round(Number(x)*100))<1e-6 ? Math.round(Number(x)*100) : null;
    const rows = [];
    for (const st of students) {
      const history = Array.isArray(st.history) ? st.history : [];
      const byBooking = new Map();
      for (const h of history) if (h.bookingId && ["completed","rescheduled"].includes(h.type) && !byBooking.has(h.bookingId)) byBooking.set(h.bookingId,h);
      const project = (b,h) => {
        const a=b?.attendance?.[st.id];
        const status=a?.status || (h?.attendanceStatus==="absent"?"absent":h?.type==="completed"?"present":"pending");
        const deduct=a?.deduct ?? h?.type==="completed";
        const leave=a?.leave ?? h?.parentLeave ?? false;
        if (leave || !(status==="present" || (status==="absent" && deduct))) return;
        const date=b?.date || h?.lessonDate;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date||"") || !Number.isFinite(Date.parse(date))) return;
        const course=b?.studentCourses?.[st.id] || b || {};
        const name=course.courseName || h?.courseName || "";
        const selected=b?.studentFeeSelections?.[st.id];
        const chosen=selected && norm(selected.courseName)===norm(name) && money(selected.fee)!==null ? selected : null;
        const options=(st.enrollments||[]).filter(e=>norm(e.courseName)===norm(name));
        const recorded=money(h?.lessonFee);
        const matched=recorded===null?[]:options.filter(e=>money(e.netFee??e.originalFee)===recorded);
        const selectionConflict=recorded!==null&&chosen&&money(chosen.fee)!==recorded;
        const enrollment=recorded!==null?(matched.length===1?matched[0]:null):options.length===1?options[0]:null;
        const fee=recorded ?? money(chosen?.fee) ?? money(enrollment?.netFee??enrollment?.originalFee);
        const ratio=h?.classSize || (!selectionConflict&&chosen?.classSize) || enrollment?.classSize || "";
        const discount=h?.lessonDiscount ?? b?.studentDiscounts?.[st.id];
        const reduction=discount && ["class","trial"].includes(discount.reason) ? money(discount.amount) : 0;
        const net=fee!==null && reduction!==null && reduction<=fee ? fee-reduction : null;
        const advances=h?.lessonAdvanceCharges ?? b?.studentAdvanceCharges?.[st.id] ?? [];
        const id=b?.id || h?.bookingId || h?.id;
        if (!id) return;
        rows.push({id:String(id),studentId:st.id,date,course:name,ratio,fee:net,status,review:!name||!ratio||net===null||!!selectionConflict||!b||advances.length>0,
          start:b?.studentSlots?.[st.id]?.start||b?.start||h?.lessonTime||"",end:b?.studentSlots?.[st.id]?.end||b?.end||""});
      };
      const seen=new Set();
      for(const b of bookings) if(b?.id && b.studentIds?.includes(st.id) && !seen.has(b.id)){seen.add(b.id);project(b,byBooking.get(b.id));}
      for(const h of history) if(h.type==="completed" && !seen.has(h.bookingId||h.id)){seen.add(h.bookingId||h.id);project(null,h);}
    }
    return rows;
  }
  async function sendBillingData(frame) {
    const send = data => {if(currentBillingFrame(frame)) frame.contentWindow.postMessage(data, "*");};
    try {
      const {data} = await window.AdminAuth.readData();
      if (!data || !Array.isArray(data.students) || !Number.isSafeInteger(data.revision)) throw Error("雲端資料未確認");
      const suite = data.suite || {};
      const saved = (suite.courses || []).filter(c => c.ageGroup && c.classSize);
      const keys = new Set(saved.map(window.SwimCourseImport.key));
      const hidden = new Set(suite.hiddenReferenceCourses || []);
      const refs = suite.catalog?.courses;
      if (!Array.isArray(refs)) throw Error("課程設定未確認");
      const catalog = [...saved,...refs.filter(c => !keys.has(window.SwimCourseImport.key(c)) && !hidden.has(window.SwimCourseImport.key(c)))].map(c => ({name:c.name}));
      const pools = (suite.poolLocations || []).map(p => ({pool:p.pool,poolType:p.poolType}));
      const students = data.students.map(s => ({
        id:s.id,name:s.name,guardianName:s.guardianName,studentNumber:s.studentNumber,whatsapp:s.whatsapp,
        initialRoomId:s.initialRoomId,initialRoomName:s.initialRoomName,roomId:s.roomId,roomName:s.roomName,
        remaining:s.remaining,prepaid:s.prepaid,unpaidLessons:s.unpaidLessons,ageGroup:s.ageGroup,
        enrollments:(s.enrollments || []).map(e => ({id:e.id,courseName:e.courseName,netFee:e.netFee,classSize:e.classSize,ageGroup:e.ageGroup,firstDate:e.firstDate}))
      }));
      const payments=(suite.payments||[]).map(p=>({id:p.id,studentId:p.studentId,date:p.date,amount:p.amount,method:p.method,lessons:p.lessons,receiptNo:p.receiptNo}));
      billingContacts=new Map();
      const duplicateContactIds=new Set();
      for(const s of data.students){const id=String(s.id||"");if(!id||duplicateContactIds.has(id))continue;if(billingContacts.has(id)){billingContacts.delete(id);duplicateContactIds.add(id);continue;}billingContacts.set(id,{studentNo:String(s.studentNumber||""),name:String(s.name||""),phone:window.SwimPhone.normalizeExisting(s.whatsapp)});}
      let invoices=[],ready=false,backdateReady=false,historyReady=false,generation=0,paidLessons=[];
      try {const result=await window.AdminAuth.billingList();invoices=result.invoices||[];ready=result.ready===true;backdateReady=result.backdateReady===true;historyReady=result.historyReady===true;generation=result.generation;paidLessons=result.paidLessons||[];} catch {}
      billingIssuedDocuments=new Map(invoices.filter(i=>i.official===true).map(i=>[i.no,String(i.student?.id||"")]));
      const studentId=billingStudentContext; billingStudentContext="";
      send({type:"gp-billing-data",revision:data.revision,catalog,pools,students,payments,invoices,ready,backdateReady,historyReady,generation,paidLessons,studentId,lessons:projectBillingLessons(data.students,suite.lessonBookings||[]),invoiceTerms:typeof suite.settings?.companyProfile?.invoiceTerms==="string"?suite.settings.companyProfile.invoiceTerms:""});
    } catch { send({type:"gp-billing-error",message:"無法讀取正式學生資料，請重新登入或重試。"}); }
  }
  if(typeof window.addEventListener==="function") window.addEventListener("message",async event=>{
    const frame=billingWorkbenchFrame;
    if(!frame || event.source!==frame.contentWindow || event.origin!=="null" || !currentBillingFrame(frame)) return;
    if(event.data?.type==="gp-billing-exit") return showHome();
    if(event.data?.type==="gp-billing-ready") return sendBillingData(frame);
    if(event.data?.type==="gp-billing-reset-dialog"){
      if(!state.loggedIn||state.role!=="admin"||billingIssuing||document.getElementById("billing-reset-dialog"))return;
      const dialog=document.createElement("dialog");dialog.id="billing-reset-dialog";dialog.className="billing-pdf-dialog";
      const title=document.createElement("h3");title.textContent="確認重置財務資料？";
      const detail=document.createElement("p");detail.textContent="重置會清除測試 Invoice、Official Receipt 及相關財務資料，重設單號；學生資料及上課記錄保持不變。已寄出的單據不能收回。";
      const warning=document.createElement("p");warning.textContent="請再次確認：是否剷除 Invoice database 資料？";
      const status=document.createElement("p");status.setAttribute("role","status");
      const cancel=document.createElement("button");cancel.type="button";cancel.className="button";cancel.textContent="取消";
      const confirm=document.createElement("button");confirm.type="button";confirm.className="button billing-reset-confirm";confirm.textContent="確認剷除";
      const close=()=>{dialog.close();dialog.remove()};cancel.addEventListener("click",close);
      dialog.addEventListener("cancel",e=>{e.preventDefault();if(!billingIssuing)close()});
      confirm.disabled=true;status.textContent="正在核對可重置的測試單據…";
      let ticket=null;
      confirm.addEventListener("click",async()=>{
        if(!ticket||billingIssuing)return;
        billingIssuing=true;confirm.disabled=true;cancel.disabled=true;
        try {
          const result=await window.AdminAuth.billingReset({confirmation:ticket,phrase:"確認剷除測試財務資料"});
          if(result.reset!==true)throw Error(result.message||"重置未獲批准。");
          closeBillingShare();billingIssuedDocuments.clear();ticket=null;status.textContent="測試財務資料已重置；學生及課堂記錄保持不變。";
          await sendBillingData(frame);
        }catch(e){status.textContent=e.message+" 請重新讀取核對。";ticket=null}
        finally{billingIssuing=false;cancel.disabled=false;}
      });
      dialog.append(title,detail,warning,status,cancel,confirm);document.body.append(dialog);dialog.showModal();
      try{
        const preview=await window.AdminAuth.billingResetPreview();
        if(!dialog.isConnected)return;
        if(preview.ready===true&&typeof preview.token==="string"){ticket=preview.token;status.textContent="將清除 "+preview.count+" 張已批准的測試單據；確認有效期 5 分鐘。";confirm.disabled=false;}
        else status.textContent=(preview.message||"沒有已批准的測試單據。")+" 沒有刪除任何資料。";
      }catch(e){status.textContent="未能核對重置服務；沒有刪除任何資料。";}
      return;
    }
    if(event.data?.type==="gp-billing-pdf"){
      const msg=event.data,contact=billingContacts.get(String(msg.studentId||""));
      const fail=message=>frame.contentWindow.postMessage({type:"gp-billing-share-error",message},"*");
      if(!contact||contact.studentNo!==String(msg.studentNo||"")||msg.action!=="share"||!(msg.bytes instanceof ArrayBuffer)||msg.bytes.byteLength<8||msg.bytes.byteLength>30*1024*1024||new TextDecoder().decode(msg.bytes.slice(0,5))!=="%PDF-")return fail("PDF 或學生資料未能核對，請重新讀取。");
      if(msg.official&&billingIssuedDocuments.get(msg.no)!==String(msg.studentId||""))return fail("正式單號與學生資料不符，請重新讀取。");
      closeBillingShare();
      const name=(msg.official&&/^[A-Za-z0-9_/-]{1,60}$/.test(msg.no)?msg.no.replace(/\//g,"-"):"DRAFT")+".pdf";
      const file=new File([msg.bytes],name,{type:"application/pdf"});
      const url=URL.createObjectURL(file);billingPdfUrl=url;
      const dialog=document.createElement("dialog");dialog.id="billing-share-dialog";dialog.className="billing-pdf-dialog";
      const title=document.createElement("h3");title.textContent="PDF 分享及列印";
      const detail=document.createElement("p");detail.textContent=contact.name+" · "+(msg.official?name:"草稿，未正式發出，不作收款用途。");
      const hint=document.createElement("p");hint.textContent="分享 PDF 後，請自行選擇儲存檔案、WhatsApp、WeChat 或列印（視乎裝置支援）。系統不會自動發送或保留 PDF。";
      const status=document.createElement("p");status.setAttribute("role","status");
      const share=document.createElement("button");share.type="button";share.className="button";share.textContent="分享 PDF";
      let supported=false;try{supported=typeof navigator.share==="function"&&navigator.canShare?.({files:[file]})===true}catch{}
      share.disabled=!supported;if(!supported)status.textContent="此瀏覽器不支援原生檔案分享，請開啟或下載 PDF。";
      share.addEventListener("click",async()=>{
        try{await navigator.share({files:[file]});status.textContent="已交予系統分享選單，請自行確認是否送達。"}
        catch(error){status.textContent=error.name==="AbortError"?"已取消分享；可再次操作。":"分享未完成，請開啟或下載 PDF。"}
      });
      const open=document.createElement("a");open.href=url;open.target="_blank";open.rel="noopener noreferrer";open.className="button";open.textContent="開啟 PDF／列印";
      const download=document.createElement("a");download.href=url;download.download=name;download.className="button";download.textContent="下載 PDF";
      dialog.append(title,detail,hint,status,share,open,download);
      const cancel=document.createElement("button");cancel.type="button";cancel.className="button";cancel.textContent="關閉";cancel.addEventListener("click",closeBillingShare);
      dialog.addEventListener("cancel",e=>{e.preventDefault();closeBillingShare()});
      dialog.append(cancel);document.body.append(dialog);dialog.showModal();
      if(supported&&navigator.userActivation?.isActive===true){
        try{await navigator.share({files:[file]});if(document.getElementById("billing-share-dialog")===dialog)closeBillingShare()}
        catch(error){status.textContent=error.name==="AbortError"?"已取消分享；可再次操作。":"請按「分享 PDF」或開啟／下載檔案。"}
      }
      return;
    }
    if(event.data?.type!=="gp-billing-issue" || billingIssuing) return;
    billingIssuing=true;
    try {
      const result=await window.AdminAuth.billingIssue({requestId:event.data.requestId,input:event.data.input});
      if(currentBillingFrame(frame)){
        if(result.invoice?.official===true)billingIssuedDocuments.set(result.invoice.no,String(result.invoice.student?.id||""));
        frame.contentWindow.postMessage({type:"gp-billing-issued",invoice:result.invoice},"*");
      }
    } catch(error) {
      if(currentBillingFrame(frame)) frame.contentWindow.postMessage({type:"gp-billing-error",message:error.message||"發出未確認，請核對單據紀錄後重試。",issue:true},"*");
    } finally {billingIssuing=false;}
  });

  function featureCardHtml(item) {
    return '<button class="feature-card" type="button" data-module="' + item.id + '" style="--card-accent:' + item.accent + '">' +
      '<span class="feature-icon" aria-hidden="true">' + item.icon + '</span>' +
      '<strong>' + escapeHtml(item.title) + '</strong><small>' + escapeHtml(item.description) + '</small></button>';
  }

  function showHome() {
    if (state.role === "tutor") return renderTutorPortal();
    if (state.role === "parent") return renderParentPortal();
    document.documentElement.classList?.remove("auth-logged-out");
    document.body.classList.remove("auth-logged-out");
    if (state.currentModule === "month-pass") elements.moduleContent.innerHTML = "";
    closeBillingWorkbench();
    settingsDraft = false;
    state.currentModule = null;
    document.body.dataset.module = "";
    document.querySelector("#payment-top-actions").hidden = true;
    setMonthPassChrome();
    elements.peopleTopActions.hidden = true;
    elements.peopleMoreButton.hidden = true;
    elements.locationTopActions.hidden = true;
    elements.locationMoreButton.hidden = true;
    elements.themeToggle.hidden = false;
    elements.logoutButton.hidden = false;
    elements.homeView.hidden = false;
    elements.moduleView.hidden = true;
    elements.loggedOutView.hidden = true;
    elements.bottomNav.hidden = false;
    elements.pageLabel.textContent = "主頁";
    setActiveNav(null);
    window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
  }

  function syncLoginViewport() {
    const view = elements.loggedOutView;
    const page = view.querySelector?.(".auth-page");
    if (!page || !view.clientHeight) return;
    const fits = page.scrollHeight <= view.clientHeight + 1;
    view.classList.toggle("auth-fits-viewport", fits);
    if (fits) view.scrollTop = 0;
  }

  function showLoggedOut(resetLogin = false) {
    closeBillingWorkbench();
    clearTimeout(cloudSaveTimer);
    cloudEnabled = false;
    cloudBase = null;
    cloudProtocol = 0;
    settingsDraft = false;
    state.loggedIn = false;
    state.role = "";
    document.querySelector(".month-pass-link").hidden = true;
    state.tutorPortal = null;
    state.parentPortal = null;
    state.parentCredential = null;
    if (resetLogin) {
      loginGeneration += 1;
      state.currentModule = null;
      elements.adminLoginForm.hidden = false;
      elements.adminResetForm.hidden = true;
      document.querySelector("#auth-main-content").hidden = false;
      document.querySelector("#auth-privacy-view").hidden = true;
      elements.adminLoginForm.reset?.();
      elements.adminLoginForm.elements.email.value = "";
      elements.adminLoginForm.elements.password.value = "";
      elements.adminLoginForm.elements.password.type = "password";
      document.querySelector('#admin-login-form [data-auth-visibility="admin-password"]')?.setAttribute("aria-pressed", "false");
      document.querySelector("#auth-consent").checked = false;
      elements.adminLoginError.textContent = "";
      window.LoginUI?.setLoginBusy(false);
      window.LoginUI?.translate?.();
    }
    document.documentElement.classList?.add("auth-logged-out");
    document.body.classList.add("auth-logged-out");
    document.body.dataset.module = "";
    setMonthPassChrome();
    document.body.classList.remove("nav-expanded");
    document.body.classList.remove("modal-open");
    document.querySelectorAll("dialog[open]").forEach((dialog) => dialog.close());
    elements.moduleContent.innerHTML = "";
    elements.peopleTopActions.hidden = true;
    elements.peopleMoreButton.hidden = true;
    elements.locationTopActions.hidden = true;
    elements.locationMoreButton.hidden = true;
    elements.themeToggle.hidden = true;
    elements.logoutButton.hidden = true;
    elements.homeView.hidden = true;
    elements.moduleView.hidden = true;
    elements.loggedOutView.hidden = false;
    elements.bottomNav.hidden = true;
    elements.pageLabel.textContent = "泳堂管家";
    window.scrollTo(0, 0);
    elements.loggedOutView.scrollTop = 0;
    window.requestAnimationFrame?.(syncLoginViewport);
  }

  function renderTutorPortal() {
    closeBillingWorkbench();
    const portal = state.tutorPortal || {};
    const snapshot = portal.snapshot || {};
    const profiles = Array.isArray(snapshot.profiles) ? snapshot.profiles : [];
    const assignments = Array.isArray(snapshot.assignments) ? snapshot.assignments : [];
    const leaveRequests = Array.isArray(portal.leaveRequests) ? portal.leaveRequests : [];
    document.documentElement.classList?.remove("auth-logged-out");
    document.body.classList.remove("auth-logged-out");
    document.body.dataset.module = "tutor-portal";
    elements.homeView.hidden = true;
    elements.loggedOutView.hidden = true;
    elements.moduleView.hidden = false;
    elements.bottomNav.hidden = true;
    elements.peopleTopActions.hidden = true;
    elements.peopleMoreButton.hidden = true;
    elements.locationTopActions.hidden = true;
    elements.locationMoreButton.hidden = true;
    elements.themeToggle.hidden = false;
    elements.logoutButton.hidden = false;
    elements.pageLabel.textContent = "導師工作台";
    elements.moduleKicker.textContent = "導師帳戶";
    elements.moduleTitle.textContent = "我的班別";
    elements.moduleDescription.textContent = "同一登入電郵下的所有導師身分會顯示在這裏。";
    elements.moduleActions.innerHTML = '<button class="button button-secondary" type="button" data-action="tutor-refresh">更新資料</button>';
    elements.moduleContent.innerHTML = '<section class="panel"><div class="panel-heading"><div><h2>' + escapeHtml(portal.email || "導師") + '</h2><p>' + profiles.length + ' 個導師身分 · 本月 ' + (Number(snapshot.summary?.classes) || 0) + ' 班 · 去重工時 ' + formatHours(Number(snapshot.summary?.hours) || 0) + ' 小時</p></div></div><p class="helper-text">共享帳戶薪金待管理員確認計法；同時段只計一次實際工時。</p><div class="shared-tutor-grid">' + profiles.map((profile) => '<article class="shared-tutor-card"><h3>' + escapeHtml(profile.name) + '</h3><p>' + escapeHtml((profile.courses || []).join("、") || "未指定課程") + '</p><strong>本月 ' + (Number(profile.classes) || 0) + ' 班</strong></article>').join('') + '</div></section>' +
      '<section class="panel"><div class="panel-heading"><div><h2>已編配課堂與點名</h2><p>只顯示獲編配學生姓名。導師只標記出席或缺席；缺席是否補堂由管理員決定。</p></div></div>' + (assignments.length ? '<div class="list-stack">' + assignments.map(tutorAssignmentHtml).join('') + '</div>' : '<p class="helper-text">暫未有已同步的課堂。</p>') + '</section>' +
      '<section class="panel"><div class="panel-heading"><div><h2>請假申請</h2><p>提交後由管理員處理。</p></div></div><form id="tutor-leave-form" class="tutor-leave-form"><label class="field"><span>開始日期</span><input name="startDate" type="date" required></label><label class="field"><span>結束日期</span><input name="endDate" type="date" required></label><label class="field tutor-leave-reason"><span>原因</span><textarea name="reason" maxlength="500" required></textarea></label><button class="button button-primary" type="submit">提交請假申請</button><p id="tutor-leave-error" class="form-error" role="alert"></p></form>' + (leaveRequests.length ? '<div class="list-stack tutor-leave-history">' + leaveRequests.map((item) => '<article class="list-row"><div class="row-main"><strong>' + escapeHtml(item.start_date + ' 至 ' + item.end_date) + '</strong><span>' + escapeHtml(item.reason) + '</span><span>' + escapeHtml(tutorLeaveStatus(item.status)) + '</span></div></article>').join('') + '</div>' : '<p class="helper-text">暫未有請假申請。</p>') + '</section>';
  }

  function renderParentPortal() {
    closeBillingWorkbench();
    const portal = state.parentPortal || {};
    const students = Array.isArray(portal.students) ? portal.students : [];
    const bookings = Array.isArray(portal.bookings) ? portal.bookings : [];
    const announcements = Array.isArray(portal.announcements) ? portal.announcements : [];
    document.documentElement.classList?.remove("auth-logged-out");
    document.body.classList.remove("auth-logged-out");
    document.body.dataset.module = "parent-portal";
    elements.homeView.hidden = true;
    elements.loggedOutView.hidden = true;
    elements.moduleView.hidden = false;
    elements.moduleHeading.hidden = false;
    elements.bottomNav.hidden = true;
    elements.peopleTopActions.hidden = true;
    elements.peopleMoreButton.hidden = true;
    elements.locationTopActions.hidden = true;
    elements.locationMoreButton.hidden = true;
    elements.themeToggle.hidden = false;
    elements.logoutButton.hidden = false;
    elements.pageLabel.textContent = "家長／學員專區";
    elements.moduleKicker.textContent = "專屬帳戶";
    elements.moduleTitle.textContent = "課堂資訊";
    elements.moduleDescription.textContent = "只顯示此登入帳戶獲授權嘅學生資料。";
    elements.moduleActions.innerHTML = '<button class="button button-secondary" type="button" data-action="parent-refresh">更新資料</button>';
    elements.moduleContent.innerHTML = '<section class="panel"><div class="panel-heading"><div><h2>' + escapeHtml(portal.loginEmail || "家長／學員") + '</h2><p>' + students.length + ' 位學生</p></div></div>' +
      (students.length ? '<div class="list-stack">' + students.map((student) => '<article class="list-row"><div class="row-main"><strong>' + escapeHtml(student.name) + (student.studentNumber ? '（' + escapeHtml(student.studentNumber) + '）' : '') + '</strong><span>剩餘 ' + (Number(student.remaining) || 0) + ' 堂 · 未付 ' + (Number(student.unpaidLessons) || 0) + ' 堂</span><span>' + escapeHtml((student.enrollments || []).map((item) => item.courseName || "").filter(Boolean).join("、")) + '</span></div></article>').join('') + '</div>' : '<p class="helper-text">暫未有已連結學生。</p>') + '</section>' +
      '<section class="panel"><div class="panel-heading"><div><h2>已編排課堂</h2></div></div>' +
      (bookings.length ? '<div class="list-stack">' + bookings.sort((a, b) => String(a.date).localeCompare(String(b.date))).map((booking) => '<article class="list-row"><div class="row-main"><strong>' + escapeHtml(booking.date + ' ' + booking.start + '–' + booking.end) + '</strong><span>' + escapeHtml([booking.courseName, booking.locationName].filter(Boolean).join(' · ')) + '</span><span>' + escapeHtml((booking.studentIds || []).map((id) => students.find((student) => student.id === id)?.name).filter(Boolean).join('、')) + '</span></div></article>').join('') + '</div>' : '<p class="helper-text">暫未有已編排課堂。</p>') + '</section>' +
      '<section class="panel"><div class="panel-heading"><div><h2>公告</h2></div></div>' +
      (announcements.length ? '<div class="list-stack">' + announcements.map((item) => '<article class="list-row"><div class="row-main"><strong>' + escapeHtml(item.title || "公告") + '</strong><span>' + escapeHtml(item.content || "") + '</span></div></article>').join('') + '</div>' : '<p class="helper-text">暫未有公告。</p>') + '</section>';
  }

  function tutorAssignmentHtml(item) {
    const recorded = Array.isArray(state.tutorPortal?.attendance) ? state.tutorPortal.attendance : [];
    const students = Array.isArray(item.students) ? item.students : [];
    return '<article class="tutor-assignment"><div><strong>' + escapeHtml(item.date + ' ' + item.start + '–' + item.end) + '</strong><p>' + escapeHtml([item.courseName, item.ageGroup, item.classSize, (item.tutors || []).join("、"), item.location || "未指定地點"].filter(Boolean).join(" · ")) + '</p></div>' +
      (students.length ? '<div class="tutor-roll">' + students.map((student) => {
        const mark = recorded.find((row) => row.lesson_id === item.id && row.student_id === student.id);
        const locked = Boolean(mark?.decision || mark?.applied_at);
        return '<div class="tutor-roll-row"><strong>' + escapeHtml(student.name) + '</strong><span>' + (mark ? escapeHtml(mark.status === "present" ? "已標記出席" : "已標記缺席，待管理員決定") : "未點名") + '</span><div class="row-actions"><button class="mini-button" type="button" data-action="tutor-attendance" data-lesson-id="' + escapeHtml(item.id) + '" data-student-id="' + escapeHtml(student.id) + '" data-value="present" ' + (item.date > todayYmd() || locked ? 'disabled' : '') + '>出席</button><button class="mini-button" type="button" data-action="tutor-attendance" data-lesson-id="' + escapeHtml(item.id) + '" data-student-id="' + escapeHtml(student.id) + '" data-value="absent" ' + (item.date > todayYmd() || locked ? 'disabled' : '') + '>缺席</button></div></div>';
      }).join('') + '</div>' : '<p class="helper-text">這班暫未編配學生。</p>') + '</article>';
  }

  function tutorLeaveStatus(status) {
    return status === "approved" ? "已批准" : status === "rejected" ? "不獲批准" : "待處理";
  }

  function openModule(id) {
    if (!state.loggedIn || state.role !== "admin") return;
    document.documentElement.classList?.remove("auth-logged-out");
    document.body.classList.remove("auth-logged-out");
    if (!moduleMeta[id]) return;
    closeBillingWorkbench();
    if (id !== "courses") state.courseMenuOpen = false;
    if (state.currentModule !== id) settingsDraft = false;
    state.currentModule = id;
    elements.homeView.hidden = true;
    elements.loggedOutView.hidden = true;
    elements.moduleView.hidden = false;
    elements.bottomNav.hidden = false;
    renderModule();
    if (id === "accounts") { refreshTutorLeaveRequests(); refreshTutorAttendance(); refreshParentFamilies(); }
    setActiveNav(id);
    window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
  }

  async function refreshTutorLeaveRequests() {
    if (state.role !== "admin") return;
    try {
      const result = await window.AdminAuth.getTutorLeaveRequests();
      state.tutorLeaveRequests = Array.isArray(result.leaveRequests) ? result.leaveRequests : [];
      if (state.currentModule === "accounts") renderModule();
    } catch { /* The administrator can still use local accounts while the tutor service is unavailable. */ }
  }

  async function refreshParentFamilies() {
    if (state.role !== "admin") return;
    try {
      const result = await window.AdminAuth.getParentPreview();
      state.parentFamilies = Array.isArray(result.families) ? result.families : [];
      if (state.currentModule === "accounts") renderModule();
    } catch (error) { showToast(error.message || "未能核對家長帳戶。"); }
  }

  async function refreshTutorAttendance() {
    if (state.role !== "admin") return;
    try {
      const result = await window.AdminAuth.getAttendance();
      state.tutorAttendance = Array.isArray(result.attendance) ? result.attendance : [];
      if (state.currentModule === "accounts") renderModule();
    } catch { /* Keep local records usable when the cloud service is unavailable. */ }
  }

  function setActiveNav(id) {
    document.querySelectorAll(".bottom-nav button").forEach((button) => {
      const isHome = !id && button.dataset.action === "go-home";
      button.classList.toggle("is-active", isHome || button.dataset.module === id);
    });
  }

  function renderModule() {
    const meta = moduleMeta[state.currentModule];
    if (!meta) return showHome();
    elements.pageLabel.textContent = meta.title;
    elements.moduleKicker.textContent = meta.id === "rooms" ? "泳池・地點・集合位置" : meta.description;
    elements.moduleTitle.textContent = meta.title;
    elements.moduleDescription.textContent = moduleDescription(meta.id);
    document.body.dataset.module = meta.id;
    const inlineBilling = meta.id === "payments" && state.loggedIn && state.role === "admin";
    // Real money controls are only visible on the real payment screen.
    document.querySelector("#payment-top-actions").hidden = meta.id !== "payments" || state.role !== "admin" || inlineBilling;
    if (inlineBilling) elements.pageLabel.textContent = "付款";
    setMonthPassChrome();
    elements.peopleTopActions.hidden = meta.id !== "people";
    elements.peopleMoreButton.hidden = meta.id !== "people";
    elements.courseMoreButton.hidden = meta.id !== "courses";
    elements.courseMoreButton.setAttribute("aria-expanded", String(meta.id === "courses" && state.courseMenuOpen));
    elements.courseTopMenu.hidden = meta.id !== "courses" || !state.courseMenuOpen;
    elements.locationTopActions.hidden = meta.id !== "rooms";
    elements.locationMoreButton.hidden = meta.id !== "rooms";
    elements.themeToggle.hidden = true;
    elements.logoutButton.hidden = true;
    elements.peopleMoreButton.setAttribute("aria-expanded", String(meta.id === "people" && state.peopleMenuOpen));
    elements.locationMoreButton.setAttribute("aria-expanded", String(meta.id === "rooms" && state.locationMenuOpen));
    elements.moduleHeading.hidden = inlineBilling || ["schedule", "month-pass", "courses", "rooms", "announcements"].includes(meta.id);
    elements.moduleActions.innerHTML = inlineBilling ? "" : moduleActionHtml(meta.id);
    const renderers = {
      schedule: renderSchedule,
      courses: renderCourses,
      people: renderPeople,
      rooms: renderRooms,
      payments: renderPayments,
      manual: renderManual,
      accounts: renderAccounts,
      products: renderProducts,
      announcements: renderAnnouncements,
      settings: renderSettings,
      contact: renderContact,
      help: renderHelp,
      "month-pass": () => '<iframe class="month-pass-frame" title="月票" src="./month-pass/?v=' + APP_VERSION + '" allow="web-share"></iframe>'
    };
    if (inlineBilling) return mountBillingWorkbench();
    elements.moduleContent.innerHTML = renderers[meta.id]();
  }

  function moduleDescription(id) {
    const descriptions = {
      schedule: "查看日、週、月安排，完成、取消或更改下一堂。",
      courses: "按課程名稱、年齡組別及課程人數，查看完整課程時間與每位學生的課堂費用。",
      people: "集中管理學生及導師資料、堂數與負責安排。",
      rooms: "排程的課堂泳池篩選，預約泳班時的地點選項，以及新增學生資料時學生偏好的泳班地點選項，均會使用此清單。舊有地點已從可選清單移除，現有泳班及預約記錄的地點名稱仍會保留。",
      payments: "學生、Invoice、收款及堂數管理。",
      manual: "保存學生功課、課堂筆記與相片。",
      accounts: "管理導師資料及家長雲端登入；家長密碼只會喺建立或重設時顯示一次。",
      products: "建立可上架的課程產品、售價及產品圖片。",
      announcements: "發布活動、課程消息及停課通告。",
      settings: "設定品牌、帳戶類別、提醒門檻及資料備份。",
      contact: "集中顯示聯絡方式並準備查詢訊息。",
      help: "查看完整開台流程及常見問題。"
    };
    return descriptions[id] || "";
  }

  function moduleActionHtml(id) {
    if (id === "payments") return "";
    const actions = {
      schedule: ["add-lesson", "＋ 編排課堂"],
      manual: ["add-manual", "＋ 新增紀錄"],
      accounts: ["add-tutor", "＋ 新增導師"],
      products: ["add-product", "＋ 新增產品"],
      announcements: ["add-announcement", "＋ 新增公告"]
    };
    if (!actions[id]) return "";
    return '<button class="button button-primary" type="button" data-action="' + actions[id][0] + '">' + actions[id][1] + "</button>";
  }

  function statsHtml(items) {
    return '<div class="stats-grid">' + items.map((item) =>
      '<article class="stat-card"><span>' + escapeHtml(item.label) + '</span><strong>' + escapeHtml(item.value) +
      (item.unit ? '<em>' + escapeHtml(item.unit) + "</em>" : "") + "</strong></article>"
    ).join("") + "</div>";
  }

  function renderSchedule() {
    const mode = state.scheduleMode;
    const selected = parseDate(state.scheduleDate || todayYmd());
    const rangeLabel = mode === "month" ? selected.getFullYear() + "年" + (selected.getMonth() + 1) + "月" :
      mode === "week" ? calendarShortDate(mondayOf(selected)) + " – " + calendarShortDate(addDays(mondayOf(selected), 6)) :
      calendarShortDate(selected) + " · " + WEEKDAYS[selected.getDay()];
    const modes = [["day", "▣ 日"], ["week", "▣ 週"], ["month", "▦ 月"]];
    const isList = state.scheduleDisplay === "list";
    const listIcon = '<svg class="schedule-view-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="1" stroke="currentColor" stroke-width="1.5"/><path d="M3 9.33h18M3 14.67h18M9 4v16" stroke="currentColor" stroke-width="1.4"/><path d="M5.2 6h1.6v1.6H5.2zM5.2 11.2h1.6v1.6H5.2zM5.2 16.4h1.6V18H5.2z" fill="currentColor"/></svg>';
    const calendarIcon = '<svg class="schedule-view-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="1.5" stroke="currentColor" stroke-width="1.7"/><path d="M7.5 3v4M16.5 3v4M3 9h18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M6.2 11.5h2.3v2.3H6.2zM10.9 11.5h2.3v2.3h-2.3zM15.6 11.5h2.3v2.3h-2.3zM6.2 16h2.3v2.3H6.2zM10.9 16h2.3v2.3h-2.3zM15.6 16h2.3v2.3h-2.3z" fill="currentColor"/></svg>';
    const calendar = isList ? scheduleListHtml(selected, mode) : mode === "month" ? monthGridHtml(selected) : mode === "week" ? weekSwipeHtml(selected) : timelineGridHtml(selected, mode);
    const selectedLessons = lessonsForDate(state.scheduleDate);
    const openText = String(state.suite.bookingOptions.openHour).padStart(2, "0") + ":00 – " + String(state.suite.bookingOptions.closeHour).padStart(2, "0") + ":00";
    return '<section class="schedule-view">' +
      '<div class="schedule-toolbar"><div class="segmented schedule-modes">' + modes.map(([value, label]) =>
        '<button type="button" data-action="schedule-mode" data-value="' + value + '" class="' + (mode === value ? "is-active" : "") + '">' + label + "</button>").join("") +
      '</div><button class="schedule-icon-button' + (isList ? ' is-active' : '') + '" type="button" data-action="schedule-display" aria-label="' + (isList ? '顯示日曆' : '顯示課堂列表') + '" title="' + (isList ? '日曆檢視' : '列表檢視') + '" aria-pressed="' + isList + '">' + (isList ? calendarIcon : listIcon) + '</button>' +
      '<button class="schedule-icon-button" type="button" data-action="schedule-hours" aria-label="設定中心開放時間" title="中心開放時間">⚙</button></div>' +
      '<div class="schedule-navigation"><button type="button" class="schedule-nav-arrow" data-action="schedule-shift" data-delta="-1" aria-label="上一個">‹</button>' +
      '<strong>' + escapeHtml(rangeLabel) + '</strong><button type="button" class="schedule-nav-arrow" data-action="schedule-shift" data-delta="1" aria-label="下一個">›</button>' +
      '<label class="schedule-date-picker" title="選擇日期">▦<input id="schedule-date" type="date" value="' + escapeHtml(state.scheduleDate) + '" aria-label="選擇日期"></label>' +
      '<label class="schedule-add-button" title="選擇新增課堂日期">＋<input id="schedule-add-date" type="date" aria-label="選擇新增課堂日期"></label></div>' +
      calendar +
      (isList ? '' : '<section class="schedule-agenda"><div class="schedule-agenda-heading"><div><h2>' + escapeHtml(formatYmd(selected) + " · " + WEEKDAYS[selected.getDay()]) + '</h2><p>中心開放 ' + escapeHtml(openText) + '</p></div><span>' + selectedLessons.length + ' 堂</span></div>' +
      scheduleRowsHtml(selectedLessons) + '</section>') + '</section>';
  }

  function calendarShortDate(date) {
    return String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
  }

  function mondayOf(date) {
    return addDays(date, -((date.getDay() + 6) % 7));
  }

  function nextScheduledDate(student) {
    const date = validDate(student?.nextDate) ? student.nextDate : "";
    if (!date || student.enrollmentStatus !== "paid" || student.bookingManaged) return date;
    const firstDate = student.enrollments?.[0]?.firstDate;
    const hasLessonHistory = (student.history || []).some((item) => ["rescheduled", "completed", "cancelled"].includes(item.type));
    if (date === firstDate && !hasLessonHistory && (student.nextTime || student.time) === "18:00") return "";
    return date;
  }

  function latestScheduledLesson(student) {
    const bookings = state.suite.lessonBookings.filter((booking) => booking.studentIds.includes(student.id) && validDate(booking.date));
    const candidates = bookings.map((booking) => ({ date: booking.date, time: booking.start, pending: lessonRecord(booking, student.id).status === "pending" }));
    const bookedIds = new Set(bookings.map((booking) => booking.id));
    (student.history || []).filter((entry) => ["completed", "rescheduled"].includes(entry.type) && validDate(entry.lessonDate) && !bookedIds.has(entry.bookingId))
      .forEach((entry) => candidates.push({ date: entry.lessonDate, time: entry.lessonTime || "", pending: false }));
    if (!bookings.length) {
      const legacyDate = nextScheduledDate(student);
      if (legacyDate) candidates.push({ date: legacyDate, time: student.nextTime || student.time || "", pending: true });
    }
    const today = todayYmd();
    const upcoming = candidates.filter((item) => item.pending && item.date >= today)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0];
    const previous = candidates.filter((item) => item.date < today || (item.date === today && !item.pending))
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
    return upcoming || previous || null;
  }

  function lessonsForDate(dateString) {
    const legacy = state.students.filter((student) => !student.bookingManaged && nextScheduledDate(student) === dateString && student.status !== "inactive" && student.enrollmentStatus !== "pending")
      .map((student) => ({ kind: "legacy", student, time: student.nextTime || student.time }));
    const booked = state.suite.lessonBookings.filter((booking) => booking.date === dateString)
      .map((booking) => ({ kind: "booking", booking, time: booking.start }));
    return legacy.concat(booked).sort((a, b) => a.time.localeCompare(b.time));
  }

  function scheduleListHtml(selected, mode) {
    const first = mode === "week" ? mondayOf(selected) : mode === "month" ? new Date(selected.getFullYear(), selected.getMonth(), 1) : selected;
    const last = mode === "week" ? addDays(first, 6) : mode === "month" ? new Date(selected.getFullYear(), selected.getMonth() + 1, 0) : selected;
    const groups = [];
    for (let date = first; date <= last; date = addDays(date, 1)) {
      const lessons = lessonsForDate(formatYmd(date));
      if (lessons.length || mode === "day") groups.push({ date, lessons });
    }
    if (!groups.length) return '<section class="schedule-agenda schedule-list-empty"><div class="schedule-empty"><span aria-hidden="true">▦</span><strong>這段時間沒有課堂</strong><p>按「＋」編排課堂</p></div></section>';
    return '<div class="schedule-date-groups">' + groups.map(({ date, lessons }) =>
      '<section class="schedule-agenda"><div class="schedule-agenda-heading"><div><h2>' + escapeHtml(formatYmd(date) + " · " + WEEKDAYS[date.getDay()]) + '</h2><p>中心開放 ' + String(state.suite.bookingOptions.openHour).padStart(2, "0") + ':00 – ' + String(state.suite.bookingOptions.closeHour).padStart(2, "0") + ':00</p></div><span>' + lessons.length + ' 堂</span></div>' +
      scheduleRowsHtml(lessons) + '</section>').join('') + '</div>';
  }

  function timelineLayout(entries) {
    const sorted = entries.map((entry) => {
      const start = timeMinutes(entry.time || "00:00");
      const duration = entry.booking ? timeMinutes(entry.booking.end) - start : Number(courseForStudent(entry.student)?.duration) || 60;
      return { entry, start, end: start + Math.max(30, duration), lane: 0, lanes: 1 };
    }).sort((a, b) => a.start - b.start || a.end - b.end);
    let cluster = [], clusterEnd = -1, laneEnds = [];
    const finish = () => { for (const item of cluster) item.lanes = laneEnds.length; cluster = []; laneEnds = []; };
    for (const item of sorted) {
      if (cluster.length && item.start >= clusterEnd) { finish(); clusterEnd = -1; }
      let lane = laneEnds.findIndex((end) => end <= item.start);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = item.end;
      item.lane = lane;
      cluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.end);
    }
    if (cluster.length) finish();
    return sorted;
  }

  function timelineGridHtml(selected, mode) {
    const options = state.suite.bookingOptions;
    const days = mode === "day" ? [selected] : Array.from({ length: 7 }, (_, index) => addDays(mondayOf(selected), index));
    const visibleBookings = days.flatMap((date) => state.suite.lessonBookings.filter((booking) => booking.date === formatYmd(date)));
    const openHour = Math.min(clampWhole(options.openHour, 0, 22, 7), ...visibleBookings.map((booking) => Math.floor(timeMinutes(booking.start) / 60)));
    const closeHour = Math.max(clampWhole(options.closeHour, openHour + 1, 24, 22), ...visibleBookings.map((booking) => Math.ceil(timeMinutes(booking.end) / 60)));
    const totalHours = closeHour - openHour;
    const hourHeight = timelineHourHeight(state.scheduleZoom);
    const slotMinutes = timelineSlotMinutes(state.scheduleZoom);
    const dayHeaders = days.map((date) => {
      const ymd = formatYmd(date);
      return '<button class="timeline-day-heading' + (ymd === todayYmd() ? " is-today" : "") + (ymd === state.scheduleDate ? " is-selected" : "") + '" type="button" data-action="schedule-select-date" data-date="' + ymd + '"><span>' + WEEKDAYS[date.getDay()].replace("星期", "週") +
        '</span><strong>' + date.getDate() + '</strong></button>';
    }).join("");
    const totalSlots = totalHours * 60 / slotMinutes;
    const axis = Array.from({ length: totalSlots + 1 }, (_, index) => {
      const minutes = openHour * 60 + index * slotMinutes;
      const minute = minutes % 60;
      return '<span class="timeline-hour' + (minute ? ' is-minor' : ' is-major') + (minute === 30 ? ' is-half' : '') + (index === 0 ? ' is-start' : index === totalSlots ? ' is-end' : '') + '" style="top:' + (index / totalSlots * 100) + '%">' + String(Math.floor(minutes / 60)).padStart(2, "0") + ':' + String(minute).padStart(2, "0") + '</span>';
    }).join("");
    const columns = days.map((date) => {
      const ymd = formatYmd(date);
      const events = timelineLayout(lessonsForDate(ymd)).map(({ entry, lane, lanes }) => {
        const student = entry.student;
        const booking = entry.booking;
        const time = entry.time || "00:00";
        const [hour, minute] = time.split(":").map(Number);
        const course = student ? courseForStudent(student) : null;
        const duration = Math.max(0.5, (booking ? timeMinutes(booking.end) - timeMinutes(booking.start) : course && Number(course.duration) || 60) / 60);
        const offset = hour + minute / 60 - openHour;
        if (offset + duration <= 0 || offset >= totalHours) return "";
        const top = Math.max(0, offset) / totalHours * 100;
        const height = Math.min(duration, totalHours - Math.max(0, offset)) / totalHours * 100;
        const title = booking ? booking.studentIds.map((id) => findById(state.students, id)?.name).filter(Boolean).join("、") : student.name;
        const tutorNames = booking ? booking.tutorIds.map((id) => findById(state.suite.accounts, id)?.name).filter(Boolean).join("、") : findById(state.suite.accounts, student.tutorId)?.name || "";
        return '<button type="button" class="timeline-event timeline-lane-' + (lane % 5) + '" style="top:' + top + '%;height:' + height + '%;left:calc(' + lane + ' * 100% / ' + lanes + ' + 2px);width:calc(100% / ' + lanes + ' - 4px)" data-action="' + (booking ? 'edit-booking' : 'reschedule') + '" data-id="' + escapeHtml(booking ? booking.id : student.id) + '" title="' + escapeHtml(title + ' · ' + tutorNames + ' · ' + (booking?.courseName || course?.name || '') + ' · ' + time) + '"><strong>' + escapeHtml(title || booking?.courseName || "課堂") + '</strong><span>' + escapeHtml(time) + '</span></button>';
      }).join("");
      return '<div class="timeline-day-column' + (ymd === todayYmd() ? " is-today" : "") + (ymd === state.scheduleDate ? " is-selected" : "") + '" data-date="' + ymd + '">' + events + '</div>';
    }).join("");
    return '<div class="timeline-card" data-open-hour="' + openHour + '" data-total-hours="' + totalHours + '" style="--hour-height:' + hourHeight + 'px;--slot-height:' + (hourHeight * slotMinutes / 60) + 'px"><div class="timeline-head" style="grid-template-columns:var(--axis-width) repeat(' + days.length + ',minmax(0,1fr))"><div class="timeline-corner"></div>' + dayHeaders + '</div><div class="timeline-body" style="height:' + (totalHours * hourHeight) + 'px"><div class="timeline-axis">' + axis + '</div><div class="timeline-columns" style="grid-template-columns:repeat(' + days.length + ',minmax(0,1fr))">' + columns + '</div></div><div class="schedule-zoom" aria-label="時間格縮放"><button type="button" data-action="schedule-zoom" data-delta="-10" aria-label="縮小時間格"' + (state.scheduleZoom <= 50 ? ' disabled' : '') + '>−</button><span>' + state.scheduleZoom + '%</span><button type="button" data-action="schedule-zoom" data-delta="10" aria-label="放大時間格"' + (state.scheduleZoom >= 200 ? ' disabled' : '') + '>＋</button></div></div>';
  }

  function weekSwipeHtml(selected) {
    return '<div class="week-swipe-view" aria-label="週曆，可左右滑動切換星期"><div class="week-swipe-track">' +
      [-1, 0, 1].map((offset) => '<div class="week-swipe-page"' + (offset ? ' inert aria-hidden="true"' : '') + '>' + timelineGridHtml(addDays(selected, offset * 7), "week") + '</div>').join('') +
      '</div></div>';
  }

  function timelineHourHeight(zoom) { return Math.round((40 + (zoom - 50) * 0.72) * 10) / 10; }
  function timelineSlotMinutes(zoom) { return zoom <= 70 ? 60 : zoom <= 120 ? 30 : 15; }

  function moveTimelineLesson(action, id, date, start) {
    const booking = action === "edit-booking" && findById(state.suite.lessonBookings, id);
    const student = action === "reschedule" && findById(state.students, id);
    if (!booking && !student) return;
    const originalStart = booking?.start || student.nextTime || student.time;
    const delta = timeMinutes(start) - timeMinutes(originalStart);
    if (!delta && date === (booking?.date || student.nextDate)) return;
    if (Object.values(booking?.attendance || {}).some((record) => record.status && record.status !== "pending" || record.makeupBookingId)) {
      return showToast("已點名或已安排補堂的課堂，請在課堂詳情改期。");
    }
    const duration = booking ? timeMinutes(booking.end) - timeMinutes(originalStart) : Number(courseForStudent(student)?.duration) || 60;
    const endMinute = timeMinutes(start) + duration;
    if (endMinute > 1440) return showToast("課堂不可跨日。");
    const end = minutesText(endMinute);
    const problem = slotError(date, start, end);
    if (problem) return showToast(problem);
    const students = booking?.studentIds || [student.id];
    const tutors = booking?.tutorIds || [student.tutorId].filter(Boolean);
    const overlaps = (itemStart, itemEnd) => timeMinutes(start) < itemEnd && itemStart < endMinute;
    const conflicts = state.suite.lessonBookings.filter((item) => item !== booking && item.date === date && overlaps(timeMinutes(item.start), timeMinutes(item.end)));
    const legacyConflict = state.students.some((item) => {
      if (item === student || item.bookingManaged || item.nextDate !== date) return false;
      const first = timeMinutes(item.nextTime || item.time);
      return overlaps(first, first + (Number(courseForStudent(item)?.duration) || 60)) &&
        (students.includes(item.id) || tutors.includes(item.tutorId));
    });
    if (legacyConflict || conflicts.some((item) => item.studentIds.some((key) => students.includes(key)) || item.tutorIds.some((key) => tutors.includes(key)))) {
      return showToast("學生或導師在該時段已有課堂。");
    }
    for (let minute = timeMinutes(start); booking && minute < endMinute; minute += 1) {
      if (conflicts.filter((item) => timeMinutes(item.start) <= minute && minute < timeMinutes(item.end)).length >= 5) {
        return showToast("同一時間最多可有五個課堂。");
      }
    }
    const target = booking || student;
    const previous = { ...target };
    const affected = booking ? students.map((key) => findById(state.students, key)).filter(Boolean) : [];
    const snapshots = affected.map((item) => ({ ...item }));
    if (booking) {
      Object.assign(booking, { date, start, end });
      if (previous.studentSlots) booking.studentSlots = Object.fromEntries(Object.entries(previous.studentSlots).map(([key, slot]) => [key, {
        ...slot, start: minutesText(timeMinutes(slot.start) + delta), end: minutesText(timeMinutes(slot.end) + delta)
      }]));
      students.forEach(syncBookingStudent);
    } else Object.assign(student, { nextDate: date, nextTime: start });
    try { saveAll(); }
    catch {
      Object.assign(target, previous);
      affected.forEach((item, index) => Object.assign(item, snapshots[index]));
      return showToast("未能儲存改期。");
    }
    renderModule();
    showToast("課堂已改期至 " + date + " " + start + "–" + end);
  }

  function monthGridHtml(selected) {
    return '<div class="month-calendar" aria-label="月曆，可左右滑動切換月份"><div class="month-swipe-track">' +
      [-1, 0, 1].map((offset) => '<div class="month-swipe-page"' + (offset ? ' inert aria-hidden="true"' : '') + '>' + monthPageHtml(selected, offset) + '</div>').join('') +
      '</div></div>';
  }

  function monthPageHtml(selected, offset) {
    const first = new Date(selected.getFullYear(), selected.getMonth() + offset, 1);
    const start = addDays(first, -((first.getDay() + 6) % 7));
    const headings = ["一", "二", "三", "四", "五", "六", "日"].map((label) => '<span class="month-weekday">' + label + '</span>').join("");
    const cells = Array.from({ length: 42 }, (_, index) => {
      const date = addDays(start, index);
      const ymd = formatYmd(date);
      const count = lessonsForDate(ymd).length;
      const classes = [date.getMonth() !== first.getMonth() ? "is-muted" : "", ymd === todayYmd() ? "is-today" : "", ymd === state.scheduleDate ? "is-selected" : ""].filter(Boolean).join(" ");
      return '<button type="button" class="month-cell ' + classes + '" data-action="schedule-select-date" data-date="' + ymd + '"><span>' + date.getDate() + '</span>' +
        (count ? '<small>' + '<i class="month-dot"></i>'.repeat(Math.min(count, 4)) + (count > 4 ? '<em>+' + (count - 4) + '</em>' : "") + '</small>' : "") + '</button>';
    }).join("");
    return '<div class="month-weekdays">' + headings + '</div><div class="month-grid">' + cells + '</div>';
  }

  function scheduleRowsHtml(students) {
    if (!students.length) return '<div class="schedule-empty"><span aria-hidden="true">▦</span><strong>這一天沒有課堂</strong><p>按「＋」編排課堂</p></div>';
    return '<div class="schedule-lesson-list">' + students.map((entry) => {
      if (entry.kind === "booking") {
        const booking = entry.booking;
        const names = booking.studentIds.map((id) => findById(state.students, id)?.name).filter(Boolean).join("、");
        const tutors = booking.tutorIds.map((id) => findById(state.suite.accounts, id)?.name).filter(Boolean).join("、");
        const pool = locationNameForId(booking.roomId, booking.roomName);
        return '<article class="schedule-lesson-card"><div class="schedule-lesson-time"><strong>' + escapeHtml(booking.start) + '</strong><span>' + escapeHtml(booking.end) + '</span><small>' + (timeMinutes(booking.end) - timeMinutes(booking.start)) + '分鐘</small></div><div class="schedule-lesson-main"><strong>' + escapeHtml(names || "未指定學生") + '</strong><span>' + escapeHtml((tutors ? '♟ ' + tutors + '　' : '') + (pool ? '⌖ ' + pool + '　' : '') + booking.courseName) + '</span><small class="schedule-lesson-status">● 預約課堂</small></div><div class="row-actions"><button class="mini-button" type="button" data-action="complete-booking" data-id="' + booking.id + '">完成</button><button class="mini-button" type="button" data-action="edit-booking" data-id="' + booking.id + '">改期</button><button class="mini-button danger" type="button" data-action="cancel-booking" data-id="' + booking.id + '">取消</button><button class="mini-button" type="button" data-action="booking-message" data-id="' + booking.id + '">提醒</button></div></article>';
      }
      const student = entry.student;
      const room = findById(state.suite.rooms, student.roomId);
      const roomName = room ? room.name : student.roomName;
      const tutor = findById(state.suite.accounts, student.tutorId);
      const course = courseForStudent(student);
      const time = student.nextTime || student.time;
      const end = validTime(time) ? addMinutes(time, course && Number(course.duration) || 60) : "";
      return '<article class="schedule-lesson-card"><div class="schedule-lesson-time"><strong>' + escapeHtml(time) + '</strong><span>' + escapeHtml(end) + '</span><small>' + (course && course.duration || 60) + '分鐘</small></div><div class="schedule-lesson-main"><strong>' +
        escapeHtml(student.name) + '</strong><span>' + (tutor ? '♟ ' + escapeHtml(tutor.name) + '　' : '') + (roomName ? '⌖ ' + escapeHtml(roomName) + '　' : '') + (course ? escapeHtml(course.name) : '一般課堂') + '</span><small class="schedule-lesson-status">● 正常課堂 · 尚餘 ' + student.remaining + ' 堂</small></div><div class="row-actions">' +
        '<button class="mini-button" type="button" data-action="complete-lesson" data-id="' + student.id + '">完成</button>' +
        '<button class="mini-button" type="button" data-action="reschedule" data-id="' + student.id + '">改期</button>' +
        '<button class="mini-button danger" type="button" data-action="cancel-lesson" data-id="' + student.id + '">取消</button>' +
        '<button class="mini-button" type="button" data-action="prepare-message" data-id="' + student.id + '" data-type="lesson">提醒</button></div></article>';
    }).join("") + '</div>';
  }

  function addMinutes(value, minutes) {
    const [hour, minute] = value.split(":").map(Number);
    const total = (hour * 60 + minute + minutes) % (24 * 60);
    return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
  }

  function openScheduleHours() {
    const options = state.suite.bookingOptions;
    const selectOptions = (selected) => Array.from({ length: 24 }, (_, hour) => '<option value="' + hour + '" ' + (Number(selected) === hour ? "selected" : "") + '>' + String(hour).padStart(2, "0") + '</option>').join("");
    document.querySelector("#schedule-open-hour").innerHTML = selectOptions(options.openHour);
    document.querySelector("#schedule-close-hour").innerHTML = selectOptions(options.closeHour);
    document.querySelector("#schedule-hours-error").textContent = "";
    elements.scheduleHoursDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function renderCourses() {
    const courses = displayCourses();
    const selection = state.courseSelection;
    const nameRows = courses;
    const ageRows = selection.name ? courses.filter((item) => sameCourseValue(item.name, selection.name)) : courses;
    const sizeRows = selection.ageGroup ? ageRows.filter((item) => sameCourseValue(item.ageGroup, selection.ageGroup)) : ageRows;
    const chosen = selection.name && selection.ageGroup && selection.classSize ? courses.find((item) =>
      sameCourseValue(item.name, selection.name) && sameCourseValue(item.ageGroup, selection.ageGroup) && sameCourseValue(item.classSize, selection.classSize)) : null;
    const summary = [
      ["課程名稱", selection.name || "請選擇"],
      ["年齡組別", selection.ageGroup || "請選擇"],
      ["課程人數", selection.classSize || "請選擇"],
      ["課程時間 (分鐘)", chosen ? chosen.duration + " 分鐘" : "—"],
      ["課堂費用", chosen ? formatMoney(chosen.fee, 2) + "／堂／位" : "—"]
    ];
    return '<section class="course-page">' +
      courseChipSection("name", "課程名稱", "選擇泳班課程", uniqueCourseValues(nameRows, "name"), selection.name) +
      courseChipSection("ageGroup", "年齡組別", "6-11 代表 6 歲至未滿 12 歲", uniqueCourseValues(ageRows, "ageGroup"), selection.ageGroup) +
      courseChipSection("classSize", "課程人數", "按課程及年齡顯示可選授課方式", uniqueCourseValues(sizeRows, "classSize"), selection.classSize) +
      '<section class="course-summary"><div class="course-summary-heading"><h2>所選課程組合</h2><p>三項均選定後，自動顯示對應時間及每位學生價錢。</p></div><div class="course-summary-grid">' + summary.map(([label, value]) =>
        '<article class="course-summary-card"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></article>').join("") + '</div>' +
      (chosen ? '<div class="course-record-actions"><span class="badge ' + (chosen.reference ? 'neutral' : chosen.active === false ? 'neutral' : '') + '">' + (chosen.reference ? '試算表參考 · 尚未匯入' : chosen.active === false ? '已停用' : '已儲存') + '</span>' +
        (chosen.reference ? '<button class="mini-button" type="button" data-action="save-reference-course" data-id="' + escapeHtml(chosen.id) + '">＋ 加入這組課程</button>' :
          '<button class="mini-button" type="button" data-action="toggle-course" data-id="' + escapeHtml(chosen.id) + '">' + (chosen.active === false ? '啟用' : '停用') + '</button><button class="mini-button" type="button" data-action="edit-course" data-id="' + escapeHtml(chosen.id) + '">✎ 編輯整組</button><button class="mini-button danger" type="button" data-action="delete-course" data-id="' + escapeHtml(chosen.id) + '">▤ 刪除整組</button>') + '</div>' : '<p class="course-selection-help">請由上方三個區塊選擇一組課程；更改或刪除會作用於完整五項資料。</p>') + '</section>' +
      '<p class="course-source-note">顯示 <a href="' + escapeHtml(window.SwimCourseImport.SOURCE_URL) + '" target="_blank" rel="noopener noreferrer">Google 課程表</a>的 52 組參考資料；尚未匯入的組合只作預覽，不會改動本機課程或現有學生資料。</p></section>';
  }

  function sameCourseValue(a, b) {
    return String(a || "").trim().replace(/\s*[-–—]\s*/g, "-").toLocaleLowerCase() === String(b || "").trim().replace(/\s*[-–—]\s*/g, "-").toLocaleLowerCase();
  }

  function uniqueCourseValues(courses, field) {
    return courses.reduce((values, item) => {
      if (item[field] && !values.some((value) => sameCourseValue(value, item[field]))) values.push(item[field]);
      return values;
    }, []);
  }

  function displayCourses() {
    const saved = state.suite.courses.filter((item) => item.ageGroup && item.classSize);
    const present = new Set(saved.map(window.SwimCourseImport.key));
    const hidden = new Set(state.suite.hiddenReferenceCourses || []);
    const references = window.SwimCourseImport.referenceRows.map((row, index) => ({ ...row, id: "reference-" + index, active: true, reference: true }))
      .filter((row) => !present.has(window.SwimCourseImport.key(row)) && !hidden.has(window.SwimCourseImport.key(row)));
    return saved.concat(references);
  }

  function studentCoursesForAge(ageGroup) {
    const available = displayCourses().filter((item) => item.active !== false);
    const exact = available.filter((item) => sameCourseValue(item.ageGroup, ageGroup));
    if (!sameCourseValue(ageGroup, "2.5 - 5")) return exact;
    const agesFourToFive = available.filter((item) => sameCourseValue(item.ageGroup, "4 - 5"));
    return exact.concat(agesFourToFive.filter((item) => !exact.some((row) =>
      sameCourseValue(row.name, item.name) && sameCourseValue(row.classSize, item.classSize))));
  }

  function tutorCourseForId(id) {
    const saved = findById(state.suite.courses, id);
    if (saved) return saved;
    const match = /^reference-(\d+)$/.exec(String(id || ""));
    const reference = match && window.SwimCourseImport.referenceRows[Number(match[1])];
    return reference ? { ...reference, id } : null;
  }

  function tutorCourseNames(account) {
    return uniqueCourseValues((account.courseIds || []).map(tutorCourseForId).filter(Boolean), "name");
  }

  function studentAgeGroups() {
    const preferred = ["2.5 - 5", "6 - 11", "12 - 17", "18 - 29", "30 - 39", "40 - 49", "50 - 59", "60 - 69"];
    const fromSettings = uniqueCourseValues(displayCourses(), "ageGroup");
    return preferred.filter((age) => fromSettings.some((value) => sameCourseValue(value, age)))
      .concat(fromSettings.filter((age) => !sameCourseValue(age, "4 - 5") && !preferred.some((value) => sameCourseValue(value, age))));
  }

  function isMinorAge(ageGroup) {
    const lower = Number(String(ageGroup || "").trim().match(/^\d+(?:\.\d+)?/)?.[0]);
    return Number.isFinite(lower) && lower < 18;
  }

  function fiscalYear(dateValue) {
    if (!validDate(dateValue)) return fiscalYear(todayYmd());
    const [year, month] = dateValue.split("-").map(Number);
    return month >= 4 ? year : year - 1;
  }

  const STUDENT_JOIN_YEARS = [2026, 2025, 2024, 2023];

  function studentJoiningYears(dateValue) {
    const first = fiscalYear(dateValue || todayYmd());
    return Array.from({ length: 4 }, (_, index) => first - index);
  }

  const STUDENT_DATE_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function studentRecordDateYmd(value, allowIso = false) {
    const text = String(value || "").trim();
    const match = text.match(/^(\d{2})-([A-Za-z]{3})-(\d{4})$/);
    const iso = allowIso ? text.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
    if (!match && !iso) return "";
    const year = Number(match ? match[3] : iso[1]);
    const month = match ? STUDENT_DATE_MONTHS.findIndex((name) => name.toLowerCase() === match[2].toLowerCase()) + 1 : Number(iso[2]);
    const day = Number(match ? match[1] : iso[3]);
    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return "";
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day) return "";
    return [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
  }

  function formatStudentRecordDate(value) {
    const ymd = studentRecordDateYmd(value, true);
    if (!ymd) return "";
    const [year, month, day] = ymd.split("-");
    return day + "-" + STUDENT_DATE_MONTHS[Number(month) - 1] + "-" + year;
  }

  function nextStudentNumber(year, ageGroup) {
    const prefix = isMinorAge(ageGroup) ? "K" : "A";
    const key = prefix + String(year).slice(-2);
    const used = state.students.reduce((max, student) => {
      const match = String(student.studentNumber || "").match(/^([KA]\d{2})(\d{4})$/);
      return match && match[1] === key ? Math.max(max, Number(match[2])) : max;
    }, 0);
    const next = Math.max(used, Number(state.suite.studentNumberCounters[key]) || 0) + 1;
    if (next > 9999) throw new Error(year + " 年度的 " + (prefix === "K" ? "未成年" : "成年") + "學生編號已用完。");
    return { key, sequence: next, value: key + String(next).padStart(4, "0") };
  }

  function courseForStudent(student) {
    const saved = findById(state.suite.courses, student.courseId);
    if (saved) return saved;
    const enrollment = (student.enrollments || [])[0];
    if (!enrollment) return null;
    return displayCourses().find((row) => sameCourseValue(row.name, enrollment.courseName) &&
      sameCourseValue(row.ageGroup, enrollment.ageGroup) && sameCourseValue(row.classSize, enrollment.classSize)) ||
      { name: enrollment.courseName, duration: enrollment.duration, fee: enrollment.originalFee };
  }

  function latestEnrolledCourseForStudent(student) {
    const enrollments = (student.enrollments || []).filter((item) => item.courseName);
    if (!enrollments.length) return courseForStudent(student);
    const latest = enrollments.reduce((selected, item) => {
      const date = validDate(item.firstDate) ? item.firstDate : "";
      const selectedDate = validDate(selected.firstDate) ? selected.firstDate : "";
      return date > selectedDate ? item : selected;
    });
    return (latest.courseId ? findById(state.suite.courses, latest.courseId) : null) ||
      displayCourses().find((row) => sameCourseValue(row.name, latest.courseName) &&
        sameCourseValue(row.ageGroup, latest.ageGroup) && sameCourseValue(row.classSize, latest.classSize)) ||
      { name: latest.courseName, duration: latest.duration, fee: latest.originalFee };
  }

  function courseChipSection(field, title, hint, values, selected) {
    const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 9 10-5 10 5-10 5L2 9Zm4 3v5c3.8 2.7 8.2 2.7 12 0v-5M22 9v7"/></svg>';
    return '<section class="course-chip-panel"><div class="course-chip-heading"><span class="course-chip-icon">' + icon + '</span><div><h2>' + title + '</h2><p>' + hint + '</p></div></div><div class="course-chip-list">' + (values.length ? values.map((value) =>
      '<button class="course-chip' + (sameCourseValue(value, selected) ? ' is-selected' : '') + '" type="button" data-action="select-course-' + field + '" data-value="' + escapeHtml(value) + '" aria-pressed="' + sameCourseValue(value, selected) + '">' + escapeHtml(value) + '</button>').join('') : '<span class="course-empty-options">未有可選項目</span>') + '</div></section>';
  }

  function renderPeople() {
    const tutors = state.suite.accounts.filter((item) => item.role === "tutor");
    const low = state.students.filter((student) => student.enrollmentStatus !== "pending" && student.remaining <= lowBalance()).length;
    const unassigned = state.students.filter((student) => student.enrollmentStatus !== "pending" && !nextScheduledDate(student)).length;
    const pending = state.students.filter((student) => student.enrollmentStatus === "pending").length;
    const metrics = [
      ["all", state.peopleTab === "tutors" ? "導師總數" : "學生總數", state.peopleTab === "tutors" ? tutors.length : state.students.length, "blue"],
      ["unassigned", "未排課", unassigned, "yellow"],
      ["low", "需繳費", low, "pink"],
      ["pending", "待確認學員", pending, "purple"]
    ];
    return '<section class="people-page"><div class="people-mobile-menu"' + (state.peopleMenuOpen ? '' : ' hidden') + '>' +
      peopleActionHtml("import-students", "匯入學生") +
      peopleActionHtml("add-student", "新增學生", true) + peopleActionHtml("add-tutor", "新增導師") + '</div>' +
      '<div class="people-metrics">' + metrics.map(([filter, label, value, color]) =>
        '<button type="button" class="people-metric ' + color + (state.peopleFilter === filter ? ' is-active' : '') + '" data-action="people-filter" data-value="' + filter + '" aria-pressed="' + (state.peopleFilter === filter) + '">' + peopleMetricIconHtml(filter) + '<small>' + label + '</small><strong>' + value + '</strong>' + (state.peopleFilter === filter ? '<span class="people-metric-dismiss" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m7 7 10 10M17 7 7 17"/></svg></span>' : '') + '</button>').join('') + '</div>' +
      '<div class="people-tools"><label class="people-search"><span aria-hidden="true">⌕</span><input id="people-search" type="search" placeholder="' + (state.peopleTab === "tutors" ? '搜尋導師' : '搜尋學生') + '" value="' + escapeHtml(state.peopleSearch) + '" aria-label="搜尋個人資訊"></label>' +
      '<button class="people-round-button' + (state.peopleTab === "tutors" ? ' is-active' : '') + '" type="button" data-action="people-tab" data-value="' + (state.peopleTab === "tutors" ? 'students' : 'tutors') + '">♟ <span>' + (state.peopleTab === "tutors" ? '學員' : '導師') + '</span></button>' +
      (state.peopleTab === "students" ? '<button class="people-round-button people-table-toggle' + (state.peopleLayout === "table" ? ' is-active' : '') + '" type="button" data-action="people-layout">▦ <span>' + (state.peopleLayout === "table" ? '卡片' : '表格') + '</span></button>' : '') + '</div>' +
      (state.peopleTab === "students" ? peoplePoolFilterHtml() + (unresolvedPhoneFamilies().length ?
        '<div class="people-family-review"><span>有 ' + unresolvedPhoneFamilies().length + ' 組同號碼學生需要核對家長身分。</span><button class="mini-button" type="button" data-action="review-families">核對家長</button></div>' : '') : '') +
      '<div id="people-results">' + peopleResultsHtml() + '</div><p class="people-footnote">管理員可在新增或編輯導師時設定登入電郵及密碼；儲存後會同步導師資料並建立或更新 Supabase 登入。</p></section>';
  }

  function initialPoolKey(student) {
    const id = student.initialRoomId || student.roomId || "";
    const name = student.initialRoomName || student.roomName || "";
    return id === OTHER_POOL_OPTION ? "other:" + encodeURIComponent(name.toLocaleLowerCase()) : id || (name ? poolOptionId(name) : "");
  }

  function peoplePoolFilterHtml() {
    const listed = locationSelectOptions();
    const extra = new Map();
    state.students.forEach((student) => {
      const key = initialPoolKey(student);
      if (key && !listed.some((item) => item.value === key)) extra.set(key, student.initialRoomName || student.roomName || "舊有泳池");
    });
    const options = listed.concat([...extra].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "zh-Hant")));
    return '<label class="people-pool-filter"><span>地區</span><select id="people-pool-filter" aria-label="按初選泳池地區篩選學生"><option value="">全部地區</option>' + options.map((item) => '<option value="' + escapeHtml(item.value) + '"' + (state.peoplePool === item.value ? ' selected' : '') + '>' + escapeHtml(item.label) + '</option>').join('') + '</select></label>';
  }

  function peopleActionIconHtml(action) {
    const paths = {
      "add-course": '<path d="M5 4h9.5A2.5 2.5 0 0 1 17 6.5V18H7a2 2 0 0 0-2 2V4Zm0 16a2 2 0 0 1 2-2h7.5M19.5 12.5v7m-3.5-3.5h7"/>',
      "import-students": '<path d="M6 3h8l4 4v14H6V3Zm8 0v5h4M12 10v7m-3-3 3 3 3-3"/>',
      "add-student": '<path d="M12 5v14M5 12h14"/>',
      "add-tutor": '<path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9c.45-4 2.45-6 6-6 1.45 0 2.65.33 3.58 1M18.5 12.5v7m-3.5-3.5h7"/>'
    };
    return '<svg class="people-action-icon" viewBox="0 0 24 24" aria-hidden="true">' + (paths[action] || "") + '</svg>';
  }

  function peopleMetricIconHtml(filter) {
    const paths = {
      all: '<path d="M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7-1a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM2.5 19c.35-3.5 2.35-5.25 6-5.25s5.65 1.75 6 5.25m-.5-6.25c3.5 0 5.5 1.75 5.75 5.25"/>',
      unassigned: '<path d="M5 4v3m10-3v3M3 9h14M4 6h12a2 2 0 0 1 2 2v5.2M8.5 13.5h.01M12 13.5h.01M8.5 17h.01M17.5 14.5v4l2.5 1.5M17.5 22a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11Z"/>',
      low: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5m0 3.5h.01"/>',
      pending: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c.4-4 3-6 8-6 1.8 0 3.3.3 4.5 1M19 15v6m-3-3h6"/>',
      tutors: '<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5h3m4.5 4.5h4m-2-2v4"/>'
    };
    return '<svg class="people-metric-icon" viewBox="0 0 24 24" aria-hidden="true">' + (paths[filter] || "") + '</svg>';
  }

  function peopleActionHtml(action, label, primary = false) {
    return '<button type="button" class="people-action' + (primary ? ' is-primary' : '') + '" data-action="' + action + '">' + peopleActionIconHtml(action) + label + '</button>';
  }

  function peopleResultsHtml() {
    const search = state.peopleSearch.trim().toLocaleLowerCase();
    if (state.peopleTab === "tutors" || state.peopleFilter === "tutors") {
      const tutors = state.suite.accounts.filter((item) => item.role === "tutor" && (!search || [item.name, item.email, item.phone].some((value) => String(value || "").toLocaleLowerCase().includes(search))));
      return tutorListHtml(tutors);
    }
    const students = state.students.filter((student) => {
      if (state.peoplePool && initialPoolKey(student) !== state.peoplePool) return false;
      if (state.peopleFilter === "pending" && student.enrollmentStatus !== "pending") return false;
      if (state.peopleFilter === "low" && (student.enrollmentStatus === "pending" || student.remaining > lowBalance())) return false;
      if (state.peopleFilter === "unassigned" && (student.enrollmentStatus === "pending" || nextScheduledDate(student))) return false;
      const course = latestEnrolledCourseForStudent(student);
      return !search || [student.name, student.guardianName, student.whatsapp, student.ageGroup, student.roomName, course && course.name].some((value) => String(value || "").toLocaleLowerCase().includes(search));
    }).sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
    if (!students.length) return emptyHtml("👤", "沒有符合條件的學生", "可以調整搜尋或篩選條件。");
    if (state.peopleFilter === "pending") return '<div class="pending-student-list">' + students.map(pendingStudentHtml).join("") + '</div>';
    if (state.peopleLayout === "table") return studentTableHtml(students);
    const families = new Map();
    for (const student of students) {
      const key = isMinorAge(student.ageGroup) ? student.parentFamilyId || student.id : student.id;
      if (!families.has(key)) families.set(key, []);
      families.get(key).push(student);
    }
    const compareNames = new Intl.Collator("en-HK", { sensitivity: "base" }).compare;
    const groups = [...families.values()]
      .map((members) => members.sort((a, b) => studentBirthOrder(a) - studentBirthOrder(b) || compareNames(a.name, b.name)))
      .sort(([a], [b]) => compareNames(studentCardName(a), studentCardName(b)));
    const selected = groups.find((members) => members.some((student) => student.id === state.selectedStudentId)) || groups[0];
    return '<div class="people-directory"><div class="people-name-list" aria-label="學生名單">' + groups.map((members) => {
      const student = members[0];
      const subtitle = isMinorAge(student.ageGroup) ? members.map((member) => member.name).join(" · ") :
        (latestEnrolledCourseForStudent(student) || {}).name || (student.enrollmentStatus === "pending" ? "待確認，未付款" : "未指定課程");
      return '<button type="button" class="people-name-item' + (members === selected ? ' is-selected' : '') + '" data-action="people-select-student" data-id="' + escapeHtml(student.id) + '">' + studentAvatarHtml(student) + '<span><strong>' + escapeHtml(studentCardName(student)) + '</strong><small>' + escapeHtml(subtitle) + '</small></span></button>';
    }).join('') + '</div><div class="people-selected-detail">' + selected.map(studentDetailHtml).join('') + '</div></div>' +
      '<div class="people-mobile-cards">' + students.map(studentMobileCardHtml).join('') + '</div>';
  }

  function studentBirthOrder(student) {
    const year = Number(student.birthYear || (student.birthDate || "").slice(0, 4));
    const month = Number(student.birthMonth || (student.birthDate || "").slice(5, 7));
    return year >= 1900 ? year * 12 + month : Infinity;
  }

  function studentAvatarHtml(student) {
    return '<span class="people-avatar">' + (student.photo ? '<img src="' + escapeHtml(student.photo) + '" alt="" />' : escapeHtml([...studentCardName(student)][0] || "?")) + '</span>';
  }

  function studentCardName(student) {
    return isMinorAge(student.ageGroup) ? String(student.guardianName || "").trim() || "未設定家長姓名" : student.name;
  }

  function studentCardAge(student) {
    const month = Number(student.birthMonth || (student.birthDate || "").slice(5, 7));
    const year = Number(student.birthYear || (student.birthDate || "").slice(0, 4));
    const today = todayYmd();
    const age = Number(today.slice(0, 4)) - year - (Number(today.slice(5, 7)) < month ? 1 : 0);
    return month >= 1 && month <= 12 && year >= 1900 && age >= 0 ? age + " 歲" : "未設定";
  }

  function studentCardSummaryHtml(student) {
    const latest = [...(student.enrollments || [])].filter((row) => validDate(row.firstDate)).sort((a, b) => b.firstDate.localeCompare(a.firstDate))[0];
    const courseName = latest?.courseName || courseForStudent(student)?.name || "未指定課程";
    const location = locationNameForId(student.roomId, student.roomName) || "未設定";
    return '<div class="people-card-summary" aria-label="學生資料">' + [student.name, studentCardAge(student), courseName, location]
      .map((value) => '<span>' + escapeHtml(value) + '</span>').join('') + '</div>';
  }

  function studentQuickAddButton(student) {
    return '<button type="button" class="people-quick-add" data-action="student-quick-add" data-id="' + escapeHtml(student.id) + '" aria-label="為' + escapeHtml(student.name) + '快速新增課堂" title="快速新增課堂">＋</button>';
  }

  function pendingStudentHtml(student) {
    const id = escapeHtml(student.id);
    return '<article class="people-mobile-card pending-student-card student-profile-trigger" data-student-id="' + id + '" tabindex="0" aria-label="查看' + escapeHtml(student.name) + '的學生資料"><div class="people-person-head">' + studentAvatarHtml(student) + '<div><h2>' + escapeHtml(studentCardName(student)) + '</h2>' + studentCardSummaryHtml(student) + '<p>' + escapeHtml(student.whatsapp || "未有 WhatsApp 號碼") + '</p></div></div>' +
      '<dl class="people-facts"><div><dt>年齡組別</dt><dd>' + escapeHtml(student.ageGroup || "未設定") + '</dd></div><div><dt>課堂地點</dt><dd>' + escapeHtml(locationNameForId(student.roomId, student.roomName) || "未設定") + '</dd></div></dl>' +
      '<div class="people-student-actions"><button class="mini-button" type="button" data-action="edit-student" data-id="' + id + '">修改學生資訊</button><button class="mini-button danger" type="button" data-action="delete-student" data-id="' + id + '">刪除</button></div></article>';
  }

  function studentStatusHtml(student) {
    if (student.enrollmentStatus === "pending") return '<span class="people-status is-pending">待確認，未付款</span>';
    const low = student.remaining <= lowBalance();
    if (low) return '';
    return '<span class="people-status"><span aria-hidden="true">✓</span>' + (student.enrollmentStatus === "paid" ? "已付款 · " : "") + '尚餘 ' + student.remaining + ' 堂</span>';
  }

  function studentRenewalBadgeHtml(student) {
    return student.enrollmentStatus !== "pending" && student.remaining <= lowBalance() ? '<span class="people-renewal-badge">需續費</span>' : '';
  }

  function studentActionsHtml(student) {
    const id = escapeHtml(student.id);
    if (student.enrollmentStatus === "pending") return '<div class="people-student-actions"><button class="mini-button" type="button" data-action="edit-student" data-id="' + id + '">修改學生資訊</button><button class="mini-button danger" type="button" data-action="delete-student" data-id="' + id + '">刪除</button></div>';
    return '<div class="people-student-actions">' +
      '<button class="mini-button" type="button" data-action="prepare-message" data-id="' + id + '" data-type="lesson">上堂提醒</button>' +
      '<button class="mini-button" type="button" data-action="prepare-message" data-id="' + id + '" data-type="payment">續費提醒</button>' +
      '<button class="mini-button danger" type="button" data-action="delete-student" data-id="' + id + '">刪除</button></div>';
  }

  function studentOverviewFooterHtml(student) {
    return '<div class="student-overview-footer">' + studentStatusHtml(student) + '<div class="student-overview-buttons"><button type="button" class="button button-secondary" data-action="student-history" data-id="' + escapeHtml(student.id) + '">歷史課堂資訊</button><button type="button" class="button button-primary" data-action="student-invoice" data-id="' + escapeHtml(student.id) + '">安排付款</button></div></div>';
  }

  function studentBalanceSummaryHtml(student) {
    const balance = lessonBalance(student);
    const counts = studentHistoryCounts(student);
    return '<div class="people-balance-summary">已買 ' + balance.purchased + ' 堂 · 已完成 ' + counts.attended + ' 堂 · 已記缺席 ' + counts.deductedAbsent + ' 堂 · 剩餘 ' + counts.remaining + ' 堂</div>';
  }

  function studentDetailHtml(student) {
    const latestLesson = latestScheduledLesson(student);
    const age = studentCardAge(student);
    const gender = studentGenderCode(student);
    const pool = locationNameForId(student.initialRoomId || student.roomId, student.initialRoomName || student.roomName);
    const summary = '<div class="people-card-summary" aria-label="學生資料">' +
      [age === "未設定" ? "" : age, gender, student.studentNumber, pool].filter(Boolean)
        .map((value) => '<span>' + escapeHtml(value) + '</span>').join('') + '</div>';
    return '<article class="people-detail-card student-directory-card student-profile-trigger" data-student-id="' + escapeHtml(student.id) + '" tabindex="0" aria-label="查看' + escapeHtml(student.name) + '的學生資料">' + studentQuickAddButton(student) + '<div class="people-person-head">' + studentAvatarHtml(student) + '<div><div class="people-name-row"><h2>' + escapeHtml(student.name) + '</h2>' + studentRenewalBadgeHtml(student) + '</div>' + summary + '<small>' + escapeHtml(latestLesson ? '最新課堂: ' + latestLesson.date + ' · ' + latestLesson.time : '未編排課堂') + '</small>' + studentBalanceSummaryHtml(student) + '</div></div>' + studentOverviewFooterHtml(student) + studentActionsHtml(student) + '</article>';
  }

  function studentMobileCardHtml(student) {
    const latestLesson = latestScheduledLesson(student);
    return '<article class="people-mobile-card student-profile-trigger" data-student-id="' + escapeHtml(student.id) + '" tabindex="0" aria-label="查看' + escapeHtml(student.name) + '的學生資料">' + studentQuickAddButton(student) + '<div class="people-person-head">' + studentAvatarHtml(student) + '<div><div class="people-name-row"><h2>' + escapeHtml(studentCardName(student)) + '</h2>' + studentRenewalBadgeHtml(student) + '</div>' + studentCardSummaryHtml(student) + '<small>' + escapeHtml(student.enrollmentStatus === "pending" ? [student.whatsapp, student.ageGroup].filter(Boolean).join(" · ") : latestLesson ? '最新課堂: ' + latestLesson.date + ' · ' + latestLesson.time : '未編排課堂') + '</small>' + (student.enrollmentStatus === "pending" ? '' : studentBalanceSummaryHtml(student)) + '</div></div>' + studentOverviewFooterHtml(student) + '<details class="people-card-more"><summary>' + (student.enrollmentStatus === "pending" ? "跟進操作" : "課堂操作") + '</summary>' + studentActionsHtml(student) + '</details></article>';

  }

  function studentTableHtml(students) {
    return '<div class="people-table-wrap"><table class="people-table"><thead><tr><th>學生</th><th>課程</th><th>負責導師</th><th>下一堂</th><th>剩餘堂數</th><th>操作</th></tr></thead><tbody>' + students.map((student) => {
      const course = latestEnrolledCourseForStudent(student);
      const tutor = findById(state.suite.accounts, student.tutorId);
      const nextDate = nextScheduledDate(student);
      return '<tr class="student-profile-trigger" data-student-id="' + escapeHtml(student.id) + '" tabindex="0" aria-label="查看' + escapeHtml(student.name) + '的學生資料"><td>' + escapeHtml(student.name) + '</td><td>' + escapeHtml(course ? course.name : "—") + '</td><td>' + escapeHtml(tutor ? tutor.name : "—") + '</td><td>' + escapeHtml(student.enrollmentStatus === "pending" ? "待確認" : nextDate ? nextDate + " " + (student.nextTime || student.time) : "未編排") + '</td><td>' + student.remaining + '</td><td><button type="button" class="mini-button" data-action="edit-student" data-id="' + escapeHtml(student.id) + '">編輯</button></td></tr>';
    }).join('') + '</tbody></table></div>';
  }

  function studentProfileSection(title, rows) {
    return '<section class="student-profile-section' + (title.startsWith("報讀課程") ? ' student-profile-course' : title === "聯絡與登入資料" ? ' student-profile-contact' : title === "課堂與地區" ? ' student-profile-location' : '') + '"><h3>' + escapeHtml(title) + '</h3><table><tbody>' + rows.map(([label, value]) =>
      '<tr><th scope="row">' + escapeHtml(label) + '</th><td>' + escapeHtml(value == null || value === "" ? "未設定" : String(value)) + '</td></tr>').join('') + '</tbody></table></section>';
  }

  function studentProfileAge(student) {
    const month = Number(student.birthMonth || (student.birthDate || "").slice(5, 7));
    const year = Number(student.birthYear || (student.birthDate || "").slice(0, 4));
    const reference = student.recordDate || todayYmd();
    const elapsed = (Number(reference.slice(0, 4)) - year) * 12 + Number(reference.slice(5, 7)) - month;
    return month >= 1 && month <= 12 && year >= 1900 && elapsed >= 0 ? Math.floor(elapsed / 12) + " 歲 " + elapsed % 12 + " 個月" : "";
  }

  function studentGenderCode(student) {
    return ({ "男": "M", "女": "F", "M": "M", "F": "F" })[student.gender];
  }

  function openStudentProfile(student) {
    if (!student) return;
    const birthMonth = student.birthMonth || (student.birthDate || "").slice(5, 7);
    const birthYear = student.birthYear || (student.birthDate || "").slice(0, 4);
    const initialRoom = locationNameForId(student.initialRoomId || student.roomId, student.initialRoomName || student.roomName);
    const course = courseForStudent(student);
    const enrollments = student.enrollments?.length ? student.enrollments : course ? [{ courseName: course.name, classSize: course.classSize, netFee: course.fee }] : [];
    const minor = isMinorAge(student.ageGroup);
    const gender = studentGenderCode(student);
    const studentName = student.name + (gender ? " (" + gender + ")" : "");
    const birthDate = [birthYear ? birthYear + " 年" : "", birthMonth ? Number(birthMonth) + " 月" : ""].filter(Boolean).join(" ");
    elements.studentProfileDialog.dataset.studentId = student.id;
    elements.studentProfileContent.innerHTML =
      studentProfileSection("基本資料", [["學生姓名", studentName], ["學生編號", student.studentNumber], ["出生日期", birthDate], ["學校地點", student.schoolMtr]]) +
      (enrollments.length ? enrollments.map((row, index) => studentProfileSection("報讀課程 " + (index + 1), [["課程名稱", row.courseName], ["課程人數", row.classSize], ["首堂日期", row.firstDate ? formatStudentRecordDate(row.firstDate) : ""], ["每堂費用", row.netFee == null ? "" : formatMoney(row.netFee, 2)]])).join("") : studentProfileSection("報讀課程", [["課程", "未有報讀課程"]])) +
      studentProfileSection("聯絡與登入資料", [[minor ? "家長姓名" : "聯絡人", minor ? student.guardianName : student.name], ["聯絡號碼（WhatsApp）", student.whatsapp], ["居住地點", student.homeMtr], ["初選泳池", initialRoom], ...(!minor ? [["工作地點", student.workMtr]] : []), ["電郵（稍後登入用）", student.email],
        ...(student.parentAccountEmail ? [["同一位家長的學生", state.students.filter((item) => item.parentAccountEmail === student.parentAccountEmail).map((item) => item.name).join("、")]] : [])]);
    elements.studentProfileDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function studentGridHtml() {
    if (!state.students.length) return emptyHtml("👤", "未有學生資料", "新增學生後便可以排課、收款及準備提醒。");
    return '<div class="student-grid">' + [...state.students].sort((a, b) => a.name.localeCompare(b.name, "zh-Hant")).map((student) => {
      const course = latestEnrolledCourseForStudent(student);
      const low = student.enrollmentStatus !== "pending" && student.remaining <= lowBalance();
      const progress = Math.max(0, Math.min(100, student.remaining / Math.max(student.prepaid, 1) * 100));
      return '<article class="student-card ' + (low ? "is-low" : "") + '"><div class="student-head"><div class="student-name"><div class="avatar-small">' +
        escapeHtml([...student.name].slice(0, 2).join("")) + '</div><div><h3>' + escapeHtml(student.name) + '</h3><p>' +
        escapeHtml(course ? course.name : "未指定課程") + "</p></div></div><span class=\"badge " + (low ? "warning" : "") + '">' + (low ? "需續費" : "正常") +
        '</span></div><div class="balance-row"><span>剩餘堂數</span><strong>' + student.remaining + ' 堂</strong></div><div class="progress"><span style="width:' +
        progress + '%"></span></div><div class="card-actions"><button class="mini-button" type="button" data-action="edit-student" data-id="' + student.id +
        '">編輯資料</button><button class="mini-button" type="button" data-action="complete-lesson" data-id="' + student.id +
        '">完成一堂</button><button class="mini-button" type="button" data-action="prepare-message" data-id="' + student.id + '" data-type="lesson">上堂提醒</button>' +
        '<button class="mini-button" type="button" data-action="prepare-message" data-id="' + student.id + '" data-type="payment">續費提醒</button>' +
        '<button class="mini-button danger" type="button" data-action="delete-student" data-id="' + student.id + '">刪除</button></div></article>';
    }).join("") + "</div>";
  }

  function tutorListHtml(tutors) {
    if (!tutors.length) return emptyHtml("🧑‍🏫", "未有導師資料", "新增導師帳戶後可指派給學生。");
    return '<div class="people-tutor-list">' + tutors.map((item) => {
      const courseNames = tutorCourseNames(item);
      const payroll = tutorMonthlyPayroll(item);
      const shared = sharedTutorAccounts().some((group) => group.tutors.some((tutor) => tutor.id === item.id));
      const month = shared ? sharedTutorMonth([item]) : null;
      return '<article class="people-mobile-card"><div class="people-person-head"><span class="people-avatar">' + escapeHtml([...item.name][0] || "?") + '</span><div><h2>' + escapeHtml(item.name) + '</h2><p>' + escapeHtml(item.phone || item.email || "未有聯絡資料") + '</p><small>' + escapeHtml(courseNames.join("、") || "未指定課程") + '</small></div><button class="people-edit-button" type="button" data-action="edit-account" data-id="' + escapeHtml(item.id) + '" aria-label="編輯導師 ' + escapeHtml(item.name) + '">✎</button></div><span class="people-status">登入需同步</span>' +
        '<div class="tutor-payroll"><span>本月 ' + (shared ? month.classes : payroll.lessons) + ' 堂 · ' + formatHours(shared ? month.hours : payroll.hours) + ' 小時</span><strong>' + (shared ? '共享薪金待確認' : '預計人工 ' + formatMoney(payroll.amount)) + '</strong></div></article>';
    }).join('') + '</div>';
  }

  function tutorMonthlyPayroll(tutor, month = todayYmd().slice(0, 7)) {
    const { classes, hours } = sharedTutorMonth([tutor], month);
    return { lessons: classes, hours, amount: hours * (Number(tutor.hourlyRate) || 0) };
  }

  function sharedTutorAccounts() {
    const groups = new Map();
    for (const tutor of state.suite.accounts.filter((item) => item.role === "tutor")) {
      const email = String(tutor.email || "").trim().toLowerCase();
      if (!email) continue;
      if (!groups.has(email)) groups.set(email, []);
      groups.get(email).push(tutor);
    }
    return [...groups].filter(([, tutors]) => tutors.length > 1).map(([email, tutors]) => ({ email, tutors }));
  }

  function sharedTutorMonth(tutors, month = todayYmd().slice(0, 7)) {
    const tutorIds = new Set(tutors.map((tutor) => tutor.id));
    const classes = new Set();
    const intervals = new Map();
    const classesByTutor = new Map(tutors.map((tutor) => [tutor.id, new Set()]));
    for (const student of state.students) {
      for (const record of student.history || []) {
        if (record.type !== "completed" || !String(record.lessonDate || "").startsWith(month)) continue;
        const assignedIds = Array.isArray(record.tutorIds) ? record.tutorIds : [record.tutorId || student.tutorId || ""];
        const matchedIds = assignedIds.filter((id) => tutorIds.has(id));
        if (!matchedIds.length) continue;
        const course = findById(state.suite.courses, record.courseId || student.courseId);
        const start = validTime(record.lessonTime) ? record.lessonTime : validTime(student.time) ? student.time : "";
        const duration = Number(record.durationMinutes) || Number(course?.duration) || 60;
        const classKey = record.bookingId || [record.lessonDate, start, duration, record.courseId || student.courseId || "", record.roomId || student.roomId || "", [...assignedIds].sort().join(",")].join("|");
        classes.add(classKey);
        matchedIds.forEach((id) => classesByTutor.get(id).add(classKey));
        if (!start) continue;
        const date = record.lessonDate;
        if (!intervals.has(date)) intervals.set(date, new Map());
        intervals.get(date).set(classKey, [timeMinutes(start), timeMinutes(start) + duration]);
      }
    }
    let minutes = 0;
    for (const day of intervals.values()) {
      const ordered = [...day.values()].sort((a, b) => a[0] - b[0]);
      let end = -1;
      for (const [start, stop] of ordered) {
        minutes += Math.max(0, stop - Math.max(start, end));
        end = Math.max(end, stop);
      }
    }
    return { classes: classes.size, hours: minutes / 60, classesByTutor };
  }

  function buildTutorSnapshots() {
    const groups = new Map();
    for (const tutor of state.suite.accounts.filter((item) => item.role === "tutor")) {
      const email = String(tutor.email || "").trim().toLowerCase();
      if (!email) continue;
      if (!groups.has(email)) groups.set(email, []);
      groups.get(email).push(tutor);
    }
    const today = todayYmd();
    return [...groups].map(([email, tutors]) => {
      const tutorIds = new Set(tutors.map((tutor) => tutor.id));
      const tutorNames = new Map(tutors.map((tutor) => [tutor.id, tutor.name]));
      const month = sharedTutorMonth(tutors);
      const assignments = new Map();
      for (const booking of state.suite.lessonBookings) {
        if (booking.date < today) continue;
        const assigned = (booking.tutorIds || []).filter((id) => tutorIds.has(id));
        if (!assigned.length) continue;
        assignments.set(booking.id, { id: booking.id, date: booking.date, start: booking.start, end: booking.end,
          courseName: booking.courseName || "一般課堂", ageGroup: booking.ageGroup || "", classSize: booking.classSize || "",
          location: locationNameForId(booking.roomId, booking.roomName), tutors: assigned.map((id) => tutorNames.get(id)),
          students: (booking.studentIds || []).map((id) => findById(state.students, id)).filter(Boolean).map((student) => ({ id: student.id, name: student.name })) });
      }
      for (const student of state.students) {
        if (student.bookingManaged || !tutorIds.has(student.tutorId) || !student.nextDate || student.nextDate < today) continue;
        const course = courseForStudent(student);
        const start = student.nextTime || student.time;
        const end = minutesText(timeMinutes(start) + (Number(course?.duration) || 60));
        const location = locationNameForId(student.roomId, student.roomName);
        const key = [student.nextDate, start, end, course?.name || "", course?.ageGroup || "", course?.classSize || "", location, student.tutorId].join("|");
        const existing = assignments.get(key);
        if (existing) existing.students.push({ id: student.id, name: student.name });
        else assignments.set(key, { id: "rec:" + key, date: student.nextDate, start, end, courseName: course?.name || "一般課堂",
          ageGroup: course?.ageGroup || "", classSize: course?.classSize || "", location,
          tutors: [tutorNames.get(student.tutorId)], students: [{ id: student.id, name: student.name }] });
      }
      return { email, snapshot: {
        month: today.slice(0, 7), summary: { classes: month.classes, hours: month.hours },
        profiles: tutors.map((tutor) => ({ id: tutor.id, name: tutor.name, courses: tutorCourseNames(tutor), classes: month.classesByTutor.get(tutor.id).size })),
        assignments: [...assignments.values()].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 100)
      } };
    });
  }

  function formatHours(value) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, "");
  }

  function locationNameForId(id, fallbackName) {
    const room = id ? findById(state.suite.rooms, id) : null;
    if (room) return room.name;
    const pool = state.suite.poolLocations.find((item) => poolOptionId(item.pool, item.poolType) === id);
    return pool ? pool.pool : String(fallbackName || "");
  }

  function poolOptionId(name, type = "public") {
    return (type === "private" ? "pool-private:" : "pool:") + encodeURIComponent(String(name || "").trim().toLocaleLowerCase());
  }

  function uniquePoolValues(items, field) {
    return items.reduce((values, item) => {
      const value = String(item[field] || "").trim();
      if (value && !values.some((other) => other.toLocaleLowerCase() === value.toLocaleLowerCase())) values.push(value);
      return values;
    }, []);
  }

  function locationSelectOptions() {
    return [...new Map(state.suite.poolLocations.map((item) => [poolOptionId(item.pool, item.poolType), { value: poolOptionId(item.pool, item.poolType), label: item.pool }])).values()];
  }

  function studentPreferredPoolId(student) {
    const roomId = String(student.roomId || "");
    if (roomId.startsWith("pool:") || roomId.startsWith("pool-private:")) return roomId;
    const name = locationNameForId(roomId, student.roomName);
    return name ? poolOptionId(name) : "";
  }

  function renderRooms() {
    const records = state.suite.poolLocations;
    const selection = state.locationSelection;
    const selectedRecords = selection.pool ? records.filter((item) => item.pool === selection.pool && (item.poolType || "public") === (selection.poolType || "public")) : records;
    const places = uniquePoolValues(selectedRecords, "place");
    const chosen = selection.pool && selection.place ? selectedRecords.find((item) => item.place === selection.place) : null;
    const poolSection = (type, title) => {
      const pools = uniquePoolValues(records.filter((item) => (item.poolType || "public") === type), "pool");
      return '<section class="course-chip-panel"><div class="course-chip-heading"><span class="course-chip-icon">' + locationPanelIcon() + '</span><div><h2>' + title + '</h2><p>選擇泳班使用的泳池</p></div></div><div class="course-chip-list location-pool-list">' +
        (pools.length ? pools.map((name, index) => '<div class="location-pool-option"><span class="location-pool-dot location-pool-dot-' + (index % 4) + '" aria-hidden="true"></span><button class="course-chip' + (selection.pool === name && (selection.poolType || "public") === type ? ' is-selected' : '') + '" type="button" data-action="select-location-pool" data-value="' + escapeHtml(name) + '" data-pool-type="' + type + '" aria-pressed="' + (selection.pool === name && (selection.poolType || "public") === type) + '">' + escapeHtml(name) + '</button><button class="location-pool-manage" type="button" data-action="manage-pool" data-value="' + escapeHtml(name) + '" data-pool-type="' + type + '" aria-label="管理 ' + escapeHtml(name) + ' 的地點組合" title="管理／刪除地點組合">' + trashIconHtml() + '</button></div>').join('') : '<span class="course-empty-options">尚未有' + title + '。按右上角「新增泳池」或「匯入」。</span>') + '</div></section>';
    };
    return '<section class="course-page location-page"><div class="location-mobile-menu"' + (state.locationMenuOpen ? '' : ' hidden') + '><button type="button" data-action="add-pool">＋ 新增泳池</button><button type="button" data-action="import-locations">↧ 匯入</button><button type="button" data-action="manage-locations">✎ 更新／刪除</button></div>' +
      poolSection('public', '公眾泳池') + poolSection('private', '私人泳池/其他') +
      locationChipSection('泳池地點', '按所選泳池顯示可選地點', places, selection.place, 'select-location-place') +
      '<section class="course-summary location-summary"><div class="course-summary-heading"><h2>所選泳班地點</h2><p>選定課堂泳池及泳池地點後，自動顯示該組的集合資訊。</p></div><div class="location-summary-grid">' +
      locationSummaryCard('課堂泳池', selection.pool || '請選擇', '') + locationSummaryCard('泳池地點', selection.place || '請選擇', '') +
      locationSummaryCard('集合位置', chosen ? chosen.meetingPoint : '—', 'location-summary-wide') +
      locationSummaryCard('泳池清潔日', chosen ? chosen.cleaningDay : '—', '') + locationSummaryCard('年度維修時間', chosen ? chosen.maintenanceTime : '—', '') + '</div>' +
      (chosen ? '<div class="course-record-actions"><button class="mini-button" type="button" data-action="edit-pool-location" data-id="' + escapeHtml(chosen.id) + '">✎ 編輯這組</button><button class="mini-button danger" type="button" data-action="delete-pool-location" data-id="' + escapeHtml(chosen.id) + '">▤ 刪除這組</button></div>' : '<p class="course-selection-help">只會編輯或刪除選定的「課堂泳池＋泳池地點」組合，其他地點不受影響。</p>') + '</section>' +
      '</section>';
  }

  function locationPanelIcon() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V7h10v14M8 10h1m3 0h1m-5 4h1m3 0h1m5 7V3h3v18M3 21h19"/></svg>';
  }

  function trashIconHtml() {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v6m4-6v6"/></svg>';
  }

  function locationChipSection(title, hint, values, selected, action) {
    return '<section class="course-chip-panel"><div class="course-chip-heading"><span class="course-chip-icon">' + locationPanelIcon() + '</span><div><h2>' + title + '</h2><p>' + hint + '</p></div></div><div class="course-chip-list">' + (values.length ? values.map((value) => '<button class="course-chip' + (selected === value ? ' is-selected' : '') + '" type="button" data-action="' + action + '" data-value="' + escapeHtml(value) + '" aria-pressed="' + (selected === value) + '">' + escapeHtml(value) + '</button>').join('') : '<span class="course-empty-options">未有可選地點</span>') + '</div></section>';
  }

  function locationSummaryCard(label, value, extraClass) {
    return '<article class="course-summary-card ' + extraClass + '"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(value) + '</strong></article>';
  }

  function renderPayments() { return ""; }

  function paymentHistoryHtml() {
    if (!state.suite.payments.length) return emptyHtml("🧾", "未有收款紀錄", "按「記錄收款」建立第一張收據。");
    return '<div class="list-stack">' + [...state.suite.payments].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20).map((payment) => {
      const student = findById(state.students, payment.studentId);
      return '<article class="list-row"><div class="row-icon">🧾</div><div class="row-main"><strong>' + escapeHtml(student ? student.name : payment.studentName || "已刪除學生") +
        '</strong><span>' + escapeHtml(payment.date) + " · " + payment.lessons + " 堂 · " + escapeHtml(payment.method) + " · " + escapeHtml(payment.receiptNo) +
        '</span></div><strong>' + formatMoney(payment.amount) + '</strong><div class="row-actions"><button class="mini-button" type="button" data-action="view-receipt" data-id="' +
        payment.id + '">收據</button></div></article>';
    }).join("") + "</div>";
  }

  function renderManual() {
    const filter = state.manualFilter;
    const items = filter === "all" ? state.suite.manualItems : state.suite.manualItems.filter((item) => item.type === filter);
    return '<section class="panel"><div class="toolbar"><div class="segmented">' +
      [["all", "全部"], ["homework", "功課"], ["note", "筆記"], ["photo", "相片"]].map((item) =>
        '<button type="button" data-action="manual-filter" data-value="' + item[0] + '" class="' + (filter === item[0] ? "is-active" : "") + '">' + item[1] + "</button>"
      ).join("") + '</div><span class="badge neutral">' + items.length + " 項</span></div>" +
      (items.length ? '<div class="record-grid">' + [...items].sort((a, b) => b.date.localeCompare(a.date)).map((item) => {
        const student = findById(state.students, item.studentId);
        const media = item.image ? '<img class="manual-photo" src="' + item.image + '" alt="紀錄相片">' : '<div class="placeholder-photo">' + ({ homework: "📝", note: "📒", photo: "📷" })[item.type] + "</div>";
        return '<article class="record-card">' + media + '<div class="card-top" style="margin-top:10px"><span class="badge">' + ({ homework: "功課", note: "筆記", photo: "相片" })[item.type] +
          '</span><small>' + escapeHtml(item.date) + '</small></div><h3>' + escapeHtml(item.title) + '</h3><p>' + escapeHtml(student ? student.name : "所有學生") + " · " +
          escapeHtml(item.content) + '</p><div class="card-actions"><button class="mini-button" type="button" data-action="edit-manual" data-id="' + item.id +
          '">編輯</button><button class="mini-button danger" type="button" data-action="delete-manual" data-id="' + item.id + '">刪除</button></div></article>';
      }).join("") + "</div>" : emptyHtml("📖", "未有數位手冊紀錄", "新增功課、課堂筆記或相片。")) + "</section>";
  }

  function renderAccounts() {
    const tutors = state.suite.accounts.filter((item) => item.role === "tutor");
    const shared = sharedTutorAccounts();
    const sharedIds = new Set(shared.flatMap((group) => group.tutors.map((tutor) => tutor.id)));
    const payrolls = tutors.map((tutor) => ({ tutor, ...tutorMonthlyPayroll(tutor) }));
    const accountMonths = [...shared.map((group) => sharedTutorMonth(group.tutors)), ...tutors.filter((tutor) => !sharedIds.has(tutor.id)).map((tutor) => sharedTutorMonth([tutor]))];
    const totalHours = accountMonths.reduce((sum, item) => sum + item.hours, 0);
    const totalLessons = accountMonths.reduce((sum, item) => sum + item.classes, 0);
    const totalPayroll = payrolls.filter(({ tutor }) => !sharedIds.has(tutor.id)).reduce((sum, item) => sum + item.amount, 0);
    const preservedParents = state.suite.accounts.filter((item) => item.role === "parent").length;
    return statsHtml([
      { label: "導師總數", value: tutors.length, unit: "位" },
      { label: "本月完成課堂", value: totalLessons, unit: "堂" },
      { label: "本月授課時數", value: formatHours(totalHours), unit: "小時" },
      { label: shared.length ? "共享帳戶薪金" : "本月預計人工", value: shared.length ? "待確認" : formatMoney(totalPayroll) }
    ]) + '<section class="panel"><div class="panel-heading"><div><h2>導師雲端工作台</h2><p>只同步導師身分、班別、工時，以及獲編配學生的姓名；不包含電話或收款紀錄。</p></div><button class="button button-secondary" type="button" data-action="sync-tutor-portals">同步導師資料</button></div><p class="helper-text" role="status">' + escapeHtml(state.tutorSyncStatus || "導師資料以此瀏覽器為準。每次更改導師或課堂後，按「同步導師資料」，導師登入後才能看到最新內容。") + '</p></section>' + renderAdminAttendance() + (state.tutorLeaveRequests.length ? '<section class="panel"><div class="panel-heading"><div><h2>導師請假申請</h2></div></div><div class="list-stack">' + state.tutorLeaveRequests.map((item) => '<article class="list-row"><div class="row-main"><strong>' + escapeHtml(item.tutor_email + ' · ' + item.start_date + ' 至 ' + item.end_date) + '</strong><span>' + escapeHtml(item.reason) + '</span><span>' + escapeHtml(tutorLeaveStatus(item.status)) + '</span></div>' + (item.status === 'pending' ? '<div class="row-actions"><button class="mini-button" type="button" data-action="tutor-leave-status" data-id="' + escapeHtml(item.id) + '" data-value="approved">批准</button><button class="mini-button danger" type="button" data-action="tutor-leave-status" data-id="' + escapeHtml(item.id) + '" data-value="rejected">拒絕</button></div>' : '') + '</article>').join('') + '</div></section>' : '') + (shared.length ? '<section class="panel"><div class="panel-heading"><div><h2>共享登入電郵彙總</h2><p>同一電郵下的導師身分分開編班；本月工時計算會扣除同時段重疊。</p></div></div><div class="shared-tutor-grid">' + shared.map(({ email, tutors }) => {
      const summary = sharedTutorMonth(tutors);
      const courses = [...new Set(tutors.flatMap(tutorCourseNames))];
      return '<article class="shared-tutor-card"><h3>' + escapeHtml(email) + '</h3><p>' + tutors.length + ' 個導師身分 · ' + courses.length + ' 類可負責課程</p><div class="shared-tutor-metrics"><strong>本月 ' + summary.classes + ' 班</strong><strong>去重工時 ' + formatHours(summary.hours) + ' 小時</strong><span>共享帳戶薪金待確認</span></div><ul>' + tutors.map((tutor) => '<li><b>' + escapeHtml(tutor.name) + '</b><span>' + escapeHtml(tutorCourseNames(tutor).join("、") || "未指定課程") + ' · 本月 ' + summary.classesByTutor.get(tutor.id).size + ' 班</span></li>').join('') + '</ul></article>';
    }).join('') + '</div></section>' : '') + '<section class="panel"><div class="panel-heading"><div><h2>導師資料及人工</h2><p>本月人工＝教練時薪 × 本月已完成游泳班時數；共享帳戶需另行確認薪酬規則</p></div></div>' +
      (payrolls.length ? '<div class="list-stack">' + payrolls.map(({ tutor, lessons, hours, amount }) => {
        const courseNames = tutorCourseNames(tutor);
        const isShared = sharedIds.has(tutor.id);
        const month = isShared ? sharedTutorMonth([tutor]) : null;
        return '<article class="list-row tutor-account-row"><div class="row-icon">🧑‍🏫</div><div class="row-main"><strong>' + escapeHtml(tutor.name) + '</strong><span>' +
          escapeHtml(courseNames.join("、") || "未指定課程") + ' · 時薪 ' + formatMoney(tutor.hourlyRate || 0) + '</span><span>本月 ' + (isShared ? month.classes : lessons) + ' 堂 · ' + formatHours(isShared ? month.hours : hours) +
          ' 小時 · ' + (isShared ? '共享薪金待確認' : '預計人工 ' + formatMoney(amount)) + '</span></div><div class="row-actions"><button class="mini-button" type="button" data-action="edit-account" data-id="' + tutor.id +
          '">編輯</button><button class="mini-button danger" type="button" data-action="delete-account" data-id="' + tutor.id + '">刪除</button></div></article>';
      }).join("") + "</div>" : emptyHtml("🧑‍🏫", "未有導師", "按「新增導師」建立第一位導師。")) +
      (preservedParents ? '<p class="helper-text accounts-preserved-note">已有 ' + preservedParents + ' 個家長帳戶資料獲保留，但不會出現在新增導師表單。</p>' : '') + "</section>" + renderParentAccounts();
  }

  function renderParentAccounts() {
    const families = state.parentFamilies || [];
    const credential = state.parentCredential;
    return '<section class="panel"><div class="panel-heading"><div><h2>家長／學員登入帳戶</h2><p>按已確認家庭關聯建立一個專屬登入；密碼只顯示一次，請親自交畀對應家長，唔好放入備份。</p></div><button class="button button-secondary" type="button" data-action="parent-preview">核對家庭</button></div>' +
      (credential ? '<div class="setting-card" role="status"><strong>新帳戶已建立，請立即保存並安全交付：</strong><p>登入名稱：' + escapeHtml(credential.email) + '</p><p>一次顯示密碼：<code>' + escapeHtml(credential.password) + '</code></p><button class="mini-button" type="button" data-action="parent-hide-credential">我已保存，隱藏密碼</button></div>' : '') +
      (families.length ? '<div class="list-stack">' + families.map((family) => '<article class="list-row"><div class="row-main"><strong>' + escapeHtml(family.guardian || family.email) + '</strong><span>' + escapeHtml(family.email) + ' · ' + escapeHtml(family.students.map((student) => student.name).join('、')) + '</span><span>' + (family.active ? '帳戶已啟用' : '尚未建立登入') + '</span></div><button class="mini-button" type="button" data-action="' + (family.active ? 'parent-rotate-password' : 'parent-provision') + '" data-id="' + escapeHtml(family.familyId) + '">' + (family.active ? '重設密碼' : '建立登入') + '</button></article>').join('') + '</div>' : '<p class="helper-text">先上載雲端學生資料，再核對家庭。</p>') + '</section>';
  }

  function attendanceLessonDetails(item) {
    const booking = findById(state.suite.lessonBookings, item.lesson_id);
    if (booking) return { booking, date: booking.date, start: booking.start, courseName: booking.courseName || "一般課堂" };
    if (item.lesson_id.startsWith("rec:")) {
      const [date, start, , courseName] = item.lesson_id.slice(4).split("|");
      return { booking: null, date, start, courseName };
    }
    return null;
  }

  function renderAdminAttendance() {
    return '<section id="admin-attendance" class="panel"><div class="panel-heading"><div><h2>導師點名待處理</h2><p>導師只記錄出席或缺席。管理員決定缺席原因及補堂方式，再套用至本機學生紀錄。</p></div><button class="button button-secondary" type="button" data-action="refresh-attendance">更新點名</button></div>' +
      (state.tutorAttendance.length ? '<div class="list-stack">' + state.tutorAttendance.map((item) => {
        const student = findById(state.students, item.student_id);
        const lesson = attendanceLessonDetails(item);
        const ready = Boolean(student && lesson);
        return '<article class="attendance-review"><div><strong>' + escapeHtml(student?.name || "學生已不在本機資料") + '</strong><p>' + escapeHtml((lesson?.date || "課堂已不在本機資料") + ' ' + (lesson?.start || "") + ' · ' + (lesson?.courseName || "") + ' · ' + item.tutor_email) + '</p><p>' + escapeHtml(item.status === "present" ? "導師標記：出席" : "導師標記：缺席") + (item.decision ? ' · 管理員決定：' + escapeHtml(item.decision === "makeup" ? "補堂 " + item.makeup_date : "不補堂") : " · 待管理員決定") + '</p></div>' +
          (item.status === "absent" && !item.decision ? '<div class="attendance-decision"><input name="reason" type="text" maxlength="500" placeholder="缺席原因（管理員填寫）" aria-label="缺席原因"><input name="makeupDate" type="date" value="' + escapeHtml(lesson?.date ? formatYmd(addDays(parseDate(lesson.date), 7)) : "") + '" aria-label="補堂日期"><div class="row-actions"><button class="mini-button" type="button" data-action="attendance-decision" data-id="' + escapeHtml(item.id) + '" data-value="makeup">指定日期補堂</button><button class="mini-button" type="button" data-action="attendance-next-week" data-id="' + escapeHtml(item.id) + '">順延下一星期</button><button class="mini-button danger" type="button" data-action="attendance-decision" data-id="' + escapeHtml(item.id) + '" data-value="no_makeup">缺席不補堂</button></div></div>' : '') +
          (item.status === "present" || item.decision ? '<button class="mini-button" type="button" data-action="attendance-apply" data-id="' + escapeHtml(item.id) + '" ' + (ready ? '' : 'disabled') + '>套用到學生紀錄</button>' : '') + (!ready ? '<p class="form-error">本機找不到對應學生或課堂，請先核對資料。</p>' : '') + '</article>';
      }).join('') + '</div>' : '<p class="helper-text">暫未有待處理的點名。</p>') + '</section>';
  }

  async function applyAttendanceRecord(item) {
    const student = findById(state.students, item.student_id);
    if (!student) throw new Error("本機找不到學生，請先核對資料。");
    if (student.history?.some((entry) => entry.attendanceId === item.id)) {
      await window.AdminAuth.markAttendanceApplied(item.id);
      await refreshTutorAttendance();
      return;
    }
    const lesson = attendanceLessonDetails(item);
    if (!lesson) throw new Error("本機課堂未能核對，請先核對資料。");
    if (lesson.booking && student.history?.some((entry) => entry.bookingId === lesson.booking.id && entry.attendanceStatus)) {
      await window.AdminAuth.markAttendanceApplied(item.id);
      await refreshTutorAttendance();
      return;
    }
    if (item.status === "absent" && !item.decision) throw new Error("缺席尚待管理員決定。");
    if (lesson.booking && !lesson.booking.studentIds.includes(student.id)) throw new Error("學生已不在這筆課堂預約，請先核對。");
    if (!lesson.booking && (student.bookingManaged || student.nextDate !== lesson.date)) throw new Error("學生下一堂日期已更改，請先核對。");
    if (item.decision === "makeup" && (!validDate(item.makeup_date) || item.makeup_date <= lesson.date)) throw new Error("補堂日期須晚於原課堂日期。");
    const deduct = item.status === "present" || item.decision === "no_makeup";
    if (deduct && student.remaining <= 0) throw new Error("學生堂數已用完，請先記錄收款。");
    const originalStudent = JSON.parse(JSON.stringify(student));
    const originalBookings = JSON.parse(JSON.stringify(state.suite.lessonBookings));
    try {
      const booking = lesson.booking;
      const entry = { id: makeId(), attendanceId: item.id, type: deduct ? "completed" : "rescheduled",
        attendanceStatus: item.status, absenceDecision: item.decision || "", absenceReason: item.absence_reason || "",
        lessonDate: lesson.date, lessonTime: lesson.start, tutorId: booking?.tutorIds?.[0] || student.tutorId || "",
        tutorIds: booking?.tutorIds || (student.tutorId ? [student.tutorId] : []), courseId: student.courseId || "",
        durationMinutes: booking ? timeMinutes(booking.end) - timeMinutes(booking.start) : Number(courseForStudent(student)?.duration) || 60,
        roomId: booking?.roomId || student.roomId || "", roomName: booking?.roomName || student.roomName || "",
        bookingId: booking?.id || "", makeupDate: item.makeup_date || "", createdAt: new Date().toISOString() };
      if (deduct) student.remaining -= 1;
      student.history.unshift(entry);
      student.history = student.history.slice(0, 100);
      if (booking) {
        state.suite.lessonBookings = state.suite.lessonBookings.map((row) => row.id === booking.id ?
          { ...row, studentIds: row.studentIds.filter((id) => id !== student.id) } : row).filter((row) => row.studentIds.length);
        if (item.decision === "makeup") state.suite.lessonBookings.push({ ...booking, id: makeId(), date: item.makeup_date, studentIds: [student.id] });
        syncBookingStudent(student.id);
      } else {
        student.nextDate = item.decision === "makeup" ? item.makeup_date : nextRecurringAfter(lesson.date, student.weekday);
        student.nextTime = item.decision === "makeup" ? lesson.start : student.time;
      }
      saveAll();
    } catch (error) {
      Object.keys(student).forEach((key) => { if (!(key in originalStudent)) delete student[key]; });
      Object.assign(student, originalStudent);
      state.suite.lessonBookings = originalBookings;
      try { saveAll(); } catch { /* The original in-memory record remains available for export. */ }
      throw error;
    }
    await window.AdminAuth.markAttendanceApplied(item.id);
    await refreshTutorAttendance();
    showToast(item.status === "present" ? "已記錄出席並扣一堂" : item.decision === "makeup" ? "已安排補堂，暫不扣堂" : "已記錄缺席不補堂並扣一堂");
  }

  function renderProducts() {
    const live = state.suite.products.filter((item) => item.status === "live").length;
    return statsHtml([
      { label: "產品總數", value: state.suite.products.length, unit: "個" },
      { label: "已上架", value: live, unit: "個" },
      { label: "草稿", value: state.suite.products.length - live, unit: "個" },
      { label: "平均售價", value: formatMoney(average(state.suite.products.map((item) => item.price))) }
    ]) + '<section class="panel"><div class="panel-heading"><div><h2>課程產品</h2><p>定價、產品圖片及上架狀態</p></div></div>' +
      (state.suite.products.length ? '<div class="product-grid">' + state.suite.products.map((product) => {
        const course = findById(state.suite.courses, product.courseId);
        return '<article class="product-card">' + (product.image ? '<img class="product-photo" src="' + product.image + '" alt="產品圖片">' : '<div class="placeholder-photo">📦</div>') +
          '<div class="card-top" style="margin-top:10px"><span class="badge ' + (product.status === "live" ? "" : "neutral") + '">' + (product.status === "live" ? "已上架" : "草稿") +
          '</span><strong>' + formatMoney(product.price) + '</strong></div><h3>' + escapeHtml(product.name) + '</h3><p>' + escapeHtml(course ? course.name : "未連結課程") +
          " · " + product.lessons + ' 堂</p><div class="card-actions"><button class="mini-button" type="button" data-action="toggle-product" data-id="' + product.id + '">' +
          (product.status === "live" ? "下架" : "上架") + '</button><button class="mini-button" type="button" data-action="edit-product" data-id="' + product.id +
          '">編輯</button><button class="mini-button danger" type="button" data-action="delete-product" data-id="' + product.id + '">刪除</button></div></article>';
      }).join("") + "</div>" : emptyHtml("📦", "未有產品", "建立第一個可上架課程產品。")) + "</section>";
  }

  function renderAnnouncements() {
    const notices = [...state.suite.announcements].sort((a, b) =>
      Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
      String(b.createdAt || b.date || "").localeCompare(String(a.createdAt || a.date || "")));
    return '<div class="announcement-board"><div class="announcement-toolbar"><div class="announcement-heading"><button type="button" class="announcement-home" data-action="go-home" aria-label="返回主頁">⌂</button><h1>公告欄</h1></div>' +
      '<button type="button" class="announcement-add" data-action="add-announcement"><span aria-hidden="true">＋</span> 新增公告</button></div>' +
      (notices.length ? '<div class="announcement-list">' + notices.map(renderAnnouncementCard).join("") + '</div>' :
        '<div class="announcement-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4h3l10 4V6L6 10H3Zm16-1v6m2-8v10M6 14l1.5 5h3L9 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '<p>暫無公告 — 發布第一則公告，讓家長、學生與導師都能看到</p>' +
        '<button type="button" class="announcement-add announcement-add-empty" data-action="add-announcement"><span aria-hidden="true">＋</span> 新增公告</button></div>') + '</div>';
  }

  const ANNOUNCEMENT_TYPES = {
    event: { icon: "🎉", label: "活動" },
    course: { icon: "📚", label: "新課程" },
    closure: { icon: "🚫", label: "停課 / 休息" },
    general: { icon: "📌", label: "一般" }
  };

  function announcementAudienceLabel(notice) {
    if (notice.audienceMode !== "custom") return notice.audience && notice.audience !== "所有人" ? notice.audience : "全部";
    const recipients = Array.isArray(notice.recipients) ? notice.recipients : [];
    const labels = recipients.map((value) => value === "students" ? "學生" : value === "tutors" ? "導師" : "");
    const courses = Array.isArray(notice.courseNames) ? notice.courseNames : [];
    return [labels.filter(Boolean).join("、"), courses.length ? courses.length + " 個課程" : "", notice.birthMonth ? "出生月份：" + ((Number(notice.birthMonth) % 12) + 1) + " 月" : ""].filter(Boolean).join(" · ");
  }

  function announcementMatchesStudent(notice, student) {
    if (notice.status !== 'active') return false;
    if (notice.audienceMode !== 'custom') return notice.audience !== '導師';
    if (!notice.recipients?.includes('students')) return false;
    const courses = notice.courseNames || [];
    if (courses.length && !courses.some((name) =>
      (student.enrollments || []).some((enrollment) => sameCourseValue(enrollment.courseName, name)) ||
      sameCourseValue(courseForStudent(student)?.name, name))) return false;
    if (notice.birthMonth) {
      if (!isMinorAge(student.ageGroup)) return false;
      const targetMonth = Number(notice.birthMonth) % 12 + 1;
      if (Number(student.birthMonth || student.birthDate?.slice(5, 7)) !== targetMonth) return false;
    }
    return true;
  }

  function renderAnnouncementCard(notice) {
    const type = ANNOUNCEMENT_TYPES[notice.type] || ANNOUNCEMENT_TYPES.general;
    const date = new Date(notice.createdAt || (notice.date ? notice.date + "T00:00:00" : Date.now()));
    const dateLabel = Number.isNaN(date.getTime()) ? String(notice.date || "") : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    const images = Array.isArray(notice.images) ? notice.images.filter((url) => typeof url === "string" && url.startsWith("data:image/")) : [];
    return '<article class="announcement-card"><div class="announcement-card-head"><div class="announcement-card-tags"><span class="announcement-category announcement-category-' + escapeHtml(notice.type || "general") + '">' + type.icon + ' ' + type.label + '</span>' +
      (notice.audienceMode === "custom" || (notice.audience && notice.audience !== "所有人") ? '<span class="announcement-audience">對象：' + escapeHtml(announcementAudienceLabel(notice)) + (notice.audienceMode === 'custom' && notice.recipients?.includes('students') ? ' · ' + state.students.filter((student) => announcementMatchesStudent(notice, student)).length + ' 位學生' : '') + '</span>' : '') +
      (notice.pinned ? '<span class="announcement-pin" title="已置頂" aria-label="已置頂">📌</span>' : '') + '</div><time>' + escapeHtml(dateLabel) + '</time></div>' +
      '<h2>' + escapeHtml(notice.title) + '</h2><p class="announcement-body">' + escapeHtml(notice.content) + '</p>' +
      (images.length ? '<div class="announcement-images">' + images.map((url, index) => '<button type="button" class="announcement-image-thumb" data-action="open-announcement-image" data-id="' + escapeHtml(notice.id) + '" data-index="' + index + '" aria-label="放大檢視公告圖片 ' + (index + 1) + '"><img src="' + escapeHtml(url) + '" alt=""></button>').join('') + '</div>' : '') +
      '<div class="announcement-card-actions"><button type="button" data-action="edit-announcement" data-id="' + escapeHtml(notice.id) + '">✎　編輯</button>' +
      '<button type="button" data-action="pin-announcement" data-id="' + escapeHtml(notice.id) + '">' + (notice.pinned ? '⚊　取消置頂' : '♟　置頂') + '</button>' +
      (notice.status !== 'active' ? '<button type="button" data-action="toggle-announcement" data-id="' + escapeHtml(notice.id) + '">發布</button>' : '') +
      '<button type="button" class="announcement-delete" data-action="delete-announcement" data-id="' + escapeHtml(notice.id) + '">▤　刪除</button></div></article>';
  }

  function cloudStatusHtml() {
    const rows = [
      ["雲端資料版本", Number.isSafeInteger(cloudRevision) ? String(cloudRevision) : "待核對"],
      ["目前程式版本", APP_VERSION === "local" ? "本機預覽" : APP_VERSION.slice(0, 12)],
      ["最後成功同步", cloudMarker?.syncedAt ? new Date(cloudMarker.syncedAt).toLocaleString("zh-HK", { timeZone: "Asia/Hong_Kong" }) : "待核對"]
    ];
    return '<p class="helper-text" role="status">' + escapeHtml(cloudStatus) + '</p><dl class="cloud-sync-details">' +
      rows.map(([label,value]) => '<div><dt>' + escapeHtml(label) + '</dt><dd>' + escapeHtml(value) + '</dd></div>').join("") +
      '</dl>' + (versionStatus ? '<p class="helper-text">' + escapeHtml(versionStatus) + '</p>' : '');
  }
  function cloudSettingHtml() {
    return '<section class="setting-card"><h3>雲端同步</h3><div id="cloud-sync-status">' + cloudStatusHtml() + '</div>' +
      [["upload","資料修改後自動上載"],["download","其他裝置更新後自動下載"],["update","程式版本自動更新"]].map(([key,label]) =>
        '<label class="cloud-sync-option"><input type="checkbox" data-cloud-preference="' + key + '"' + (syncPreferences[key] ? ' checked' : '') + '><span>' + label + '</span></label>').join("") +
      '<p class="helper-text">未儲存資料保護：永久啟用</p><div class="card-actions"><button class="button button-primary" type="button" data-action="cloud-check">手動檢查及同步</button></div>' +
      '<details class="cloud-sync-advanced"><summary>進階設定及資料復原</summary><p class="helper-text">有衝突時不會覆蓋其他裝置；操作前保留雙方復原備份。</p><div class="card-actions">' +
      '<button class="button button-secondary" type="button" data-action="cloud-upload">以上載此裝置為準</button><button class="button button-secondary" type="button" data-action="cloud-download">下載雲端資料</button><button class="button button-secondary" type="button" data-action="cloud-recovery-export">匯出同步復原備份</button></div></details></section>';
  }

  function renderSettings() {
    const settings = state.suite.settings;
    return '<form id="settings-form" class="setting-grid"><section class="setting-card"><h3>品牌及帳戶</h3><div class="inline-form">' +
      fieldInline("品牌名稱", "brandName", "text", settings.brandName, true) + fieldInline("教練稱呼", "coachName", "text", settings.coachName, true) +
      '<label class="field field-wide"><span>帳戶類別</span><select name="accountType">' +
      ["個人教練", "游泳學校", "會所／泳會"].map((value) => '<option ' + (value === settings.accountType ? "selected" : "") + '>' + value + "</option>").join("") +
      '</select></label></div></section><section class="setting-card"><h3>提醒及顯示</h3><div class="inline-form">' +
      fieldInline("低堂數提醒門檻", "lowBalance", "number", settings.lowBalance, true, 'min="0" max="50"') +
      '<label class="field"><span>顯示模式</span><select name="theme"><option value="light" ' + (settings.theme === "light" ? "selected" : "") +
      '>淺色</option><option value="dark" ' + (settings.theme === "dark" ? "selected" : "") + '>深色</option></select></label></div></section>' +
      '<section class="setting-card"><h3>聯絡資料</h3><div class="inline-form">' + fieldInline("聯絡電郵", "contactEmail", "email", settings.contactEmail) +
      fieldInline("聯絡電話", "contactPhone", "tel", settings.contactPhone) + '</div><p class="helper-text">只輸入願意展示在聯絡頁的資料。</p></section>' +
      cloudSettingHtml() +
      '<section class="setting-card"><h3>資料管理</h3><p class="helper-text" style="margin-bottom:12px">定期匯出備份可以避免資料遺失；首次雲端同步前請保留各裝置備份。</p>' +
      '<div class="card-actions"><button class="button button-secondary" type="button" data-action="export-data">匯出備份</button><button class="button button-secondary" type="button" data-action="import-data">匯入備份</button>' +
      '<button class="button button-danger" type="button" data-action="reset-data">重設全部資料</button></div></section><div class="field-wide"><button class="button button-primary" type="submit">儲存設定</button></div></form>';
  }

  function renderContact() {
    const settings = state.suite.settings;
    return '<div class="setting-grid"><section class="panel contact-card"><div class="contact-icon">✉️</div><h2>歡迎聯絡我們</h2><p class="helper-text">有任何操作或課程管理查詢，可使用以下已設定的聯絡方式。</p>' +
      '<div class="list-stack" style="margin-top:16px"><div class="list-row"><div class="row-icon">＠</div><div class="row-main"><strong>電郵</strong><span>' +
      escapeHtml(settings.contactEmail || "尚未在設定加入") + '</span></div></div><div class="list-row"><div class="row-icon">☎</div><div class="row-main"><strong>電話</strong><span>' +
      escapeHtml(settings.contactPhone || "尚未在設定加入") + '</span></div></div></div></section><section class="panel"><div class="panel-heading"><div><h2>準備查詢訊息</h2><p>複製後自行透過慣用渠道發送</p></div></div>' +
      '<label class="field"><span>訊息</span><textarea id="contact-message">你好，我想查詢泳堂管家的使用方法：</textarea></label><div class="card-actions"><button class="button button-primary" type="button" data-action="copy-contact">複製訊息</button>' +
      (settings.contactEmail ? '<a class="button button-secondary" href="mailto:' + encodeURIComponent(settings.contactEmail) + '">開啟電郵</a>' : "") + '</div></section></div>';
  }

  function renderHelp() {
    const faqs = [
      ["學生資料會上載到雲端嗎？", "管理員於設定完成首次雲端同步後，學生及課堂變更會自動同步；首次使用另一裝置前，請先匯出本機備份再下載雲端資料。"],
      ["如何扣減一堂？", "到時間表或個人資訊，按學生的「完成一堂」。系統會扣減堂數並移到下一個固定上課日。"],
      ["取消課堂會扣堂嗎？", "不會。取消本堂會留下紀錄，再把下一堂移到下一個固定上課日。"],
      ["如何提醒續費？", "當堂數達到設定門檻，付款頁會列出學生。按「提醒」即可產生訊息，檢查後再自行發送。"],
      ["帳戶管理是否真正建立登入？", "目前是本機帳戶目錄，不儲存密碼或提供跨裝置登入。正式多用戶登入需要日後加入安全後端。"],
      ["相片儲存有甚麼限制？", "相片會轉成瀏覽器本機資料，每張限制 1MB，以免本機儲存空間過快用完。"]
    ];
    return '<section class="panel"><div class="panel-heading"><div><h2>完整開台流程</h2><p>建議按次序完成</p></div></div><div class="list-stack">' +
      ["完成品牌及帳戶設定", "建立課程與級別", "新增泳班地點", "新增導師、課程及教練時薪", "建立學生及指派課程、導師", "記錄首次收款及預繳堂數", "編排下一堂日期、時間與泳班地點", "日常完成課堂、改期、發提醒及記筆記"].map((text, index) =>
        '<div class="list-row"><div class="row-icon">' + (index + 1) + '</div><div class="row-main"><strong>' + escapeHtml(text) + '</strong></div></div>'
      ).join("") + '</div></section><section class="panel"><div class="panel-heading"><div><h2>常見問題</h2><p>Version 1 功能說明</p></div></div><div class="faq-list">' +
      faqs.map((item) => '<details><summary>' + escapeHtml(item[0]) + '</summary><p>' + escapeHtml(item[1]) + "</p></details>").join("") + "</div></section>";
  }

  function average(values) {
    const clean = values.map(Number).filter(Number.isFinite);
    return clean.length ? Math.round(clean.reduce((sum, value) => sum + value, 0) / clean.length) : 0;
  }

  function announcementType(type) {
    return ({ event: "活動", course: "課程消息", closure: "停課通告" })[type] || "一般";
  }

  function emptyHtml(icon, title, text) {
    return '<div class="empty-state"><span aria-hidden="true">' + icon + "</span><strong>" + escapeHtml(title) + "</strong><p>" + escapeHtml(text) + "</p></div>";
  }

  function fieldInline(label, name, type, value, required, attrs) {
    return '<label class="field"><span>' + escapeHtml(label) + (required ? " <b>*</b>" : "") + '</span><input name="' + name + '" type="' + type + '" value="' +
      escapeHtml(value) + '" ' + (required ? "required " : "") + (attrs || "") + '></label>';
  }

  function openForm(config) {
    elements.formDialog.classList.remove("student-dialog", "announcement-dialog");
    elements.formFields.classList.remove("student-form-fields");
    elements.formDialog.classList.remove("pool-location-form");
    state.formHandler = config.onSubmit;
    elements.formKicker.textContent = config.kicker || "資料管理";
    elements.formTitle.textContent = config.title;
    elements.formSubmit.textContent = config.submitLabel || "儲存";
    elements.formError.textContent = "";
    elements.formFields.innerHTML = config.fields.map(formFieldHtml).join("");
    elements.formDialog.showModal();
    document.body.classList.add("modal-open");
    const first = elements.formFields.querySelector("input:not([type=hidden]), select, textarea");
    if (first) requestAnimationFrame(() => first.focus());
  }

  function formFieldHtml(field) {
    if (field.type === "hidden") return '<input type="hidden" name="' + field.name + '" value="' + escapeHtml(field.value || "") + '">';
    if (field.floating) return '<label class="student-floating pool-floating' + (field.value ? ' is-filled' : '') + '">' +
      (field.type === "textarea" ? '<textarea name="' + field.name + '" placeholder=" "' + (field.required ? ' required' : '') + '>' + escapeHtml(field.value || "") + '</textarea>' : '<input name="' + field.name + '" type="text" value="' + escapeHtml(field.value || "") + '" placeholder=" "' + (field.required ? ' required' : '') + '>') +
      '<span>' + escapeHtml(field.label) + (field.required ? ' <b>*</b>' : '') + '</span></label>';
    const classes = "field " + (field.wide ? "field-wide" : "");
    const label = '<span>' + escapeHtml(field.label) + (field.required ? " <b>*</b>" : "") + "</span>";
    const attrs = (field.required ? " required" : "") + (field.min != null ? ' min="' + field.min + '"' : "") + (field.max != null ? ' max="' + field.max + '"' : "") +
      (field.step ? ' step="' + field.step + '"' : "") + (field.accept ? ' accept="' + field.accept + '"' : "");
    if (field.type === "select") {
      return '<label class="' + classes + '">' + label + '<select name="' + field.name + '"' + attrs + '>' +
        (field.options || []).map((option) => {
          const normalized = typeof option === "string" ? { value: option, label: option } : option;
          return '<option value="' + escapeHtml(normalized.value) + '" ' + (String(normalized.value) === String(field.value || "") ? "selected" : "") + '>' +
            escapeHtml(normalized.label) + "</option>";
        }).join("") + "</select></label>";
    }
    if (field.type === "textarea") return '<label class="' + classes + '">' + label + '<textarea name="' + field.name + '"' + attrs + '>' + escapeHtml(field.value || "") + "</textarea></label>";
    if (field.type === "time") {
      const id = "form-time-" + field.name;
      return '<div class="' + classes + '">' + label + '<div class="quick-time-control form-time-control"><input id="' + id + '" name="' + field.name + '" type="text" inputmode="numeric" data-time-input value="' + escapeHtml(field.value || "") + '" placeholder="HH:MM" pattern="(?:[01]\\d|2[0-3]):[0-5]\\d"' + attrs + ' aria-label="' + escapeHtml(field.label) + '"><button type="button" data-action="pick-lesson-time" data-target="' + id + '" aria-label="選擇' + escapeHtml(field.label) + '">◷</button></div></div>';
    }
    return '<label class="' + classes + '">' + label + '<input name="' + field.name + '" type="' + field.type + '" value="' + escapeHtml(field.value || "") + '"' + attrs + '>' +
      (field.help ? '<small class="helper-text">' + escapeHtml(field.help) + "</small>" : "") + "</label>";
  }

  function studentFloatingField(name, label, value = "", options = {}) {
    const type = options.type || "text";
    const attrs = (options.required ? " required" : "") + (options.readonly ? " readonly" : "") +
      (options.min != null ? ' min="' + options.min + '"' : "") + (options.max != null ? ' max="' + options.max + '"' : "") +
      (options.maxlength ? ' maxlength="' + options.maxlength + '"' : "") + (options.inputmode ? ' inputmode="' + options.inputmode + '"' : "");
    return '<label class="student-floating' + (value ? ' is-filled' : '') + (type === "date" || type === "time" ? ' student-has-native-date' : '') + (options.placeholder && !options.floatHintOnFocus ? ' student-has-hint' : '') + (options.wide ? ' student-wide' : '') + '"><input name="' + name + '" type="' + type + '" value="' + escapeHtml(value) + '" placeholder="' + escapeHtml(options.placeholder || " ") + '"' + attrs + '><span>' + escapeHtml(label) + (options.required && options.requiredMarker !== false ? ' <b>*</b>' : '') + '</span></label>';
  }

  function studentRecordDateFieldHtml(value) {
    return '<div class="student-record-date"><label for="student-record-date-text">今日日期</label><div class="student-record-date-control">' +
      '<input id="student-record-date-text" name="recordDate" type="text" value="' + escapeHtml(formatStudentRecordDate(value)) + '" placeholder="DD-MMM-YYYY" autocomplete="off" spellcheck="false" required aria-describedby="student-record-date-error">' +
      '<label class="student-record-date-calendar" title="開啟日曆選擇今日日期"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 2v4M17 2v4M4 9h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/><path d="M9 13h6v5H9z"/></svg><input id="student-record-date-picker" type="date" aria-label="開啟日曆選擇今日日期"></label></div><small id="student-record-date-error" class="student-record-date-error" aria-live="polite"></small></div>';
  }

  function studentChoices(name, values, selected, required = false, disabled = () => false) {
    return '<div class="student-choice-list">' + values.map((value) => '<label class="student-choice"><input type="radio" name="' + name + '" value="' + escapeHtml(value) + '"' + (value === selected ? ' checked' : '') + (required ? ' required' : '') + (disabled(value) ? ' disabled' : '') + '><span>' + escapeHtml(value) + '</span></label>').join('') + '</div>';
  }

  function studentDropdownArrowHtml() {
    return '<i class="student-dropdown-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></i>';
  }

  function studentBirthSelectField(name, label, selected, options) {
    return '<label class="student-floating student-select student-birth-select' + (selected ? ' is-filled' : '') + '"><select name="' + name + '"><option value="" hidden></option><option value="">不提供</option>' +
      options.map((item) => '<option value="' + escapeHtml(item.value) + '"' + (String(item.value) === String(selected) ? ' selected' : '') + '>' + escapeHtml(item.label) + '</option>').join('') + '</select>' + studentDropdownArrowHtml() + '<span>' + label + '</span></label>';
  }

  function studentLocationPickerHtml(selected, options) {
    const choices = [{ value: "", label: "不設課堂地點" }].concat(options.filter((item) => item.value !== OTHER_POOL_OPTION), { value: OTHER_POOL_OPTION, label: "其他" });
    const current = selected ? choices.find((item) => item.value === selected) : null;
    return '<div class="student-floating student-location-field' + (current ? ' is-filled' : '') + '"><details id="student-location-picker"><summary aria-labelledby="student-location-floating student-location-label"><span id="student-location-label">' + escapeHtml(current ? current.label : "") + '</span>' + studentDropdownArrowHtml() + '</summary><div class="student-location-options">' +
      choices.map((item) => '<label><input type="radio" name="roomId" value="' + escapeHtml(item.value) + '"' + (item.value === selected ? ' checked' : '') + '><span>' + escapeHtml(item.label) + '</span></label>').join('') +
      '</div></details><span id="student-location-floating">課堂地點</span></div>';
  }

  function updateStudentOtherPoolField(form) {
    const selected = form.querySelector('input[name="roomId"]:checked')?.value;
    const field = form.querySelector("#student-other-pool-field");
    const input = form.elements.otherPoolName;
    const show = selected === OTHER_POOL_OPTION;
    field.hidden = !show;
    input.disabled = !show;
    input.required = show;
  }

  function studentFormHtml(student) {
    const item = student || {};
    const recordDate = item.recordDate || (item.createdAt ? String(item.createdAt).slice(0, 10) : todayYmd());
    const age = item.ageGroup || "";
    const ageOptions = studentAgeGroups();
    if (age && !ageOptions.some((value) => sameCourseValue(value, age))) ageOptions.push(age);
    const legacy = item.enrollmentStatus === "legacy";
    const paid = item.enrollmentStatus === "paid" || item.enrollmentStatus === "legacy";
    const birthDate = validDate(item.birthDate) ? item.birthDate : "";
    const birthMonth = item.birthMonth ? String(Number(item.birthMonth)) : (birthDate ? String(Number(birthDate.slice(5, 7))) : "");
    const birthYear = item.birthYear || (birthDate ? birthDate.slice(0, 4) : "");
    const latestBirthYear = Math.max(new Date().getFullYear(), Number(recordDate.slice(0, 4)) || 0, Number(birthYear) || 0);
    const birthYears = Array.from({ length: latestBirthYear - 1899 }, (_, index) => ({ value: String(latestBirthYear - index), label: String(latestBirthYear - index) }));
    const roomOptions = locationSelectOptions();
    const editableEmail = item.parentAccountEmail ? item.originalStudentEmail || (item.studentNumber ? item.studentNumber + "@gpswimming.com" : "") : item.email || "";
    if (item.roomId && item.roomId !== OTHER_POOL_OPTION && !roomOptions.some((option) => option.value === item.roomId)) roomOptions.push({ value: item.roomId, label: item.roomName || "舊有地點" });
    return '<input type="hidden" name="id" value="' + escapeHtml(item.id || "") + '">' +
      '<div class="student-photo-row"><span class="student-photo-preview" id="student-photo-preview">' + (item.photo ? '<img src="' + escapeHtml(item.photo) + '" alt="學生相片預覽">' : '<span aria-hidden="true">👤</span>') + '</span><label class="student-photo-upload"><input id="student-photo-file" class="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/gif">▣ 上載相片</label><small>PNG、JPG、WebP 或 GIF，最多 1MB</small></div>' +
      studentFloatingField("name", "學生姓名(必填)", item.name || "", { required: true, requiredMarker: false, wide: true, maxlength: 60 }) +
      '<fieldset class="student-choice-group student-segmented student-age-group student-wide"><legend>年齡組別 <b>*</b></legend>' + studentChoices("ageGroup", ageOptions, age, !legacy, (value) => Boolean(item.studentNumber) && isMinorAge(value) !== isMinorAge(age)) + '</fieldset>' +
      '<div class="student-birth-fields student-wide" id="student-birth-fields"' + (isMinorAge(age) ? '' : ' hidden') + '>' +
      studentBirthSelectField("birthMonth", "出生月份", birthMonth, Array.from({ length: 12 }, (_, index) => ({ value: String(index + 1), label: (index + 1) + " 月" }))) +
      studentBirthSelectField("birthYear", "出生年份", birthYear, birthYears) +
      '<div class="student-floating student-age-output"><output id="student-age-preview" aria-live="polite"></output><span>學生年齡</span></div></div>' +
      '<div class="student-demographics student-wide"><fieldset class="student-choice-group student-segmented student-gender"><legend>性別 <b>*</b></legend>' + studentChoices("gender", ["男", "女"], item.gender || "", !legacy) + '</fieldset>' +
      '<fieldset class="student-choice-group student-segmented student-status"><legend>學生狀態</legend>' + studentChoices("enrollmentStatus", ["待確認，未付款", "已付款"], paid ? "已付款" : "待確認，未付款", true, (value) => Boolean(item.studentNumber) && value === "待確認，未付款") + '</fieldset>' +
      studentRecordDateFieldHtml(recordDate) + '</div>' +
      '<div class="student-number-section student-wide"><div class="student-number-panel student-number-year"><h3>學生加入年份</h3><div id="student-year-choices"></div><p id="student-number-hint"></p></div>' +
      '<div class="student-number-panel student-number-result"><h3>學生編號</h3><strong id="student-number-preview" aria-live="polite"></strong></div></div>' +
      '<section class="student-enrollments student-wide"><div class="student-section-heading"><div><h3>報讀課程</h3><p>每位學生最多可新增四個課堂。</p></div><button class="mini-button" type="button" data-action="student-add-course" id="student-add-course">新增</button></div><div id="student-course-list"></div></section>' +
      '<div id="student-guardian-field"' + (isMinorAge(age) ? '' : ' hidden') + '>' + studentFloatingField("guardianName", "家長姓名", item.guardianName || "") + '</div>' +
      '<div class="student-phone-field">' + studentFloatingField("whatsapp", "聯絡號碼 (WhatsApp)", item.whatsapp || "", { required: !legacy, type: "tel", inputmode: "tel", maxlength: 30 }) +
      '<small class="helper-text">離開欄位後會檢查國際區號及號碼格式；WhatsApp 帳戶需喺開啟對話後核對。</small></div>' +
      studentFloatingField("homeMtr", "居住地點", item.homeMtr || "", { placeholder: "請填寫鄰近港鐵站", floatHintOnFocus: true }) +
      '<div id="student-school-field"' + (isMinorAge(age) ? '' : ' hidden') + '>' + studentFloatingField("schoolMtr", "學校地點", item.schoolMtr || "", { placeholder: "請填寫鄰近港鐵站", floatHintOnFocus: true }) + '</div>' +
      '<div id="student-work-field"' + (age && !isMinorAge(age) ? '' : ' hidden') + '>' + studentFloatingField("workMtr", "工作地點", item.workMtr || "", { placeholder: "請填寫鄰近港鐵站" }) + '</div>' +
      '<div class="student-location-stack">' + studentLocationPickerHtml(item.roomId || "", roomOptions) +
      '<div class="student-other-pool-field" id="student-other-pool-field"' + (item.roomId === OTHER_POOL_OPTION ? '' : ' hidden') + '>' + studentFloatingField("otherPoolName", "其他泳池 (請註明)", item.roomId === OTHER_POOL_OPTION ? item.roomName || "" : "", { maxlength: 120 }) + '</div></div>' +
      '<div class="field student-wide student-email-field"><label for="student-email-local">電郵（稍後登入用）</label><div class="student-email-control"><input id="student-email-local" name="emailLocal" type="text" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="64" pattern="[A-Za-z0-9][A-Za-z0-9._%+\\-]*" value="' + escapeHtml(editableEmail.toLocaleLowerCase().endsWith("@gpswimming.com") && editableEmail.split("@")[0] !== item.studentNumber ? editableEmail.split("@")[0] : "") + '" aria-label="電郵名稱"><span>@gpswimming.com</span></div>' + (item.parentAccountEmail ? '<small class="helper-text">現時與同一位家長嘅學生共用 ' + escapeHtml(item.parentAccountEmail) + '。</small>' : item.email && !item.email.toLocaleLowerCase().endsWith("@gpswimming.com") ? '<small class="helper-text">現有電郵：' + escapeHtml(item.email) + '。未輸入新名稱前會保留。</small>' : '') + '</div>' +
      '<label class="field student-wide"><span>家長登入密碼（留空＝不更改）</span><input name="loginPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" placeholder="至少 8 個字元"><small class="helper-text">須為 8–128 字元，至少有 1 個大寫英文字母、1 個小寫英文字母、1 個數字及 1 個符號（例如 !、@、#、$）。儲存時建立或修改同一家庭共用嘅 Supabase 登入；密碼不會寫入備份。</small><small class="password-feedback" data-password-feedback hidden aria-live="polite"></small></label>' +
      '<label class="field student-wide"><span>再次輸入登入密碼</span><input name="loginPasswordConfirm" type="password" autocomplete="new-password" maxlength="128" placeholder="再次輸入密碼"></label>';
  }

  function studentEnrollmentDrafts(form) {
    return [...form.querySelectorAll(".student-course-card")].map((card) => ({
      id: card.dataset.enrollmentId || "",
      courseName: card.querySelector("[data-course-name]").value,
      classSize: card.querySelector("[data-course-size]").value,
      ageGroup: card.dataset.ageGroup || "",
      firstDate: card.querySelector("[data-course-date]").value,
      discount: card.querySelector("[data-course-discount]").value,
      originalFee: Number(card.querySelector('input[readonly][type="number"]').value) || 0,
      duration: Number(card.dataset.duration) || 60
    }));
  }

  function studentEnrollmentHtml(row, index, ageGroup) {
    const courses = studentCoursesForAge(ageGroup);
    const names = uniqueCourseValues(courses, "name");
    if (row.courseName && !names.some((value) => sameCourseValue(value, row.courseName))) names.push(row.courseName);
    const sizes = uniqueCourseValues(courses.filter((item) => sameCourseValue(item.name, row.courseName)), "classSize");
    if (row.classSize && sameCourseValue(row.ageGroup, ageGroup) && !sizes.some((value) => sameCourseValue(value, row.classSize))) sizes.push(row.classSize);
    const selected = courses.find((item) => sameCourseValue(item.name, row.courseName) && sameCourseValue(item.classSize, row.classSize));
    const fee = selected ? Number(selected.fee) || 0 : sameCourseValue(row.ageGroup, ageGroup) ? Number(row.originalFee) || 0 : 0;
    const hasFee = Boolean(selected || (row.courseName && row.classSize && sameCourseValue(row.ageGroup, ageGroup)));
    const discount = Number(row.discount) || 0;
    const dateLabel = validDate(row.firstDate) ? row.firstDate.split("-").reverse().join("/") : "";
    return '<article class="student-course-card" data-course-index="' + index + '" data-enrollment-id="' + escapeHtml(row.id || "") + '" data-age-group="' + escapeHtml(ageGroup) + '" data-duration="' + (selected ? Number(selected.duration) || 60 : Number(row.duration) || 60) + '"><div class="student-section-heading"><h4>課堂 ' + (index + 1) + '</h4><button class="mini-button danger" type="button" data-action="student-remove-course" data-index="' + index + '">移除</button></div><div class="student-course-grid">' +
      '<label class="student-floating student-select' + (row.courseName ? ' is-filled' : '') + '"><select data-course-name required><option value="" hidden></option>' + names.map((value) => '<option value="' + escapeHtml(value) + '"' + (sameCourseValue(value, row.courseName) ? ' selected' : '') + '>' + escapeHtml(value) + '</option>').join('') + '</select>' + studentDropdownArrowHtml() + '<span>課程名稱</span></label>' +
      '<label class="student-floating student-select' + (row.classSize ? ' is-filled' : '') + '"><select data-course-size required><option value="" hidden></option>' + sizes.map((value) => '<option value="' + escapeHtml(value) + '"' + (sameCourseValue(value, row.classSize) ? ' selected' : '') + '>' + escapeHtml(value) + '</option>').join('') + '</select>' + studentDropdownArrowHtml() + '<span>課程人數</span></label>' +
      '<div class="student-first-lesson-row">' +
      '<div class="student-floating student-date-field' + (dateLabel ? ' is-filled' : '') + '"><input class="student-date-display" type="text" value="' + escapeHtml(dateLabel) + '" placeholder="DD/MM/YYYY" readonly aria-label="首堂日期 DD/MM/YYYY"><label class="student-date-calendar" title="開啟日曆選擇首堂日期"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 2v4M17 2v4M4 9h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/><path d="M9 13h6v5H9z"/></svg><input data-course-date type="date" aria-label="選擇首堂日期"></label><span>首堂日期</span></div>' +
      '<button class="mini-button student-add-lesson-button" type="button" data-action="student-add-lesson" data-index="' + index + '">新增課堂</button></div>' +
      '<label class="student-floating' + (hasFee ? ' is-filled' : '') + '"><input type="number" value="' + (hasFee ? fee : '') + '" readonly><span>課堂原價 (HK$)</span></label>' +
      '<label class="student-floating' + (row.discount !== "" && row.discount != null ? ' is-filled' : '') + '"><input data-course-discount type="number" min="0" max="' + fee + '" step="0.01" inputmode="decimal" value="' + escapeHtml(row.discount == null ? "" : row.discount) + '" placeholder="折扣優惠"><span>折扣優惠</span></label>' +
      '<div class="student-net-fee">每堂費用 <strong>' + escapeHtml(formatMoney(Math.max(0, fee - discount), 2)) + '</strong></div></div>' +
      (selected && !sameCourseValue(selected.ageGroup, ageGroup) ? '<p class="student-course-age-note">課堂時間及原價按課程設定「' + escapeHtml(selected.ageGroup) + '」組合計算。</p>' : '') + '</article>';
  }

  function renderStudentEnrollments(form, rows) {
    const age = form.elements.ageGroup?.value || "";
    document.querySelector("#student-course-list").innerHTML = rows.slice(0, 4).map((row, index) => studentEnrollmentHtml(row, index, age)).join("");
    document.querySelectorAll("#student-course-list [data-course-date]").forEach((picker, index) => {
      picker.value = validDate(rows[index]?.firstDate) ? rows[index].firstDate : "";
    });
    document.querySelector("#student-add-course").disabled = rows.length >= 4;
  }

  function renderStudentYears(form, selectedYear) {
    const existing = findById(state.students, form.elements.id.value);
    const holder = document.querySelector("#student-year-choices");
    if (existing && existing.studentNumber) {
      holder.innerHTML = '<span class="student-number-locked">' + escapeHtml(String(existing.enrollmentYear || selectedYear)) + ' 年度 · 編號已鎖定</span>';
      return;
    }
    const main = studentJoiningYears(studentRecordDateYmd(form.elements.recordDate.value) || todayYmd());
    if (existing && Number(selectedYear) && !main.includes(Number(selectedYear))) main.push(Number(selectedYear));
    holder.innerHTML = studentChoices("enrollmentYear", main.map(String), String(main.includes(Number(selectedYear)) ? selectedYear : main[0]), true);
  }

  function updateStudentAge(form) {
    const result = document.querySelector("#student-age-preview");
    const monthText = form.elements.birthMonth.value.trim();
    const yearText = form.elements.birthYear.value.trim();
    const recordDate = studentRecordDateYmd(form.elements.recordDate.value);
    let label = "";
    if (recordDate && /^\d{1,2}$/.test(monthText) && /^\d{4}$/.test(yearText)) {
      const month = Number(monthText);
      const year = Number(yearText);
      const elapsed = (Number(recordDate.slice(0, 4)) - year) * 12 + Number(recordDate.slice(5, 7)) - month;
      if (month >= 1 && month <= 12 && year >= 1900 && elapsed >= 0) label = Math.floor(elapsed / 12) + " 歲 " + (elapsed % 12) + " 個月";
    }
    result.textContent = label;
    result.parentElement.classList.toggle("is-filled", Boolean(label));
  }

  function updateStudentForm(form, ageChanged = false) {
    const age = form.elements.ageGroup?.value || "";
    const minor = isMinorAge(age);
    document.querySelector("#student-birth-fields").hidden = !minor;
    form.elements.birthMonth.disabled = !minor;
    form.elements.birthYear.disabled = !minor;
    updateStudentAge(form);
    document.querySelector("#student-school-field").hidden = !minor;
    document.querySelector("#student-work-field").hidden = !age || minor;
    document.querySelector("#student-guardian-field").hidden = !minor;
    if (ageChanged) renderStudentEnrollments(form, studentEnrollmentDrafts(form).filter((row) =>
      !row.courseName || studentCoursesForAge(age).some((course) => sameCourseValue(course.name, row.courseName))));
    else document.querySelector("#student-add-course").disabled = studentEnrollmentDrafts(form).length >= 4;
    const existing = findById(state.students, form.elements.id.value);
    const paid = form.elements.enrollmentStatus.value === "已付款";
    const recordDate = studentRecordDateYmd(form.elements.recordDate.value);
    const year = Number(form.querySelector('input[name="enrollmentYear"]:checked')?.value) || studentJoiningYears(recordDate || todayYmd())[0];
    document.querySelector("#student-number-hint").textContent = existing?.enrollmentStatus === "legacy" && !existing.studentNumber ? "舊學生資料可繼續編輯；補齊年齡、性別及 WhatsApp 後，儲存為已付款會自動補編號。" : paid ? "付款確認後，儲存時依年度和年齡自動編號。已編號學生不可取消或轉換成年／未成年類別。" : "待確認學員暫不編配學生編號。";
    let preview = "";
    try { preview = existing && existing.studentNumber ? existing.studentNumber : !recordDate ? "請先修正今日日期" : paid && age ? nextStudentNumber(year, age).value : ""; }
    catch (error) { preview = error.message; }
    document.querySelector("#student-number-preview").textContent = preview;
    const emailLocal = form.elements.emailLocal;
    if (emailLocal && document.activeElement !== emailLocal) emailLocal.placeholder = /^[KA]\d{6}$/.test(preview) ? preview : "學生編號";
  }

  function validateStudentRecordDate(form, showError = false, normalize = false) {
    const input = form.elements.recordDate;
    const ymd = studentRecordDateYmd(input.value);
    const previousYear = form.dataset.recordDateYmd ? fiscalYear(form.dataset.recordDateYmd) : null;
    const message = ymd ? "" : input.value.trim() ? "日期格式錯誤，請使用 DD-MMM-YYYY，例如 03-Dec-2026。" : "請輸入今日日期，格式為 DD-MMM-YYYY。";
    input.setCustomValidity(message);
    document.querySelector("#student-record-date-error").textContent = showError ? message : "";
    input.closest(".student-record-date").classList.toggle("is-invalid", Boolean(showError && message));
    if (ymd) {
      if (normalize) input.value = formatStudentRecordDate(ymd);
      document.querySelector("#student-record-date-picker").value = ymd;
      form.dataset.recordDateYmd = ymd;
      if (previousYear !== fiscalYear(ymd)) renderStudentYears(form, fiscalYear(ymd));
    } else if (!input.value.trim()) {
      document.querySelector("#student-record-date-picker").value = "";
      form.dataset.recordDateYmd = "";
    }
    updateStudentForm(form);
    return ymd;
  }

  function syncStudentDatePicker(target) {
    if (!elements.formDialog.open || !elements.formDialog.classList.contains("student-dialog") || !elements.dynamicForm.contains(target)) return false;
    if (target.id === "student-record-date-picker") {
      const form = elements.dynamicForm;
      form.elements.recordDate.value = formatStudentRecordDate(target.value);
      validateStudentRecordDate(form, Boolean(target.value), true);
      dismissClearedStudentDatePicker(target);
      return true;
    }
    if (target.matches("[data-course-date]")) {
      const field = target.closest(".student-date-field");
      field.querySelector(".student-date-display").value = validDate(target.value) ? target.value.split("-").reverse().join("/") : "";
      field.classList.toggle("is-filled", Boolean(target.value));
      dismissClearedStudentDatePicker(target);
      return true;
    }
    return false;
  }

  function dismissClearedStudentDatePicker(target) {
    if (target.value) return;
    // On iPhone, Reset clears the date but can leave the native picker open until Done.
    // Detach the focused control after syncing its value; delegated events also work on its replacement.
    target.blur();
    const replacement = target.cloneNode();
    replacement.value = "";
    target.replaceWith(replacement);
  }

  const phoneCountryDialog = document.querySelector("#phone-country-dialog");
  const phoneCountrySearch = document.querySelector("#phone-country-search");
  const phoneCountryList = document.querySelector("#phone-country-list");
  let phoneResolution = null;

  function renderPhoneCountries() {
    const search = phoneCountrySearch.value.trim().toLocaleLowerCase();
    const matching = window.SwimPhone.countries.filter((entry) => !search ||
      entry.code.toLocaleLowerCase().includes(search) || entry.name.toLocaleLowerCase().includes(search) ||
      entry.callingCode.includes(search));
    phoneCountryList.innerHTML = matching.map((entry) => '<button type="button" role="option" data-country="' + entry.code + '"><span>' + escapeHtml(entry.name) + '</span><strong>+' + entry.callingCode + '</strong></button>').join("") || '<p class="helper-text">搵唔到相符嘅地區。</p>';
  }

  function choosePhoneCountry() {
    phoneCountrySearch.value = "";
    renderPhoneCountries();
    phoneCountryDialog.showModal();
    phoneCountrySearch.focus();
    return new Promise((resolve) => { state.phoneCountryPending = resolve; });
  }

  phoneCountrySearch.addEventListener("input", renderPhoneCountries);
  phoneCountryList.addEventListener("click", (event) => {
    const code = event.target.closest("[data-country]")?.dataset.country;
    if (!code) return;
    const done = state.phoneCountryPending;
    state.phoneCountryPending = null;
    phoneCountryDialog.close();
    if (done) done(code);
  });
  phoneCountryDialog.addEventListener("close", () => {
    if (state.phoneCountryPending) { const done = state.phoneCountryPending; state.phoneCountryPending = null; done(""); }
  });

  function studentAccountEmail(student) {
    return student.studentNumber ? student.studentNumber + "@gpswimming.com" : student.parentAccountEmail || student.email || "";
  }

  function earliestFamilyStudent(students) {
    return [...students].sort((a, b) => {
      const numberA = a.studentNumber || "";
      const numberB = b.studentNumber || "";
      if (numberA && numberB) return numberA.localeCompare(numberB, undefined, { numeric: true });
      if (numberA) return -1;
      if (numberB) return 1;
      return String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
    })[0];
  }

  function duplicatePhoneFamilies() {
    if (!window.SwimPhone) return [];
    const groups = new Map();
    for (const student of state.students) {
      const phone = window.SwimPhone.normalizeExisting(student.whatsapp);
      if (!phone) continue;
      if (!groups.has(phone)) groups.set(phone, []);
      groups.get(phone).push(student);
    }
    return [...groups.entries()].filter(([, students]) => students.length > 1);
  }

  function linkFamilyStudents(students) {
    const anchor = earliestFamilyStudent(students);
    const email = studentAccountEmail(anchor);
    let changed = false;
    for (const student of students) {
      if (student.parentFamilyId === anchor.id && (!email || student.parentAccountEmail === email && student.email === email)) continue;
      student.originalStudentEmail ||= student.email;
      student.parentFamilyId = anchor.id;
      if (email) { student.parentAccountEmail = email; student.email = email; }
      changed = true;
    }
    return changed;
  }

  function reconcileExistingFamilies() {
    let changed = false;
    for (const [, students] of duplicatePhoneFamilies()) {
      const names = students.map((student) => (student.guardianName || student.name).trim().toLocaleLowerCase());
      if (students.every((student) => isMinorAge(student.ageGroup)) && names[0] && names.every((name) => name === names[0]))
        changed = linkFamilyStudents(students) || changed;
    }
    if (changed) saveAll();
  }

  function unresolvedPhoneFamilies() {
    return duplicatePhoneFamilies().filter(([, students]) => {
      const email = studentAccountEmail(earliestFamilyStudent(students));
      const anchor = earliestFamilyStudent(students);
      return students.some((student) => student.parentFamilyId !== anchor.id || email &&
        (student.parentAccountEmail !== email || student.email !== email));
    });
  }

  function reviewExistingFamilies() {
    let changed = false;
    for (const [phone, students] of unresolvedPhoneFamilies()) {
      const names = students.map((student) => student.name + (student.studentNumber ? "（" + student.studentNumber + "）" : "")).join("、");
      if (!window.confirm(phone + "：請確認呢啲學生係同一位家長？\n" + names)) continue;
      const email = studentAccountEmail(earliestFamilyStudent(students));
      if (window.confirm("是否同意將 " + names + " 嘅家長資料關聯到 " + (email || "最早加入學生將來編配嘅家長電郵") + "？")) changed = linkFamilyStudents(students) || changed;
    }
    if (changed) commit("同號碼家長資料已關聯");
    else showToast("未有家長資料更新；請核對未處理嘅聯絡號碼。");
  }

  async function resolveStudentPhone(form) {
    if (phoneResolution) return phoneResolution;
    phoneResolution = (async () => {
      const input = form.elements.whatsapp;
      const raw = input.value.trim();
      if (!raw) return "";
      if (form.dataset.confirmedPhone === raw) return raw;
      let parsed = window.SwimPhone.parse(raw);
      if (parsed.needsCountry) {
        const country = await choosePhoneCountry();
        if (!country) throw new Error("請選擇聯絡號碼所屬國家／地區。");
        parsed = window.SwimPhone.parse(raw, country);
      }
      if (!parsed.e164) throw new Error(parsed.error || "請檢查聯絡號碼。");
      const matches = state.students.filter((student) => student.id !== form.elements.id.value &&
        window.SwimPhone.normalizeExisting(student.whatsapp) === parsed.e164);
      if (matches.length) {
        const current = findById(state.students, form.elements.id.value);
        if (current?.parentFamilyId && window.SwimPhone.normalizeExisting(current.whatsapp) === parsed.e164 &&
          matches.every((student) => student.parentFamilyId === current.parentFamilyId)) {
          form.dataset.familyAnchorId = current.parentFamilyId;
          form.dataset.familyAccountEmail = current.parentAccountEmail;
        } else {
          const names = matches.map((student) => student.name + (student.studentNumber ? "（" + student.studentNumber + "）" : "")).join("、");
          if (!window.confirm("請確認：呢位家長同時係 " + names + " 嘅家長？")) {
            input.setCustomValidity("此號碼已用於其他學生；請輸入另一個合規嘅聯絡號碼。");
            input.reportValidity();
            throw new Error("請修改聯絡號碼，或確認同一位家長。");
          }
          const earliest = earliestFamilyStudent(current ? [current, ...matches] : matches);
          const accountEmail = studentAccountEmail(earliest);
          if (!window.confirm("是否同意將呢位家長同 " + names + " 嘅資料關聯到 " + (accountEmail || "最早加入學生將來編配嘅家長電郵") + "，日後一併管理及瀏覽課堂資訊？")) {
            input.setCustomValidity("請輸入另一個未被使用嘅合規聯絡號碼。");
            input.reportValidity();
            throw new Error("請修改聯絡號碼，或同意共用家長電郵。");
          }
          form.dataset.familyAnchorId = earliest.id;
          form.dataset.familyAccountEmail = accountEmail;
        }
      } else { form.dataset.familyAnchorId = ""; form.dataset.familyAccountEmail = ""; }
      input.setCustomValidity("");
      input.value = parsed.display;
      form.dataset.confirmedPhone = parsed.display;
      return parsed.display;
    })();
    try { return await phoneResolution; }
    finally { phoneResolution = null; }
  }

  function openStudentForm(student) {
    const item = student || null;
    openForm({ kicker: "個人資訊", title: student ? "修改學生資訊" : "新增學生", submitLabel: student ? "確認修改" : "確認", fields: [], onSubmit: async (data, form) => {
      await resolveStudentPhone(form);
      data.whatsapp = form.elements.whatsapp.value;
      return saveStudentWithCredential(data, form);
    } });
    elements.formDialog.classList.add("student-dialog");
    if (state.bookingStudentReturn) state.formHandler = async (data, form) => {
      if (!studentEnrollmentDrafts(form).length) throw new Error("請先為新學生選擇報讀課程。");
      await resolveStudentPhone(form);
      data.whatsapp = form.elements.whatsapp.value;
      const saved = await saveStudentWithCredential(data, form);
      if (saved) resumeBookingAfterStudent(saved);
    };
    elements.formFields.classList.add("student-form-fields");
    elements.formFields.innerHTML = studentFormHtml(item);
    state.studentFormPhoto = item ? item.photo || "" : "";
    const form = elements.dynamicForm;
    form.elements.loginPassword?.addEventListener("input", () => updateLoginPasswordFeedback(form));
    document.querySelector("#student-record-date-picker").value = studentRecordDateYmd(form.elements.recordDate.value);
    form.dataset.recordDateYmd = studentRecordDateYmd(form.elements.recordDate.value);
    renderStudentYears(form, item && item.enrollmentYear || studentJoiningYears(form.dataset.recordDateYmd)[0]);
    renderStudentEnrollments(form, item && item.enrollments || []);
    updateStudentForm(form);
    updateStudentOtherPoolField(form);
    form.elements.whatsapp?.addEventListener("input", () => {
      form.elements.whatsapp.setCustomValidity("");
      form.dataset.confirmedPhone = "";
      form.dataset.familyAnchorId = "";
      form.dataset.familyAccountEmail = "";
    });
    form.elements.whatsapp?.addEventListener("blur", () => {
      if (form.elements.whatsapp.value.trim()) resolveStudentPhone(form).catch((error) => { elements.formError.textContent = error.message; });
    });
    if (student) requestAnimationFrame(() => form.elements.name.focus());
  }

  function loginPasswordIssues(password) {
    const issues = [];
    if (password.length < 8) issues.push("至少 8 個字元");
    if (password.length > 128) issues.push("最多 128 個字元");
    if (!/[A-Z]/.test(password)) issues.push("1 個大寫英文字母");
    if (!/[a-z]/.test(password)) issues.push("1 個小寫英文字母");
    if (!/[0-9]/.test(password)) issues.push("1 個數字");
    if (!Array.from(password).some((character) => "!@#$%^&*() +-=[]{};'\\:\"|<>?,./`~".includes(character))) issues.push("1 個符號（例如 !、@、#、$）");
    return issues;
  }

  function validateLoginPassword(password) {
    const issues = loginPasswordIssues(password);
    if (issues.length) throw new Error("登入密碼尚欠：" + issues.join("、") + "。");
  }

  function updateLoginPasswordFeedback(form) {
    const feedback = form.querySelector("[data-password-feedback]");
    const password = form.elements.loginPassword?.value || "";
    if (!feedback) return;
    const issues = password ? loginPasswordIssues(password) : [];
    feedback.hidden = !issues.length;
    feedback.textContent = issues.length ? "密碼尚欠：" + issues.join("、") + "。" : "";
  }

  async function saveStudentWithCredential(data, form) {
    const password = String(data.loginPassword || "");
    const confirmation = String(data.loginPasswordConfirm || "");
    if (password !== confirmation) throw new Error("兩次輸入嘅密碼不一致。");
    if (password) validateLoginPassword(password);
    if (password && state.role !== "admin") throw new Error("只有管理員可以設定登入密碼。");
    if (password && data.enrollmentStatus !== "已付款" && !data.id) throw new Error("先將新學生設為已付款並編配學生編號，先可以建立登入。");
    if (password && !window.confirm("儲存後會即時建立或修改同一家庭共用嘅家長登入密碼。原有密碼會失效；同一家庭嘅其他學生亦會共用新密碼。確定？")) return null;
    let saved;
    try { saved = saveStudentProfile(data, form); }
    finally {
      form.elements.loginPassword.value = "";
      form.elements.loginPasswordConfirm.value = "";
    }
    if (password) {
      try {
        if (!saved.studentNumber) throw new Error("呢位學生未有學生編號，無法建立家長登入。");
        const fullySynced = await checkStudentCredentialTarget(saved);
        const result = await window.AdminAuth.setStudentPassword(saved.id, password);
        await refreshParentFamilies();
        if (fullySynced) showToast("家長登入密碼已設定：" + result.email);
        else window.alert("家長登入密碼已設定：" + result.email + "。此裝置嘅其他資料尚未完成雲端同步；請喺設定先匯出備份，再核對雲端版本。");
      } catch (error) {
        window.alert("學生資料已儲存，但家長登入密碼未能設定：" + (error.message || "請稍後重試。") + "\n請重新打開學生資料再試一次。");
      }
    }
    return saved;
  }

  function saveStudentProfile(data, form) {
    const existing = data.id ? findById(state.students, data.id) : null;
    const name = String(data.name || "").trim();
    const recordDate = studentRecordDateYmd(data.recordDate, true);
    if (!recordDate) throw new Error("日期格式錯誤，請使用 DD-MMM-YYYY，例如 03-Dec-2026。");
    const ageGroup = String(data.ageGroup || "");
    const whatsapp = String(data.whatsapp || "").trim();
    const complete = Boolean(ageGroup && data.gender && whatsapp);
    const legacyIncomplete = existing?.enrollmentStatus === "legacy" && data.enrollmentStatus === "已付款" && !complete;
    if (!name || (!complete && !legacyIncomplete)) throw new Error("請填妥學生姓名、年齡組別、性別及 WhatsApp 號碼。");
    if (existing && existing.studentNumber && isMinorAge(existing.ageGroup) !== isMinorAge(ageGroup)) throw new Error("已編號學生不可轉換成年／未成年類別。");
    const paid = data.enrollmentStatus === "已付款" && !legacyIncomplete;
    if (existing && existing.studentNumber && !paid) throw new Error("已編配的學生編號不可取消；請維持「已付款」狀態。");
    if (existing && !paid && !legacyIncomplete && existing.enrollmentStatus !== "pending" &&
      (existing.remaining > 0 || state.suite.payments.some((payment) => payment.studentId === existing.id)))
      throw new Error("這位學生已有堂數或收款紀錄，不能改為待確認學員。");
    const year = existing && existing.studentNumber ? existing.enrollmentYear : Number(data.enrollmentYear) || studentJoiningYears(recordDate)[0];
    const rows = studentEnrollmentDrafts(form);
    if (rows.length > 4) throw new Error("每位學生最多可新增四個課堂。");
    const enrollments = rows.map((row) => {
      const course = studentCoursesForAge(ageGroup).find((item) => sameCourseValue(item.name, row.courseName) && sameCourseValue(item.classSize, row.classSize));
      const snapshot = !course && existing?.enrollments?.find((item) => item.id === row.id && sameCourseValue(item.ageGroup, ageGroup) && sameCourseValue(item.courseName, row.courseName) && sameCourseValue(item.classSize, row.classSize));
      if (!course && !snapshot) throw new Error("請為每個課堂選擇課程名稱和人數，並確認課程設定中有對應組合。");
      const fee = Number(course ? course.fee : snapshot.originalFee);
      const discount = row.discount === "" ? 0 : Number(row.discount);
      if (!Number.isFinite(discount) || discount < 0 || discount > fee) throw new Error("折扣優惠不可超過課堂原價。");
      return { id: row.id || makeId(), courseId: course ? course.reference ? "" : course.id : snapshot.courseId || "", courseName: course ? course.name : snapshot.courseName, ageGroup,
        pricingAgeGroup: course ? course.ageGroup : snapshot.pricingAgeGroup || ageGroup,
        classSize: course ? course.classSize : snapshot.classSize, firstDate: validDate(row.firstDate) ? row.firstDate : "",
        duration: Number(course ? course.duration : snapshot.duration) || 60, originalFee: fee, discount,
        netFee: Math.round((fee - discount) * 100) / 100 };
    });
    const first = enrollments[0];
    const assigned = paid && !(existing && existing.studentNumber) ? nextStudentNumber(year, ageGroup) : null;
    const emailLocal = String(data.emailLocal || "").trim();
    if (emailLocal && !/^[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}$/.test(emailLocal)) throw new Error("電郵名稱只可使用英文字母、數字及 . _ % + -，最多 64 字元。");
    const emailNumber = existing?.studentNumber || assigned?.value || "";
    const preserveLegacyEmail = existing?.email && !existing.email.toLocaleLowerCase().endsWith("@gpswimming.com");
    const ownEmail = emailLocal ? emailLocal + "@gpswimming.com" : preserveLegacyEmail ? existing.email : emailNumber ? emailNumber + "@gpswimming.com" : "";
    const familyAccountEmail = form.dataset?.familyAccountEmail || "";
    const parentFamilyId = form.dataset?.familyAnchorId || "";
    const email = familyAccountEmail || ownEmail;
    const dateValue = validDate(data.nextDate) ? data.nextDate : existing ? nextScheduledDate(existing) : "";
    const roomId = data.roomId || "";
    const otherPoolName = roomId === OTHER_POOL_OPTION ? String(data.otherPoolName || "").trim() : "";
    if (roomId === OTHER_POOL_OPTION && !otherPoolName) throw new Error("請註明其他泳池名稱。");
    const payload = { id: existing ? existing.id : makeId(), name, ageGroup, gender: data.gender, recordDate,
      enrollmentStatus: legacyIncomplete ? "legacy" : paid ? "paid" : "pending", studentNumber: existing?.studentNumber || assigned?.value || "", enrollmentYear: year,
      birthDate: isMinorAge(ageGroup) && existing && validDate(existing.birthDate) &&
        String(Number(existing.birthDate.slice(5, 7))) === String(data.birthMonth || "") && existing.birthDate.slice(0, 4) === String(data.birthYear || "") ? existing.birthDate : "",
      birthMonth: isMinorAge(ageGroup) ? String(data.birthMonth || "") : "", birthYear: isMinorAge(ageGroup) ? String(data.birthYear || "") : "",
      guardianName: isMinorAge(ageGroup) ? String(data.guardianName || "").trim() : existing?.guardianName || "", whatsapp, email,
      parentAccountEmail: familyAccountEmail || (existing?.parentAccountEmail && window.SwimPhone.normalizeExisting(existing.whatsapp) === window.SwimPhone.normalizeExisting(whatsapp) ? existing.parentAccountEmail : ""),
      parentFamilyId: parentFamilyId || (existing?.parentFamilyId && window.SwimPhone.normalizeExisting(existing.whatsapp) === window.SwimPhone.normalizeExisting(whatsapp) ? existing.parentFamilyId : ""),
      originalStudentEmail: familyAccountEmail ? existing?.originalStudentEmail || ownEmail : existing?.originalStudentEmail || "",
      homeMtr: String(data.homeMtr || "").trim(),
      schoolMtr: isMinorAge(ageGroup) ? String(data.schoolMtr || "").trim() : "", workMtr: isMinorAge(ageGroup) ? "" : String(data.workMtr || "").trim(),
      photo: state.studentFormPhoto, enrollments, courseId: first ? first.courseId : existing?.courseId || "",
      tutorId: existing?.tutorId || "", weekday: existing?.weekday ?? 1, time: existing?.time || "18:00",
      nextTime: existing?.nextTime || existing?.time || "18:00", prepaid: existing?.prepaid ?? 0,
      remaining: existing?.remaining ?? 0, nextDate: existing?.bookingManaged ? existing.nextDate : paid || legacyIncomplete ? dateValue : "", roomId,
      roomName: roomId === OTHER_POOL_OPTION ? otherPoolName : locationNameForId(roomId, existing && existing.roomId === roomId ? existing.roomName : ""),
      initialRoomId: existing ? existing.initialRoomId || existing.roomId || roomId : roomId,
      initialRoomName: existing ? existing.initialRoomName || existing.roomName || otherPoolName : roomId === OTHER_POOL_OPTION ? otherPoolName : locationNameForId(roomId, ""),
      bookingManaged: existing?.bookingManaged || false, bookingFallbackDate: existing?.bookingFallbackDate || "",
      bookingFallbackTime: existing?.bookingFallbackTime || "",
      status: existing?.status || "active", history: existing?.history || [], createdAt: existing?.createdAt || new Date().toISOString() };
    const before = existing ? { ...existing } : null;
    const familyMatches = parentFamilyId ? state.students.filter((student) => student.id !== existing?.id &&
      window.SwimPhone.normalizeExisting(student.whatsapp) === window.SwimPhone.normalizeExisting(whatsapp)) : [];
    const familyBefore = familyMatches.map((student) => ({ student, email: student.email,
      parentAccountEmail: student.parentAccountEmail, parentFamilyId: student.parentFamilyId, originalStudentEmail: student.originalStudentEmail }));
    const oldCounter = assigned ? state.suite.studentNumberCounters[assigned.key] : undefined;
    if (assigned) state.suite.studentNumberCounters[assigned.key] = assigned.sequence;
    if (existing) Object.assign(existing, payload);
    else state.students.push(payload);
    if (parentFamilyId) linkFamilyStudents([...familyMatches, existing || payload]);
    try { commit(existing ? "學生資料已更新" : "學生已新增"); }
    catch (error) {
      if (existing) Object.assign(existing, before);
      else state.students = state.students.filter((item) => item.id !== payload.id);
      for (const item of familyBefore) Object.assign(item.student, { email: item.email,
        parentAccountEmail: item.parentAccountEmail, parentFamilyId: item.parentFamilyId, originalStudentEmail: item.originalStudentEmail });
      if (assigned) {
        if (oldCounter == null) delete state.suite.studentNumberCounters[assigned.key];
        else state.suite.studentNumberCounters[assigned.key] = oldCounter;
      }
      throw new Error("未能儲存學生資料；請檢查瀏覽器儲存空間。" + (error.message || ""));
    }
    if (!existing && !state.bookingStudentReturn) {
      if (state.currentModule !== "people") openModule("people");
      elements.studentBookingPromptDialog.showModal();
      document.body.classList.add("modal-open");
    }
    return payload;
  }

  function openCourseForm(course) {
    openForm({
      kicker: "課程設定",
      title: course ? "編輯課程" : "新增課程",
      fields: [
        { name: "id", type: "hidden", value: course ? course.id : "" },
        { name: "name", label: "課程名稱", type: "text", value: course ? course.name : "", required: true, wide: true },
        { name: "ageGroup", label: "年齡組別", type: "text", value: course ? course.ageGroup || "" : "", required: true, help: "例如 6-11：6 歲至未滿 12 歲。" },
        { name: "classSize", label: "課程人數", type: "text", value: course ? course.classSize || "" : "", required: true, help: "例如 1:1、1:2 或小組。" },
        { name: "duration", label: "課堂時間（分鐘）", type: "number", value: course ? course.duration : 60, min: 15, max: 240, required: true },
        { name: "fee", label: "原價（HK$，每位學生）", type: "number", value: course ? course.fee : 350, min: 0, max: 99999, step: "0.01", required: true }
      ],
      onSubmit: (data) => {
        const payload = { name: String(data.name).trim(), ageGroup: String(data.ageGroup).trim(), classSize: String(data.classSize).trim(), duration: Number(data.duration), fee: Number(data.fee) };
        if (!/^\d+(?:\.\d+)?\s*[-–—]\s*\d+(?:\.\d+)?$/.test(payload.ageGroup)) throw new Error("年齡組別請用「6-11」格式。");
        if (!Number.isInteger(payload.duration) || payload.duration < 15 || payload.duration > 240 || !Number.isFinite(payload.fee) || payload.fee < 0 || payload.fee > 99999) throw new Error("請檢查課堂時間及原價。");
        const existing = data.id ? findById(state.suite.courses, data.id) : null;
        const recordKey = window.SwimCourseImport.key(payload);
        if (state.suite.courses.some((item) => item.id !== data.id && item.ageGroup && item.classSize && window.SwimCourseImport.key(item) === recordKey)) throw new Error("這個課程名稱、年齡組別及課程人數組合已存在。");
        if (existing) {
          const oldKey = window.SwimCourseImport.key(existing);
          if (oldKey !== recordKey && window.SwimCourseImport.referenceRows.some((item) => window.SwimCourseImport.key(item) === oldKey) && !state.suite.hiddenReferenceCourses.includes(oldKey)) state.suite.hiddenReferenceCourses.push(oldKey);
          Object.assign(existing, payload);
        } else state.suite.courses.push({ id: makeId(), ...payload, active: true });
        state.courseSelection = { name: payload.name, ageGroup: payload.ageGroup, classSize: payload.classSize };
        commit(existing ? "整組課程已更新" : "整組課程已新增");
      }
    });
  }

  function courseLabel(course) {
    return course.name + "｜" + (course.ageGroup && course.classSize ? course.ageGroup + "｜" + course.classSize : course.level || "待補資料");
  }

  function openCourseImport() {
    state.pendingCourseImport = null;
    elements.courseImportFile.value = "";
    elements.courseImportConfirm.disabled = true;
    document.querySelector("#course-import-preview").innerHTML = "";
    document.querySelector("#course-import-error").textContent = "";
    elements.courseImportDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function previewCourseImport(records) {
    const preview = document.querySelector("#course-import-preview");
    const errorNode = document.querySelector("#course-import-error");
    errorNode.textContent = "";
    try {
      const plan = window.SwimCourseImport.plan(records, state.suite.courses);
      state.pendingCourseImport = plan;
      elements.courseImportConfirm.disabled = !plan.add && !plan.update;
      preview.innerHTML = '<p class="preview-good">共 ' + records.length + ' 組：新增 ' + plan.add + '、更新 ' + plan.update + '、未變更 ' + plan.same + '。</p>' +
        '<p>只更新相同組合的課堂時間與每位學生原價；不刪除未列出的課程，不改變現有課程編號或學生連結。</p>' +
        '<ul>' + plan.changes.slice(0, 6).map((item) => '<li>' + escapeHtml(item.record.name + ' · ' + item.record.ageGroup + ' · ' + item.record.classSize + ' · ' + item.record.duration + ' 分鐘 · ' + formatMoney(item.record.fee, 2)) + '</li>').join('') + '</ul>';
    } catch (error) {
      state.pendingCourseImport = null;
      elements.courseImportConfirm.disabled = true;
      preview.innerHTML = "";
      errorNode.textContent = error.message || "無法預覽課程表。";
    }
  }

  async function previewCourseFile(file) {
    const errorNode = document.querySelector("#course-import-error");
    try { previewCourseImport(await window.SwimCourseImport.parse(file)); }
    catch (error) {
      state.pendingCourseImport = null;
      elements.courseImportConfirm.disabled = true;
      document.querySelector("#course-import-preview").innerHTML = "";
      errorNode.textContent = error.message || "無法讀取課程表。";
    }
  }

  function applyCourseImport() {
    const plan = state.pendingCourseImport;
    if (!plan || (!plan.add && !plan.update)) return;
    const previous = state.suite.courses;
    const previousHidden = state.suite.hiddenReferenceCourses;
    const next = previous.map((item) => ({ ...item }));
    for (const change of plan.changes) {
      if (change.type === "add") next.push({ id: makeId(), ...change.record, active: true });
      if (change.type === "update") Object.assign(next.find((item) => item.id === change.id), change.record);
    }
    state.suite.courses = next;
    const imported = new Set(plan.changes.map((item) => window.SwimCourseImport.key(item.record)));
    state.suite.hiddenReferenceCourses = previousHidden.filter((item) => !imported.has(item));
    try { saveAll(); }
    catch {
      state.suite.courses = previous;
      state.suite.hiddenReferenceCourses = previousHidden;
      document.querySelector("#course-import-error").textContent = "瀏覽器儲存空間不足；未有匯入或更新課程。請先備份現有資料。";
      return;
    }
    state.pendingCourseImport = null;
    elements.courseImportDialog.close();
    document.body.classList.remove("modal-open");
    renderModule();
    showToast("課程已新增 " + plan.add + " 組、更新 " + plan.update + " 組");
  }

  async function downloadCourseTemplate() {
    const blob = new Blob([window.SwimCourseImport.toCsv()], { type: "text/csv;charset=utf-8" });
    const filename = "泳堂管家-課程匯入範本.csv";
    const isMobile = window.matchMedia?.("(max-width: 767px)").matches;
    templateDownloadPending = isMobile;
    templateWasHidden = false;
    elements.courseImportDialog.close();
    document.body.classList.remove("modal-open");
    let file = null;
    if (isMobile && !courseTemplateShareFailed && typeof File === "function" && navigator.share && navigator.canShare) {
      try {
        file = new File([blob], filename, { type: "text/csv" });
        if (!navigator.canShare({ files: [file] })) file = null;
      } catch { file = null; }
    }
    if (file) {
      try { await navigator.share({ files: [file] }); }
      catch (error) {
        if (error.name === "AbortError") {
          if (document.visibilityState === "visible") templateDownloadPending = false;
          return;
        }
        courseTemplateShareFailed = true;
        showToast("分享選單無法開啟，已改用獨立頁面下載範本。");
        file = null;
      }
      if (file) {
        if (document.visibilityState === "visible") templateDownloadPending = false;
        return;
      }
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    if (isMobile) {
      link.target = "_blank";
      link.rel = "noopener";
    }
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    if (isMobile) setTimeout(() => { if (!templateWasHidden) templateDownloadPending = false; }, 3000);
  }

  function saveReferenceCourse(id) {
    const index = Number(String(id).replace("reference-", ""));
    const record = window.SwimCourseImport.referenceRows[index];
    if (!String(id).startsWith("reference-") || !record) return;
    if (state.suite.courses.some((item) => item.ageGroup && item.classSize && window.SwimCourseImport.key(item) === window.SwimCourseImport.key(record))) return showToast("這組課程已在本機清單內");
    if (!window.confirm("將「" + courseLabel(record) + "」加入本機課程？現有課程不會被覆蓋。")) return;
    state.suite.courses.push({ id: makeId(), ...record, active: true });
    commit("整組課程已加入");
  }

  function deleteCourse(id) {
    const course = findById(state.suite.courses, id);
    if (!course) return;
    const linked = state.students.some((student) => student.courseId === id || (student.history || []).some((record) => record.courseId === id)) ||
      state.suite.accounts.some((account) => (account.courseIds || []).includes(id)) || state.suite.products.some((product) => product.courseId === id);
    if (linked) return showToast("這組課程仍連結學生、導師、產品或課堂紀錄；請先解除連結。");
    if (!window.confirm("確定刪除「" + courseLabel(course) + "」的完整五項設定？此操作不能復原，其他組合不會受影響。")) return;
    const key = window.SwimCourseImport.key(course);
    if (window.SwimCourseImport.referenceRows.some((item) => window.SwimCourseImport.key(item) === key) && !state.suite.hiddenReferenceCourses.includes(key)) state.suite.hiddenReferenceCourses.push(key);
    state.suite.courses = state.suite.courses.filter((item) => item.id !== id);
    state.courseSelection = { name: "", ageGroup: "", classSize: "" };
    commit("整組課程已刪除");
  }

  function openRoomForm(room) {
    openForm({
      kicker: "泳班地點",
      title: room ? "編輯泳班地點" : "新增泳班地點",
      fields: [
        { name: "id", type: "hidden", value: room ? room.id : "" },
        { name: "name", label: "名稱", type: "text", value: room ? room.name : "", required: true, wide: true },
        { name: "location", label: "地點", type: "text", value: room ? room.location : "", required: true },
        { name: "capacity", label: "容量", type: "number", value: room ? room.capacity : 6, min: 1, max: 999, required: true },
        { name: "active", label: "狀態", type: "select", value: room ? String(room.active) : "true", options: [{ value: "true", label: "可預約" }, { value: "false", label: "停用" }] }
      ],
      onSubmit: (data) => upsertCollection("rooms", data, {
        name: String(data.name).trim(), location: String(data.location).trim(), capacity: Number(data.capacity), active: data.active === "true"
      }, "泳班地點")
    });
  }

  function openPoolForm(record, initialPoolName = "") {
    state.locationMenuOpen = false;
    if (elements.locationManageDialog.open) elements.locationManageDialog.close();
    if (state.currentModule === "rooms") renderModule();
    openForm({
      kicker: "泳班地點",
      title: record ? "編輯泳池地點" : "新增泳池",
      fields: [
        { name: "id", type: "hidden", value: record ? record.id : "" },
        { name: "publicPool", label: "公眾泳池", type: "text", value: record && record.poolType === "private" ? "" : record ? record.pool : "", floating: true },
        { name: "privatePool", label: "私人泳池/其他", type: "text", value: record && record.poolType === "private" ? record.pool : initialPoolName, floating: true },
        { name: "place", label: "泳池地點", type: "text", value: record ? record.place : "", required: true, floating: true },
        { name: "meetingPoint", label: "集合位置", type: "textarea", value: record ? record.meetingPoint : "", required: true, floating: true },
        { name: "cleaningDay", label: "泳池清潔日", type: "text", value: record ? record.cleaningDay : "", required: true, floating: true },
        { name: "maintenanceTime", label: "年度維修時間", type: "text", value: record ? record.maintenanceTime : "", required: true, floating: true }
      ],
      onSubmit: (data) => {
        const publicPool = String(data.publicPool || "").trim(), privatePool = String(data.privatePool || "").trim();
        if (Boolean(publicPool) === Boolean(privatePool)) throw new Error("請只填寫公眾泳池或私人泳池/其他其中一項。");
        const payload = Object.fromEntries(["place", "meetingPoint", "cleaningDay", "maintenanceTime"].map((field) => [field, String(data[field] || "").trim()]));
        payload.pool = publicPool || privatePool;
        payload.poolType = privatePool ? "private" : "public";
        if ([payload.place, payload.meetingPoint, payload.cleaningDay, payload.maintenanceTime].some((value) => !value)) throw new Error("請填妥泳池地點、集合位置、清潔日及維修時間。");
        if (payload.pool.length > 80 || payload.place.length > 80 || payload.meetingPoint.length > 500 || payload.cleaningDay.length > 100 || payload.maintenanceTime.length > 100) throw new Error("資料過長，請縮短文字。");
        const existing = data.id ? findById(state.suite.poolLocations, data.id) : null;
        if (state.suite.poolLocations.some((item) => item.id !== (existing && existing.id) && window.SwimLocationImport.key(item) === window.SwimLocationImport.key(payload))) throw new Error("這個課堂泳池與泳池地點的組合已存在。");
        const previous = state.suite.poolLocations;
        state.suite.poolLocations = previous.map((item) => item.id === (existing && existing.id) ? { ...item, ...payload } : item);
        if (!existing) state.suite.poolLocations.push({ id: makeId(), ...payload });
        try { saveAll(); }
        catch {
          state.suite.poolLocations = previous;
          throw new Error("瀏覽器儲存空間不足；泳班地點未有儲存。請先備份資料。");
        }
        state.locationSelection = { pool: payload.pool, poolType: payload.poolType, place: payload.place };
        closeForm();
        if (state.bookingLocationReturn) returnToBookingFromPoolForm(payload.pool, payload.poolType);
        else renderModule();
        showToast(existing ? "這組泳班地點已更新" : "這組泳班地點已新增");
      }
    });
    elements.formDialog.classList.add("pool-location-form");
    syncPoolFormFields();
  }

  function syncPoolFormFields() {
    const publicInput = elements.dynamicForm.elements?.publicPool;
    const privateInput = elements.dynamicForm.elements?.privatePool;
    if (!publicInput || !privateInput) return;
    publicInput.disabled = Boolean(privateInput.value.trim());
    privateInput.disabled = Boolean(publicInput.value.trim());
  }

  function locationManageHtml() {
    const records = state.locationManagePool ? state.suite.poolLocations.filter((item) => item.pool === state.locationManagePool && (item.poolType || "public") === state.locationManagePoolType) : state.suite.poolLocations;
    return records.length ? records.map((item) => '<article class="location-manage-item"><div><strong>' + escapeHtml(item.pool) + '</strong><span>' + escapeHtml(item.place) + '</span></div><div class="row-actions"><button class="mini-button" type="button" data-action="edit-pool-location" data-id="' + escapeHtml(item.id) + '">✎ 編輯</button><button class="mini-button danger" type="button" data-action="delete-pool-location" data-id="' + escapeHtml(item.id) + '">' + trashIconHtml() + '<span>刪除</span></button></div></article>').join('') : '<p class="location-empty">沒有可管理的泳班地點組合。</p>';
  }

  function openLocationManage(pool = "", poolType = "public") {
    state.locationMenuOpen = false;
    if (state.currentModule === "rooms") renderModule();
    state.locationManagePool = pool;
    state.locationManagePoolType = poolType;
    document.querySelector("#location-manage-list").innerHTML = locationManageHtml();
    elements.locationManageDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function deletePoolLocation(record) {
    if (!record || !window.confirm("確定刪除「" + record.pool + "／" + record.place + "」這一組泳班地點資料？其他組合不會刪除；現有學生及課堂所記錄的泳池名稱會保留。")) return;
    const previous = state.suite.poolLocations;
    state.suite.poolLocations = previous.filter((item) => item.id !== record.id);
    try { saveAll(); }
    catch {
      state.suite.poolLocations = previous;
      return showToast("瀏覽器儲存空間不足；未有刪除資料");
    }
    if (state.locationSelection.pool === record.pool && (state.locationSelection.poolType || "public") === (record.poolType || "public") && state.locationSelection.place === record.place) {
      state.locationSelection.place = "";
      if (!state.suite.poolLocations.some((item) => item.pool === record.pool && (item.poolType || "public") === (record.poolType || "public"))) state.locationSelection.pool = "";
    }
    if (elements.locationManageDialog.open) document.querySelector("#location-manage-list").innerHTML = locationManageHtml();
    renderModule();
    showToast("只刪除了選定的泳班地點組合");
  }

  function openLocationImport() {
    state.locationMenuOpen = false;
    if (state.currentModule === "rooms") renderModule();
    state.pendingLocationImport = null;
    elements.locationImportFile.value = "";
    elements.locationImportConfirm.disabled = true;
    document.querySelector("#location-import-preview").innerHTML = "";
    document.querySelector("#location-import-error").textContent = "";
    elements.locationImportDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function previewLocationImport(records) {
    const preview = document.querySelector("#location-import-preview");
    const errorNode = document.querySelector("#location-import-error");
    errorNode.textContent = "";
    try {
      const plan = window.SwimLocationImport.plan(records, state.suite.poolLocations);
      state.pendingLocationImport = plan;
      elements.locationImportConfirm.disabled = !plan.add && !plan.update;
      preview.innerHTML = '<p class="preview-good">共 ' + records.length + ' 組：新增 ' + plan.add + '、更新 ' + plan.update + '、未變更 ' + plan.same + '。</p><p>只更新相同「公眾泳池／私人泳池/其他＋泳池地點」的集合位置、清潔日與年度維修時間；未列出的組合及舊學生資料都不會刪除。</p><ul>' + plan.changes.slice(0, 6).map((item) => '<li>' + escapeHtml(item.record.pool + ' · ' + item.record.place + ' · ' + (item.type === 'add' ? '新增' : item.type === 'update' ? '更新' : '未變更')) + '</li>').join('') + '</ul>';
    } catch (error) {
      state.pendingLocationImport = null;
      elements.locationImportConfirm.disabled = true;
      preview.innerHTML = "";
      errorNode.textContent = error.message || "無法預覽泳班地點表。";
    }
  }

  async function previewLocationFile(file) {
    try { previewLocationImport(await window.SwimLocationImport.parse(file)); }
    catch (error) {
      state.pendingLocationImport = null;
      elements.locationImportConfirm.disabled = true;
      document.querySelector("#location-import-preview").innerHTML = "";
      document.querySelector("#location-import-error").textContent = error.message || "無法讀取泳班地點表。";
    }
  }

  function applyLocationImport() {
    const plan = state.pendingLocationImport;
    if (!plan || (!plan.add && !plan.update)) return;
    const previous = state.suite.poolLocations;
    const next = previous.map((item) => ({ ...item }));
    for (const change of plan.changes) {
      if (change.type === "add") next.push({ id: makeId(), ...change.record });
      if (change.type === "update") Object.assign(next.find((item) => item.id === change.id), change.record);
    }
    state.suite.poolLocations = next;
    try { saveAll(); }
    catch {
      state.suite.poolLocations = previous;
      document.querySelector("#location-import-error").textContent = "瀏覽器儲存空間不足；未有匯入或更新資料。請先備份。";
      return;
    }
    state.pendingLocationImport = null;
    elements.locationImportDialog.close();
    document.body.classList.remove("modal-open");
    renderModule();
    showToast("泳班地點已新增 " + plan.add + " 組、更新 " + plan.update + " 組");
  }

  function downloadLocationTemplate() {
    const blob = new Blob([window.SwimLocationImport.toCsv()], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "泳堂管家-泳班地點匯入範本.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function timeMinutes(value) {
    if (value === "24:00") return 1440;
    return validTime(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN;
  }

  function minutesText(minutes) {
    return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
  }

  function lessonOfficeBounds(date) {
    const settings = state.suite.bookingOptions.officeHours;
    const parsed = parseDate(date);
    const daily = settings && parsed && (settings[parsed.getDay()] || settings.default);
    const opening = daily && timeMinutes(daily.open || daily.start);
    const closing = daily && timeMinutes(daily.close || daily.end);
    return Number.isFinite(opening) && Number.isFinite(closing) && closing > opening ? [opening, closing] : [0, 1440];
  }

  function slotError(date, start, end) {
    if (!validDate(date) || formatYmd(parseDate(date)) !== date) return "請選擇有效日期。";
    const first = timeMinutes(start), last = timeMinutes(end);
    if (!Number.isFinite(first) || !Number.isFinite(last) || first >= last) return "結束時間必須遲於開始時間，請使用 HH:MM。";
    const [open, close] = lessonOfficeBounds(date);
    if (first < open || last > close) return "課堂時間必須位於當日辦公時間內。";
    return "";
  }

  function nextQuickSlot() {
    const now = new Date();
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let candidate = (now.getHours() + 1) * 60;
    for (let offset = 0; offset < 8; offset += 1) {
      if (candidate >= 1440) { date.setDate(date.getDate() + 1); candidate = 0; }
      const ymd = formatYmd(date);
      const [open, close] = lessonOfficeBounds(ymd);
      const start = Math.max(candidate, Math.ceil(open / 60) * 60);
      if (start + 60 <= close) return { date: ymd, start: minutesText(start), end: minutesText(start + 60) };
      date.setDate(date.getDate() + 1);
      candidate = 0;
    }
    return { date: formatYmd(date), start: "09:00", end: "10:00" };
  }

  function openQuickLesson(slot = null, studentId = "") {
    state.quickLesson = slot || nextQuickSlot();
    state.quickLessonStudentId = studentId;
    const date = document.querySelector("#quick-lesson-date");
    date.value = formatStudentRecordDate(state.quickLesson.date);
    document.querySelector("#quick-lesson-date-picker").value = state.quickLesson.date;
    document.querySelector("#quick-lesson-start").value = state.quickLesson.start;
    document.querySelector("#quick-lesson-end").value = state.quickLesson.end;
    document.querySelector("#quick-lesson-date-error").textContent = "";
    document.querySelector("#quick-lesson-error").textContent = "";
    elements.quickLessonDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function confirmScheduleAddDate(date) {
    if (!validDate(date) || !state.loggedIn || state.currentModule !== "schedule") return;
    state.scheduleDate = date;
    const slot = nextQuickSlot();
    renderModule();
    openQuickLesson({ ...slot, date });
  }

  function updateQuickEndFromStart(value) {
    const start = timeMinutes(String(value || "").trim());
    if (!Number.isFinite(start)) return;
    const errorNode = document.querySelector("#quick-lesson-error");
    if (start + 60 > 1440) {
      errorNode.textContent = "開始時間太接近午夜，無法在當日自動安排完整一小時；請調整時間。";
      return;
    }
    document.querySelector("#quick-lesson-end").value = minutesText(start + 60);
    errorNode.textContent = "";
  }

  function submitQuickLesson() {
    normalizeTimeInput(document.querySelector("#quick-lesson-start"));
    normalizeTimeInput(document.querySelector("#quick-lesson-end"));
    const dateInput = document.querySelector("#quick-lesson-date");
    const date = studentRecordDateYmd(dateInput.value);
    const dateError = document.querySelector("#quick-lesson-date-error");
    dateError.textContent = date ? "" : "日期格式錯誤，請使用 DD-MMM-YYYY，例如 03-Dec-2026。";
    const start = document.querySelector("#quick-lesson-start").value.trim();
    const end = document.querySelector("#quick-lesson-end").value.trim();
    const error = date ? slotError(date, start, end) : "";
    document.querySelector("#quick-lesson-error").textContent = error;
    if (!date || error) return;
    elements.quickLessonDialog.close();
    openBookingForm({ date, start, end, studentId: state.quickLessonStudentId });
  }

  function timePickerValues(unit) {
    const picker = state.timePicker;
    const { open, close, isEnd } = picker;
    const max = unit === "hour" ? isEnd ? 24 : 23 : 59;
    return Array.from({ length: max + 1 }, (_, value) => value).filter((value) => {
      const hour = unit === "hour" ? value : picker.hour;
      const minute = unit === "minute" ? value : picker.minute;
      const minutes = hour * 60 + minute;
      if (unit === "hour") return hour * 60 <= close && (hour + 1) * 60 > open && (isEnd || hour * 60 < close) && (hour !== 24 || isEnd);
      return minutes >= open && minutes <= close && (isEnd || minutes < close) && (hour !== 24 || minute === 0);
    });
  }

  const timeWheelChoices = { hour: [], minute: [] };
  const timeWheelRowHeight = 42;

  function renderTimePickerColumn(unit) {
    const container = document.querySelector(unit === "hour" ? "#lesson-time-hours" : "#lesson-time-minutes");
    const choices = timePickerValues(unit);
    timeWheelChoices[unit] = choices;
    container.innerHTML = choices.map((value) => '<button type="button" data-action="select-lesson-time" data-unit="' + unit + '" data-value="' + value + '" class="' + (value === state.timePicker[unit] ? 'is-selected' : '') + '" aria-pressed="' + (value === state.timePicker[unit]) + '">' + String(value).padStart(2, "0") + '</button>').join("");
    container.scrollTop = Math.max(0, choices.indexOf(state.timePicker[unit])) * timeWheelRowHeight;
  }

  function renderTimePicker() {
    renderTimePickerColumn("hour");
    renderTimePickerColumn("minute");
  }

  function syncTimePickerScroll(unit) {
    if (!state.timePicker || !elements.timePickerDialog.open) return;
    const container = document.querySelector(unit === "hour" ? "#lesson-time-hours" : "#lesson-time-minutes");
    const choices = timeWheelChoices[unit];
    const index = Math.max(0, Math.min(choices.length - 1, Math.round(container.scrollTop / timeWheelRowHeight)));
    if (choices[index] == null) return;
    state.timePicker[unit] = choices[index];
    normalizeTimePicker();
    // Keep the scrolling column intact so a finger flick retains native momentum.
    container.querySelectorAll("button").forEach((button) => {
      const selected = Number(button.dataset.value) === state.timePicker[unit];
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    if (unit === "hour" && timePickerValues("minute").join(",") !== timeWheelChoices.minute.join(",")) renderTimePickerColumn("minute");
  }

  function openTimePicker(target) {
    const input = document.getElementById(target);
    if (!input) return;
    const row = input.closest(".booking-date-row");
    const isEnd = input.dataset.timeEnd === "true";
    const rawDate = row ? row.dataset.date : input.closest("#quick-lesson-dialog") ? studentRecordDateYmd(document.querySelector("#quick-lesson-date").value) || todayYmd() : todayYmd();
    const [officeOpen, officeClose] = lessonOfficeBounds(rawDate);
    const open = input.min ? timeMinutes(input.min) : officeOpen;
    const close = input.max ? timeMinutes(input.max) : officeClose;
    const value = normalizeEnteredTime(input.value, isEnd) || (isEnd ? "21:00" : "20:00");
    const bounded = Math.max(open, Math.min(timeMinutes(value), close - (isEnd ? 0 : 1)));
    state.timePicker = { target, date: rawDate, open, close, isEnd, hour: Math.floor(bounded / 60), minute: bounded % 60 };
    if (!isEnd && state.timePicker.hour === 24) { state.timePicker.hour = 23; state.timePicker.minute = 59; }
    document.querySelector("#lesson-time-title").textContent = isEnd ? "結束" : target === "form-time-time" ? "時間" : "開始";
    document.querySelector("#lesson-time-error").textContent = "";
    elements.timePickerDialog.showModal();
    renderTimePicker();
  }

  function normalizeTimePicker() {
    const picker = state.timePicker;
    const bounded = Math.max(picker.open, Math.min(picker.hour * 60 + picker.minute, picker.close - (picker.isEnd ? 0 : 1)));
    picker.hour = Math.floor(bounded / 60);
    picker.minute = bounded % 60;
  }

  function confirmTimePicker() {
    syncTimePickerScroll("hour");
    syncTimePickerScroll("minute");
    const picker = state.timePicker;
    const value = minutesText(picker.hour * 60 + picker.minute);
    const input = document.getElementById(picker.target);
    if (!input) return elements.timePickerDialog.close();
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    elements.timePickerDialog.close();
  }

  function bookingStudentsForCourse(courseName) {
    return state.students.filter((student) => student.status !== "inactive" && student.enrollmentStatus !== "pending" &&
      ((student.enrollments || []).some((item) => sameCourseValue(item.courseName, courseName)) ||
        (!(student.enrollments || []).length && sameCourseValue(courseForStudent(student)?.name, courseName))));
  }

  function bookingEligibleStudents(courseName, groupIndex) {
    const enrolled = bookingStudentsForCourse(courseName);
    const existing = groupIndex === 0 && state.bookingDraft?.editingId
      ? state.suite.lessonBookings.find((item) => item.id === state.bookingDraft.editingId) : null;
    if (!existing) return enrolled;
    return enrolled.concat(existing.studentIds.map((id) => findById(state.students, id))
      .filter((student) => student && !enrolled.some((item) => item.id === student.id)));
  }

  function applyBookingSearch() {
    const draft = state.bookingDraft;
    const query = draft.search.trim().toLocaleLowerCase();
    if (!query || draft.editingId || !draft.groups.length) return;
    const group = draft.groups[0];
    const matchingStudents = state.students.filter((student) => student.status !== "inactive" &&
      student.enrollmentStatus !== "pending" && student.name.toLocaleLowerCase().includes(query));
    if (matchingStudents.length === 1) {
      const student = matchingStudents[0];
      const courseName = student.enrollments?.[0]?.courseName || courseForStudent(student)?.name || "";
      const course = displayCourses().find((item) => sameCourseValue(item.name, courseName));
      const matchingTutors = state.suite.accounts.filter((item) => item.role === "tutor" &&
        tutorCourseNames(item).some((name) => sameCourseValue(name, courseName)));
      const preferred = matchingTutors.find((item) => item.id === student.tutorId) || matchingTutors[0];
      if (preferred && course) {
        group.tutorIds = new Set([preferred.id]);
        group.courseId = course.id; group.courseName = course.name;
        group.ageGroup = course.ageGroup || ""; group.classSize = course.classSize || "";
        const poolId = studentPreferredPoolId(student);
        if (poolId) group.filterPoolIds.add(poolId);
      }
      return;
    }
    const matchingCourses = displayCourses().filter((item) => item.active !== false && item.name.toLocaleLowerCase().includes(query));
    if (matchingCourses.length && matchingCourses.every((item) => sameCourseValue(item.name, matchingCourses[0].name))) {
      const course = matchingCourses[0];
      const tutorsForCourse = state.suite.accounts.filter((item) => item.role === "tutor" &&
        tutorCourseNames(item).some((name) => sameCourseValue(name, course.name)));
      if (!group.tutorIds.size && tutorsForCourse.length === 1) group.tutorIds.add(tutorsForCourse[0].id);
      if (group.tutorIds.size && [...group.tutorIds].every((id) => tutorsForCourse.some((item) => item.id === id))) {
        group.courseId = course.id; group.courseName = course.name;
        group.ageGroup = course.ageGroup || ""; group.classSize = course.classSize || "";
      }
      return;
    }
    const matchingTutors = state.suite.accounts.filter((item) => item.role === "tutor" && item.name.toLocaleLowerCase().includes(query));
    if (matchingTutors.length === 1) {
      const tutor = matchingTutors[0];
      if (group.tutorIds.size < 2) group.tutorIds.add(tutor.id);
      if (group.courseName && !tutorCourseNames(tutor).some((name) => sameCourseValue(name, group.courseName))) {
        group.courseId = ""; group.courseName = ""; group.studentIds.clear();
      }
    }
  }

  function renderBookingChoices() {
    const draft = state.bookingDraft;
    const chips = (rows, selected, action, index) => rows.map((item) => '<button class="booking-chip' + (selected.has(item.value) ? ' is-selected' : '') + '" type="button" data-action="' + action + '" data-group="' + index + '" data-value="' + escapeHtml(item.value) + '" aria-pressed="' + selected.has(item.value) + '">' + escapeHtml(item.label) + '</button>').join('') || '<p class="booking-empty">未有符合的項目。</p>';
    const pools = locationSelectOptions();
    document.querySelector("#booking-add-group").disabled = draft.groups.length >= 5;
    document.querySelector("#booking-groups").innerHTML = draft.groups.map((group, index) => {
      const usedTutors = new Set(draft.groups.filter((_, other) => other !== index).flatMap((item) => [...item.tutorIds]));
      const tutors = state.suite.accounts.filter((item) => item.role === "tutor" && !usedTutors.has(item.id) &&
        (!group.courseName || tutorCourseNames(item).some((name) => sameCourseValue(name, group.courseName)) || group.tutorIds.has(item.id)))
        .map((item) => ({ value: item.id, label: item.name }));
      const courses = displayCourses().filter((item) => item.active !== false && group.tutorIds.size &&
        [...group.tutorIds].every((id) => tutorCourseNames(findById(state.suite.accounts, id) || {}).some((name) => sameCourseValue(name, item.name))));
      const chosen = courses.find((item) => item.id === group.courseId);
      const preserved = !chosen && group.courseName ? { id: group.courseId || "legacy-course", name: group.courseName, ageGroup: group.ageGroup, classSize: group.classSize } : null;
      const courseRows = (preserved ? courses.concat(preserved) : courses)
        .reduce((rows, item) => {
          const existing = rows.findIndex((row) => sameCourseValue(row.label, item.name));
          const option = { value: item.id, label: item.name };
          if (existing === -1) rows.push(option);
          else if (group.courseId === item.id) rows[existing] = option;
          return rows;
        }, []);
      const eligibleStudents = group.courseName ? bookingEligibleStudents(group.courseName, index) : [];
      const selectedLegacy = [...group.studentIds].map((id) => findById(state.students, id)).filter((item) => item && !eligibleStudents.some((other) => other.id === item.id));
      const usedStudents = new Set(draft.groups.filter((_, other) => other !== index).flatMap((item) => [...item.studentIds]));
      const students = eligibleStudents.filter((item) => !group.studentIds.has(item.id) && !usedStudents.has(item.id) && group.filterPoolIds.has(studentPreferredPoolId(item)))
        .map((item) => ({ value: item.id, label: item.name }));
      const selectedStudents = eligibleStudents.concat(selectedLegacy).filter((item) => group.studentIds.has(item.id))
        .map((item) => '<button class="booking-selected-student" type="button" data-action="booking-remove-student" data-group="' + index + '" data-value="' + escapeHtml(item.id) + '" aria-label="移除課堂學生 ' + escapeHtml(item.name) + '">' + escapeHtml(item.name) + '<span aria-hidden="true">×</span></button>').join('');
      const otherLocation = group.roomId === OTHER_POOL_OPTION;
      const locationRows = pools.map((item) => ({ value: item.value, label: item.label }));
      if (draft.editingId && group.roomId && group.roomId !== OTHER_POOL_OPTION && !locationRows.some((item) => item.value === group.roomId)) {
        locationRows.push({ value: group.roomId, label: "既有預約：" + (group.roomName || "舊有地點") });
      }
      locationRows.push({ value: OTHER_POOL_OPTION, label: "其他" });
      return '<article class="booking-group-card"><div class="student-section-heading"><h4>課堂 ' + (index + 1) + '</h4>' + (draft.groups.length > 1 ? '<button class="mini-button danger" type="button" data-action="booking-remove-group" data-group="' + index + '">移除</button>' : '') + '</div>' +
        '<fieldset class="booking-pick"><legend>導師</legend><div class="booking-chips">' + chips(tutors, group.tutorIds, "booking-tutor", index) + '</div></fieldset>' +
        '<fieldset class="booking-pick"><legend>課程</legend><div class="booking-chips">' + (group.tutorIds.size ? chips(courseRows, new Set(group.courseId ? [group.courseId] : group.courseName ? ["legacy-course"] : []), "booking-course", index) : '<p class="booking-empty">請先選擇導師。</p>') + '</div></fieldset>' +
        '<fieldset class="booking-pick"><legend>學生地區</legend><div class="booking-chips">' + chips(pools, group.filterPoolIds, "booking-filter-pool", index) + '</div><div class="booking-subheading">可選學生</div><div class="booking-chips">' + (!group.courseName ? '<p class="booking-empty">請先選擇課程。</p>' : !group.filterPoolIds.size ? '<p class="booking-empty">請先選擇學生地區。</p>' : chips(students, new Set(), "booking-student", index)) + '</div></fieldset>' +
        '<fieldset class="booking-pick"><legend>課堂學生</legend><div class="booking-chips">' + (selectedStudents || '<p class="booking-empty">尚未選擇學生。</p>') + '</div></fieldset>' +
        '<fieldset class="booking-pick booking-location-pick"><legend>課堂地點</legend><div class="booking-chips">' + chips(locationRows, new Set(group.roomId ? [group.roomId] : []), "booking-location", index) + '</div>' +
        (otherLocation ? '<div class="booking-other-location"><label class="student-floating booking-floating' + (group.roomName ? ' is-filled' : '') + '"><input type="text" data-booking-other-name data-group="' + index + '" value="' + escapeHtml(group.roomName) + '" placeholder=" " maxlength="120"><span>其他泳池</span></label><button class="quick-add-class booking-add-location" type="button" data-action="booking-add-location" data-group="' + index + '">新增</button></div>' : '') + '</fieldset></article>';
    }).join('');
  }

  function renderBookingCalendar() {
    const draft = state.bookingDraft;
    const first = new Date(draft.month.getFullYear(), draft.month.getMonth(), 1);
    document.querySelector("#booking-month-label").textContent = first.getFullYear() + "年" + (first.getMonth() + 1) + "月";
    const track = document.querySelector("#booking-calendar-days");
    // A swipe moves the track with an inline pixel transform. Restore the CSS
    // centre-page position whenever the month is rebuilt (also for arrows).
    track.style.transition = "none";
    track.style.transform = "";
    track.dataset.swipeRevision = String(Number(track.dataset.swipeRevision || 0) + 1);
    track.innerHTML = [-1, 0, 1].map((offset) => '<div class="booking-calendar-page"' + (offset ? ' inert aria-hidden="true"' : '') + '><div class="booking-calendar-days">' + bookingCalendarPage(new Date(first.getFullYear(), first.getMonth() + offset, 1), draft) + '</div></div>').join("");
  }

  function bookingCalendarPage(first, draft) {
    const start = addDays(first, -first.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const date = addDays(start, index), ymd = formatYmd(date);
      const classes = [date.getMonth() !== first.getMonth() ? "is-outside" : "", ymd === todayYmd() ? "is-today" : "", draft.dates[ymd] ? "is-selected" : ""].filter(Boolean).join(" ");
      return '<button type="button" class="' + classes + '" data-action="booking-date" data-date="' + ymd + '" aria-label="' + escapeHtml(ymd) + '" aria-pressed="' + Boolean(draft.dates[ymd]) + '">' + date.getDate() + '</button>';
    }).join("");
  }

  function renderBookingDates() {
    const dates = Object.entries(state.bookingDraft.dates).sort(([a], [b]) => a.localeCompare(b));
    document.querySelector("#booking-selected-count").textContent = "已選日期 (" + dates.length + ")";
    document.querySelector("#booking-selected-dates").innerHTML = dates.map(([date, slot]) => {
      const label = (parseDate(date).getMonth() + 1) + "月" + parseDate(date).getDate() + "日";
      return '<div class="booking-date-row" data-date="' + date + '"><strong>' + label + '</strong><div class="booking-time-control"><input id="booking-start-' + date + '" type="text" inputmode="numeric" data-time-input value="' + escapeHtml(slot.start) + '" placeholder="開始" aria-label="' + label + '開始時間"><button type="button" data-action="pick-lesson-time" data-target="booking-start-' + date + '" aria-label="選擇' + label + '開始時間">◷</button></div><span>→</span><div class="booking-time-control"><input id="booking-end-' + date + '" type="text" inputmode="numeric" data-time-input data-time-end="true" value="' + escapeHtml(slot.end) + '" placeholder="結束" aria-label="' + label + '結束時間"><button type="button" data-action="pick-lesson-time" data-target="booking-end-' + date + '" aria-label="選擇' + label + '結束時間">◷</button></div><button class="booking-date-remove" type="button" data-action="booking-date" data-date="' + date + '" aria-label="移除' + label + '">×</button></div>';
    }).join('');
  }

  function updateBookingRepeatDates() {
    const draft = state.bookingDraft;
    draft.repeatGenerated.forEach((date) => delete draft.dates[date]);
    draft.repeatGenerated = [];
    Object.entries(draft.baseDates).forEach(([date, slot]) => { draft.dates[date] = { ...slot }; });
    if (!draft.repeat.enabled) return;
    const anchor = Object.keys(draft.baseDates).sort()[0];
    if (!anchor) return;
    const anchorDate = parseDate(anchor);
    Object.keys(draft.baseDates).forEach((date) => {
      const day = parseDate(date).getDay();
      if (draft.repeat.days.has(day)) draft.dates[date] = { ...(draft.repeat.slots[day] || draft.defaultSlot) };
    });
    for (const day of draft.repeat.days) {
      const first = addDays(anchorDate, (day - anchorDate.getDay() + 7) % 7);
      for (let index = 0; index < draft.repeat.count; index += 1) {
        const date = formatYmd(addDays(first, index * draft.repeat.interval * 7));
        if (draft.baseDates[date]) continue;
        draft.dates[date] = { ...(draft.repeat.slots[day] || draft.defaultSlot) };
        draft.repeatGenerated.push(date);
      }
    }
  }

  function renderBookingRepeat() {
    const draft = state.bookingDraft, repeat = draft.repeat;
    document.querySelector("#booking-repeat-enabled").checked = repeat.enabled;
    document.querySelector("#booking-repeat-options").hidden = !repeat.enabled;
    document.querySelector("#booking-repeat-interval").value = String(repeat.interval);
    document.querySelector("#booking-repeat-count").textContent = String(repeat.count);
    document.querySelector("#booking-repeat-weekdays").innerHTML = [0, 1, 2, 3, 4, 5, 6].map((day) => '<button type="button" data-action="booking-repeat-day" data-day="' + day + '" class="' + (repeat.days.has(day) ? 'is-selected' : '') + '" aria-pressed="' + repeat.days.has(day) + '">' + ["日", "一", "二", "三", "四", "五", "六"][day] + '</button>').join('');
    document.querySelector("#booking-repeat-times").innerHTML = [...repeat.days].sort((a, b) => (a + 6) % 7 - (b + 6) % 7).map((day) => {
      const slot = repeat.slots[day] || draft.defaultSlot;
      return '<div class="booking-repeat-time"><strong>星期' + ["日", "一", "二", "三", "四", "五", "六"][day] + '</strong><label>開始 <input type="time" data-repeat-time="start" data-day="' + day + '" value="' + escapeHtml(slot.start) + '"></label><label>結束 <input type="time" data-repeat-time="end" data-day="' + day + '" value="' + escapeHtml(slot.end) + '"></label></div>';
    }).join('');
    document.querySelector("#booking-repeat-summary").textContent = repeat.enabled ? '每 ' + repeat.interval + ' 週重複，共 ' + repeat.count + ' 次；目前已選 ' + Object.keys(draft.dates).length + ' 個日期。' : '';
  }

  function lessonRecord(booking, studentId) {
    const student = findById(state.students, studentId);
    const saved = booking.attendance?.[studentId];
    const history = student?.history?.find((entry) => entry.bookingId === booking.id && (entry.type === "completed" || entry.type === "rescheduled"));
    const tutorMark = state.tutorAttendance.find((item) => item.lesson_id === booking.id && item.student_id === studentId);
    const status = saved?.status || (history?.attendanceStatus === "absent" ? "absent" : history?.attendanceStatus === "present" || history?.type === "completed" ? "present" : history?.absenceDecision === "makeup" ? "leave" : tutorMark?.status === "present" ? "present" : tutorMark?.status === "absent" ? "absent" : "pending");
    return { status: status === "leave" ? "absent" : status,
      deduct: saved?.deduct ?? (history?.type === "completed" || tutorMark?.status === "present"),
      leave: saved?.leave ?? history?.parentLeave ?? (status === "leave" || history?.absenceDecision === "makeup"),
      note: saved?.note ?? history?.absenceReason ?? tutorMark?.absence_reason ?? "",
      lessonType: saved?.lessonType || history?.lessonType || booking.lessonType || "normal",
      makeupBookingId: saved?.makeupBookingId || "", charged: Boolean(saved?.charged || history?.type === "completed") };
  }

  function lessonTypeForStudent(booking, studentId) {
    return booking.attendance?.[studentId]?.lessonType || booking.lessonType || "normal";
  }

  function lessonBalance(student) {
    const scheduledIds = new Set(state.suite.lessonBookings.filter((booking) => booking.studentIds.includes(student.id)).map((booking) => booking.id));
    const completed = (student.history || []).filter((entry) => entry.type === "completed");
    completed.forEach((entry) => scheduledIds.add(entry.bookingId || entry.id));
    return { purchased: Number(student.prepaid) || 0, scheduled: scheduledIds.size, completed: completed.length, remaining: Number(student.remaining) || 0 };
  }

  function studentHistoryCounts(student) {
    const entries = student.history || [];
    const attended = entries.filter((entry) => entry.type === "completed" && entry.attendanceStatus !== "absent").length;
    const deductedAbsent = entries.filter((entry) => entry.type === "completed" && entry.attendanceStatus === "absent").length;
    const leave = entries.filter((entry) => entry.type === "rescheduled" && entry.attendanceStatus === "absent" && entry.parentLeave).length;
    const purchased = Number(student.prepaid) || 0;
    return { attended, deductedAbsent, leave, remaining: Math.max(0, purchased - attended - deductedAbsent) };
  }

  function historyBookingBounds(studentId) {
    const bookings = state.suite.lessonBookings.filter((booking) => booking.studentIds.includes(studentId) && validDate(booking.date))
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    return bookings.length ? { first: bookings[0], last: bookings[bookings.length - 1] } : null;
  }

  function historyAddLabel(booking, weeks) {
    const date = formatYmd(addDays(parseDate(booking.date), weeks * 7));
    return "新增 " + date + " (" + WEEKDAYS[parseDate(date).getDay()] + ") " + booking.start + "-" + booking.end + " 課堂";
  }

  function openStudentHistory(student) {
    if (!student) return;
    state.historyStudentId = student.id;
    const balance = lessonBalance(student);
    const counts = studentHistoryCounts(student);
    const bookings = state.suite.lessonBookings.filter((booking) => booking.studentIds.includes(student.id));
    const bookingIds = new Set(bookings.map((booking) => booking.id));
    const completedHistory = student.history.filter((entry) => (entry.type === "completed" || entry.type === "rescheduled") && !bookingIds.has(entry.bookingId));
    const rows = bookings.map((booking) => {
      const record = lessonRecord(booking, student.id);
      const slot = booking.studentSlots?.[student.id] || booking;
      return { date: booking.date, time: slot.start + " – " + slot.end, course: bookingCourseForStudent(booking, student.id).courseName,
        status: record.status === "absent" && !record.deduct && record.leave ? "leave" : record.status, bookingId: booking.id,
        discountLabel: record.status === "absent" && !record.deduct ? "" : lessonDiscountLabel(booking, student) };
    })
      .concat(completedHistory.map((entry) => ({ date: entry.lessonDate || "", time: entry.lessonTime || "", course: "", status: entry.type === "completed" ? entry.attendanceStatus === "absent" ? "absent" : "present" : entry.parentLeave ? "leave" : "absent", bookingId: "",
        discountLabel: entry.type === "completed" ? discountLabelForAmount(entry.lessonFee, entry.lessonDiscount?.amount) : "" })))
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    if (!state.historyAnchorId || !bookings.some((booking) => booking.id === state.historyAnchorId)) state.historyAnchorId = rows.find((row) => row.bookingId)?.bookingId || "";
    document.querySelector("#student-history-title").textContent = "歷史課堂資訊";
    document.querySelector("#student-history-content").innerHTML =
      '<div class="student-history-person"><span><strong>' + escapeHtml(student.name) + '</strong>' + (student.studentNumber ? ' (' + escapeHtml(student.studentNumber) + ')' : '') + '</span>' +
      (student.unpaidLessons ? '<span class="lesson-unpaid-tag">需繳費：' + student.unpaidLessons + ' 堂</span>' : '') + '</div>' +
      '<div class="student-history-stats"><div>已買課堂<strong>' + balance.purchased + ' 堂</strong></div><div>已編排課堂<strong>' + balance.scheduled + ' 堂</strong></div><div>已出席課堂<strong>' + counts.attended + ' 堂</strong></div><div>缺席課堂 (扣堂)<strong>' + counts.deductedAbsent + ' 堂</strong></div><div>已請假課堂<strong>' + counts.leave + ' 堂</strong></div><div>剩餘課堂<strong>' + counts.remaining + ' 堂</strong></div></div>' +
      '<div class="student-history-heading-row"><h3 class="student-history-heading">已編排課堂</h3><button type="button" class="student-history-add" data-action="history-add-lesson" aria-label="為此學員新增課堂">＋</button></div>' +
      (rows.length ? '<div class="student-history-rows">' + rows.map((row) => '<div class="student-history-row"' + (row.bookingId ? ' data-booking-id="' + escapeHtml(row.bookingId) + '" role="button" tabindex="0" aria-label="查看 ' + escapeHtml(row.date) + ' 課堂詳情"' : '') + '><div class="student-history-row-main"><div class="student-history-row-date"><strong>' + escapeHtml(row.date) + '</strong>' + (row.status === "pending" ? '<span class="student-history-badge is-pending">未點名</span>' : '') + (row.discountLabel ? '<span class="student-history-badge is-discount">' + escapeHtml(row.discountLabel) + '</span>' : '') + '</div><span>' + escapeHtml(row.time + (row.course ? " · " + row.course : "")) + '</span></div>' +
        (row.bookingId ? '<div class="student-history-row-actions">' + (row.status === "pending" ? '<button class="student-history-mark is-present" type="button" data-action="history-mark-present" data-id="' + escapeHtml(row.bookingId) + '" data-student-id="' + escapeHtml(student.id) + '">出席</button><button class="student-history-mark is-absent" type="button" data-action="history-mark-absent" data-id="' + escapeHtml(row.bookingId) + '" data-student-id="' + escapeHtml(student.id) + '">缺席</button>' : '<span class="student-history-badge is-' + row.status + '">' + ({ present: "出席", absent: "缺席", leave: "請假" })[row.status] + '</span>') + '</div>' : '<span class="student-history-badge is-' + row.status + '">' + ({ present: "出席", absent: "缺席", leave: "請假", pending: "未點名" })[row.status] + '</span>') + '</div>').join('') + '</div>' : '<p class="booking-empty">暫未有已編排課堂。</p>');
    document.querySelector("#student-history-dialog").showModal();
    document.body.classList.add("modal-open");
  }

  function markHistoryAttendance(bookingId, studentId, status, deduct, leave) {
    const booking = findById(state.suite.lessonBookings, bookingId);
    const student = findById(state.students, studentId);
    if (!booking || !student || !booking.studentIds.includes(studentId)) return;
    state.lessonDetail = lessonDetailDraft(booking);
    state.lessonDetailReturnStudentId = studentId;
    Object.assign(state.lessonDetail.attendance[studentId], { status, deduct, leave });
    document.querySelector("#student-history-dialog").close();
    if (!saveLessonDetail()) {
      const message = document.querySelector("#lesson-detail-error").textContent || "點名未能儲存，請重試。";
      state.lessonDetailReturnStudentId = "";
      openStudentHistory(student);
      showToast(message);
    }
  }

  function openHistoryBooking(bookingId) {
    const booking = findById(state.suite.lessonBookings, bookingId);
    if (!booking) return;
    state.historyAnchorId = bookingId;
    document.querySelector("#student-history-dialog").close();
    openLessonDetail(booking, state.historyStudentId);
  }

  function lessonDetailDraft(booking) {
    return { bookingId: booking.id, roomId: booking.roomId || "", lessonType: booking.lessonType || "normal",
      attendance: Object.fromEntries(booking.studentIds.map((id) => [id, lessonRecord(booking, id)])), expanded: new Set(),
      feeSelections: { ...booking.studentFeeSelections }, feeEditing: new Set(), discounts: { ...booking.studentDiscounts }, discountWorking: null,
      advances: cloneLessonAdvances(booking.studentAdvanceCharges), advanceWorking: null, advanceStudentId: "", makeupStudentId: "",
      makeupMonth: parseDate(booking.date), makeupDate: "", makeupStart: booking.start, makeupEnd: booking.end, cancelMakeupBookingId: "" };
  }

  function openLessonDetail(booking, returnStudentId = "") {
    if (!booking) return;
    state.lessonDetailReturnStudentId = returnStudentId;
    state.lessonDetail = lessonDetailDraft(booking);
    renderLessonDetail();
    document.querySelector("#lesson-detail-dialog").showModal();
    document.body.classList.add("modal-open");
    refreshTutorAttendance().then(() => {
      if (state.lessonDetail?.bookingId !== booking.id || !document.querySelector("#lesson-detail-dialog").open) return;
      let updatedAny = false;
      for (const id of booking.studentIds) {
        if (state.lessonDetail.attendance[id]?.status !== "pending") continue;
        const updated = lessonRecord(booking, id);
        if (updated.status !== "pending") { state.lessonDetail.attendance[id] = updated; updatedAny = true; }
      }
      if (updatedAny) renderLessonDetail();
    });
  }

  function lessonMakeupHtml(booking, draft) {
    const first = new Date(draft.makeupMonth.getFullYear(), draft.makeupMonth.getMonth(), 1);
    const start = addDays(first, -first.getDay());
    const days = Array.from({ length: 42 }, (_, index) => {
      const date = addDays(start, index), ymd = formatYmd(date);
      const classes = [date.getMonth() !== first.getMonth() ? "is-outside" : "", ymd === draft.makeupDate ? "is-selected" : ""].filter(Boolean).join(" ");
      return '<button type="button" class="' + classes + '" data-action="lesson-makeup-date" data-date="' + ymd + '" aria-label="' + ymd + '" aria-pressed="' + (ymd === draft.makeupDate) + '"' + (ymd <= booking.date ? ' disabled' : '') + '>' + date.getDate() + '</button>';
    }).join("");
    return '<div class="lesson-makeup-panel"><div class="lesson-makeup-calendar" aria-label="選擇補堂日期"><div class="booking-month-head"><button type="button" data-action="lesson-makeup-month" data-delta="-1" aria-label="上個月">‹</button><strong>' + first.getFullYear() + '年' + (first.getMonth() + 1) + '月</strong><button type="button" data-action="lesson-makeup-month" data-delta="1" aria-label="下個月">›</button></div><div class="booking-weekdays" aria-hidden="true"><span>日</span><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span></div><div class="lesson-makeup-days">' + days + '</div></div>' +
      '<div class="lesson-makeup-fields"><label>補堂日期 <output id="lesson-makeup-date">' + escapeHtml(draft.makeupDate || '未選日期') + '</output></label><label>開始 <input type="text" inputmode="numeric" data-time-input id="lesson-makeup-start" value="' + escapeHtml(draft.makeupStart) + '" placeholder="HH:MM" aria-label="補堂開始時間"></label><label>結束 <input type="text" inputmode="numeric" data-time-input data-time-end="true" id="lesson-makeup-end" value="' + escapeHtml(draft.makeupEnd) + '" placeholder="HH:MM" aria-label="補堂結束時間"></label></div></div>';
  }

  function renderLessonDetail() {
    const draft = state.lessonDetail;
    const booking = findById(state.suite.lessonBookings, draft?.bookingId);
    if (!booking) return;
    const line = (label, value) => '<div class="lesson-detail-line"><span>' + label + '</span><div>' + value + '</div></div>';
    const students = booking.studentIds.map((id) => findById(state.students, id)).filter(Boolean);
    const courseNames = [...new Set(students.map((student) => bookingCourseForStudent(booking, student.id).courseName).filter(Boolean))];
    if (!courseNames.length && booking.courseName) courseNames.push(booking.courseName);
    const chargedStudents = students.filter((student) => {
      const record = draft.attendance[student.id];
      return record?.status !== "absent" || Boolean(record.deduct);
    });
    const feeRows = chargedStudents.map((student) => ({ student, fee: lessonFeeAmount(student, booking, draft) }));
    const discounts = feeRows.map(({ student, fee }) => ({ student, fee, discount: validLessonDiscount(draft.discounts[student.id], fee) }));
    const advances = feeRows.flatMap(({ student }) => (draft.advances[student.id] || []).map((item) => ({ student, item })).filter(({ item }) => validLessonAdvance(item)));
    const knownTotal = Math.round((feeRows.reduce((sum, row) => sum + (row.fee ?? 0), 0) + advances.reduce((sum, row) => sum + Number(row.item.amount), 0) - discounts.reduce((sum, row) => sum + (row.discount?.amount || 0), 0)) * 100) / 100;
    const needsFeeReview = feeRows.some((row) => row.fee === null) || discounts.some((row) =>
      hasLessonDiscountAmount(draft.discounts[row.student.id]) && !row.discount);
    const totalLabel = needsFeeReview
      ? (knownTotal ? "已知 " + formatMoney(knownTotal, 2) + " · 待確認" : "待確認") : formatMoney(knownTotal, 2);
    const studentSlot = (id) => booking.studentSlots?.[id] || { start: booking.start, end: booking.end };
    const variedSlots = students.some((student) => studentSlot(student.id).start !== booking.start || studentSlot(student.id).end !== booking.end);
    const boundaries = [...new Set(students.flatMap((student) => [studentSlot(student.id).start, studentSlot(student.id).end]))].sort();
    const overlaps = boundaries.slice(0, -1).map((start, index) => ({ start, end: boundaries[index + 1], count: students.filter((student) => studentSlot(student.id).start < boundaries[index + 1] && studentSlot(student.id).end > start).length })).filter((slot) => slot.count > 1);
    const needsPayment = (student) => Number(student.unpaidLessons) > 0 || Number(student.remaining) < 2;
    const lessonTypeBadge = (student) => { const label = lessonTypeForStudent(booking, student.id) === "makeup" ? "補堂" : "正常課堂";
      return '<span class="lesson-type-badge" aria-label="課堂類型：' + label + '">' + label + '</span>'; };
    const poolOptions = locationSelectOptions();
    if (draft.roomId && !poolOptions.some((item) => item.value === draft.roomId)) poolOptions.push({ value: draft.roomId, label: booking.roomName || "既有地點" });
    document.querySelector("#lesson-detail-content").innerHTML =
      line("日期", escapeHtml(booking.date.slice(0, 4) + "年" + Number(booking.date.slice(5, 7)) + "月" + Number(booking.date.slice(8)) + "日 (" + ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"][parseDate(booking.date).getDay()] + ")")) +
      line("時間", escapeHtml(booking.start + " – " + booking.end + " (" + (timeMinutes(booking.end) - timeMinutes(booking.start)) + "分鐘)")) +
      (variedSlots && overlaps.length ? line("重疊時段", overlaps.map((slot) => escapeHtml(slot.start + " – " + slot.end + "：" + slot.count + " 位學生同時上課")).join("<br>")) : "") +
      line("導師", escapeHtml(booking.tutorIds.map((id) => findById(state.suite.accounts, id)?.name).filter(Boolean).join('、') || "未指定")) +
      line("課程", escapeHtml(courseNames.join('、') || "未指定")) +
      line("泳池地點", '<select id="lesson-detail-room" aria-label="泳池地點">' + poolOptions.map((item) => '<option value="' + escapeHtml(item.value) + '"' + (item.value === draft.roomId ? ' selected' : '') + '>' + escapeHtml(item.label) + '</option>').join('') + '</select>') +
      line("學生", '<div class="lesson-detail-students">' + students.map((student) => '<div class="lesson-detail-student-row"><div class="lesson-detail-student-name"><strong>' + escapeHtml(student.name) + '</strong>' +
        (student.studentNumber ? '<span>(' + escapeHtml(student.studentNumber) + ')</span>' : '') + (variedSlots ? '<span>' + escapeHtml(studentSlot(student.id).start + ' – ' + studentSlot(student.id).end) + '</span>' : '') + '</div>' + lessonTypeBadge(student) + '</div>').join('') + '</div>') +
      '<section class="lesson-student-balances"><h3>點名 / 堂數資料</h3>' + students.map((student) => {
        const balance = lessonBalance(student), expanded = draft.expanded.has(student.id);
        const record = draft.attendance[student.id];
        return '<div class="lesson-balance-item" data-student="' + escapeHtml(student.id) + '"><div class="lesson-balance-head"><div class="lesson-balance-identity"><button type="button" class="lesson-balance-toggle" data-action="lesson-balance-toggle" data-id="' + escapeHtml(student.id) + '" aria-expanded="' + expanded + '" title="' + escapeHtml(student.name) + '"><strong>' + escapeHtml(student.name) + '</strong><span>' + (expanded ? '⌃' : '⌄') + '</span></button></div><div class="lesson-balance-actions">' +
          (needsPayment(student) ? '<button class="lesson-pay-button" type="button" data-action="lesson-invoice" data-id="' + escapeHtml(student.id) + '">安排付款</button>' : '') +
          '<div class="lesson-attendance-segment" role="group" aria-label="' + escapeHtml(student.name) + '點名"><button type="button" class="lesson-attend-present' + (record.status === "present" ? ' is-active' : '') + '" data-action="lesson-status" data-id="' + escapeHtml(student.id) + '" data-value="present" aria-pressed="' + (record.status === "present") + '" aria-label="' + escapeHtml(student.name) + '出席">出席</button><button type="button" class="lesson-attend-absent' + (record.status === "absent" ? ' is-active' : '') + '" data-action="lesson-status" data-id="' + escapeHtml(student.id) + '" data-value="absent" aria-pressed="' + (record.status === "absent") + '" aria-label="' + escapeHtml(student.name) + '缺席">缺席</button></div></div></div>' +
          (expanded ? '<div class="lesson-balance-values">已買 ' + balance.purchased + ' 堂 · 已編排 ' + balance.scheduled + ' 堂 · 已完成 ' + balance.completed + ' 堂 · 剩餘 ' + balance.remaining + ' 堂' +
            (student.unpaidLessons ? '<p class="lesson-unpaid-tag">需繳費：' + student.unpaidLessons + ' 堂</p>' : '') + '</div>' : '') +
          (record.status === "absent" ? '<div class="lesson-absence-options"><input class="lesson-absence-note" data-lesson-note="' + escapeHtml(student.id) + '" type="text" maxlength="500" value="' + escapeHtml(record.note) + '" placeholder="缺席備註（選填，如原因）" aria-label="' + escapeHtml(student.name) + '缺席備註">' +
          '<label class="lesson-switch-row">扣除課堂 <input type="checkbox" data-lesson-deduct="' + escapeHtml(student.id) + '"' + (record.deduct ? ' checked' : '') + '><span class="lesson-switch"></span></label>' +
          '<label class="lesson-switch-row">標記為請假（家長會顯示請假，而非缺席） <input type="checkbox" data-lesson-leave="' + escapeHtml(student.id) + '"' + (record.leave ? ' checked' : '') + '><span class="lesson-switch"></span></label>' +
          '<button type="button" class="lesson-attend-makeup' + (draft.makeupStudentId === student.id ? ' is-active' : '') + '" data-action="lesson-makeup" data-id="' + escapeHtml(student.id) + '" aria-expanded="' + (draft.makeupStudentId === student.id) + '">⟳ 改期／補堂</button>' +
          (draft.makeupStudentId === student.id ? lessonMakeupHtml(booking, draft) : '') + '</div>' : '') + '</div>';
      }).join('') + '</section>' +
      '<section class="lesson-student-fees"><div class="lesson-fees-heading"><h3>課堂費用</h3><div class="lesson-fee-actions"><button type="button" class="lesson-advance-button" data-action="lesson-advance-open">代付</button><button type="button" class="lesson-discount-button" data-action="lesson-discount-open">折扣</button></div></div>' + chargedStudents.map((student) => lessonFeeHtml(student, booking, draft)).join('') +
      (advances.length ? '<div class="lesson-advance-summary"><h4>代付費用</h4>' + chargedStudents.map((student) => {
        const items = advances.filter((row) => row.student.id === student.id);
        return items.length ? '<div class="lesson-advance-student"><strong>' + escapeHtml(student.name) + '</strong>' + items.map(({ item }) => '<div class="lesson-advance-summary-row"><span>' + escapeHtml(item.type === "purchase" ? item.description : lessonAdvanceLabel(item.type)) + '</span><strong>' + formatMoney(item.amount, 2) + '</strong></div>').join('') + '</div>' : '';
      }).join('') + '</div>' : '') +
      ["class", "trial"].map((reason) => { const items = discounts.filter((row) => row.discount?.reason === reason); return items.length ?
        '<div class="lesson-discount-summary"><h4>' + (reason === "class" ? "課堂折扣" : "試堂優惠") + '</h4>' + items.map(({ student, discount }) =>
          '<div class="lesson-discount-summary-row"><span>' + escapeHtml(student.name) + '</span><strong>-' + formatMoney(discount.amount, 2) + '</strong></div>').join('') + '</div>' : ''; }).join('') +
      '<div class="lesson-fee-total"><strong>課堂總收入</strong><strong>' + escapeHtml(totalLabel) + '</strong></div></section>';
  }

  function validLessonDiscount(discount, fee) {
    const amount = Number(discount?.amount);
    return discount && ["class", "trial"].includes(discount.reason) && Number.isFinite(amount) && amount > 0 && fee != null && amount <= fee
      ? { amount, reason: discount.reason } : null;
  }

  function hasLessonDiscountAmount(discount) {
    return discount && discount.amount != null && String(discount.amount).trim() !== "" && Number(discount.amount) !== 0;
  }

  const lessonAdvanceTypes = [["travel", "交通費"], ["student-entry", "學生入場費"], ["coach-entry", "教練入場費"], ["purchase", "代購費用"]];
  function lessonAdvanceLabel(type) { return lessonAdvanceTypes.find(([value]) => value === type)?.[1] || ""; }
  function cloneLessonAdvances(value) {
    return Object.fromEntries(Object.entries(value || {}).map(([id, items]) => [id, Array.isArray(items) ? items.map((item) => ({ ...item })) : []]));
  }
  function validLessonAdvance(item) {
    const raw = String(item?.amount ?? "").trim();
    return Boolean(lessonAdvanceLabel(item?.type)) && /^\d+(?:\.\d{0,2})?$/.test(raw) && Number(raw) > 0 &&
      (item.type !== "purchase" || Boolean(String(item.description || "").trim()));
  }

  function discountLabelForAmount(fee, amount) {
    const base = Number(fee), reduction = Number(amount);
    if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(reduction) || reduction <= 0 || reduction > base) return "";
    if (Math.abs(base - reduction) < 0.005) return "free";
    return String(Math.round(reduction / base * 1000 + 1e-9) / 10) + "% off";
  }

  function lessonDiscountLabel(booking, student) {
    const fee = lessonFeeAmount(student, booking, { feeSelections: booking.studentFeeSelections || {} });
    const discount = validLessonDiscount(booking.studentDiscounts?.[student.id], fee);
    return discount ? discountLabelForAmount(fee, discount.amount) : "";
  }

  function lessonFeeAmount(student, booking, draft) {
    const selected = selectedLessonFee(student, booking, draft);
    if (selected) return Number(selected.fee);
    const options = lessonFeeOptions(student, booking);
    return options.length === 1 ? options[0].fee : null;
  }

  function selectedLessonFee(student, booking, draft) {
    const selected = draft.feeSelections[student.id];
    return selected && sameCourseValue(selected.courseName, bookingCourseForStudent(booking, student.id).courseName) &&
      selected.fee !== "" && selected.fee != null && Number.isFinite(Number(selected.fee)) ? selected : null;
  }

  function lessonFeeOptions(student, booking) {
    const course = bookingCourseForStudent(booking, student.id);
    return (student.enrollments || []).map((enrollment, index) => ({ enrollment, key: String(enrollment.id || index),
      fee: enrollment.netFee ?? enrollment.originalFee })).filter((item) =>
      sameCourseValue(item.enrollment.courseName, course.courseName) && item.fee !== "" && item.fee != null && Number.isFinite(Number(item.fee)) && Number(item.fee) >= 0)
      .map((item) => ({ ...item, fee: Number(item.fee) }));
  }

  function lessonFeeHtml(student, booking, draft) {
    const options = lessonFeeOptions(student, booking);
    const selected = selectedLessonFee(student, booking, draft);
    const editing = draft.feeEditing.has(student.id);
    const title = '<div class="lesson-fee-name"><strong>' + escapeHtml(student.name) + '</strong></div>';
    if (!options.length && !selected) return '<div class="lesson-fee-row">' + title + '<span class="lesson-fee-missing">學生資料未有此課程費用</span></div>';
    if (selected && !editing) return '<div class="lesson-fee-row">' + title + '<div class="lesson-fee-result"><strong>' + formatMoney(selected.fee, 2) + '</strong><button type="button" data-action="lesson-fee-edit" data-id="' + escapeHtml(student.id) + '" aria-label="修改' + escapeHtml(student.name) + '課堂費用" title="修改課堂費用">✎</button></div></div>';
    if (options.length === 1) return '<div class="lesson-fee-row">' + title + '<strong>' + formatMoney(options[0].fee, 2) + '</strong></div>';
    return '<div class="lesson-fee-row lesson-fee-row-options">' + title + '<div class="lesson-fee-choices">' + options.map((option) =>
      '<button type="button" data-action="lesson-fee-select" data-id="' + escapeHtml(student.id) + '" data-value="' + escapeHtml(option.key) + '">' + escapeHtml(option.enrollment.classSize || option.enrollment.ageGroup || "課程") + ' · ' + formatMoney(option.fee, 2) + '</button>').join('') +
      (selected ? '<button type="button" class="lesson-fee-clear" data-action="lesson-fee-clear" data-id="' + escapeHtml(student.id) + '">暫不選擇</button>' : '') + '</div></div>';
  }

  function renderLessonDiscountDialog() {
    const draft = state.lessonDetail;
    const booking = findById(state.suite.lessonBookings, draft?.bookingId);
    if (!booking || !draft.discountWorking) return;
    const students = booking.studentIds.map((id) => findById(state.students, id)).filter((student) =>
      student && (draft.attendance[student.id]?.status !== "absent" || draft.attendance[student.id]?.deduct));
    document.querySelector("#lesson-discount-content").innerHTML = students.length ? students.map((student) => {
      const fee = lessonFeeAmount(student, booking, draft);
      const discount = draft.discountWorking[student.id] || {};
      const amount = String(discount.amount ?? "");
      const hasAmount = Number(amount) > 0;
      const reasonButtons = [["class", "課堂折扣"], ["trial", "試堂優惠"]].map(([value, label]) =>
        '<button type="button" data-action="lesson-discount-reason" data-id="' + escapeHtml(student.id) + '" data-value="' + value + '" aria-pressed="' + (discount.reason === value) + '" class="' + (discount.reason === value ? 'is-selected' : '') + '">' + label + '</button>').join('');
      return '<div class="lesson-discount-row"><div class="lesson-discount-entry"><div><strong>' + escapeHtml(student.name) + '</strong><small>' + (fee === null ? "課堂費用待確認" : "課堂費用 " + formatMoney(fee, 2)) + '</small></div>' +
        '<label class="lesson-discount-input"><span>$</span><input type="text" inputmode="decimal" data-lesson-discount-amount="' + escapeHtml(student.id) + '" value="' + escapeHtml(amount) + '" placeholder="0" aria-label="' + escapeHtml(student.name) + '折扣金額"' + (fee === null ? ' disabled' : '') + '></label></div>' +
        '<div class="lesson-discount-reasons" id="lesson-discount-reason-' + escapeHtml(student.id) + '"' + (hasAmount ? '' : ' hidden') + '>' + reasonButtons + '</div>' +
        '<p class="lesson-discount-warning" id="lesson-discount-warning-' + escapeHtml(student.id) + '">' + (hasAmount && fee !== null && Number(amount) > fee ? '折扣不能超過課堂費用。' : '') + '</p></div>';
    }).join('') : '<p class="helper-text">今堂沒有需要收費的學生。</p>';
  }

  function openLessonDiscountDialog() {
    const draft = state.lessonDetail;
    if (!draft) return;
    draft.discountWorking = Object.fromEntries(Object.entries(draft.discounts).map(([id, value]) => [id, { ...value }]));
    document.querySelector("#lesson-discount-error").textContent = "";
    renderLessonDiscountDialog();
    document.querySelector("#lesson-discount-dialog").showModal();
  }

  function confirmLessonDiscount() {
    const draft = state.lessonDetail;
    const booking = findById(state.suite.lessonBookings, draft?.bookingId);
    if (!booking || !draft.discountWorking) return;
    const error = document.querySelector("#lesson-discount-error");
    const next = { ...draft.discounts };
    for (const id of booking.studentIds) {
      const student = findById(state.students, id);
      if (!student || draft.attendance[id]?.status === "absent" && !draft.attendance[id]?.deduct) continue;
      const raw = String(draft.discountWorking[id]?.amount ?? "").trim();
      if (!raw || Number(raw) === 0) { delete next[id]; continue; }
      const fee = lessonFeeAmount(student, booking, draft);
      const amount = Number(raw);
      if (!/^\d+(?:\.\d{1,2})?$/.test(raw) || !Number.isFinite(amount) || amount < 0 || fee === null || amount > fee) {
        error.textContent = student.name + "：折扣金額必須有效，且不能超過課堂費用。"; return;
      }
      const reason = draft.discountWorking[id]?.reason;
      if (!["class", "trial"].includes(reason)) { error.textContent = student.name + "：請選擇課堂折扣或試堂優惠。"; return; }
      next[id] = { amount, reason };
    }
    draft.discounts = next;
    draft.discountWorking = null;
    document.querySelector("#lesson-discount-dialog").close();
    renderLessonDetail();
  }

  function renderLessonAdvanceDialog() {
    const draft = state.lessonDetail;
    const booking = findById(state.suite.lessonBookings, draft?.bookingId);
    if (!booking || !draft.advanceWorking) return;
    const students = booking.studentIds.map((id) => findById(state.students, id)).filter(Boolean);
    document.querySelector("#lesson-advance-content").innerHTML = students.map((student) => {
      const items = draft.advanceWorking[student.id] || [];
      return '<div class="lesson-advance-editor"><div class="lesson-advance-student-head"><strong>' + escapeHtml(student.name) + '</strong><button type="button" class="lesson-advance-add" data-action="lesson-advance-add" data-id="' + escapeHtml(student.id) + '">新增</button></div>' +
        items.map((item, index) => '<div class="lesson-advance-edit-row"><div class="lesson-advance-edit-name">' + (item.type === "purchase" ?
          '<input type="text" maxlength="100" data-lesson-advance-description="' + escapeHtml(student.id) + '" data-index="' + index + '" value="' + escapeHtml(item.description || "") + '" placeholder="e.g. 游泳鏡代購" aria-label="' + escapeHtml(student.name) + '代購物品描述">' :
          '<span>' + escapeHtml(lessonAdvanceLabel(item.type)) + '</span>') + '</div><label class="lesson-discount-input"><span>$</span><input type="text" inputmode="decimal" data-lesson-advance-amount="' + escapeHtml(student.id) + '" data-index="' + index + '" value="' + escapeHtml(String(item.amount ?? "")) + '" placeholder="0.00" aria-label="' + escapeHtml(student.name + lessonAdvanceLabel(item.type)) + '金額"></label></div>').join('') + '</div>';
    }).join('') || '<p class="helper-text">今堂沒有學生。</p>';
  }

  function openLessonAdvanceDialog() {
    const draft = state.lessonDetail;
    if (!draft) return;
    draft.advanceWorking = cloneLessonAdvances(draft.advances);
    document.querySelector("#lesson-advance-error").textContent = "";
    renderLessonAdvanceDialog();
    document.querySelector("#lesson-advance-dialog").showModal();
  }

  function confirmLessonAdvance() {
    const draft = state.lessonDetail;
    const booking = findById(state.suite.lessonBookings, draft?.bookingId);
    if (!booking || !draft.advanceWorking) return;
    const next = {};
    for (const id of booking.studentIds) {
      const student = findById(state.students, id);
      const items = draft.advanceWorking[id] || [];
      next[id] = [];
      for (const item of items) {
        const raw = String(item.amount ?? "").trim();
        if (!raw || Number(raw) === 0) continue;
        if (!validLessonAdvance(item)) {
          document.querySelector("#lesson-advance-error").textContent = (student?.name || "學生") + '：請輸入有效金額（最多兩位小數）；代購費用須填寫物品描述。';
          return;
        }
        next[id].push({ type: item.type, description: item.type === "purchase" ? String(item.description).trim() : "", amount: Number(raw) });
      }
      if (!next[id].length) delete next[id];
    }
    draft.advances = next;
    draft.advanceWorking = null;
    document.querySelector("#lesson-advance-dialog").close();
    renderLessonDetail();
  }

  function invoiceBookingForStudent(student) {
    const bookings = state.suite.lessonBookings.filter((booking) => booking.studentIds.includes(student.id));
    const latestDate = nextScheduledDate(student);
    return bookings.find((booking) => booking.date === latestDate) || bookings.sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start))[0] || null;
  }

  function bookingCourseForStudent(booking, studentId) {
    return booking?.studentCourses?.[studentId] || { courseId: booking?.courseId || "", courseName: booking?.courseName || "",
      ageGroup: booking?.ageGroup || "", classSize: booking?.classSize || "" };
  }

  function invoiceFeeForCourse(student, booking, courseName, lessonDate) {
    const selected = booking?.studentFeeSelections?.[student.id];
    if (selected && sameCourseValue(selected.courseName, courseName) && selected.fee !== "" && selected.fee != null && Number.isFinite(Number(selected.fee))) return Number(selected.fee);
    const enrollments = (student.enrollments || []).filter((item) =>
      (booking?.courseId && item.courseId === booking.courseId) || sameCourseValue(item.courseName, courseName));
    if (enrollments.length > 1) return null;
    const matching = enrollments.filter((item) =>
      (!booking?.classSize || !item.classSize || sameCourseValue(item.classSize, booking.classSize)) &&
      (!booking?.ageGroup || !item.ageGroup || sameCourseValue(item.ageGroup, booking.ageGroup)));
    const choices = (matching.length ? matching : enrollments).sort((a, b) => String(b.firstDate || "").localeCompare(String(a.firstDate || "")));
    const enrollment = choices.find((item) => !validDate(item.firstDate) || item.firstDate <= lessonDate) || choices[0];
    const value = enrollment?.netFee ?? enrollment?.originalFee;
    const fee = value === undefined || value === null || value === "" ? NaN : Number(value);
    return Number.isFinite(fee) && fee >= 0 ? fee : null;
  }

  function invoiceItemsForStudent(student, booking) {
    const overdue = Math.max(0, Number(student.unpaidLessons) || 0);
    const completed = overdue ? (student.history || []).filter((entry) => entry.type === "completed")
      .sort((a, b) => ((b.lessonDate || "") + (b.lessonTime || "") + (b.createdAt || "")).localeCompare((a.lessonDate || "") + (a.lessonTime || "") + (a.createdAt || "")))
      .slice(0, overdue) : [];
    const lessons = overdue ? completed.map((entry) => {
      const source = findById(state.suite.lessonBookings, entry.bookingId);
      const course = source ? bookingCourseForStudent(source, student.id) : null;
      const courseName = course?.courseName || entry.courseName || findById(state.suite.courses, entry.courseId)?.name || "";
      const date = entry.lessonDate || source?.date || "";
      return { courseName, date, fee: courseName ? (entry.lessonFee ?? invoiceFeeForCourse(student, source ? { ...source, ...course } : null, courseName, date)) : null };
    }) : [{ courseName: bookingCourseForStudent(booking, student.id).courseName, date: booking.date || "",
      fee: invoiceFeeForCourse(student, { ...booking, ...bookingCourseForStudent(booking, student.id) }, bookingCourseForStudent(booking, student.id).courseName, booking.date || "") }];
    while (lessons.length < overdue) lessons.push({ courseName: "", date: "", fee: null });
    const grouped = new Map();
    lessons.forEach((item) => {
      const key = item.courseName + "|" + item.fee;
      if (!grouped.has(key)) grouped.set(key, { courseName: item.courseName || "未能辨識課程", fee: item.fee, count: 0, dates: new Set() });
      const group = grouped.get(key);
      group.count += 1;
      if (item.date) group.dates.add(item.date);
    });
    return [...grouped.values()];
  }

  function showLessonInvoice(student, booking) {
    if (!booking?.courseName) {
      document.querySelector("#invoice-missing-class-dialog").showModal();
      document.body.classList.add("modal-open");
      return;
    }
    const overdue = Math.max(0, Number(student.unpaidLessons) || 0);
    const items = invoiceItemsForStudent(student, booking);
    const complete = items.every((item) => item.fee !== null && item.courseName !== "未能辨識課程");
    const total = items.reduce((sum, item) => sum + item.count * (item.fee || 0), 0);
    elements.receiptContent.innerHTML = '<h3>' + escapeHtml(state.suite.settings.brandName) + '</h3><p>' + (overdue ? '課堂收費單（未付款）' : '課堂續費參考（未付款）') + '</p>' +
      receiptLine("學生", student.name + (student.studentNumber ? " (" + student.studentNumber + ")" : "")) +
      '<div class="invoice-items">' + items.map((item) => '<div class="invoice-item"><div><strong>' + escapeHtml(item.courseName) + '</strong><small>' + (item.dates.size ? '課堂日期：' + escapeHtml([...item.dates].sort().join('、')) : '課堂日期待核對') + '</small><small>' + (overdue ? '欠 ' : '建議續購 ') + item.count + ' 堂 × ' + (item.fee === null ? '單價待確認' : formatMoney(item.fee, 2)) + '</small></div><strong>' + (item.fee === null ? '待確認' : formatMoney(item.count * item.fee, 2)) + '</strong></div>').join('') + '</div>' +
      '<div class="receipt-line total"><span>' + (overdue ? '待繳合計' : '續費參考合計') + '</span><strong>' + (complete ? formatMoney(total, 2) : '待確認') + '</strong></div>' +
      (complete ? '' : '<p class="invoice-warning">部分欠堂未能對應課程或費用，請核對學生課堂資料後再收款。</p>') +
      '<p class="helper-text">' + (overdue ? '欠堂按最近已完成課堂分配，請核對課程及日期。' : '') + '此單據只供核對。收款後請到「付款」記錄，系統先會更新已付款堂數。</p>';
    const lessonDialog = document.querySelector("#lesson-detail-dialog");
    if (lessonDialog.open) lessonDialog.close();
    elements.receiptDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function saveLessonDetail() {
    const draft = state.lessonDetail;
    const booking = findById(state.suite.lessonBookings, draft?.bookingId);
    const error = document.querySelector("#lesson-detail-error");
    if (!booking) return;
    error.textContent = "";
    const priorStudents = JSON.parse(JSON.stringify(state.students));
    const priorBookings = JSON.parse(JSON.stringify(state.suite.lessonBookings));
    const makeupDate = draft.makeupDate;
    document.querySelectorAll(".lesson-makeup-fields [data-time-input]").forEach(normalizeTimeInput);
    const makeupStart = normalizeEnteredTime(draft.makeupStart);
    const makeupEnd = normalizeEnteredTime(draft.makeupEnd, true);
    if (draft.makeupStudentId && (!validDate(makeupDate) || makeupDate <= booking.date || slotError(makeupDate, makeupStart, makeupEnd))) {
      error.textContent = "請選擇原課堂之後的有效補堂日期及時間。"; return false;
    }
    if (draft.makeupStudentId && state.suite.lessonBookings.some((item) => item.id !== booking.id && item.id !== draft.attendance[draft.makeupStudentId]?.makeupBookingId &&
      item.date === makeupDate && item.studentIds.includes(draft.makeupStudentId) && timeMinutes(makeupStart) < timeMinutes(item.end) && timeMinutes(item.start) < timeMinutes(makeupEnd))) {
      error.textContent = "補堂時間與學生已有課堂重疊。"; return false;
    }
    const cancellingMakeup = findById(state.suite.lessonBookings, draft.cancelMakeupBookingId);
    if (cancellingMakeup && (Object.values(cancellingMakeup.attendance || {}).some((record) => record.status && record.status !== "pending") ||
      state.students.some((student) => student.history?.some((entry) => entry.bookingId === cancellingMakeup.id)))) {
      error.textContent = "補堂已點名，不能取消已完成的課堂。"; return false;
    }
    for (const studentId of booking.studentIds) {
      const student = findById(state.students, studentId);
      const record = draft.attendance[studentId];
      if ((draft.advances[studentId] || []).some((item) => !validLessonAdvance(item))) {
        error.textContent = (student?.name || "學生") + "：請核對代付費用。"; return false;
      }
      if (!student || record?.status === "absent" && !record.deduct) continue;
      const discount = draft.discounts[studentId];
      if (hasLessonDiscountAmount(discount) && !validLessonDiscount(discount, lessonFeeAmount(student, booking, draft))) {
        error.textContent = student.name + "：請核對折扣金額及課堂費用。"; return false;
      }
    }
    try {
      booking.lessonType = draft.lessonType;
      booking.roomId = draft.roomId;
      booking.roomName = locationSelectOptions().find((item) => item.value === draft.roomId)?.label || booking.roomName;
      booking.studentFeeSelections = { ...draft.feeSelections };
      booking.studentDiscounts = { ...draft.discounts };
      booking.studentAdvanceCharges = cloneLessonAdvances(draft.advances);
      booking.attendance ||= {};
      for (const studentId of booking.studentIds) {
        const student = findById(state.students, studentId);
        if (!student) continue;
        const record = draft.attendance[studentId];
        const previous = booking.attendance[studentId] || lessonRecord(booking, studentId);
        const oldEntry = student.history.find((entry) => entry.bookingId === booking.id && (entry.type === "completed" || entry.type === "rescheduled"));
        const wasCharged = Boolean(previous.charged || oldEntry?.type === "completed");
        const willCharge = record.status === "present" || (record.status === "absent" && record.deduct);
        if (wasCharged && !willCharge) {
          if (student.unpaidLessons > 0) student.unpaidLessons -= 1;
          else student.remaining += 1;
        } else if (!wasCharged && willCharge) {
          if (student.remaining > 0) student.remaining -= 1;
          else student.unpaidLessons = (student.unpaidLessons || 0) + 1;
        }
        student.history = student.history.filter((entry) => !(entry.bookingId === booking.id && (entry.type === "completed" || entry.type === "rescheduled")));
        const hasMakeup = Boolean((record.makeupBookingId && record.makeupBookingId !== draft.cancelMakeupBookingId) || draft.makeupStudentId === studentId);
        if (record.status !== "pending") student.history.unshift({ id: makeId(), bookingId: booking.id, type: willCharge ? "completed" : "rescheduled",
          attendanceStatus: record.status === "present" ? "present" : "absent", absenceDecision: record.status === "absent" ? willCharge ? "no_makeup" : hasMakeup ? "makeup" : "pending_makeup" : "",
          parentLeave: record.leave, absenceReason: record.note || "", lessonType: lessonTypeForStudent(booking, studentId), lessonDate: booking.date,
          lessonTime: (booking.studentSlots?.[studentId] || booking).start, tutorId: booking.tutorIds[0] || "",
          tutorIds: booking.tutorIds, courseId: bookingCourseForStudent(booking, studentId).courseId,
          courseName: bookingCourseForStudent(booking, studentId).courseName,
          lessonFee: lessonFeeAmount(student, booking, draft), lessonDiscount: willCharge ? validLessonDiscount(draft.discounts[studentId], lessonFeeAmount(student, booking, draft)) : null,
          lessonAdvanceCharges: willCharge ? (draft.advances[studentId] || []).map((item) => ({ ...item })) : [],
          durationMinutes: timeMinutes((booking.studentSlots?.[studentId] || booking).end) - timeMinutes((booking.studentSlots?.[studentId] || booking).start),
          roomId: booking.roomId, roomName: booking.roomName, createdAt: new Date().toISOString() });
        student.history = student.history.slice(0, 100);
        booking.attendance[studentId] = { ...record, lessonType: lessonTypeForStudent(booking, studentId), charged: willCharge };
        syncBookingStudent(studentId);
      }
      if (draft.cancelMakeupBookingId) {
        state.suite.lessonBookings = state.suite.lessonBookings.filter((item) => item.id !== draft.cancelMakeupBookingId);
        for (const studentId of booking.studentIds) {
          const record = booking.attendance[studentId];
          if (record?.makeupBookingId === draft.cancelMakeupBookingId) record.makeupBookingId = "";
          syncBookingStudent(studentId);
        }
      }
      if (draft.makeupStudentId) {
        const record = booking.attendance[draft.makeupStudentId];
        if (record.makeupBookingId) {
          const existingMakeup = findById(state.suite.lessonBookings, record.makeupBookingId);
          if (existingMakeup) {
            Object.assign(existingMakeup, { date: makeupDate, start: makeupStart, end: makeupEnd });
            syncBookingStudent(draft.makeupStudentId);
          }
        } else {
          const makeup = { ...booking, id: makeId(), date: makeupDate, start: makeupStart, end: makeupEnd, studentIds: [draft.makeupStudentId],
            lessonType: "makeup", makeupSourceBookingId: booking.id, studentDiscounts: {}, studentAdvanceCharges: {}, attendance: {}, createdAt: new Date().toISOString() };
          record.makeupBookingId = makeup.id;
          state.suite.lessonBookings.push(makeup);
          syncBookingStudent(draft.makeupStudentId);
        }
      }
      saveAll();
    } catch (problem) {
      state.students = priorStudents;
      state.suite.lessonBookings = priorBookings;
      error.textContent = problem.message || "儲存失敗，請重試。";
      return false;
    }
    document.querySelector("#lesson-detail-dialog").close();
    document.body.classList.remove("modal-open");
    renderModule(); showToast("課堂詳情已儲存");
    const returnStudentId = state.lessonDetailReturnStudentId;
    state.lessonDetailReturnStudentId = "";
    if (returnStudentId) openStudentHistory(findById(state.students, returnStudentId));
    return true;
  }

  function openBookingForm(slot, existing, returnStudentId = "") {
    state.bookingReturnStudentId = returnStudentId;
    const firstDate = slot.date || todayYmd();
    const selectedStudent = !existing && slot.studentId ? findById(state.students, slot.studentId) : null;
    const selectedCourse = selectedStudent && latestEnrolledCourseForStudent(selectedStudent);
    const course = selectedCourse && (displayCourses().find((item) => item.active !== false && item.id && item.id === selectedCourse.id) ||
      displayCourses().find((item) => item.active !== false && sameCourseValue(item.name, selectedCourse.name) &&
        sameCourseValue(item.ageGroup, selectedCourse.ageGroup) && sameCourseValue(item.classSize, selectedCourse.classSize)) ||
      displayCourses().find((item) => item.active !== false && sameCourseValue(item.name, selectedCourse.name)));
    const tutor = course && state.suite.accounts.find((item) => item.role === "tutor" && item.id === selectedStudent.tutorId && tutorCourseNames(item).some((name) => sameCourseValue(name, course.name))) ||
      (course && state.suite.accounts.find((item) => item.role === "tutor" && tutorCourseNames(item).some((name) => sameCourseValue(name, course.name))));
    const preferredPool = selectedStudent && studentPreferredPoolId(selectedStudent);
    state.bookingDraft = {
      editingId: existing?.id || "", search: "",
      groups: [{ tutorIds: new Set(existing?.tutorIds || (tutor ? [tutor.id] : [])), courseId: existing?.courseId || course?.id || "",
        courseName: existing?.courseName || course?.name || "", ageGroup: existing?.ageGroup || course?.ageGroup || "",
        classSize: existing?.classSize || course?.classSize || "", studentIds: new Set(existing?.studentIds || (course ? [selectedStudent.id] : [])),
        filterPoolIds: new Set(existing?.studentIds ? existing.studentIds.map((id) => studentPreferredPoolId(findById(state.students, id) || {})).filter(Boolean) : preferredPool ? [preferredPool] : []),
        roomId: existing?.roomId || selectedStudent?.roomId || "", roomName: existing?.roomName || selectedStudent?.roomName || "" }],
      dates: { [firstDate]: { start: slot.start, end: slot.end } }, baseDates: { [firstDate]: { start: slot.start, end: slot.end } }, repeatGenerated: [],
      repeat: { enabled: false, interval: 1, count: 4, days: new Set([parseDate(firstDate).getDay()]), slots: { [parseDate(firstDate).getDay()]: { start: slot.start, end: slot.end } } },
      defaultSlot: { start: slot.start, end: slot.end }, month: parseDate(firstDate)
    };
    showBookingDraft();
  }

  function showBookingDraft() {
    const editing = Boolean(state.bookingDraft.editingId);
    document.querySelector("#booking-title").textContent = editing ? "課堂詳情" : "預約課堂";
    document.querySelector(".booking-search").hidden = editing;
    document.querySelector("#booking-dismiss-button").hidden = editing;
    document.querySelector("#booking-cancel-button").hidden = !editing;
    document.querySelector("#booking-search").value = state.bookingDraft.search;
    document.querySelector("#booking-error").textContent = "";
    renderBookingChoices();
    renderBookingCalendar();
    renderBookingDates();
    renderBookingRepeat();
    elements.bookingDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function returnToBookingFromPoolForm(poolName = "", poolType = "public") {
    const target = state.bookingLocationReturn;
    state.bookingLocationReturn = null;
    if (!target || !state.bookingDraft) return renderModule();
    const group = state.bookingDraft.groups[target.groupIndex];
    if (group && poolName) {
      group.roomId = poolOptionId(poolName, poolType);
      group.roomName = poolName;
    }
    openModule("schedule");
    showBookingDraft();
    document.querySelectorAll(".booking-location-pick")[target.groupIndex]?.scrollIntoView({ block: "center" });
  }

  function resumeBookingAfterStudent(student) {
    state.bookingStudentReturn = false;
    const draft = state.bookingDraft;
    if (!draft || !student) return;
    const enrollment = student.enrollments?.[0];
    if (enrollment) {
      const course = displayCourses().find((item) => sameCourseValue(item.name, enrollment.courseName) &&
        sameCourseValue(item.classSize, enrollment.classSize) &&
        (sameCourseValue(item.ageGroup, enrollment.pricingAgeGroup) || sameCourseValue(item.ageGroup, enrollment.ageGroup)));
      let group = draft.groups.find((item) => item.courseId === course?.id) || draft.groups.find((item) => !item.courseId && !item.courseName);
      if (!group && draft.groups.length < 5) {
        group = { tutorIds: new Set(), courseId: "", courseName: "", ageGroup: "", classSize: "", studentIds: new Set(), filterPoolIds: new Set(), roomId: "", roomName: "" };
        draft.groups.push(group);
      }
      if (group) {
        group.courseId = course?.id || enrollment.courseId || "";
        group.courseName = enrollment.courseName;
        group.ageGroup = course?.ageGroup || enrollment.pricingAgeGroup || enrollment.ageGroup || "";
        group.classSize = enrollment.classSize;
        group.studentIds.add(student.id);
        group.roomId = student.roomId || "";
        group.roomName = student.roomName || "";
      }
    }
    renderBookingChoices();
    renderBookingCalendar();
    renderBookingDates();
    elements.bookingDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function syncBookingStudent(studentId) {
    const student = findById(state.students, studentId);
    if (!student) return;
    const next = state.suite.lessonBookings.filter((booking) => booking.studentIds.includes(studentId) && !["present", "absent", "leave"].includes(booking.attendance?.[studentId]?.status))
      .sort((a, b) => (a.date + (a.studentSlots?.[studentId]?.start || a.start)).localeCompare(b.date + (b.studentSlots?.[studentId]?.start || b.start)))[0];
    if (next) {
      if (!student.bookingManaged) {
        if (student.nextDate) return;
        student.bookingFallbackDate = student.nextDate || "";
        student.bookingFallbackTime = student.nextTime || student.time || "";
      }
      student.bookingManaged = true;
      student.nextDate = next.date;
      student.nextTime = next.studentSlots?.[studentId]?.start || next.start;
    } else if (student.bookingManaged) {
      student.bookingManaged = false;
      student.nextDate = student.bookingFallbackDate >= todayYmd() ? student.bookingFallbackDate : "";
      student.nextTime = student.bookingFallbackTime || student.time;
      student.bookingFallbackDate = "";
      student.bookingFallbackTime = "";
    }
  }

  function saveBookingDraft() {
    const draft = state.bookingDraft;
    document.querySelectorAll(".booking-date-row [data-time-input]").forEach(normalizeTimeInput);
    const errorNode = document.querySelector("#booking-error");
    errorNode.textContent = "";
    if (!draft.groups.length || draft.groups.length > 5) { errorNode.textContent = "同一時段最多可新增五個課堂。"; return; }
    const validTutors = new Map(state.suite.accounts.filter((item) => item.role === "tutor").map((item) => [item.id, item]));
    const selectedStudentIds = new Set();
    for (let index = 0; index < draft.groups.length; index += 1) {
      const group = draft.groups[index];
      if (!group.courseName || !group.tutorIds.size || !group.studentIds.size) {
        errorNode.textContent = "課堂 " + (index + 1) + "：請選擇導師、可任教課程及至少一位已報讀學生。"; return;
      }
      if (group.roomId === OTHER_POOL_OPTION && !group.roomName.trim()) {
        errorNode.textContent = "課堂 " + (index + 1) + "：請填寫其他泳池名稱，或按「新增」建立課堂地點。"; return;
      }
      if (group.tutorIds.size > 2) {
        errorNode.textContent = "每班最多可選兩位導師。"; return;
      }
      for (const id of group.tutorIds) {
        if (!validTutors.has(id)) { errorNode.textContent = "請重新選擇有效導師。"; return; }
      }
      const course = displayCourses().find((item) => item.active !== false && sameCourseValue(item.name, group.courseName));
      const old = state.suite.lessonBookings.find((item) => item.id === draft.editingId);
      const preserved = old && index === 0 && sameCourseValue(old.courseName, group.courseName) &&
        old.tutorIds.length === group.tutorIds.size && old.tutorIds.every((id) => group.tutorIds.has(id)) &&
        old.studentIds.length === group.studentIds.size && old.studentIds.every((id) => group.studentIds.has(id));
      if (!course && !preserved) { errorNode.textContent = "課堂 " + (index + 1) + "：課程設定已變更，請重新選擇。"; return; }
      if (!preserved && [...group.tutorIds].some((id) => !tutorCourseNames(validTutors.get(id)).some((name) => sameCourseValue(name, group.courseName)))) {
        errorNode.textContent = "課堂 " + (index + 1) + "：導師未獲設定任教所選課程。"; return;
      }
      const eligible = new Set(bookingEligibleStudents(group.courseName, index).map((item) => item.id));
      for (const id of group.studentIds) {
        if ((!preserved && !eligible.has(id)) || selectedStudentIds.has(id)) { errorNode.textContent = "同一時段的學生只能編入一班，並須已報讀該課程。"; return; }
        selectedStudentIds.add(id);
      }
    }
    const dates = Object.entries(draft.dates).sort(([a], [b]) => a.localeCompare(b));
    if (!dates.length) { errorNode.textContent = "請從月曆選擇至少一個日期。"; return; }
    for (const [date, slot] of dates) {
      const problem = slotError(date, slot.start, slot.end);
      if (problem) { errorNode.textContent = date + "：" + problem; return; }
    }
    const previous = state.suite.lessonBookings;
    const old = previous.find((item) => item.id === draft.editingId);
    const created = dates.flatMap(([date, slot], dateIndex) => draft.groups.map((group, groupIndex) => {
      const room = locationSelectOptions().find((item) => item.value === group.roomId);
      return { ...(dateIndex === 0 && groupIndex === 0 && old ? { lessonType: old.lessonType, attendance: old.attendance,
        studentDiscounts: Object.fromEntries([...group.studentIds].flatMap((id) => {
          const discount = old.studentDiscounts?.[id];
          return discount && sameCourseValue(group.courseName, bookingCourseForStudent(old, id).courseName) ? [[id, discount]] : [];
        })),
        studentAdvanceCharges: Object.fromEntries([...group.studentIds].flatMap((id) => {
          const charges = old.studentAdvanceCharges?.[id];
          return charges && sameCourseValue(group.courseName, bookingCourseForStudent(old, id).courseName) ? [[id, charges.map((item) => ({ ...item }))]] : [];
        })),
        studentFeeSelections: Object.fromEntries([...group.studentIds].flatMap((id) => {
          const choice = old.studentFeeSelections?.[id];
          return choice && sameCourseValue(group.courseName, old.courseName) &&
            sameCourseValue(choice.courseName, bookingCourseForStudent(old, id).courseName) ? [[id, choice]] : [];
        })) } : {}), id: dateIndex === 0 && groupIndex === 0 && old ? old.id : makeId(), date, start: slot.start, end: slot.end,
        courseId: group.courseId, courseName: group.courseName, ageGroup: group.ageGroup, classSize: group.classSize,
        tutorIds: [...group.tutorIds], studentIds: [...group.studentIds], studentCourses: Object.fromEntries([...group.studentIds].map((id) => [id,
          old && dateIndex === 0 && groupIndex === 0 && old.studentIds.includes(id) &&
            group.courseId === old.courseId && sameCourseValue(group.courseName, old.courseName) &&
            sameCourseValue(group.ageGroup, old.ageGroup) && sameCourseValue(group.classSize, old.classSize)
            ? bookingCourseForStudent(old, id) :
            { courseId: group.courseId, courseName: group.courseName, ageGroup: group.ageGroup, classSize: group.classSize }])),
        studentSlots: Object.fromEntries([...group.studentIds].map((id) => [id,
          old && dateIndex === 0 && groupIndex === 0 && date === old.date && slot.start === old.start && slot.end === old.end && old.studentIds.includes(id)
            ? old.studentSlots?.[id] || { start: old.start, end: old.end } : { start: slot.start, end: slot.end }])), roomId: group.roomId,
        roomName: room?.label || group.roomName || "", createdAt: dateIndex === 0 && groupIndex === 0 && old ? old.createdAt : new Date().toISOString() };
    }));
    const remaining = previous.filter((item) => item.id !== draft.editingId);
    const bookingsToSave = remaining.slice();
    let mergedEditedBookingId = "";
    let joinedCount = 0;
    const tutorConflicts = new Map();
    const samePool = (a, b) => {
      const first = String(locationNameForId(a.roomId, a.roomName) || "").trim();
      const second = String(locationNameForId(b.roomId, b.roomName) || "").trim();
      return Boolean(first && second && first.toLocaleLowerCase() === second.toLocaleLowerCase());
    };
    for (const booking of created) {
      const conflicting = bookingsToSave.filter((item) => item.date === booking.date && timeMinutes(booking.start) < timeMinutes(item.end) && timeMinutes(item.start) < timeMinutes(booking.end));
      const sharedTutor = (item) => item.tutorIds.some((id) => booking.tutorIds.includes(id));
      const otherPool = conflicting.find((item) => sharedTutor(item) && !samePool(item, booking));
      if (otherPool) { errorNode.textContent = booking.date + " 同一時間，所選導師已在「" + (locationNameForId(otherPool.roomId, otherPool.roomName) || "其他泳池") + "」上課，無法安排到不同泳池。"; return; }
      const sharedStudent = conflicting.find((item) => item.studentIds.some((id) => booking.studentIds.includes(id)));
      if (sharedStudent) { errorNode.textContent = booking.date + " 有學生已安排同時段課堂。"; return; }
      const matching = conflicting.find((item) =>
        samePool(item, booking) &&
        item.tutorIds.length === 1 && booking.tutorIds.length === 1 && item.tutorIds[0] === booking.tutorIds[0]);
      if (matching) {
        const index = bookingsToSave.indexOf(matching);
        const existingSlots = matching.studentSlots || Object.fromEntries(matching.studentIds.map((id) => [id, { start: matching.start, end: matching.end }]));
        const existingCourses = matching.studentCourses || Object.fromEntries(matching.studentIds.map((id) => [id, bookingCourseForStudent(matching, id)]));
        const movedAttendance = Object.fromEntries(booking.studentIds.flatMap((id) => {
          const record = booking.attendance?.[id];
          const lessonType = booking.lessonType && booking.lessonType !== matching.lessonType ? booking.lessonType : "";
          return record || lessonType ? [[id, { ...record, ...(!record?.lessonType && lessonType ? { lessonType } : {}) }]] : [];
        }));
        bookingsToSave[index] = { ...matching, start: timeMinutes(matching.start) < timeMinutes(booking.start) ? matching.start : booking.start,
          end: timeMinutes(matching.end) > timeMinutes(booking.end) ? matching.end : booking.end,
          studentIds: [...matching.studentIds, ...booking.studentIds], studentSlots: { ...existingSlots, ...booking.studentSlots },
          studentCourses: { ...existingCourses, ...booking.studentCourses },
          studentFeeSelections: { ...matching.studentFeeSelections, ...booking.studentFeeSelections },
          studentDiscounts: { ...matching.studentDiscounts, ...booking.studentDiscounts },
          studentAdvanceCharges: { ...matching.studentAdvanceCharges, ...booking.studentAdvanceCharges },
          ...(Object.keys(movedAttendance).length || matching.attendance ? { attendance: { ...matching.attendance, ...movedAttendance } } : {}) };
        if (old && booking.id === old.id) mergedEditedBookingId = matching.id;
        joinedCount += booking.studentIds.length;
      } else {
        for (const item of conflicting.filter(sharedTutor)) {
          for (const tutorId of item.tutorIds.filter((id) => booking.tutorIds.includes(id))) {
            const tutorName = validTutors.get(tutorId)?.name || "所選導師";
            const key = [item.date, tutorId, item.start, item.end].join("|");
            tutorConflicts.set(key, item.date + " " + tutorName + " 已有 " + item.start + "–" + item.end + " 課堂");
          }
        }
        bookingsToSave.push(booking);
      }
      const legacyOverlap = booking.studentIds.some((id) => {
        const student = findById(state.students, id);
        if (!student || student.bookingManaged || student.nextDate !== booking.date) return false;
        const start = timeMinutes(student.nextTime || student.time);
        const end = start + (Number(courseForStudent(student)?.duration) || 60);
        return Number.isFinite(start) && timeMinutes(booking.start) < end && start < timeMinutes(booking.end);
      });
      if (legacyOverlap) { errorNode.textContent = booking.date + " 有學生已安排同時段課堂。"; return; }
    }
    for (const [date] of dates) {
      const intervals = bookingsToSave.filter((item) => item.date === date).flatMap((item) => [[timeMinutes(item.start), 1], [timeMinutes(item.end), -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      let concurrent = 0;
      if (intervals.some(([, delta]) => (concurrent += delta) > 5)) { errorNode.textContent = date + " 同一時間最多可有五個課堂。"; return; }
    }
    if (tutorConflicts.size && !window.confirm([...tutorConflicts.values()].join("\n") + "\n\n時間重疊，是否繼續新增課堂？")) return;
    const touched = new Set([...(old?.studentIds || []), ...draft.groups.flatMap((group) => [...group.studentIds])]);
    const snapshots = [...touched].map((id) => { const student = findById(state.students, id); return student && [student, student.nextDate, student.nextTime, student.bookingManaged, student.bookingFallbackDate, student.bookingFallbackTime]; }).filter(Boolean);
    const updatedBooking = old && bookingsToSave.find((item) => item.id === (mergedEditedBookingId || old.id));
    const historyUpdates = updatedBooking ? updatedBooking.studentIds.flatMap((id) => {
      const student = findById(state.students, id);
      const course = bookingCourseForStudent(updatedBooking, id);
      return (student?.history || []).filter((entry) => entry.bookingId === old.id && (entry.type === "completed" || entry.type === "rescheduled"))
        .map((entry) => ({ entry, bookingId: entry.bookingId, courseId: entry.courseId, courseName: entry.courseName,
          lessonFee: entry.lessonFee, updatedCourse: course }));
    }) : [];
    state.suite.lessonBookings = bookingsToSave;
    historyUpdates.forEach(({ entry, updatedCourse }) => {
      if (!sameCourseValue(entry.courseName, updatedCourse.courseName)) entry.lessonFee = null;
      entry.bookingId = updatedBooking.id;
      entry.courseId = updatedCourse.courseId;
      entry.courseName = updatedCourse.courseName;
    });
    touched.forEach(syncBookingStudent);
    try { saveAll(); }
    catch {
      state.suite.lessonBookings = previous;
      historyUpdates.forEach(({ entry, bookingId, courseId, courseName, lessonFee }) => {
        entry.bookingId = bookingId; entry.courseId = courseId; entry.courseName = courseName; entry.lessonFee = lessonFee;
      });
      snapshots.forEach(([student, date, time, managed, fallbackDate, fallbackTime]) => Object.assign(student, { nextDate: date, nextTime: time, bookingManaged: managed, bookingFallbackDate: fallbackDate, bookingFallbackTime: fallbackTime }));
      errorNode.textContent = "瀏覽器儲存空間不足；未有新增課堂。請先備份。"; return;
    }
    if (document.activeElement && elements.bookingDialog.contains?.(document.activeElement)) document.activeElement.blur();
    elements.bookingDialog.close();
    document.body.classList.toggle("modal-open", elements.formDialog.open);
    state.scheduleDate = dates[0][0];
    renderModule();
    showToast(joinedCount ? "已將 " + joinedCount + " 位學生加入現有班別" : "已預約 " + created.length + " 個日期的課堂");
    const returnStudentId = state.bookingReturnStudentId;
    state.bookingReturnStudentId = "";
    if (returnStudentId) openStudentHistory(findById(state.students, returnStudentId));
  }

  function completeBooking(booking) {
    if (!booking) return;
    if (Object.values(booking.attendance || {}).some((mark) => mark?.status)) return showToast("課堂已有點名紀錄，請喺歷史課堂資訊逐位處理，避免重複扣堂。");
    const students = booking.studentIds.map((id) => findById(state.students, id)).filter(Boolean);
    if (students.some((student) => student.remaining <= 0)) return showToast("有學生堂數已用完，請先記錄收款");
    if (!window.confirm("確認完成 " + booking.date + " 的課堂，並為 " + students.length + " 位學生各扣一堂？")) return;
    for (const student of students) {
      student.remaining -= 1;
      student.history.unshift({ id: makeId(), bookingId: booking.id, type: "completed", lessonDate: booking.date,
        lessonTime: (booking.studentSlots?.[student.id] || booking).start,
        tutorId: booking.tutorIds[0] || "", tutorIds: booking.tutorIds, courseId: bookingCourseForStudent(booking, student.id).courseId,
        courseName: bookingCourseForStudent(booking, student.id).courseName,
        durationMinutes: timeMinutes((booking.studentSlots?.[student.id] || booking).end) - timeMinutes((booking.studentSlots?.[student.id] || booking).start),
        roomId: booking.roomId, roomName: booking.roomName, createdAt: new Date().toISOString() });
      student.history = student.history.slice(0, 100);
    }
    state.suite.lessonBookings = state.suite.lessonBookings.filter((item) => item.id !== booking.id);
    booking.studentIds.forEach(syncBookingStudent);
    saveAll(); renderModule(); showToast("課堂已完成，學生堂數已扣減");
  }

  function cancelBooking(booking) {
    if (!booking || !window.confirm("警告：確定取消並刪除 " + booking.date + " " + booking.start + " 的預約課堂？涉及 " + booking.studentIds.length + " 位學生。未完成的預約沒有扣堂，取消後不會扣堂或新增需付款課堂。此操作不能復原。")) return;
    const previous = state.suite.lessonBookings;
    const snapshots = booking.studentIds.map((id) => findById(state.students, id)).filter(Boolean).map((student) => ({
      student, history: student.history.slice(), remaining: student.remaining, unpaidLessons: student.unpaidLessons, nextDate: student.nextDate, nextTime: student.nextTime,
      bookingManaged: student.bookingManaged, bookingFallbackDate: student.bookingFallbackDate, bookingFallbackTime: student.bookingFallbackTime
    }));
    for (const id of booking.studentIds) {
      const student = findById(state.students, id);
      if (!student) continue;
      if (booking.attendance?.[id]?.charged) {
        if (student.unpaidLessons > 0) student.unpaidLessons -= 1;
        else student.remaining += 1;
      }
      student.history = student.history.filter((entry) => entry.bookingId !== booking.id);
      student.history.unshift({ id: makeId(), type: "cancelled", lessonDate: booking.date, lessonTime: booking.start, roomId: booking.roomId, roomName: booking.roomName, createdAt: new Date().toISOString() });
      student.history = student.history.slice(0, 100);
    }
    state.suite.lessonBookings = state.suite.lessonBookings.filter((item) => item.id !== booking.id);
    booking.studentIds.forEach(syncBookingStudent);
    try { saveAll(); }
    catch {
      state.suite.lessonBookings = previous;
      snapshots.forEach(({ student, history, remaining, unpaidLessons, nextDate, nextTime, bookingManaged, bookingFallbackDate, bookingFallbackTime }) =>
        Object.assign(student, { history, remaining, unpaidLessons, nextDate, nextTime, bookingManaged, bookingFallbackDate, bookingFallbackTime }));
      try { saveAll(); } catch { /* Keep the original records in memory for export. */ }
      showToast("取消預約未能儲存，請先備份再試");
      return;
    }
    if (elements.bookingDialog.open && state.bookingDraft?.editingId === booking.id) {
      elements.bookingDialog.close();
      document.body.classList.toggle("modal-open", elements.formDialog.open);
      state.bookingDraft = null;
    }
    renderModule(); showToast("預約已取消，沒有扣堂");
    const returnStudentId = state.bookingReturnStudentId;
    state.bookingReturnStudentId = "";
    if (returnStudentId) openStudentHistory(findById(state.students, returnStudentId));
  }

  function openLessonForm(student) {
    const eligible = state.students.filter((item) => item.enrollmentStatus !== "pending");
    if (!eligible.length) return showToast("請先新增已付款學生");
    const opening = clampWhole(state.suite.bookingOptions.openHour, 0, 22, 7);
    const closing = clampWhole(state.suite.bookingOptions.closeHour, opening + 1, 23, 22);
    const defaultCourse = courseForStudent(student || eligible[0]);
    const defaultDuration = defaultCourse && Number(defaultCourse.duration) || 60;
    const latestStart = Math.max(opening * 60, closing * 60 - defaultDuration);
    const defaultTimeMinutes = Math.min(latestStart, Math.max(opening * 60, 18 * 60));
    openForm({
      kicker: "時間表",
      title: "編排下一堂",
      fields: [
        { name: "studentId", label: "學生", type: "select", value: student ? student.id : eligible[0].id, required: true, wide: true, options: eligible.map((item) => ({ value: item.id, label: item.name })) },
        { name: "date", label: "日期", type: "date", value: student ? student.nextDate : state.scheduleDate || todayYmd(), required: true },
        { name: "time", label: "時間", type: "time", value: student ? student.nextTime || student.time : String(Math.floor(defaultTimeMinutes / 60)).padStart(2, "0") + ":" + String(defaultTimeMinutes % 60).padStart(2, "0"), min: String(opening).padStart(2, "0") + ":00", max: String(closing).padStart(2, "0") + ":00", required: true },
        { name: "roomId", label: "泳班地點", type: "select", value: student ? student.roomId : "", options: [{ value: "", label: "未指定泳班地點" }].concat(locationSelectOptions()) }
      ],
      onSubmit: (data) => {
        const target = findById(state.students, data.studentId);
        if (!target) throw new Error("找不到學生。");
        const targetCourse = courseForStudent(target);
        const duration = targetCourse && Number(targetCourse.duration) || 60;
        const [hour, minute] = data.time.split(":").map(Number);
        const startMinutes = hour * 60 + minute;
        if (startMinutes < opening * 60 || startMinutes + duration > closing * 60) throw new Error("課堂時間必須完整位於中心開放時間內。");
        const oldRoomName = locationNameForId(target.roomId, target.roomName);
        const newRoomName = locationNameForId(data.roomId, target.roomId === data.roomId ? target.roomName : "");
        target.history.unshift({ id: makeId(), type: "rescheduled", lessonDate: target.nextDate, lessonTime: target.nextTime || target.time,
          roomId: target.roomId || "", roomName: oldRoomName, newDate: data.date, newTime: data.time,
          newRoomId: data.roomId || "", newRoomName, createdAt: new Date().toISOString() });
        target.nextDate = data.date;
        target.nextTime = data.time;
        target.roomId = data.roomId || "";
        target.roomName = newRoomName;
        target.history = target.history.slice(0, 100);
        commit("下一堂已編排");
      }
    });
  }

  function openPaymentForm(student) {
    if (!state.students.length) return showToast("請先新增學生");
    openForm({
      kicker: "付款及收據",
      title: "記錄收款",
      fields: [
        { name: "studentId", label: "學生", type: "select", value: student ? student.id : state.students[0].id, required: true, wide: true, options: state.students.map((item) => ({ value: item.id, label: item.name })) },
        { name: "amount", label: "金額（HKD）", type: "number", value: 2400, min: 0, max: 999999, required: true },
        { name: "lessons", label: "增加堂數", type: "number", value: 8, min: 1, max: 999, required: true },
        { name: "date", label: "收款日期", type: "date", value: todayYmd(), required: true },
        { name: "method", label: "付款方式", type: "select", value: "轉數快", options: ["轉數快", "現金", "銀行轉帳", "信用卡", "其他"] },
        { name: "note", label: "備註", type: "textarea", value: "", wide: true }
      ],
      onSubmit: (data) => {
        const target = findById(state.students, data.studentId);
        if (!target) throw new Error("找不到學生。");
        const assigned = target.enrollmentStatus === "pending" ? nextStudentNumber(target.enrollmentYear || fiscalYear(target.recordDate || data.date), target.ageGroup) : null;
        const lessons = clampWhole(data.lessons, 1, 999, 1);
        const payment = {
          id: makeId(), studentId: target.id, studentName: target.name, amount: Number(data.amount), lessons,
          date: data.date, method: data.method, note: data.note || "",
          receiptNo: "R-" + data.date.replaceAll("-", "") + "-" + String(state.suite.payments.length + 1).padStart(3, "0")
        };
        state.suite.payments.push(payment);
        if (assigned) {
          target.studentNumber = assigned.value;
          target.enrollmentStatus = "paid";
          state.suite.studentNumberCounters[assigned.key] = assigned.sequence;
        }
        const coveredDebt = Math.min(target.unpaidLessons || 0, lessons);
        target.unpaidLessons = Math.max(0, (target.unpaidLessons || 0) - coveredDebt);
        target.remaining += lessons - coveredDebt;
        target.prepaid += lessons;
        target.history.unshift({ id: makeId(), type: "payment", lessons, amount: payment.amount, createdAt: new Date().toISOString() });
        commit("收款已記錄，學生堂數已增加");
      }
    });
  }

  function openAccountForm(account, forceTutor) {
    return openTutorForm(account && account.role === "tutor" ? account : null);
  }

  function tutorDuplicateMatches(kind, value, existing) {
    const normalized = kind === "email" ? String(value || "").trim().toLowerCase() : String(value || "").replace(/\D/g, "");
    if (!normalized) return [];
    return state.suite.accounts.filter((account) => account.id !== existing?.id &&
      (kind === "email" ? String(account.email || "").trim().toLowerCase() : String(account.phone || "").replace(/\D/g, "")) === normalized);
  }

  function confirmTutorDuplicate(kind, value, existing) {
    const normalized = kind === "email" ? String(value || "").trim().toLowerCase() : String(value || "").replace(/\D/g, "");
    const matches = tutorDuplicateMatches(kind, value, existing);
    const errorNode = document.querySelector("#tutor-form-error");
    if (!matches.length || (existing && (kind === "email" ? String(existing.email || "").trim().toLowerCase() : String(existing.phone || "").replace(/\D/g, "")) === normalized)) return true;
    if (kind === "email" && matches.some((account) => account.role !== "tutor")) {
      errorNode.textContent = "這個電郵已用於非導師帳戶，請使用另一個電郵。";
      return false;
    }
    if (tutorDuplicateConfirmations[kind] === normalized) return true;
    const names = matches.map((account) => account.name).join("、");
    const message = kind === "email"
      ? "電郵「" + value + "」已用於導師「" + names + "」。確認讓這些獨立導師檔案共用同一個 Supabase 登入帳戶？如有填寫密碼，儲存後會建立或更新共用登入。"
      : "電話「" + value + "」已用於導師「" + names + "」。請確認號碼正確，並允許多位導師使用同一電話？電話相同不會合併登入帳戶。";
    if (!window.confirm(message)) {
      errorNode.textContent = kind === "email" ? "請修改電郵，或再次確認共用登入電郵。" : "請修改電話，或再次確認共用電話。";
      return false;
    }
    tutorDuplicateConfirmations[kind] = normalized;
    errorNode.textContent = "";
    return true;
  }

  function openTutorForm(account) {
    const form = elements.tutorForm;
    form.reset();
    tutorDuplicateConfirmations = { email: "", phone: "" };
    document.querySelector("#tutor-form-title").textContent = account ? "編輯導師" : "新增導師";
    document.querySelector("#tutor-form-error").textContent = "";
    for (const name of ["id", "name", "phone", "hourlyRate", "email"]) {
      form.elements.namedItem(name).value = account && account[name] != null ? account[name] : "";
    }
    form.querySelectorAll(".tutor-floating").forEach((field) => field.classList.toggle("is-filled", Boolean(field.querySelector("input").value)));
    const selectedCourses = new Set(account && Array.isArray(account.courseIds) ? account.courseIds : []);
    const selectedItems = [...selectedCourses].map(tutorCourseForId).filter(Boolean);
    const choices = displayCourses().concat(selectedItems);
    document.querySelector("#tutor-course-options").innerHTML = choices.length ? uniqueCourseValues(choices, "name").map((name) => {
      const course = selectedItems.find((item) => sameCourseValue(item.name, name)) || choices.find((item) => sameCourseValue(item.name, name));
      return '<label class="tutor-course-option"><input type="checkbox" name="courseIds" value="' + escapeHtml(course.id) + '"' + (selectedItems.some((item) => sameCourseValue(item.name, name)) ? ' checked' : '') + '><span>' + escapeHtml(name) + '</span></label>';
    }).join('') : '<p>未有課程；可以先建立導師，之後再指派課程。</p>';
    const availability = new Set(account && Array.isArray(account.availability) ? account.availability : []);
    document.querySelector("#tutor-availability-grid").innerHTML = '<table><thead><tr><th></th>' + ["一", "二", "三", "四", "五", "六", "日"].map((day) => '<th>' + day + '</th>').join('') + '</tr></thead><tbody>' +
      [["上午", "am"], ["下午", "pm"], ["晚上", "evening"]].map(([label, slot]) => '<tr><th>' + label + '</th>' + Array.from({ length: 7 }, (_, index) => {
        const value = (index + 1) + ':' + slot;
        return '<td><label><input type="checkbox" name="availability" value="' + value + '"' + (availability.has(value) ? ' checked' : '') + '><span aria-hidden="true">×</span><span class="sr-only">' + label + '星期' + ["一", "二", "三", "四", "五", "六", "日"][index] + '</span></label></td>';
      }).join('') + '</tr>').join('') + '</tbody></table>';
    const permissions = new Set(account && Array.isArray(account.permissions) ? account.permissions : ["read_assigned_students", "read_assigned_lessons", "edit_assigned_lessons", "edit_own_notes"]);
    form.querySelectorAll('input[name="permission"]').forEach((input) => { input.checked = permissions.has(input.value); });
    elements.tutorDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function openStudentImport() {
    state.pendingStudentImport = null;
    state.pendingStudentImportCounters = null;
    state.pendingStudentImportOptions = null;
    elements.studentImportFile.value = "";
    elements.studentImportConfirm.disabled = true;
    elements.studentImportDuplicateWarning.hidden = true;
    elements.studentImportDuplicateList.innerHTML = "";
    elements.studentImportDuplicateChoice.textContent = "";
    elements.studentImportSkipDuplicates.setAttribute("aria-pressed", "false");
    elements.studentImportIncludeDuplicates.setAttribute("aria-pressed", "false");
    document.querySelector("#student-import-error").textContent = "";
    document.querySelector("#student-import-preview").innerHTML = "";
    elements.studentImportDialog.showModal();
    document.body.classList.add("modal-open");
    if (window.matchMedia?.("(max-width: 767px)").matches && !studentTemplateShareFailed && navigator.share && navigator.canShare) {
      fetch("./students-import-template.xlsx?v=student-import-2")
        .then((response) => { if (!response.ok) throw new Error("範本無法下載"); return response.blob(); })
        .then((blob) => { studentTemplateFile = new File([blob], "泳堂管家-學生匯入範本.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }); })
        .catch(() => { studentTemplateFile = null; });
    }
  }

  function importDate(value) {
    const text = String(value || "").trim();
    if (/^\d+(?:\.\d+)?$/.test(text) && Number(text) > 1000) {
      const date = new Date(Date.UTC(1899, 11, 30) + Math.round(Number(text)) * 86400000);
      return date.toISOString().slice(0, 10);
    }
    return text;
  }

  function importRecordDate(value) {
    const text = String(value || "").trim();
    if (/^\d+(?:\.\d+)?$/.test(text) && Number(text) > 1000) return importDate(text);
    const match = /^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/.exec(text);
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (!match && !iso) return "";
    const year = Number(iso ? iso[1] : match[3].length === 2 ? "20" + match[3] : match[3]);
    const month = Number(iso ? iso[2] : match[2]);
    const day = Number(iso ? iso[3] : match[1]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (year < 1900 || date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return "";
    return [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
  }

  function normalizeWhatsapp(value) {
    return window.SwimPhone.normalizeExisting(value);
  }

  function importTime(value) {
    const text = String(value || "").trim();
    if (/^0?\.\d+$/.test(text)) {
      const minutes = Math.round(Number(text) * 1440);
      return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");
    }
    const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text);
    return match ? match[1].padStart(2, "0") + ":" + match[2] : text;
  }

  function importWeekday(value) {
    const text = String(value || "").trim();
    if (!text) return 1;
    const match = /^(?:星期|週|周)?([日天一二三四五六])$/.exec(text);
    if (match) return "日一二三四五六".indexOf(match[1] === "天" ? "日" : match[1]);
    if (/^[0-6]$/.test(text)) return Number(text);
    return -1;
  }

  function prepareStudentImport(records) {
    const candidates = [];
    const errors = [];
    const allowedAgeGroups = ["2.5 - 5", "6 - 11", "12 - 17", "18 - 29", "30 - 39", "40 - 49", "50 - 59", "60 - 69"];
    const numberFor = (counters, year, ageGroup) => {
      const prefix = isMinorAge(ageGroup) ? "K" : "A";
      const key = prefix + String(year).slice(-2);
      const existing = state.students.reduce((max, student) => {
        const match = String(student.studentNumber || "").match(/^([KA]\d{2})(\d{4})$/);
        return match && match[1] === key ? Math.max(max, Number(match[2])) : max;
      }, 0);
      const sequence = Math.max(existing, Number(counters[key]) || 0) + 1;
      if (sequence > 9999) throw new Error(year + " 年度的學生編號已用完");
      counters[key] = sequence;
      return key + String(sequence).padStart(4, "0");
    };
    for (const { rowNumber, values } of records) {
      const [name, ageGroupText, birthMonthText, birthYearText, gender, statusText, dateText, joinYearText, courseName, classSize, guardianName, whatsapp, homeMtr, roomName, email, password] = values;
      const cleanName = String(name || "").trim();
      if (!cleanName) { errors.push("第 " + rowNumber + " 行：學生姓名不能留空。"); continue; }
      const ageGroup = allowedAgeGroups.find((item) => sameCourseValue(item, ageGroupText)) || "";
      const minor = isMinorAge(ageGroup);
      const birthMonth = Number(String(birthMonthText || "").replace(/\s*月\s*$/, ""));
      const birthYear = Number(birthYearText);
      const recordDate = importRecordDate(dateText);
      const joinYear = Number(joinYearText);
      const availableCourses = ageGroup ? studentCoursesForAge(ageGroup) : [];
      const course = availableCourses.find((item) => sameCourseValue(item.name, courseName) && sameCourseValue(item.classSize, classSize));
      const room = roomName ? locationSelectOptions().find((item) => item.label === roomName) : null;
      const problems = [];
      if (!ageGroup) problems.push("年齡組別必須為範本內八個選項之一");
      if (minor && (Boolean(birthMonthText) !== Boolean(birthYearText))) problems.push("出生月份及出生年份必須一併填寫");
      if (minor && birthMonthText && (!Number.isInteger(birthMonth) || birthMonth < 1 || birthMonth > 12)) problems.push("出生月份必須為 1 至 12 月");
      if (minor && birthYearText && (!Number.isInteger(birthYear) || birthYear < 1900 || (recordDate && birthYear > Number(recordDate.slice(0, 4))))) problems.push("出生年份無效");
      if (ageGroup && !minor && (birthMonthText || birthYearText)) problems.push("成年年齡組別不可填寫出生月份或年份");
      if (!["男", "女"].includes(String(gender || "").trim())) problems.push("性別必須選擇男或女");
      if (!["待確認，未付款", "已付款"].includes(String(statusText || "").trim())) problems.push("學生狀態必須選擇待確認，未付款或已付款");
      if (!recordDate) problems.push("今日日期必須為有效的 dd-mm-yy 日期");
      if (!STUDENT_JOIN_YEARS.includes(joinYear)) problems.push("學生加入年份須為 2026、2025、2024 或 2023，與今日日期無關");
      if (!String(courseName || "").trim()) problems.push("課程名稱不能留空");
      if (!String(classSize || "").trim()) problems.push("課程人數不能留空");
      if (ageGroup && courseName && classSize && !course) problems.push("課程名稱及課程人數不適用於所選年齡組別");
      const parsedPhone = window.SwimPhone.parse(whatsapp);
      if (!String(whatsapp || "").trim()) problems.push("WhatsApp 聯絡號碼不能留空");
      else if (parsedPhone.needsCountry) problems.push("WhatsApp 聯絡號碼須加入國際區號，例如香港 +852");
      else if (!parsedPhone.e164) problems.push(parsedPhone.error || "WhatsApp 聯絡號碼格式無效");
      if (roomName && !room) problems.push("找不到課堂地點「" + roomName + "」");
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) problems.push("Supabase 電郵格式無效");
      if (password) problems.push("Supabase 密碼必須留空；網站不會從 Excel 儲存或上載密碼");
      if (problems.length) { errors.push("第 " + rowNumber + " 行：" + problems.join("；") + "。"); continue; }
      const fee = Number(course.fee) || 0;
      const duration = Number(course.duration) || 60;
      candidates.push({ rowNumber, phoneKey: parsedPhone.e164, duplicate: false, student: {
        id: makeId(), name: cleanName, ageGroup, gender: String(gender).trim(), recordDate, enrollmentYear: joinYear,
        enrollmentStatus: statusText === "已付款" ? "paid" : "pending", studentNumber: "",
        birthDate: "", birthMonth: minor && birthMonthText ? String(birthMonth) : "", birthYear: minor && birthYearText ? String(birthYear) : "",
        guardianName: String(guardianName || "").trim(), whatsapp: parsedPhone.display, email: String(email || "").trim(), homeMtr: String(homeMtr || "").trim(), schoolMtr: "", workMtr: "", photo: "",
        enrollments: [{ id: makeId(), courseId: course.reference ? "" : course.id, courseName: course.name, ageGroup, pricingAgeGroup: course.ageGroup, classSize: course.classSize, firstDate: "", duration, originalFee: fee, discount: 0, netFee: fee }],
        courseId: course.reference ? "" : course.id, tutorId: "", weekday: 1, time: "18:00", nextTime: "18:00", prepaid: 0, remaining: 0, nextDate: "",
        roomId: room ? room.value : "", roomName: room ? room.label : "", bookingEnabled: false, bookingPolicy: "", status: "active", history: [], createdAt: new Date().toISOString()
      } });
    }
    const existingByPhone = new Map();
    for (const student of state.students) {
      const phoneKey = normalizeWhatsapp(student.whatsapp);
      if (!phoneKey) continue;
      if (!existingByPhone.has(phoneKey)) existingByPhone.set(phoneKey, []);
      existingByPhone.get(phoneKey).push(student.name);
    }
    const firstBatchPhone = new Map();
    const duplicates = [];
    for (const candidate of candidates) {
      const existingNames = existingByPhone.get(candidate.phoneKey) || [];
      const earlier = firstBatchPhone.get(candidate.phoneKey);
      if (existingNames.length || earlier) {
        candidate.duplicate = true;
        duplicates.push({
          rowNumber: candidate.rowNumber,
          name: candidate.student.name,
          whatsapp: candidate.student.whatsapp,
          existingNames,
          earlier: earlier ? { rowNumber: earlier.rowNumber, name: earlier.student.name } : null
        });
      }
      if (!earlier) firstBatchPhone.set(candidate.phoneKey, candidate);
    }
    const finalize = (selected) => {
      const counters = { ...state.suite.studentNumberCounters };
      const students = [];
      const numberErrors = [];
      for (const candidate of selected) {
        const student = { ...candidate.student };
        try {
          if (student.enrollmentStatus === "paid") student.studentNumber = numberFor(counters, student.enrollmentYear, student.ageGroup);
        } catch (error) {
          numberErrors.push("第 " + candidate.rowNumber + " 行：" + error.message + "。");
          continue;
        }
        students.push(student);
      }
      return { students, counters, numberErrors };
    };
    const all = finalize(candidates);
    const unique = finalize(candidates.filter((candidate) => !candidate.duplicate));
    errors.push(...all.numberErrors);
    return { students: all.students, counters: all.counters, uniqueStudents: unique.students, uniqueCounters: unique.counters, duplicates, errors, skipped: 0 };
  }

  function chooseStudentImportDuplicates(mode) {
    const options = state.pendingStudentImportOptions;
    if (!options) return;
    const skip = mode === "skip";
    state.pendingStudentImport = skip ? options.uniqueStudents : options.allStudents;
    state.pendingStudentImportCounters = skip ? options.uniqueCounters : options.allCounters;
    elements.studentImportSkipDuplicates.setAttribute("aria-pressed", String(skip));
    elements.studentImportIncludeDuplicates.setAttribute("aria-pressed", String(!skip));
    if (skip && !state.pendingStudentImport.length) {
      elements.studentImportConfirm.disabled = true;
      elements.studentImportDuplicateChoice.textContent = "全部項目均屬重複，沒有其他學生可匯入；你可改選連同重複項目匯入。";
      return;
    }
    elements.studentImportConfirm.disabled = false;
    elements.studentImportDuplicateChoice.textContent = skip ?
      "已選擇略過 " + options.duplicateCount + " 個重複項目；將匯入其餘 " + state.pendingStudentImport.length + " 位學生。" :
      "已確認保留重複項目；將匯入全部 " + state.pendingStudentImport.length + " 位學生。";
  }

  async function previewStudentImport(file) {
    const preview = document.querySelector("#student-import-preview");
    const errorNode = document.querySelector("#student-import-error");
    errorNode.textContent = "";
    preview.innerHTML = "";
    elements.studentImportConfirm.disabled = true;
    state.pendingStudentImport = null;
    state.pendingStudentImportCounters = null;
    state.pendingStudentImportOptions = null;
    elements.studentImportDuplicateWarning.hidden = true;
    elements.studentImportDuplicateList.innerHTML = "";
    elements.studentImportDuplicateChoice.textContent = "";
    elements.studentImportSkipDuplicates.setAttribute("aria-pressed", "false");
    elements.studentImportIncludeDuplicates.setAttribute("aria-pressed", "false");
    try {
      const records = await window.SwimStudentImport.parse(file);
      const result = prepareStudentImport(records);
      preview.innerHTML = '<p class="preview-good">可處理 ' + result.students.length + ' 位學員' + (result.duplicates.length ? '；發現 ' + result.duplicates.length + ' 個重複號碼項目' : '') + '</p>' +
        (result.students.length ? '<p>預覽：' + result.students.slice(0, 5).map((item) => escapeHtml(item.name)).join('、') + '</p>' : '') +
        (result.errors.length ? '<ul class="preview-warning">' + result.errors.slice(0, 12).map((item) => '<li>' + escapeHtml(item) + '</li>').join('') + '</ul>' : '');
      if (result.errors.length > 12) preview.innerHTML += '<p>另外還有 ' + (result.errors.length - 12) + ' 個錯誤。</p>';
      if (result.errors.length) errorNode.textContent = "請先修正檔案錯誤後重新選擇。";
      if (result.duplicates.length && !result.errors.length) {
        state.pendingStudentImportOptions = {
          allStudents: result.students,
          allCounters: result.counters,
          uniqueStudents: result.uniqueStudents,
          uniqueCounters: result.uniqueCounters,
          duplicateCount: result.duplicates.length
        };
        elements.studentImportDuplicateList.innerHTML = result.duplicates.map((duplicate) => {
          const matches = [];
          if (duplicate.existingNames.length) matches.push('現有學生「' + duplicate.existingNames.join('」、「') + '」');
          if (duplicate.earlier) matches.push('本次第 ' + duplicate.earlier.rowNumber + ' 行「' + duplicate.earlier.name + '」');
          return '<li>第 ' + duplicate.rowNumber + ' 行「' + escapeHtml(duplicate.name) + '」（' + escapeHtml(duplicate.whatsapp) + '）與' + escapeHtml(matches.join('及')) + '使用相同號碼。</li>';
        }).join('');
        elements.studentImportDuplicateWarning.hidden = false;
      } else if (result.students.length && !result.errors.length) {
        state.pendingStudentImport = result.students;
        state.pendingStudentImportCounters = result.counters;
        elements.studentImportConfirm.disabled = false;
      }
    } catch (error) { errorNode.textContent = error.message || "未能讀取檔案。"; }
  }

  function openManualForm(item) {
    openForm({
      kicker: "數位手冊",
      title: item ? "編輯紀錄" : "新增紀錄",
      fields: [
        { name: "id", type: "hidden", value: item ? item.id : "" },
        { name: "type", label: "類型", type: "select", value: item ? item.type : "note", options: [{ value: "homework", label: "功課" }, { value: "note", label: "筆記" }, { value: "photo", label: "相片" }] },
        { name: "studentId", label: "學生", type: "select", value: item ? item.studentId : "", options: [{ value: "", label: "所有學生" }].concat(state.students.map((student) => ({ value: student.id, label: student.name }))) },
        { name: "title", label: "標題", type: "text", value: item ? item.title : "", required: true, wide: true },
        { name: "date", label: "日期", type: "date", value: item ? item.date : todayYmd(), required: true },
        { name: "imageFile", label: "相片（最多 1MB）", type: "file", value: "", accept: "image/*" },
        { name: "content", label: "內容", type: "textarea", value: item ? item.content : "", wide: true }
      ],
      onSubmit: async (data, form) => {
        const existing = data.id ? findById(state.suite.manualItems, data.id) : null;
        const file = form.elements.imageFile.files[0];
        let image = existing ? existing.image || "" : "";
        if (file) image = await imageFileToDataUrl(file);
        const payload = { id: existing ? existing.id : makeId(), type: data.type, studentId: data.studentId || "", title: String(data.title).trim(), date: data.date, content: String(data.content || "").trim(), image };
        if (existing) Object.assign(existing, payload);
        else state.suite.manualItems.push(payload);
        commit(existing ? "手冊紀錄已更新" : "手冊紀錄已新增");
      }
    });
  }

  function openProductForm(product) {
    openForm({
      kicker: "產品管理",
      title: product ? "編輯產品" : "新增產品",
      fields: [
        { name: "id", type: "hidden", value: product ? product.id : "" },
        { name: "name", label: "產品名稱", type: "text", value: product ? product.name : "", required: true, wide: true },
        { name: "courseId", label: "連結課程", type: "select", value: product ? product.courseId : "", options: [{ value: "", label: "未連結" }].concat(state.suite.courses.map((course) => ({ value: course.id, label: course.name }))) },
        { name: "lessons", label: "套票堂數", type: "number", value: product ? product.lessons : 8, min: 1, max: 999, required: true },
        { name: "price", label: "售價（HKD）", type: "number", value: product ? product.price : 2400, min: 0, max: 999999, required: true },
        { name: "status", label: "狀態", type: "select", value: product ? product.status : "draft", options: [{ value: "draft", label: "草稿" }, { value: "live", label: "上架" }] },
        { name: "imageFile", label: "產品圖片（最多 1MB）", type: "file", accept: "image/*", wide: true }
      ],
      onSubmit: async (data, form) => {
        const existing = data.id ? findById(state.suite.products, data.id) : null;
        const file = form.elements.imageFile.files[0];
        let image = existing ? existing.image || "" : "";
        if (file) image = await imageFileToDataUrl(file);
        const payload = { id: existing ? existing.id : makeId(), name: String(data.name).trim(), courseId: data.courseId || "", lessons: Number(data.lessons), price: Number(data.price), status: data.status, image };
        if (existing) Object.assign(existing, payload);
        else state.suite.products.push(payload);
        commit(existing ? "產品已更新" : "產品已新增");
      }
    });
  }

  function openAnnouncementForm(item) {
    if (item === null) return;
    const legacyAudience = String(item?.audience || '所有人');
    const mode = item?.audienceMode || (legacyAudience === '所有人' ? 'all' : 'custom');
    const recipients = item?.recipients || (legacyAudience === '導師' ? ['tutors'] : legacyAudience === '學生及家長' ? ['students'] : []);
    const courseNames = item?.courseNames || [];
    const names = uniqueCourseValues(displayCourses().filter((course) => course.active !== false), "name");
    state.announcementImages = Array.isArray(item?.images) ? [...item.images] : [];
    elements.formDialog.classList.remove("student-dialog");
    elements.formDialog.classList.add("announcement-dialog");
    elements.formFields.classList.remove("student-form-fields");
    elements.formKicker.textContent = "";
    elements.formTitle.textContent = item ? "編輯公告" : "新增公告";
    elements.formSubmit.textContent = item ? "儲存" : "發佈";
    elements.formError.textContent = "";
    elements.formFields.innerHTML = '<input type="hidden" name="id" value="' + escapeHtml(item?.id || "") + '">' +
      '<input class="announcement-input" name="title" aria-label="標題" placeholder="標題" value="' + escapeHtml(item?.title || "") + '" maxlength="120" required>' +
      '<textarea class="announcement-input announcement-content" name="content" aria-label="內容" placeholder="內容" maxlength="10000" required>' + escapeHtml(item?.content || "") + '</textarea>' +
      '<fieldset class="announcement-fieldset"><legend>分類</legend><div class="announcement-choice-row">' +
      Object.entries(ANNOUNCEMENT_TYPES).map(([key, type]) => '<label class="announcement-choice announcement-type-' + key + '"><input type="radio" name="type" value="' + key + '"' + ((item?.type || "general") === key ? ' checked' : '') + '><span>' + type.icon + ' ' + type.label + '</span></label>').join('') + '</div></fieldset>' +
      '<fieldset class="announcement-fieldset"><legend>發送對象</legend><div class="announcement-choice-row announcement-audience-main">' +
      ['all', 'custom'].map((value) => '<label class="announcement-choice announcement-choice-filled"><input type="radio" name="audienceMode" value="' + value + '"' + (mode === value ? ' checked' : '') + '><span>' + (value === 'all' ? '全部' : '自訂') + '</span></label>').join('') + '</div>' +
      '<div class="announcement-custom"' + (mode !== 'custom' ? ' hidden' : '') + '><div class="announcement-choice-row">' +
      [['students', '學生'], ['tutors', '導師']].map(([value, label]) => '<label class="announcement-choice announcement-choice-filled"><input type="checkbox" name="recipients" value="' + value + '"' + (recipients.includes(value) ? ' checked' : '') + '><span>' + label + '</span></label>').join('') + '</div>' +
      '<div class="announcement-student-options"' + (!recipients.includes('students') ? ' hidden' : '') + '><input class="announcement-input announcement-search" type="search" placeholder="⌕　搜尋班級" aria-label="搜尋班級">' +
      '<div class="announcement-choice-row announcement-courses">' + names.map((name) => '<label class="announcement-choice announcement-choice-filled"><input type="checkbox" name="courseNames" value="' + escapeHtml(name) + '"' + (courseNames.some((value) => sameCourseValue(value, name)) ? ' checked' : '') + '><span>' + escapeHtml(name) + '</span></label>').join('') + '</div>' +
      '<label class="announcement-month-label">生日月份 <select name="birthMonth"><option value="">全部</option>' + Array.from({ length: 12 }, (_, index) => '<option value="' + (index + 1) + '"' + (String(item?.birthMonth || '') === String(index + 1) ? ' selected' : '') + '>' + (index + 1) + ' 月</option>').join('') + '</select></label>' +
      '<p class="announcement-hint">選擇月份後，只有出生於下一個月的未成年學生家長會看到這則公告；例如選擇 3 月，會對應 4 月出生的學生。</p>' +
      '<p class="announcement-hint">自訂對象的公告只會顯示給指定群組；選擇課程後，只會對應已報讀該課程的學生。</p></div></div></fieldset>' +
      '<div class="announcement-upload"><strong>圖片（<span id="announcement-image-count">' + state.announcementImages.length + '</span>/5）</strong><div class="announcement-upload-row" id="announcement-upload-row"><label class="announcement-upload-add"><input id="announcement-image-file" type="file" accept="image/*" multiple aria-label="新增公告圖片"><span aria-hidden="true">＋</span></label></div>' +
      '<p>最多 5 張；每張會自動壓縮至 1 MB 以內。</p></div>' +
      '<label class="announcement-pin-switch"><span>置頂公告</span><input type="checkbox" name="pinned"' + (item?.pinned ? ' checked' : '') + '><span class="announcement-switch-track" aria-hidden="true"></span></label>';
    renderAnnouncementImagePreviews();
    state.formHandler = async (data, form) => {
      const selectedMode = data.audienceMode;
      const selectedRecipients = selectedMode === 'custom' ? new FormData(form).getAll('recipients') : [];
      const selectedCourses = selectedRecipients.includes('students') ? new FormData(form).getAll('courseNames') : [];
      if (!String(data.title || '').trim() || !String(data.content || '').trim()) throw new Error('請填寫標題及內容。');
      if (selectedMode === 'custom' && !selectedRecipients.length) throw new Error('請選擇學生或導師。');
      const existing = data.id ? findById(state.suite.announcements, data.id) : null;
      const payload = { title: String(data.title).trim(), content: String(data.content).trim(), type: data.type,
        audience: selectedMode === 'all' ? '所有人' : selectedRecipients.includes('students') && selectedRecipients.includes('tutors') ? '學生及導師' : selectedRecipients.includes('students') ? '學生' : '導師',
        audienceMode: selectedMode, recipients: selectedRecipients, courseNames: selectedCourses,
        birthMonth: selectedRecipients.includes('students') ? String(data.birthMonth || '') : '', images: [...state.announcementImages],
        pinned: data.pinned === 'on', status: 'active', date: existing?.date || todayYmd(), createdAt: existing?.createdAt || new Date().toISOString() };
      const previous = existing ? { ...existing } : null;
      if (existing) Object.assign(existing, payload);
      else state.suite.announcements.push({ id: makeId(), ...payload });
      try { commit(existing ? '公告已更新' : '公告已發佈'); }
      catch (error) { if (existing) Object.assign(existing, previous); else state.suite.announcements.pop(); throw error; }
    };
    elements.formDialog.showModal();
    document.body.classList.add('modal-open');
  }

  function renderAnnouncementImagePreviews() {
    const row = document.querySelector('#announcement-upload-row');
    if (!row) return;
    row.querySelectorAll('.announcement-image-preview').forEach((node) => node.remove());
    state.announcementImages.forEach((url, index) => {
      const preview = document.createElement('div');
      preview.className = 'announcement-image-preview';
      const img = document.createElement('img'); img.src = url; img.alt = '已選圖片 ' + (index + 1);
      const remove = document.createElement('button'); remove.type = 'button'; remove.dataset.action = 'remove-announcement-image'; remove.dataset.index = String(index); remove.setAttribute('aria-label', '移除圖片 ' + (index + 1)); remove.textContent = '×';
      preview.append(img, remove); row.append(preview);
    });
    document.querySelector('#announcement-image-count').textContent = state.announcementImages.length;
    row.querySelector('.announcement-upload-add').hidden = state.announcementImages.length >= 5;
  }

  function openAnnouncementImage(noticeId, index) {
    const notice = findById(state.suite.announcements, noticeId);
    const images = Array.isArray(notice?.images) ? notice.images.filter((url) => typeof url === 'string' && url.startsWith('data:image/')) : [];
    if (!images.length) return;
    state.announcementViewer = { images, index: Math.max(0, Math.min(images.length - 1, Number(index) || 0)) };
    updateAnnouncementImageViewer();
    elements.announcementImageDialog.showModal();
    document.body.classList.add('modal-open');
  }

  function updateAnnouncementImageViewer() {
    const viewer = state.announcementViewer;
    if (!viewer) return;
    elements.announcementImageFull.src = viewer.images[viewer.index];
    elements.announcementImageFull.alt = '公告圖片 ' + (viewer.index + 1) + '，共 ' + viewer.images.length + ' 張';
    elements.announcementImagePosition.textContent = (viewer.index + 1) + ' / ' + viewer.images.length;
    elements.announcementImagePrevious.hidden = viewer.images.length < 2;
    elements.announcementImageNext.hidden = viewer.images.length < 2;
  }

  async function compressAnnouncementImage(file) {
    if (!file.type.startsWith('image/')) throw new Error('請選擇圖片檔案。');
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 1800 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.84, 0.7, 0.55, 0.4]) {
        const url = canvas.toDataURL('image/jpeg', quality);
        if (url.length * 0.75 < 1024 * 1024) return url;
      }
      throw new Error('圖片無法壓縮至 1 MB，請選擇較小的圖片。');
    } finally { image.close(); }
  }

  function upsertCollection(name, data, payload, label) {
    const collection = state.suite[name];
    const existing = data.id ? findById(collection, data.id) : null;
    if (existing) Object.assign(existing, payload);
    else collection.push({ id: makeId(), ...payload });
    commit(label + (existing ? "已更新" : "已新增"));
  }

  async function imageFileToDataUrl(file) {
    if (file.size > 1024 * 1024) throw new Error("圖片超過 1MB，請先縮小圖片。");
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("無法讀取圖片。"));
      reader.readAsDataURL(file);
    });
  }

  function markComplete(student) {
    if (student.remaining <= 0) {
      showToast("堂數已用完，請先記錄收款");
      return openMessage(student, "payment");
    }
    if (!window.confirm("確認 " + student.name + " 已完成 " + formatLongDate(student.nextDate) + " 的課堂並扣一堂？")) return;
    student.remaining -= 1;
    const course = courseForStudent(student);
    const tutor = findById(state.suite.accounts, student.tutorId);
    student.history.unshift({
      id: makeId(), type: "completed", lessonDate: student.nextDate, lessonTime: student.nextTime || student.time,
      tutorId: student.tutorId || "", courseId: student.courseId || "", durationMinutes: Number(course && course.duration) || 60,
      roomId: student.roomId || "", roomName: locationNameForId(student.roomId, student.roomName),
      hourlyRateAtCompletion: Number(tutor && tutor.hourlyRate) || 0, createdAt: new Date().toISOString()
    });
    student.nextDate = nextRecurringAfter(student.nextDate, student.weekday);
    student.nextTime = student.time;
    student.history = student.history.slice(0, 100);
    commit("課堂已完成，堂數已扣減");
  }

  function cancelLesson(student) {
    if (!window.confirm("確認取消 " + student.name + " 的下一堂？本次不會扣堂。")) return;
    student.history.unshift({ id: makeId(), type: "cancelled", lessonDate: student.nextDate, lessonTime: student.nextTime || student.time,
      roomId: student.roomId || "", roomName: locationNameForId(student.roomId, student.roomName), createdAt: new Date().toISOString() });
    student.nextDate = nextRecurringAfter(student.nextDate, student.weekday);
    student.nextTime = student.time;
    student.history = student.history.slice(0, 100);
    commit("課堂已取消，沒有扣堂");
  }

  function openMessage(student, type) {
    if (!student) return;
    state.messageStudentId = student.id;
    state.messageType = type || "lesson";
    elements.messageTitle.textContent = student.name + "｜提醒訊息";
    document.querySelectorAll("[data-message-type]").forEach((button) => button.classList.toggle("is-active", button.dataset.messageType === state.messageType));
    updateMessageText();
    elements.messageDialog.showModal();
    document.body.classList.add("modal-open");
  }

  function messageDate(value) {
    const date = parseDate(value);
    return date.getFullYear() + "年" + (date.getMonth() + 1) + "月" + date.getDate() + "日（" + WEEKDAYS[date.getDay()] + "）";
  }

  function upcomingMessageBookings(student) {
    const bookings = state.suite.lessonBookings.filter((booking) => booking.studentIds?.includes(student.id) &&
      validDate(booking.date) && booking.date >= todayYmd() && lessonRecord(booking, student.id).status === "pending")
      .sort((a, b) => (a.date + (a.studentSlots?.[student.id]?.start || a.start)).localeCompare(b.date + (b.studentSlots?.[student.id]?.start || b.start)));
    if (!bookings.length && !student.bookingManaged && nextScheduledDate(student) >= todayYmd()) {
      bookings.push({ date: nextScheduledDate(student), start: student.nextTime || student.time,
        end: "", roomId: student.roomId, roomName: student.roomName });
    }
    return bookings;
  }

  function messageLessonFee(student) {
    const bookings = state.suite.lessonBookings.filter((booking) => booking.studentIds?.includes(student.id))
      .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
    for (const booking of bookings) {
      const fee = lessonFeeAmount(student, booking, { feeSelections: booking.studentFeeSelections || {} });
      if (fee !== null && Number.isFinite(fee)) return fee;
    }
    const history = (student.history || []).filter((item) => item.type === "completed" && item.lessonFee != null && Number.isFinite(Number(item.lessonFee)))
      .sort((a, b) => String(b.lessonDate || "").localeCompare(String(a.lessonDate || "")))[0];
    if (history) return Number(history.lessonFee);
    const prices = (student.enrollments || []).map((item) => Number(item.netFee)).filter(Number.isFinite);
    return prices.length === 1 ? prices[0] : null;
  }

  function messageRecipient(student) {
    if (!isMinorAge(student.ageGroup)) return student.name;
    const name = student.guardianName || student.name;
    return /(媽媽|爸爸|家長|先生|小姐|太太)$/.test(name) ? name : name + "家長";
  }

  function updateMessageText() {
    const student = findById(state.students, state.messageStudentId);
    if (!student) return;
    if (state.messageType === "payment") {
      const remaining = Math.max(0, Number(student.remaining) || 0);
      const overdue = Math.max(0, Number(student.unpaidLessons) || 0);
      const fee = messageLessonFee(student);
      const bookings = state.suite.lessonBookings.filter((item) => item.studentIds?.includes(student.id) && validDate(item.date))
        .sort((a, b) => b.date.localeCompare(a.date));
      const lastDate = bookings.find((item) => item.date >= todayYmd())?.date || "";
      const recipient = messageRecipient(student);
      const subject = isMinorAge(student.ageGroup) ? student.name + "嘅課堂" : "你嘅課堂";
      const lines = [recipient + "你好，", "提醒你，" + subject + (overdue ? "目前有 " + overdue + " 堂費用尚未繳付。" : "目前尚餘 " + remaining + " 堂預繳課堂。")];
      if (overdue) {
        const charged = (student.history || []).filter((item) => item.type === "completed")
          .sort((a, b) => String(b.lessonDate || "").localeCompare(String(a.lessonDate || ""))).slice(0, overdue);
        const known = charged.length === overdue && charged.every((item) => item.lessonFee != null && Number.isFinite(Number(item.lessonFee)));
        lines.push(known ? "未付課堂費用合共 " + formatMoney(charged.reduce((sum, item) => sum + Number(item.lessonFee), 0), 2) + "，請立即清繳。" : "請立即清繳尚欠課堂費用；金額請與負責人核對。");
      } else if (remaining === 0) {
        lines.push(fee === null ? "請預繳未來 8 堂課堂費用；每堂金額請與負責人確認。" :
          "請預繳未來 8 堂課堂費用：" + formatMoney(fee, 2) + " × 8 堂 = " + formatMoney(fee * 8, 2) + "。");
      } else lines.push("請喺最後一堂" + (lastDate ? "（" + messageDate(lastDate) + "）" : "") + "完成前繳付下期課堂費用，以保留上課時段。");
      lines.push("建議付款方法：FPS 9288 3320。", "其他方法：PayMe、7-11 二維碼入數、WeChat、Alipay；請聯絡負責人索取資料。", "謝謝！");
      elements.messageText.value = lines.join("\n\n");
    } else {
      const siblings = student.parentAccountEmail ? state.students.filter((item) => item.parentAccountEmail === student.parentAccountEmail) : [student];
      const lessons = siblings.map((item) => ({ student: item, booking: upcomingMessageBookings(item)[0] })).filter((item) => item.booking)
        .sort((a, b) => (a.booking.date + a.booking.start).localeCompare(b.booking.date + b.booking.start));
      if (!lessons.length) {
        elements.messageText.value = messageRecipient(student) + "你好，目前未有已編排嘅未來課堂；請與負責人確認上課日期、時間同泳池。";
        return;
      }
      elements.messageText.value = messageRecipient(student) + "你好，提醒你" + (isMinorAge(student.ageGroup) ? "小朋友" : "") + "嚟緊上堂安排：\n\n" +
        lessons.map(({ student: item, booking }) => {
          const slot = booking.studentSlots?.[item.id] || booking;
          const pool = locationNameForId(booking.roomId, booking.roomName) || "泳池地點待確認";
          return item.name + "：" + messageDate(booking.date) + " " + slot.start + (slot.end ? "–" + slot.end : "") + "，" + pool + "。";
        }).join("\n") + "\n\n如需改期，請提早通知。謝謝！";
    }
  }

  function showReceipt(payment) {
    const student = findById(state.students, payment.studentId);
    const company = state.suite.settings.companyProfile || {};
    const companyName = company.legalChinese || company.legalEnglish || company.centerChinese || company.centerEnglish || state.suite.settings.brandName;
    const paymentConfirmed = cloudBase?.suite?.payments?.some(row => row.id === payment.id && cloudEqual(row, payment));
    if (state.loggedIn && state.role === "admin" && !paymentConfirmed) {
      showToast("此收款尚未獲雲端確認；請先同步，避免發出重複收據。");
      checkCloudData(true);
      return;
    }
    elements.receiptContent.innerHTML = '<div id="receipt-company-logo"></div><h3>' + escapeHtml(companyName) + "</h3><p>收據 " + escapeHtml(payment.receiptNo) + "</p>" +
      receiptLine("收款日期", payment.date) + receiptLine("學生", student ? student.name : payment.studentName) + receiptLine("套票堂數", payment.lessons + " 堂") +
      receiptLine("付款方式", payment.method) + receiptLine("備註", payment.note || "—") + '<div class="receipt-line total"><span>合計</span><strong>' + formatMoney(payment.amount) + "</strong></div>" +
      (company.receiptTerms ? '<p class="receipt-terms">' + escapeHtml(company.receiptTerms) + '</p>' : '') + '<div id="receipt-company-stamp"></div>';
    elements.receiptDialog.showModal();
    for (const [group, target] of [["companyLogos", "receipt-company-logo"], ["stamps", "receipt-company-stamp"]]) {
      const item = (company.assets?.[group] || []).find((asset) => asset.id === company.defaults?.[group]);
      if (!item) continue;
      window.AdminAuth.brandAsset("read", { id: item.id }).then((result) => {
        const holder = document.getElementById(target);
        if (holder) holder.innerHTML = '<img class="receipt-brand-image" alt="' + escapeHtml(item.name) + '" src="data:' + escapeHtml(result.mime) + ';base64,' + result.image + '">';
      }).catch(() => {});
    }
    document.body.classList.add("modal-open");
  }

  function receiptLine(label, value) {
    return '<div class="receipt-line"><span>' + escapeHtml(label) + "</span><strong>" + escapeHtml(value) + "</strong></div>";
  }

  function commit(message) {
    saveAll();
    closeForm();
    if (state.currentModule) renderModule();
    else renderShell();
    showToast(message);
  }

  function closeForm() {
    if (elements.formDialog.open) elements.formDialog.close();
    elements.formDialog.classList.remove("student-dialog", "announcement-dialog");
    elements.formFields.classList.remove("student-form-fields");
    state.formHandler = null;
    document.body.classList.remove("modal-open");
  }

  elements.formDialog.addEventListener("cancel", (event) => {
    if (!state.bookingLocationReturn) return;
    event.preventDefault();
    closeForm();
    returnToBookingFromPoolForm();
  });

  function deleteFrom(collectionName, id, label) {
    if (!window.confirm("確定刪除這項" + label + "？")) return;
    state.suite[collectionName] = state.suite[collectionName].filter((item) => item.id !== id);
    commit(label + "已刪除");
  }

  async function exportData() {
    const payload = { version: 2, exportedAt: new Date().toISOString(), students: state.students, suite: state.suite };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const filename = "swim-class-balance-backup-" + todayYmd() + ".json";
    if (typeof File !== 'undefined' && typeof navigator.share === 'function') {
      const file = new File([blob], filename, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: '泳堂管家備份' }); showToast('備份已匯出'); return; }
        catch (error) { if (error?.name === 'AbortError') return; }
      }
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    showToast("備份檔已下載");
  }

  async function importData(file) {
    if (cloudBusy) return showToast("正在同步，請稍後匯入。");
    try {
      const payload = JSON.parse(await file.text());
      if (!payload || !Array.isArray(payload.students) || !payload.suite) throw new Error("檔案格式不正確。");
      if (!window.confirm("匯入會取代目前瀏覽器內所有泳堂管家資料，是否繼續？")) return;
      cloudEnabled = false;
      hadLocalDataAtStartup = true;
      cloudMarker = null;
      cloudBase = null;
      clearTimeout(cloudSaveTimer);
      localStorage.removeItem(CLOUD_KEY);
      state.students = payload.students;
      state.suite = { ...defaultSuite(), ...payload.suite, settings: { ...defaultSuite().settings, ...(payload.suite.settings || {}) } };
      clearLegacyRooms();
      clearIncompleteCourses();
      reconcileExistingFamilies();
      commit("備份已匯入");
    } catch (error) {
      showToast(error.message || "無法匯入備份");
    } finally {
      elements.importData.value = "";
    }
  }

  function resetData() {
    if (cloudBusy) return showToast("正在同步，請稍後重設。");
    if (!window.confirm("這會清除目前瀏覽器內所有學生、課堂、付款及設定，而且不能復原。確定繼續？")) return;
    cloudEnabled = false;
    hadLocalDataAtStartup = true;
    cloudMarker = null;
    cloudBase = null;
    clearTimeout(cloudSaveTimer);
    localStorage.removeItem(CLOUD_KEY);
    state.students = [];
    state.suite = defaultSuite();
    commit("所有本機資料已重設");
  }

  let toastTimer;
  function showToast(message) {
    clearTimeout(toastTimer);
    elements.toast.textContent = message;
    elements.toast.classList.add("is-visible");
    toastTimer = setTimeout(() => elements.toast.classList.remove("is-visible"), 2600);
  }

  document.addEventListener("click", async (event) => {
    if (!state.loggedIn) return;
    if (Date.now() < suppressLessonDragClickUntil && event.target.closest(".timeline-card")) return;
    const button = event.target.closest("button");
    if (!button) {
      const historyRow = event.target.closest(".student-history-row[data-booking-id]");
      if (historyRow) return openHistoryBooking(historyRow.dataset.bookingId);
      const studentCard = event.target.closest(".student-profile-trigger");
      if (state.currentModule === "people" && studentCard && !event.target.closest("summary, a, input, select, textarea, details[open]")) {
        openStudentProfile(findById(state.students, studentCard.dataset.studentId));
        return;
      }
      const column = event.target.closest(".timeline-day-column");
      const card = column?.closest(".timeline-card");
      if (state.currentModule !== "schedule" || !card || Date.now() < suppressTimelineClickUntil) return;
      const rect = column.getBoundingClientRect();
      const openHour = Number(card.dataset.openHour);
      const totalHours = Number(card.dataset.totalHours);
      if (!rect.height || !Number.isFinite(openHour) || !Number.isFinite(totalHours) || !column.dataset.date) return;
      const slotMinutes = timelineSlotMinutes(state.scheduleZoom);
      const totalSlots = totalHours * 60 / slotMinutes;
      const position = Math.max(0, Math.min(rect.height - 0.001, event.clientY - rect.top));
      const start = openHour * 60 + Math.min(totalSlots - 1, Math.floor(position / rect.height * totalSlots)) * slotMinutes;
      openQuickLesson({ date: column.dataset.date, start: minutesText(start), end: minutesText(Math.min(start + 60, 1440)) });
      return;
    }
    if (button.dataset.close) {
      if (button.dataset.close === "lesson-detail-dialog" && state.lessonDetailReturnStudentId) {
        document.querySelector("#lesson-detail-dialog").close();
        const studentId = state.lessonDetailReturnStudentId;
        state.lessonDetailReturnStudentId = "";
        return openStudentHistory(findById(state.students, studentId));
      }
      if (button.dataset.close === "history-absence-dialog") state.historyPendingAbsence = null;
      if (button.dataset.close === "history-add-dialog") {
        document.querySelector("#history-add-dialog").close();
        return openStudentHistory(findById(state.students, state.historyStudentId));
      }
      if (button.dataset.close === "form-dialog" && state.bookingLocationReturn) {
        closeForm();
        return returnToBookingFromPoolForm();
      }
      if (button.dataset.close === "form-dialog" && state.bookingStudentReturn) {
        closeForm();
        state.bookingStudentReturn = false;
        renderBookingChoices();
        renderBookingCalendar();
        renderBookingDates();
        elements.bookingDialog.showModal();
        document.body.classList.add("modal-open");
        return;
      }
      if (button.dataset.close === "tutor-dialog") {
        elements.tutorDialog.close();
        document.body.classList.toggle("modal-open", elements.bookingDialog.open || elements.formDialog.open);
        return;
      }
      document.querySelector("#" + button.dataset.close)?.close();
      document.body.classList.toggle("modal-open", elements.formDialog.open);
      return;
    }
    if (button.dataset.module) return openModule(button.dataset.module);
    if (button.dataset.messageType) {
      state.messageType = button.dataset.messageType;
      document.querySelectorAll("[data-message-type]").forEach((item) => item.classList.toggle("is-active", item === button));
      return updateMessageText();
    }

    const action = button.dataset.action;
    if (["open-billing-preview","exit-billing-preview"].includes(action)) return openModule("payments");
    if (action === "edit-student-profile") {
      const student = findById(state.students, elements.studentProfileDialog.dataset.studentId);
      if (!student) return;
      elements.studentProfileDialog.close();
      return openStudentForm(student);
    }
    const id = button.dataset.id;
    if (action === "student-booking-no" || action === "student-booking-yes") {
      elements.studentBookingPromptDialog.close();
      document.body.classList.remove("modal-open");
      openModule(action === "student-booking-yes" ? "schedule" : "people");
      if (action === "student-booking-yes") openQuickLesson();
      return;
    }
    if (action === "exit-student-import") {
      elements.studentImportDialog.close();
      document.body.classList.remove("modal-open");
      return showHome();
    }
    if (action === "show-guide") {
      showHome();
      const guide = document.querySelector(".setup-guide");
      guide.open = true;
      guide.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (action === "tutor-attendance" && state.role === "tutor") {
      button.disabled = true;
      try {
        await window.AdminAuth.markTutorAttendance(button.dataset.lessonId, button.dataset.studentId, button.dataset.value);
        state.tutorPortal = await window.AdminAuth.getTutorPortal();
        renderTutorPortal();
        showToast("點名已儲存，待管理員核對。");
      } catch (error) { button.disabled = false; showToast(error.message || "未能儲存點名。"); }
      return;
    }
    if (action === "tutor-refresh" && state.role === "tutor") {
      try { state.tutorPortal = await window.AdminAuth.getTutorPortal(); renderTutorPortal(); }
      catch (error) { showToast(error.message || "未能更新導師資料。"); }
      return;
    }
    if (action === "parent-refresh" && state.role === "parent") {
      try { state.parentPortal = await window.AdminAuth.getParentPortal(); renderParentPortal(); }
      catch (error) { showToast(error.message || "未能更新課堂資料。"); }
      return;
    }
    if (action === "parent-preview" && state.role === "admin") return refreshParentFamilies();
    if (action === "parent-hide-credential" && state.role === "admin") {
      state.parentCredential = null;
      return renderModule();
    }
    if ((action === "parent-provision" || action === "parent-rotate-password") && state.role === "admin") {
      const family = state.parentFamilies.find((item) => item.familyId === id);
      if (!family || family.active !== (action === "parent-rotate-password")) return;
      const description = action === "parent-provision" ? "建立登入" : "重設密碼，原密碼會即時失效";
      if (!window.confirm("將為「" + family.guardian + "」及 " + family.students.map((item) => item.name).join("、") + " 嘅 " + family.email + " 帳戶" + description + "。此帳戶可查看呢個家庭嘅課堂資料；新密碼只顯示一次。確定？")) return;
      button.disabled = true;
      try {
        state.parentCredential = action === "parent-provision" ? await window.AdminAuth.provisionParent(id) : await window.AdminAuth.rotateParentPassword(id);
        await refreshParentFamilies();
      } catch (error) { button.disabled = false; showToast(error.message || "未能建立家長帳戶。"); }
      return;
    }
    if (action === "sync-tutor-portals" && state.role === "admin") {
      button.disabled = true;
      try {
        const items = buildTutorSnapshots();
        const result = await window.AdminAuth.syncTutors(items);
        state.tutorSyncStatus = "已同步 " + result.count + " 個導師登入電郵，時間：" + new Date().toLocaleString("zh-HK") + "。";
      } catch (error) { state.tutorSyncStatus = error.message || "同步失敗；雲端資料未更新。"; }
      if (state.currentModule === "accounts") renderModule();
      return;
    }
    if (action === "tutor-leave-status" && state.role === "admin") {
      button.disabled = true;
      try { await window.AdminAuth.updateTutorLeave(id, button.dataset.value); await refreshTutorLeaveRequests(); }
      catch (error) { button.disabled = false; showToast(error.message || "未能更新請假狀態。"); }
      return;
    }
    if (action === "refresh-attendance" && state.role === "admin") { await refreshTutorAttendance(); return; }
    if ((action === "attendance-decision" || action === "attendance-next-week") && state.role === "admin") {
      const item = state.tutorAttendance.find((row) => row.id === id);
      const review = button.closest(".attendance-review");
      const lesson = item && attendanceLessonDetails(item);
      if (!item || !lesson) return showToast("請先核對本機課堂。");
      const reason = review.querySelector('[name="reason"]').value.trim();
      const makeupDate = action === "attendance-next-week" ? formatYmd(addDays(parseDate(lesson.date), 7)) : review.querySelector('[name="makeupDate"]').value;
      const decision = action === "attendance-next-week" ? "makeup" : button.dataset.value;
      if (!reason) return showToast("請先填寫缺席原因。");
      if (decision === "makeup" && (!validDate(makeupDate) || makeupDate <= lesson.date)) return showToast("請選擇原課堂之後的補堂日期。");
      button.disabled = true;
      try { await window.AdminAuth.decideAttendance(id, decision, makeupDate, reason); await refreshTutorAttendance(); }
      catch (error) { button.disabled = false; showToast(error.message || "未能儲存決定。"); }
      return;
    }
    if (action === "attendance-apply" && state.role === "admin") {
      const item = state.tutorAttendance.find((row) => row.id === id);
      if (!item) return showToast("請更新點名紀錄。");
      button.disabled = true;
      try { await applyAttendanceRecord(item); }
      catch (error) { button.disabled = false; showToast(error.message || "未能套用點名。"); }
      return;
    }
    if (state.role === "tutor" && action !== "logout") return;
    if (action === "pick-lesson-time") return openTimePicker(button.dataset.target);
    if (action === "cancel-lesson-time") return elements.timePickerDialog.close();
    if (action === "confirm-lesson-time") return confirmTimePicker();
    if (action === "select-lesson-time") {
      state.timePicker[button.dataset.unit] = Number(button.dataset.value);
      normalizeTimePicker();
      return renderTimePicker();
    }
    if (action === "booking-add-tutor") return openTutorForm();
    if (action === "booking-add-group") {
      if (state.bookingDraft.groups.length < 5) state.bookingDraft.groups.push({ tutorIds: new Set(), courseId: "", courseName: "", ageGroup: "", classSize: "", studentIds: new Set(), filterPoolIds: new Set(), roomId: "", roomName: "" });
      return renderBookingChoices();
    }
    if (action === "booking-add-tutor") return openTutorForm(null);
    if (action === "booking-add-student") {
      elements.bookingDialog.close();
      state.bookingStudentReturn = true;
      return openStudentForm(null);
    }
    if (action === "booking-remove-group") {
      if (state.bookingDraft.groups.length > 1) state.bookingDraft.groups.splice(Number(button.dataset.group), 1);
      return renderBookingChoices();
    }
    if (action === "booking-tutor") {
      const group = state.bookingDraft.groups[Number(button.dataset.group)];
      if (!group) return;
      if (group.tutorIds.has(button.dataset.value)) group.tutorIds.delete(button.dataset.value);
      else if (group.tutorIds.size < 2) group.tutorIds.add(button.dataset.value);
      else return showToast("每班最多可選兩位導師");
      if (group.courseName && [...group.tutorIds].some((id) => !tutorCourseNames(findById(state.suite.accounts, id) || {}).some((name) => sameCourseValue(name, group.courseName)))) {
        group.courseId = ""; group.courseName = ""; group.studentIds.clear();
      }
      return renderBookingChoices();
    }
    if (action === "booking-course") {
      const group = state.bookingDraft.groups[Number(button.dataset.group)];
      if (!group) return;
      const selectedAgain = button.dataset.value === (group.courseId || (group.courseName ? "legacy-course" : ""));
      const course = selectedAgain ? null : displayCourses().find((item) => item.id === button.dataset.value);
      group.courseId = course?.id || ""; group.courseName = course?.name || "";
      group.ageGroup = course?.ageGroup || ""; group.classSize = course?.classSize || "";
      group.studentAreaId = ''; group.studentIds.clear();
      return renderBookingChoices();
    }
    if (action === "booking-student") {
      const group = state.bookingDraft.groups[Number(button.dataset.group)];
      if (!group) return;
      group.studentIds.add(button.dataset.value);
      return renderBookingChoices();
    }
    if (action === "booking-remove-student") {
      const group = state.bookingDraft.groups[Number(button.dataset.group)];
      if (!group) return;
      group.studentIds.delete(button.dataset.value);
      return renderBookingChoices();
    }
    if (action === "booking-filter-pool") {
      const group = state.bookingDraft.groups[Number(button.dataset.group)];
      if (!group) return;
      group.filterPoolIds.has(button.dataset.value) ? group.filterPoolIds.delete(button.dataset.value) : group.filterPoolIds.add(button.dataset.value);
      return renderBookingChoices();
    }
    if (action === "booking-location") {
      const group = state.bookingDraft.groups[Number(button.dataset.group)];
      if (!group) return;
      group.roomId = group.roomId === button.dataset.value ? "" : button.dataset.value;
      group.roomName = group.roomId === OTHER_POOL_OPTION ? "" : locationNameForId(group.roomId, "");
      return renderBookingChoices();
    }
    if (action === "booking-add-location") {
      const groupIndex = Number(button.dataset.group);
      const group = state.bookingDraft.groups[groupIndex];
      if (!group) return;
      state.bookingLocationReturn = { groupIndex };
      elements.bookingDialog.close();
      document.body.classList.remove("modal-open");
      openModule("rooms");
      return openPoolForm(null, group.roomName);
    }
    if (action === "booking-month") {
      const month = state.bookingDraft.month;
      state.bookingDraft.month = new Date(month.getFullYear(), month.getMonth() + Number(button.dataset.delta), 1);
      return renderBookingCalendar();
    }
    if (action === "booking-date") {
      if (Date.now() < suppressMonthClickUntil) return;
      const draft = state.bookingDraft, date = button.dataset.date;
      if (draft.baseDates[date]) { delete draft.baseDates[date]; delete draft.dates[date]; }
      else { draft.baseDates[date] = { ...draft.defaultSlot }; draft.dates[date] = { ...draft.defaultSlot }; }
      updateBookingRepeatDates(); renderBookingCalendar(); renderBookingDates(); renderBookingRepeat(); return;
    }
    if (action === "booking-clear-dates") {
      state.bookingDraft.dates = {};
      state.bookingDraft.baseDates = {};
      state.bookingDraft.repeatGenerated = [];
      renderBookingCalendar(); renderBookingDates(); renderBookingRepeat(); return;
    }
    if (action === "booking-repeat-day") {
      const repeat = state.bookingDraft.repeat, day = Number(button.dataset.day);
      if (repeat.days.has(day)) repeat.days.delete(day); else repeat.days.add(day);
      if (!repeat.slots[day]) repeat.slots[day] = { ...state.bookingDraft.defaultSlot };
      updateBookingRepeatDates(); renderBookingCalendar(); renderBookingDates(); renderBookingRepeat(); return;
    }
    if (action === "booking-repeat-count") {
      const repeat = state.bookingDraft.repeat;
      repeat.count = Math.max(1, Math.min(52, repeat.count + Number(button.dataset.delta)));
      updateBookingRepeatDates(); renderBookingCalendar(); renderBookingDates(); renderBookingRepeat(); return;
    }
    if (action === "edit-booking") {
      const booking = findById(state.suite.lessonBookings, id);
      return booking && openLessonDetail(booking);
    }
    if (action === "student-history") return openStudentHistory(findById(state.students, id));
    if (action === "history-add-lesson") {
      const bounds = historyBookingBounds(state.historyStudentId);
      const next = document.querySelector("#history-add-next");
      const previous = document.querySelector("#history-add-previous");
      next.textContent = bounds ? historyAddLabel(bounds.last, 1) : "暫未有已編排課堂";
      previous.textContent = bounds ? historyAddLabel(bounds.first, -1) : "暫未有最早課堂可供補錄";
      next.disabled = previous.disabled = !bounds;
      document.querySelector("#student-history-dialog").close();
      document.querySelector("#history-add-dialog").showModal();
      return;
    }
    if (action === "history-add-choice") {
      const studentId = state.historyStudentId;
      document.querySelector("#history-add-dialog").close();
      if (!studentId) return;
      if (button.dataset.value === "other") return openQuickLesson(null, studentId);
      const bounds = historyBookingBounds(studentId);
      const booking = button.dataset.value === "next" ? bounds?.last : bounds?.first;
      if (!booking) return;
      openBookingForm({ date: formatYmd(addDays(parseDate(booking.date), button.dataset.value === "next" ? 7 : -7)), start: booking.start, end: booking.end, studentId });
      return;
    }
    if (action === "student-invoice") {
      const student = findById(state.students, id);
      return student && openBillingForStudent(student);
    }
    if (action === "history-open-booking") return openHistoryBooking(id);
    if (action === "history-mark-present") {
      const booking = findById(state.suite.lessonBookings, id);
      const current = booking && lessonRecord(booking, button.dataset.studentId);
      return markHistoryAttendance(id, button.dataset.studentId, current?.status === "present" ? "pending" : "present", current?.status !== "present", false);
    }
    if (action === "history-mark-absent") {
      const booking = findById(state.suite.lessonBookings, id);
      const current = booking && lessonRecord(booking, button.dataset.studentId);
      if (current?.status === "absent") return markHistoryAttendance(id, button.dataset.studentId, "pending", false, false);
      state.historyPendingAbsence = { bookingId: id, studentId: button.dataset.studentId };
      document.querySelector("#history-absence-dialog").showModal();
      document.body.classList.add("modal-open");
      return;
    }
    if (action === "history-absence-choice") {
      const pending = state.historyPendingAbsence;
      if (!pending) return;
      state.historyPendingAbsence = null;
      document.querySelector("#history-absence-dialog").close();
      return markHistoryAttendance(pending.bookingId, pending.studentId, "absent", button.dataset.value === "deduct", button.dataset.value === "leave");
    }
    if (action === "lesson-detail-edit") {
      const booking = findById(state.suite.lessonBookings, state.lessonDetail?.bookingId);
      document.querySelector("#lesson-detail-dialog").close();
      const returnStudentId = state.lessonDetailReturnStudentId;
      state.lessonDetailReturnStudentId = "";
      return booking && openBookingForm(booking, booking, returnStudentId);
    }
    if (action === "lesson-detail-save") return saveLessonDetail();
    if (action === "lesson-discount-open") return openLessonDiscountDialog();
    if (action === "lesson-discount-cancel") {
      if (state.lessonDetail) state.lessonDetail.discountWorking = null;
      document.querySelector("#lesson-discount-dialog").close();
      return;
    }
    if (action === "lesson-discount-confirm") return confirmLessonDiscount();
    if (action === "lesson-advance-open") return openLessonAdvanceDialog();
    if (action === "lesson-advance-cancel") {
      if (state.lessonDetail) state.lessonDetail.advanceWorking = null;
      document.querySelector("#lesson-advance-dialog").close(); return;
    }
    if (action === "lesson-advance-confirm") return confirmLessonAdvance();
    if (action === "lesson-advance-add") {
      const draft = state.lessonDetail;
      if (!draft?.advanceWorking || !findById(state.students, id)) return;
      draft.advanceStudentId = id;
      document.querySelector("#lesson-advance-type-content").innerHTML = lessonAdvanceTypes.map(([type, label]) =>
        '<button type="button" data-action="lesson-advance-type" data-value="' + type + '">' + label + '</button>').join('');
      document.querySelector("#lesson-advance-type-dialog").showModal(); return;
    }
    if (action === "lesson-advance-type-cancel") { document.querySelector("#lesson-advance-type-dialog").close(); return; }
    if (action === "lesson-advance-type") {
      const draft = state.lessonDetail, type = button.dataset.value;
      if (!draft?.advanceWorking || !lessonAdvanceLabel(type) || !draft.advanceStudentId) return;
      (draft.advanceWorking[draft.advanceStudentId] ||= []).push({ type, description: "", amount: "" });
      document.querySelector("#lesson-advance-type-dialog").close();
      renderLessonAdvanceDialog(); return;
    }
    if (action === "lesson-discount-reason") {
      const working = state.lessonDetail?.discountWorking?.[id];
      if (!working || !["class", "trial"].includes(button.dataset.value) || !(Number(working.amount) > 0)) return;
      working.reason = button.dataset.value;
      renderLessonDiscountDialog();
      return;
    }
    if (action === "lesson-balance-toggle") {
      const expanded = state.lessonDetail?.expanded;
      if (!expanded) return;
      expanded.has(id) ? expanded.delete(id) : expanded.add(id);
      return renderLessonDetail();
    }
    if (action === "lesson-fee-edit") {
      state.lessonDetail?.feeEditing.add(id);
      return renderLessonDetail();
    }
    if (action === "lesson-fee-clear") {
      delete state.lessonDetail?.feeSelections[id];
      state.lessonDetail?.feeEditing.delete(id);
      return renderLessonDetail();
    }
    if (action === "lesson-fee-select") {
      const booking = findById(state.suite.lessonBookings, state.lessonDetail?.bookingId);
      const student = findById(state.students, id);
      const option = booking && student && lessonFeeOptions(student, booking).find((item) => item.key === button.dataset.value);
      if (!option) return;
      state.lessonDetail.feeSelections[id] = { enrollmentId: option.key, courseName: bookingCourseForStudent(booking, id).courseName,
        classSize: option.enrollment.classSize || "", ageGroup: option.enrollment.ageGroup || "", fee: option.fee };
      state.lessonDetail.feeEditing.delete(id);
      return renderLessonDetail();
    }
    if (action === "lesson-invoice") {
      const booking = findById(state.suite.lessonBookings, state.lessonDetail?.bookingId);
      const student = findById(state.students, id);
      return student && openBillingForStudent(student);
    }
    if (action === "lesson-status") {
      const record = state.lessonDetail?.attendance[id];
      if (!record) return;
      const nextStatus = record.status === button.dataset.value ? "pending" : button.dataset.value;
      if (nextStatus !== "absent" && record.makeupBookingId) {
        if (!window.confirm("改變點名狀態會取消已安排的補堂預約。確定繼續？")) return;
        state.lessonDetail.cancelMakeupBookingId = record.makeupBookingId;
      }
      record.status = nextStatus;
      record.deduct = nextStatus === "present";
      if (nextStatus !== "absent") record.leave = false;
      if (nextStatus !== "absent" && state.lessonDetail.makeupStudentId === id) state.lessonDetail.makeupStudentId = "";
      return renderLessonDetail();
    }
    if (action === "lesson-makeup") {
      const draft = state.lessonDetail;
      const record = draft?.attendance[id];
      if (!record || record.status !== "absent") return;
      if (draft.makeupStudentId === id) {
        if (record.makeupBookingId) {
          if (!window.confirm("確定取消已安排的補堂預約？儲存後該補堂日期及時間會移除。")) return;
          draft.cancelMakeupBookingId = record.makeupBookingId;
        }
        draft.makeupStudentId = "";
      } else {
        draft.makeupStudentId = id;
        record.deduct = false;
        if (draft.cancelMakeupBookingId === record.makeupBookingId) draft.cancelMakeupBookingId = "";
        const existing = findById(state.suite.lessonBookings, record.makeupBookingId);
        draft.makeupDate = existing?.date || draft.makeupDate || "";
        draft.makeupStart = existing?.start || draft.makeupStart;
        draft.makeupEnd = existing?.end || draft.makeupEnd;
        draft.makeupMonth = parseDate(draft.makeupDate || formatYmd(addDays(parseDate(findById(state.suite.lessonBookings, draft.bookingId).date), 1)));
      }
      return renderLessonDetail();
    }
    if (action === "lesson-makeup-month" && state.lessonDetail?.makeupStudentId) {
      const month = state.lessonDetail.makeupMonth;
      state.lessonDetail.makeupMonth = new Date(month.getFullYear(), month.getMonth() + Number(button.dataset.delta), 1);
      return renderLessonDetail();
    }
    if (action === "lesson-makeup-date" && state.lessonDetail?.makeupStudentId) {
      if (Date.now() < suppressLessonCalendarClickUntil) return;
      const booking = findById(state.suite.lessonBookings, state.lessonDetail.bookingId);
      if (!booking || !validDate(button.dataset.date) || button.dataset.date <= booking.date) return;
      state.lessonDetail.makeupDate = button.dataset.date;
      return renderLessonDetail();
    }
    if (action === "cancel-editing-booking") return cancelBooking(findById(state.suite.lessonBookings, state.bookingDraft?.editingId));
    if (action === "complete-booking") return openLessonDetail(findById(state.suite.lessonBookings, id));
    if (action === "cancel-booking") return cancelBooking(findById(state.suite.lessonBookings, id));
    if (action === "booking-message") {
      const booking = findById(state.suite.lessonBookings, id);
      const student = booking && findById(state.students, booking.studentIds[0]);
      return student && openMessage(student, "lesson");
    }
    if (action === "go-home") return showHome();
    if (action === "logout") {
      state.loggedIn = false;
      showLoggedOut(true);
      return window.AdminAuth?.signOut();
    }
    if (action === "schedule-mode") { state.scheduleMode = button.dataset.value; return renderModule(); }
    if (action === "schedule-display") { state.scheduleDisplay = state.scheduleDisplay === "list" ? "calendar" : "list"; return renderModule(); }
    if (action === "schedule-zoom") { state.scheduleZoom = Math.max(50, Math.min(200, state.scheduleZoom + Number(button.dataset.delta))); return renderModule(); }
    if (action === "schedule-hours") return openScheduleHours();
    if (action === "schedule-select-date") {
      if (button.closest(".month-calendar") && Date.now() < suppressMonthClickUntil) return;
      if (button.closest(".week-swipe-view") && Date.now() < suppressMonthClickUntil) return;
      state.scheduleDate = button.dataset.date;
      if (button.closest(".month-calendar")) state.scheduleMode = "week";
      return renderModule();
    }
    if (action === "schedule-shift") {
      const current = parseDate(state.scheduleDate || todayYmd());
      const amount = Number(button.dataset.delta);
      if (state.scheduleMode === "month") { current.setDate(1); current.setMonth(current.getMonth() + amount); }
      else current.setDate(current.getDate() + amount * (state.scheduleMode === "week" ? 7 : 1));
      state.scheduleDate = formatYmd(current);
      return renderModule();
    }
    if (action === "course-menu") {
      state.courseMenuOpen = !state.courseMenuOpen;
      elements.courseTopMenu.hidden = !state.courseMenuOpen;
      elements.courseMoreButton.setAttribute("aria-expanded", String(state.courseMenuOpen));
      return;
    }
    if (action === "people-menu") { state.peopleMenuOpen = !state.peopleMenuOpen; return renderModule(); }
    if (action === "location-menu") { state.locationMenuOpen = !state.locationMenuOpen; return renderModule(); }
    if (action === "people-filter") {
      state.peopleFilter = button.dataset.value;
      state.peopleTab = state.peopleFilter === "tutors" ? "tutors" : "students";
      state.peopleMenuOpen = false;
      return renderModule();
    }
    if (action === "people-tab") { state.peopleTab = button.dataset.value; state.peopleFilter = state.peopleTab === "tutors" ? "tutors" : "all"; return renderModule(); }
    if (action === "people-layout") { state.peopleLayout = state.peopleLayout === "table" ? "cards" : "table"; return renderModule(); }
    if (action === "people-select-student") { state.selectedStudentId = id; state.expandedStudentId = null; return renderModule(); }
    if (action === 'toggle-student-details') {
      const student = findById(state.students, id);
      const holder = elements.moduleContent.querySelector('.people-selected-detail');
      if (!student || !holder) return;
      state.expandedStudentId = state.expandedStudentId === id ? null : id;
      holder.innerHTML = studentDetailHtml(student);
      holder.querySelector('.people-desktop-expand')?.focus();
      return;
    }
    if (action === 'student-lesson-history') return openStudentHistory(findById(state.students, id));
    if (state.currentModule === "people" && state.peopleMenuOpen) {
      state.peopleMenuOpen = false;
      document.querySelector(".people-mobile-menu")?.setAttribute("hidden", "");
      elements.peopleMoreButton.setAttribute("aria-expanded", "false");
    }
    if (action === "manual-filter") { state.manualFilter = button.dataset.value; return renderModule(); }
    if (action === "student-add-course") {
      const form = elements.dynamicForm;
      const rows = studentEnrollmentDrafts(form);
      if (rows.length < 4) renderStudentEnrollments(form, rows.concat({ courseName: "", classSize: "", firstDate: "", discount: "" }));
      return;
    }
    if (action === "student-add-lesson") {
      const picker = button.closest(".student-course-card")?.querySelector("[data-course-date]");
      const date = picker?.value || "";
      if (!validDate(date)) {
        showToast("請先選擇首堂日期。");
        picker?.focus();
        return;
      }
      openQuickLesson({ date, start: "09:00", end: "10:00" });
      return;
    }
    if (action === "student-quick-add") {
      const student = findById(state.students, id);
      if (!student) return;
      openQuickLesson(null, student.id);
      return;
    }
    if (action === "student-remove-course") {
      const rows = studentEnrollmentDrafts(elements.dynamicForm);
      rows.splice(Number(button.dataset.index), 1);
      renderStudentEnrollments(elements.dynamicForm, rows);
      return;
    }
    if (action === "add-student") return openStudentForm();
    if (action === "add-tutor") return openTutorForm();
    if (action === "import-students") return openStudentImport();
    if (action === "edit-student") return openStudentForm(findById(state.students, id));
    if (action === "delete-student") {
      const student = findById(state.students, id);
      if (student && window.confirm("確定永久刪除 " + student.name + " 的學生資料及課堂紀錄？此操作不會刪除已存在的收款或收據。")) {
        state.suite.lessonBookings = state.suite.lessonBookings.map((booking) => ({ ...booking, studentIds: booking.studentIds.filter((studentId) => studentId !== id) }))
          .filter((booking) => booking.studentIds.length);
        state.students = state.students.filter((item) => item.id !== id);
        commit("學生已刪除");
      }
      return;
    }
    if (action === "complete-lesson") {
      const student = findById(state.students, id);
      return student?.bookingManaged ? openLessonDetail(state.suite.lessonBookings.find((item) => item.studentIds.includes(id) && item.date === student.nextDate)) : markComplete(student);
    }
    if (action === "cancel-lesson") {
      const student = findById(state.students, id);
      return student?.bookingManaged ? cancelBooking(state.suite.lessonBookings.find((item) => item.studentIds.includes(id) && item.date === student.nextDate)) : cancelLesson(student);
    }
    if (action === "reschedule") {
      const student = findById(state.students, id);
      const booking = student?.bookingManaged && state.suite.lessonBookings.find((item) => item.studentIds.includes(id) && item.date === student.nextDate);
      return booking ? openBookingForm(booking, booking) : openLessonForm(student);
    }
    if (action === "prepare-message") return openMessage(findById(state.students, id), button.dataset.type);
    if (action === "review-families") return reviewExistingFamilies();
    if (action === "add-lesson") return openQuickLesson();
    if (action === "select-course-name") {
      state.courseSelection = { name: sameCourseValue(state.courseSelection.name, button.dataset.value) ? "" : button.dataset.value, ageGroup: "", classSize: "" };
      return renderModule();
    }
    if (action === "select-course-ageGroup") {
      state.courseSelection.ageGroup = sameCourseValue(state.courseSelection.ageGroup, button.dataset.value) ? "" : button.dataset.value;
      state.courseSelection.classSize = "";
      return renderModule();
    }
    if (action === "select-course-classSize") {
      state.courseSelection.classSize = sameCourseValue(state.courseSelection.classSize, button.dataset.value) ? "" : button.dataset.value;
      return renderModule();
    }
    if (action === "add-course" || action === "import-courses") {
      state.courseMenuOpen = false;
      elements.courseTopMenu.hidden = true;
      elements.courseMoreButton.setAttribute("aria-expanded", "false");
      return action === "add-course" ? openCourseForm() : openCourseImport();
    }
    if (action === "download-course-template") return downloadCourseTemplate();
    if (action === "course-reference-preview") return previewCourseImport(window.SwimCourseImport.referenceRows);
    if (action === "save-reference-course") return saveReferenceCourse(id);
    if (action === "edit-course") return openCourseForm(findById(state.suite.courses, id));
    if (action === "toggle-course") {
      const item = findById(state.suite.courses, id); if (!item) return;
      item.active = item.active === false; return commit("課程狀態已更新");
    }
    if (action === "delete-course") return deleteCourse(id);
    if (action === "select-location-pool") {
      const poolType = button.dataset.poolType || "public";
      state.locationSelection = { pool: state.locationSelection.pool === button.dataset.value && state.locationSelection.poolType === poolType ? "" : button.dataset.value, poolType, place: "" };
      return renderModule();
    }
    if (action === "select-location-place") {
      state.locationSelection.place = state.locationSelection.place === button.dataset.value ? "" : button.dataset.value;
      return renderModule();
    }
    if (action === "add-pool") return openPoolForm();
    if (action === "import-locations") return openLocationImport();
    if (action === "manage-locations") return openLocationManage();
    if (action === "manage-pool") return openLocationManage(button.dataset.value, button.dataset.poolType);
    if (action === "edit-pool-location") return openPoolForm(findById(state.suite.poolLocations, id));
    if (action === "delete-pool-location") return deletePoolLocation(findById(state.suite.poolLocations, id));
    if (action === "download-location-template") return downloadLocationTemplate();
    if (action === "location-reference-preview") return previewLocationImport(window.SwimLocationImport.referenceRows);
    if (action === "add-payment") return openBillingForStudent();
    if (action === "payment-for-student") return openBillingForStudent(findById(state.students, id));
    if (action === "view-receipt") return openBillingForStudent();
    if (action === "print-receipt") return window.print();
    if (action === "add-manual") return openManualForm();
    if (action === "edit-manual") return openManualForm(findById(state.suite.manualItems, id));
    if (action === "delete-manual") return deleteFrom("manualItems", id, "手冊紀錄");
    if (action === "add-account") return openAccountForm(null, false);
    if (action === "edit-account") return openAccountForm(findById(state.suite.accounts, id));
    if (action === "toggle-account") {
      const item = findById(state.suite.accounts, id); item.status = item.status === "active" ? "inactive" : "active"; return commit("帳戶狀態已更新");
    }
    if (action === "delete-account") return deleteFrom("accounts", id, "帳戶");
    if (action === "add-product") return openProductForm();
    if (action === "edit-product") return openProductForm(findById(state.suite.products, id));
    if (action === "toggle-product") {
      const item = findById(state.suite.products, id); item.status = item.status === "live" ? "draft" : "live"; return commit("產品狀態已更新");
    }
    if (action === "delete-product") return deleteFrom("products", id, "產品");
    if (action === "add-announcement") return openAnnouncementForm();
    if (action === "edit-announcement") return openAnnouncementForm(findById(state.suite.announcements, id));
    if (action === 'open-announcement-image') return openAnnouncementImage(id, button.dataset.index);
    if (action === 'announcement-image-previous' || action === 'announcement-image-next') {
      const viewer = state.announcementViewer;
      if (!viewer) return;
      viewer.index = (viewer.index + (action === 'announcement-image-next' ? 1 : -1) + viewer.images.length) % viewer.images.length;
      return updateAnnouncementImageViewer();
    }
    if (action === "remove-announcement-image") {
      state.announcementImages.splice(Number(button.dataset.index), 1);
      return renderAnnouncementImagePreviews();
    }
    if (action === "pin-announcement") {
      const item = findById(state.suite.announcements, id);
      if (!item) return;
      item.pinned = !item.pinned;
      return commit(item.pinned ? "公告已置頂" : "已取消置頂");
    }
    if (action === "toggle-announcement") {
      const item = findById(state.suite.announcements, id); item.status = item.status === "active" ? "draft" : "active"; return commit("公告狀態已更新");
    }
    if (action === "delete-announcement") return deleteFrom("announcements", id, "公告");
    if (action === "export-data") return exportData();
    if (action === "cloud-check") { await checkCloudData(true); await checkAppVersion(); return; }
    if (action === "cloud-recovery-export") return exportRecoverySnapshot();
    if (action === "cloud-upload") return manualCloudSync("upload");
    if (action === "cloud-download") return manualCloudSync("download");
    if (action === "import-data") return elements.importData.click();
    if (action === "reset-data") return resetData();
    if (action === "copy-contact") {
      await navigator.clipboard.writeText(document.querySelector("#contact-message").value);
      return showToast("查詢訊息已複製");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (elements.announcementImageDialog.open && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const viewer = state.announcementViewer;
      if (viewer?.images.length > 1) {
        viewer.index = (viewer.index + (event.key === "ArrowRight" ? 1 : -1) + viewer.images.length) % viewer.images.length;
        updateAnnouncementImageViewer();
      }
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && event.target.matches?.(".student-history-row[data-booking-id]")) {
      event.preventDefault();
      openHistoryBooking(event.target.dataset.bookingId);
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && event.target.matches?.(".student-profile-trigger") && state.currentModule === "people") {
      event.preventDefault();
      openStudentProfile(findById(state.students, event.target.dataset.studentId));
    }
  });

  elements.dynamicForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    elements.dynamicForm.querySelectorAll("[data-time-input]").forEach(normalizeTimeInput);
    if (elements.formDialog.classList.contains("student-dialog")) validateStudentRecordDate(elements.dynamicForm, true, true);
    if (!elements.dynamicForm.reportValidity() || !state.formHandler) return;
    elements.formError.textContent = "";
    elements.formSubmit.disabled = true;
    try {
      const data = Object.fromEntries(new FormData(elements.dynamicForm).entries());
      await state.formHandler(data, elements.dynamicForm);
    } catch (error) {
      elements.formError.textContent = error.message || "未能儲存，請檢查資料。";
    } finally {
      elements.formSubmit.disabled = false;
    }
  });

  document.addEventListener("submit", async (event) => {
    if (event.target.id !== "tutor-leave-form" || state.role !== "tutor") return;
    event.preventDefault();
    const form = event.target;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const button = form.querySelector('button[type="submit"]');
    const errorNode = form.querySelector("#tutor-leave-error");
    button.disabled = true;
    errorNode.textContent = "";
    try {
      await window.AdminAuth.requestTutorLeave(data.get("startDate"), data.get("endDate"), data.get("reason"));
      state.tutorPortal = await window.AdminAuth.getTutorPortal();
      renderTutorPortal();
      showToast("請假申請已提交");
    } catch (error) {
      button.disabled = false;
      errorNode.textContent = error.message || "未能提交請假申請。";
    }
  });

  elements.tutorDialog.addEventListener("close", () => {
    if (elements.bookingDialog.open) renderBookingChoices();
    document.body.classList.toggle("modal-open", elements.bookingDialog.open || elements.formDialog.open);
  });

  elements.tutorForm.addEventListener("input", (event) => {
    if (event.target.name === "loginPassword") updateLoginPasswordFeedback(elements.tutorForm);
  });

  elements.tutorForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!elements.tutorForm.reportValidity()) return;
    const data = new FormData(elements.tutorForm);
    const name = String(data.get("name") || "").trim();
    const email = String(data.get("email") || "").trim().toLowerCase();
    const phone = String(data.get("phone") || "").trim();
    const hourlyRate = data.get("hourlyRate") === "" ? null : Number(data.get("hourlyRate"));
    const errorNode = document.querySelector("#tutor-form-error");
    const password = String(data.get("loginPassword") || "");
    const confirmation = String(data.get("loginPasswordConfirm") || "");
    if (password !== confirmation) { errorNode.textContent = "兩次輸入嘅密碼不一致。"; return; }
    if (password && !email) { errorNode.textContent = "請填寫導師電郵。"; return; }
    try { if (password) validateLoginPassword(password); }
    catch (error) { errorNode.textContent = error.message; return; }
    if (!name || (hourlyRate !== null && (!Number.isFinite(hourlyRate) || hourlyRate < 0))) { errorNode.textContent = "請檢查導師姓名及時薪。"; return; }
    const existing = data.get("id") ? findById(state.suite.accounts, data.get("id")) : null;
    const oldEmail = String(existing?.email || "").trim().toLowerCase();
    if (oldEmail && email !== oldEmail && !password) { errorNode.textContent = "更改導師登入電郵時，請同時設定新密碼，避免舊帳戶繼續使用。"; return; }
    if (!confirmTutorDuplicate("email", email, existing) || !confirmTutorDuplicate("phone", phone, existing)) return;
    if (password && !window.confirm("儲存後會即時建立或修改「" + email + "」嘅導師登入密碼；原有密碼會失效。共用呢個電郵嘅導師亦會用新密碼。確定？")) return;
    const payload = { id: existing ? existing.id : makeId(), role: "tutor", name, phone, email,
      hourlyRate, courseIds: data.getAll("courseIds"), availability: data.getAll("availability"), permissions: data.getAll("permission"),
      status: existing ? existing.status : "active" };
    if (existing) Object.assign(existing, payload);
    else state.suite.accounts.push(payload);
    saveAll();
    if (elements.tutorForm.elements.loginPassword) elements.tutorForm.elements.loginPassword.value = "";
    if (elements.tutorForm.elements.loginPasswordConfirm) elements.tutorForm.elements.loginPasswordConfirm.value = "";
    elements.tutorDialog.close();
    document.body.classList.toggle("modal-open", elements.bookingDialog.open || elements.formDialog.open);
    renderModule();
    if (elements.bookingDialog.open) renderBookingChoices();
    if (password) {
      try {
        await syncBeforeAccountChange();
        await window.AdminAuth.syncTutors(buildTutorSnapshots());
        const result = await window.AdminAuth.setTutorPassword(email, password, oldEmail);
        showToast("導師登入密碼已設定：" + result.email);
      } catch (error) {
        window.alert("導師資料已儲存，但登入密碼未能設定：" + (error.message || "請稍後重試。") + "\n請重新打開導師資料再試一次。");
      }
    } else showToast(existing ? "導師資料已更新；請同步導師工作台" : "導師已新增；請同步導師工作台");
  });

  document.addEventListener("input", (event) => {
    if (elements.formDialog.open && elements.formDialog.classList.contains("pool-location-form") && elements.dynamicForm.contains(event.target)) {
      const field = event.target.closest(".pool-floating");
      if (field) field.classList.toggle("is-filled", Boolean(event.target.value));
      if (event.target.name === "publicPool" || event.target.name === "privatePool") syncPoolFormFields();
    }
    if (elements.tutorDialog.open && elements.tutorForm.contains(event.target)) {
      const field = event.target.closest(".tutor-floating");
      if (field) field.classList.toggle("is-filled", Boolean(event.target.value));
    }
    if (elements.formDialog.open && elements.formDialog.classList.contains("student-dialog")) {
      const field = event.target.closest(".student-floating");
      if (field) field.classList.toggle("is-filled", Boolean(event.target.value));
      if (event.target.name === "birthMonth" || event.target.name === "birthYear") updateStudentAge(elements.dynamicForm);
      if (event.target.matches("[data-course-discount]")) {
        const card = event.target.closest(".student-course-card");
        const fee = Number(card.querySelector('input[readonly][type="number"]').value) || 0;
        card.querySelector(".student-net-fee strong").textContent = formatMoney(Math.max(0, fee - (Number(event.target.value) || 0)), 2);
      }
    }
    if (event.target.id === "location-name") {
      const submit = event.target.closest("form")?.querySelector('button[type="submit"]');
      if (submit) submit.disabled = !event.target.value.trim();
      return;
    }
    if (event.target.id === "people-search") {
      state.peopleSearch = event.target.value;
      document.querySelector("#people-results").innerHTML = peopleResultsHtml();
    }
  });

  document.addEventListener("focusin", (event) => {
    if (event.target.matches?.("[data-course-discount]")) event.target.placeholder = "HK$";
    if (event.target.id === "student-email-local") event.target.placeholder = "";
  });
  document.addEventListener("focusout", (event) => {
    if (event.target.matches?.("[data-course-discount]")) event.target.placeholder = "折扣優惠";
    if (event.target.id === "student-email-local") {
      const preview = document.querySelector("#student-number-preview")?.textContent || "";
      event.target.placeholder = /^[KA]\d{6}$/.test(preview) ? preview : "學生編號";
    }
    if (elements.tutorDialog.open && elements.tutorForm.contains(event.target) && ["email", "phone"].includes(event.target.name) && event.target.value.trim() && event.target.checkValidity()) {
      const existing = findById(state.suite.accounts, elements.tutorForm.elements.id.value);
      confirmTutorDuplicate(event.target.name, event.target.value.trim(), existing);
    }
  });

  elements.studentImportFile.addEventListener("change", () => {
    const file = elements.studentImportFile.files[0];
    if (file) previewStudentImport(file);
  });

  elements.courseImportFile.addEventListener("change", () => {
    const file = elements.courseImportFile.files[0];
    if (file) previewCourseFile(file);
  });

  elements.locationImportFile.addEventListener("change", () => {
    const file = elements.locationImportFile.files[0];
    if (file) previewLocationFile(file);
  });

  elements.courseImportConfirm.addEventListener("click", applyCourseImport);
  elements.locationImportConfirm.addEventListener("click", applyLocationImport);
  elements.studentImportSkipDuplicates.addEventListener("click", () => chooseStudentImportDuplicates("skip"));
  elements.studentImportIncludeDuplicates.addEventListener("click", () => chooseStudentImportDuplicates("include"));

  elements.studentImportConfirm.addEventListener("click", () => {
    if (!state.pendingStudentImport || !state.pendingStudentImport.length) return;
    const incoming = state.pendingStudentImport;
    const phones = new Set(incoming.map((student) => window.SwimPhone.normalizeExisting(student.whatsapp)).filter(Boolean));
    const familiesToLink = [];
    for (const phone of phones) {
      const members = [...state.students, ...incoming].filter((student) => window.SwimPhone.normalizeExisting(student.whatsapp) === phone);
      if (members.length < 2) continue;
      const names = members.map((student) => student.name + (student.studentNumber ? "（" + student.studentNumber + "）" : "")).join("、");
      if (!window.confirm("聯絡號碼 " + phone + " 亦用於 " + names + "。請確認佢哋係同一位家長／學員嘅資料？") ||
        !window.confirm("是否同意將 " + names + " 一併關聯到最早學生嘅登入名稱？")) {
        document.querySelector("#student-import-error").textContent = "請先修改重複聯絡號碼，或確認同一家庭後再匯入。";
        return;
      }
      familiesToLink.push(members);
    }
    const count = state.pendingStudentImport.length;
    const previousCounters = { ...state.suite.studentNumberCounters };
    const previousStudents = JSON.parse(JSON.stringify(state.students));
    state.students.push(...state.pendingStudentImport);
    familiesToLink.forEach(linkFamilyStudents);
    state.suite.studentNumberCounters = { ...state.suite.studentNumberCounters, ...(state.pendingStudentImportCounters || {}) };
    try { saveAll(); }
    catch {
      state.students = previousStudents;
      state.suite.studentNumberCounters = previousCounters;
      document.querySelector("#student-import-error").textContent = "瀏覽器儲存空間不足；未有匯入任何學員。請先備份現有資料。";
      return;
    }
    state.pendingStudentImport = null;
    state.pendingStudentImportCounters = null;
    state.pendingStudentImportOptions = null;
    elements.studentImportDialog.close();
    document.body.classList.remove("modal-open");
    renderModule();
    showToast("已匯入 " + count + " 位學員");
  });

  document.addEventListener("submit", (event) => {
    if (event.target.id === "quick-lesson-form") { event.preventDefault(); submitQuickLesson(); return; }
    if (event.target.id === "booking-form") { event.preventDefault(); saveBookingDraft(); return; }
    if (event.target.id === "schedule-hours-form") {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.target).entries());
      const openHour = Number(data.openHour);
      const closeHour = Number(data.closeHour);
      if (!Number.isInteger(openHour) || !Number.isInteger(closeHour) || closeHour <= openHour) {
        document.querySelector("#schedule-hours-error").textContent = "關閉時間必須遲於開放時間。";
        return;
      }
      state.suite.bookingOptions.openHour = openHour;
      state.suite.bookingOptions.closeHour = closeHour;
      saveAll();
      elements.scheduleHoursDialog.close();
      document.body.classList.remove("modal-open");
      renderModule();
      showToast("中心開放時間已儲存");
      return;
    }
    if (event.target.id !== "settings-form") return;
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.target).entries());
    Object.assign(state.suite.settings, {
      brandName: String(data.brandName || "").trim() || "泳堂管家",
      coachName: String(data.coachName || "").trim() || "教練",
      accountType: data.accountType,
      lowBalance: clampWhole(data.lowBalance, 0, 50, LOW_DEFAULT),
      theme: data.theme === "dark" ? "dark" : "light",
      contactEmail: String(data.contactEmail || "").trim(),
      contactPhone: String(data.contactPhone || "").trim()
    });
    settingsDraft = false;
    saveAll();
    renderShell();
    showToast("設定已儲存");
  });

  document.addEventListener("input", (event) => {
    const preference = event.target.dataset?.cloudPreference;
    if (preference && Object.prototype.hasOwnProperty.call(syncPreferences, preference)) {
      syncPreferences[preference] = Boolean(event.target.checked);
      localStorage.setItem(AUTO_KEY, JSON.stringify(syncPreferences));
      checkCloudData();
      checkAppVersion();
      return;
    }
    if (event.target.closest?.("#settings-form")) settingsDraft = true;
    if (syncStudentDatePicker(event.target)) return;
    if (state.lessonDetail && document.querySelector("#lesson-detail-dialog")?.open) {
      const advanceId = event.target.dataset.lessonAdvanceAmount || event.target.dataset.lessonAdvanceDescription;
      if (advanceId && state.lessonDetail.advanceWorking && document.querySelector("#lesson-advance-dialog")?.open) {
        const item = state.lessonDetail.advanceWorking[advanceId]?.[Number(event.target.dataset.index)];
        if (!item) return;
        if (event.target.dataset.lessonAdvanceAmount) {
          const clean = String(event.target.value).replace(/[^\d.]/g, "");
          const [whole, ...fraction] = clean.split(".");
          item.amount = fraction.length ? whole + "." + fraction.join("").slice(0, 2) : whole;
          event.target.value = item.amount;
        } else item.description = event.target.value;
        document.querySelector("#lesson-advance-error").textContent = "";
        return;
      }
      const discountId = event.target.dataset.lessonDiscountAmount;
      if (discountId && state.lessonDetail.discountWorking && document.querySelector("#lesson-discount-dialog")?.open) {
        const raw = String(event.target.value || "").trim();
        const previous = state.lessonDetail.discountWorking[discountId] || {};
        state.lessonDetail.discountWorking[discountId] = { amount: raw, reason: raw ? previous.reason || "" : "" };
        const reasons = document.getElementById("lesson-discount-reason-" + discountId);
        if (reasons) reasons.hidden = !(Number(raw) > 0);
        const warning = document.getElementById("lesson-discount-warning-" + discountId);
        const booking = findById(state.suite.lessonBookings, state.lessonDetail.bookingId);
        const student = findById(state.students, discountId);
        const fee = booking && student ? lessonFeeAmount(student, booking, state.lessonDetail) : null;
        if (warning) warning.textContent = Number(raw) > 0 && (fee === null || Number(raw) > fee) ? "折扣不能超過課堂費用。" : "";
        document.querySelector("#lesson-discount-error").textContent = "";
        return;
      }
      if (event.target.id === "lesson-detail-room") { state.lessonDetail.roomId = event.target.value; return; }
      if (event.target.id === "lesson-makeup-start") { state.lessonDetail.makeupStart = event.target.value; return; }
      if (event.target.id === "lesson-makeup-end") { state.lessonDetail.makeupEnd = event.target.value; return; }
      const noteId = event.target.dataset.lessonNote;
      if (noteId && state.lessonDetail.attendance[noteId]) { state.lessonDetail.attendance[noteId].note = event.target.value; return; }
      const deductId = event.target.dataset.lessonDeduct;
      if (deductId && state.lessonDetail.attendance[deductId]) {
        const record = state.lessonDetail.attendance[deductId];
        if (event.target.checked && record.makeupBookingId) {
          if (!window.confirm("扣除課堂會取消已安排的補堂預約。確定繼續？")) { event.target.checked = false; return; }
          state.lessonDetail.cancelMakeupBookingId = record.makeupBookingId;
        }
        record.deduct = event.target.checked;
        if (record.deduct) record.leave = false;
        if (record.deduct && state.lessonDetail.makeupStudentId === deductId) state.lessonDetail.makeupStudentId = "";
        renderLessonDetail();
        return;
      }
      const leaveId = event.target.dataset.lessonLeave;
      if (leaveId && state.lessonDetail.attendance[leaveId]) {
        const record = state.lessonDetail.attendance[leaveId];
        record.leave = event.target.checked;
        if (record.leave) record.deduct = false;
        renderLessonDetail();
        return;
      }
    }
    if (event.target.id === "quick-lesson-start") updateQuickEndFromStart(event.target.value);
    if (event.target.id === "quick-lesson-date") {
      document.querySelector("#quick-lesson-date-error").textContent = event.target.value && !studentRecordDateYmd(event.target.value) && event.target.value.length >= 11 ? "日期格式錯誤，請使用 DD-MMM-YYYY。" : "";
    }
    if (event.target.id === "booking-search" && state.bookingDraft) {
      state.bookingDraft.search = event.target.value;
      applyBookingSearch();
      renderBookingChoices();
    }
    if (event.target.matches?.("[data-booking-other-name]") && state.bookingDraft) {
      const group = state.bookingDraft.groups[Number(event.target.dataset.group)];
      if (group) group.roomName = event.target.value;
      event.target.parentElement?.classList.toggle("is-filled", Boolean(event.target.value));
      return;
    }
    const bookingRow = event.target.closest(".booking-date-row");
    if (bookingRow && state.bookingDraft) {
      const date = bookingRow.dataset.date;
      const slot = state.bookingDraft.dates[date];
      if (slot) {
        const field = event.target.id.startsWith("booking-end-") ? "end" : "start";
        slot[field] = event.target.value.trim();
        if (state.bookingDraft.baseDates[date]) state.bookingDraft.baseDates[date][field] = slot[field];
        const start = field === "start" ? normalizeEnteredTime(slot.start) : "";
        if (start && timeMinutes(start) + 60 <= 1440) {
          slot.end = minutesText(timeMinutes(start) + 60);
          document.getElementById("booking-end-" + date).value = slot.end;
          if (state.bookingDraft.baseDates[date]) state.bookingDraft.baseDates[date].end = slot.end;
        }
      }
    }
    if (event.target.name === "recordDate" && elements.formDialog.open && elements.formDialog.classList.contains("student-dialog")) {
      const value = event.target.value.trim();
      validateStudentRecordDate(elements.dynamicForm, value.length >= 10 || value.includes("/"));
    }
  });

  document.addEventListener("focusout", (event) => {
    if (event.target.id === "schedule-add-date" && pendingScheduleAddDate) {
      const date = pendingScheduleAddDate;
      pendingScheduleAddDate = "";
      // On iPhone, choosing a day fires change while the native calendar is still open.
      // Its Done button blurs the input; wait for that picker to close before opening a dialog.
      setTimeout(() => confirmScheduleAddDate(date), 120);
      return;
    }
    normalizeTimeInput(event.target);
    if (event.target.name === "recordDate" && elements.formDialog.open && elements.formDialog.classList.contains("student-dialog")) {
      validateStudentRecordDate(elements.dynamicForm, true, true);
    }
  });

  document.addEventListener("invalid", (event) => {
    if (event.target.name === "recordDate" && elements.formDialog.classList.contains("student-dialog")) {
      validateStudentRecordDate(elements.dynamicForm, true);
    }
  }, true);

  document.addEventListener("change", async (event) => {
    if (elements.formDialog.open && elements.formDialog.classList.contains("announcement-dialog")) {
      if (event.target.name === "audienceMode" || event.target.name === "recipients") {
        const form = elements.dynamicForm;
        const custom = form.elements.audienceMode.value === "custom";
        form.querySelector(".announcement-custom").hidden = !custom;
        form.querySelector(".announcement-student-options").hidden = !custom || !form.querySelector('input[name="recipients"][value="students"]').checked;
        return;
      }
      if (event.target.id === "announcement-image-file") {
        const files = [...event.target.files];
        event.target.value = "";
        if (files.length + state.announcementImages.length > 5) {
          elements.formError.textContent = "最多可加入 5 張圖片。";
          return;
        }
        elements.formSubmit.disabled = true;
        try {
          for (const file of files) state.announcementImages.push(await compressAnnouncementImage(file));
          renderAnnouncementImagePreviews();
          elements.formError.textContent = "";
        } catch (error) {
          elements.formError.textContent = error.message;
        } finally {
          elements.formSubmit.disabled = false;
        }
        return;
      }
    }
    if (syncStudentDatePicker(event.target)) return;
    if (state.bookingDraft && event.target.id === "booking-repeat-enabled") {
      state.bookingDraft.repeat.enabled = event.target.checked;
      updateBookingRepeatDates(); renderBookingCalendar(); renderBookingDates(); renderBookingRepeat(); return;
    }
    if (state.bookingDraft && event.target.id === "booking-repeat-interval") {
      state.bookingDraft.repeat.interval = Number(event.target.value);
      updateBookingRepeatDates(); renderBookingCalendar(); renderBookingDates(); renderBookingRepeat(); return;
    }
    if (state.bookingDraft && event.target.matches?.("[data-repeat-time]")) {
      const day = Number(event.target.dataset.day);
      state.bookingDraft.repeat.slots[day][event.target.dataset.repeatTime] = event.target.value;
      updateBookingRepeatDates(); renderBookingCalendar(); renderBookingDates(); renderBookingRepeat(); return;
    }
    if (event.target.id === "people-pool-filter") {
      state.peoplePool = event.target.value;
      document.querySelector("#people-results").innerHTML = peopleResultsHtml();
      return;
    }
    if (event.target.id === "quick-lesson-date-picker") {
      document.querySelector("#quick-lesson-date").value = formatStudentRecordDate(event.target.value);
      document.querySelector("#quick-lesson-date-error").textContent = "";
      return;
    }
    if (event.target.id === "quick-lesson-date") {
      const value = studentRecordDateYmd(event.target.value);
      if (value) {
        event.target.value = formatStudentRecordDate(value);
        document.querySelector("#quick-lesson-date-picker").value = value;
      }
      return;
    }
    if (elements.formDialog.open && elements.formDialog.classList.contains("student-dialog") && elements.dynamicForm.contains(event.target)) {
      const form = elements.dynamicForm;
      if (event.target.id === "student-photo-file") {
        const file = event.target.files[0];
        if (file) {
          if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) { elements.formError.textContent = "請選擇 PNG、JPG、WebP 或 GIF 圖片。"; return; }
          const input = event.target;
          elements.formSubmit.disabled = true;
          imageFileToDataUrl(file).then((url) => {
            if (!elements.formDialog.open || !elements.dynamicForm.contains(input)) return;
            state.studentFormPhoto = url;
            document.querySelector("#student-photo-preview").innerHTML = '<img src="' + escapeHtml(url) + '" alt="學生相片預覽">';
            elements.formError.textContent = "";
          }).catch((error) => { elements.formError.textContent = error.message; })
            .finally(() => { elements.formSubmit.disabled = false; });
        }
        return;
      }
      if (event.target.name === "birthMonth" || event.target.name === "birthYear") { updateStudentAge(form); return; }
      if (event.target.name === "recordDate") { validateStudentRecordDate(form, true, true); return; }
      if (event.target.name === "roomId") {
        document.querySelector("#student-location-label").textContent = event.target.value ? event.target.nextElementSibling.textContent : "";
        event.target.closest(".student-location-field").classList.toggle("is-filled", Boolean(event.target.value));
        document.querySelector("#student-location-picker").open = false;
        updateStudentOtherPoolField(form);
        return;
      }
      if (event.target.name === "ageGroup") { updateStudentForm(form, true); return; }
      if (event.target.name === "enrollmentStatus" || event.target.name === "enrollmentYear") { updateStudentForm(form); return; }
      if (event.target.matches("[data-course-name]")) {
        const rows = studentEnrollmentDrafts(form);
        const row = rows[Number(event.target.closest(".student-course-card").dataset.courseIndex)];
        row.classSize = "";
        row.originalFee = 0;
        row.discount = "";
        renderStudentEnrollments(form, rows);
        return;
      }
      if (event.target.matches("[data-course-size]")) { renderStudentEnrollments(form, studentEnrollmentDrafts(form)); return; }
    }
    if (event.target.id === "schedule-date") {
      if (validDate(event.target.value)) {
        state.scheduleDate = event.target.value;
        renderModule();
      }
      return;
    }
    if (event.target.id === "schedule-add-date") {
      if (validDate(event.target.value)) {
        if (window.matchMedia?.("(pointer: coarse)").matches) pendingScheduleAddDate = event.target.value;
        else confirmScheduleAddDate(event.target.value);
      } else {
        pendingScheduleAddDate = "";
      }
      return;
    }
    const option = event.target.dataset.bookingOption;
    if (!option) return;
    state.suite.bookingOptions[option] = event.target.type === "checkbox" ? event.target.checked : clampWhole(event.target.value, 0, 120, 0);
    saveAll();
    showToast("預約選項已儲存");
  });

  let suppressMonthClickUntil = 0;
  let suppressLessonCalendarClickUntil = 0;
  let lessonCalendarSwipe = null;
  const lessonDialog = document.querySelector("#lesson-detail-dialog");
  lessonDialog.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1 || !state.lessonDetail?.makeupStudentId || !event.target.closest?.(".lesson-makeup-calendar")) return;
    const touch = event.touches[0];
    lessonCalendarSwipe = { x: touch.clientX, y: touch.clientY, dx: 0, horizontal: false };
  }, { passive: true });
  lessonDialog.addEventListener("touchmove", (event) => {
    if (!lessonCalendarSwipe || event.touches.length !== 1) return;
    const dx = event.touches[0].clientX - lessonCalendarSwipe.x;
    const dy = event.touches[0].clientY - lessonCalendarSwipe.y;
    if (!lessonCalendarSwipe.horizontal && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { lessonCalendarSwipe = null; return; }
    if (!lessonCalendarSwipe.horizontal && (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(dy))) return;
    lessonCalendarSwipe.horizontal = true;
    lessonCalendarSwipe.dx = dx;
    event.preventDefault();
  }, { passive: false });
  const finishLessonCalendarSwipe = (event) => {
    if (!lessonCalendarSwipe || event.touches.length) return;
    const swipe = lessonCalendarSwipe;
    lessonCalendarSwipe = null;
    if (!swipe.horizontal) return;
    suppressLessonCalendarClickUntil = Date.now() + 450;
    if (Math.abs(swipe.dx) < 40 || !state.lessonDetail?.makeupStudentId) return;
    const month = state.lessonDetail.makeupMonth;
    state.lessonDetail.makeupMonth = new Date(month.getFullYear(), month.getMonth() + (swipe.dx > 0 ? -1 : 1), 1);
    renderLessonDetail();
  };
  lessonDialog.addEventListener("touchend", finishLessonCalendarSwipe, { passive: true });
  lessonDialog.addEventListener("touchcancel", () => { lessonCalendarSwipe = null; }, { passive: true });
  let monthSwipe = null;
  elements.moduleContent.addEventListener("touchstart", (event) => {
    if (state.currentModule !== "schedule" || state.scheduleMode !== "month" || state.scheduleDisplay !== "calendar" || event.touches.length !== 1) return;
    const calendar = event.target.closest?.(".month-calendar");
    const track = calendar?.querySelector(".month-swipe-track");
    if (!track) return;
    const touch = event.touches[0];
    monthSwipe = { track, startX: touch.clientX, startY: touch.clientY, startedAt: Date.now(), dx: 0, horizontal: false };
    track.style.transition = "none";
  }, { passive: true });
  elements.moduleContent.addEventListener("touchmove", (event) => {
    if (!monthSwipe) return;
    if (event.touches.length !== 1) {
      monthSwipe.track.style.transform = "translate3d(-100%, 0, 0)";
      monthSwipe = null;
      return;
    }
    const touch = event.touches[0];
    const dx = touch.clientX - monthSwipe.startX;
    const dy = touch.clientY - monthSwipe.startY;
    if (!monthSwipe.horizontal) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { monthSwipe = null; return; }
      if (Math.abs(dx) <= 8 || Math.abs(dx) <= Math.abs(dy)) return;
      monthSwipe.horizontal = true;
    }
    event.preventDefault();
    const width = monthSwipe.track.getBoundingClientRect().width;
    monthSwipe.dx = Math.max(-width, Math.min(width, dx));
    monthSwipe.track.style.transform = "translate3d(" + (-width + monthSwipe.dx) + "px, 0, 0)";
  }, { passive: false });
  const finishMonthSwipe = (event, cancelled = false) => {
    if (!monthSwipe || event.touches.length) return;
    const swipe = monthSwipe;
    monthSwipe = null;
    if (!swipe.horizontal) return;
    suppressMonthClickUntil = Date.now() + 400;
    const width = swipe.track.getBoundingClientRect().width;
    const speed = Math.abs(swipe.dx) / Math.max(1, Date.now() - swipe.startedAt);
    const shift = !cancelled && (Math.abs(swipe.dx) >= width * 0.25 || (Math.abs(swipe.dx) > 30 && speed > 0.45)) ? (swipe.dx > 0 ? -1 : 1) : 0;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let finished = false;
    const complete = () => {
      if (finished) return;
      finished = true;
      swipe.track.removeEventListener("transitionend", complete);
      if (!shift || !swipe.track.isConnected || state.currentModule !== "schedule" || state.scheduleMode !== "month") return;
      const current = parseDate(state.scheduleDate || todayYmd());
      state.scheduleDate = formatYmd(new Date(current.getFullYear(), current.getMonth() + shift, 1));
      renderModule();
    };
    swipe.track.addEventListener("transitionend", complete);
    swipe.track.style.transition = reducedMotion ? "none" : "transform 240ms cubic-bezier(.2,.8,.2,1)";
    swipe.track.style.transform = "translate3d(" + (shift < 0 ? 0 : shift > 0 ? -2 * width : -width) + "px, 0, 0)";
    if (reducedMotion) complete();
    else setTimeout(complete, 300);
  };
  elements.moduleContent.addEventListener("touchend", (event) => finishMonthSwipe(event), { passive: true });
  elements.moduleContent.addEventListener("touchcancel", (event) => finishMonthSwipe(event, true), { passive: true });

  function attachPagedSwipe(host, surfaceSelector, trackSelector, commit) {
    let gesture = null;
    let pendingFinish = null;
    host.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1) return;
      if (pendingFinish) pendingFinish();
      const surface = event.target.closest?.(surfaceSelector);
      const track = surface?.querySelector(trackSelector);
      if (!track || event.target.closest("input, select, textarea, .timeline-event")) return;
      const touch = event.touches[0];
      gesture = { track, revision: track.dataset.swipeRevision, x: touch.clientX, y: touch.clientY, dx: 0, started: Date.now(), horizontal: false };
      track.style.transition = "none";
    }, { passive: true });
    host.addEventListener("touchmove", (event) => {
      if (!gesture || event.touches.length !== 1) return;
      const dx = event.touches[0].clientX - gesture.x;
      const dy = event.touches[0].clientY - gesture.y;
      if (!gesture.horizontal && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { gesture = null; return; }
      if (!gesture.horizontal && (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy))) return;
      gesture.horizontal = true;
      event.preventDefault();
      const width = gesture.track.getBoundingClientRect().width;
      gesture.dx = Math.max(-width, Math.min(width, dx));
      gesture.track.style.transform = "translate3d(" + (-width + gesture.dx) + "px,0,0)";
    }, { passive: false });
    const finish = (event, cancelled) => {
      if (!gesture || event.touches?.length) return;
      const current = gesture;
      gesture = null;
      if (!current.horizontal) return;
      const width = current.track.getBoundingClientRect().width;
      const velocity = Math.abs(current.dx) / Math.max(1, Date.now() - current.started);
      const shift = !cancelled && (Math.abs(current.dx) >= width * .25 || (Math.abs(current.dx) > 30 && velocity > .45)) ? (current.dx > 0 ? -1 : 1) : 0;
      // touchmove is cancelled, so only guard the synthetic click from the
      // release itself; a deliberate tap on the new month stays responsive.
      suppressMonthClickUntil = Date.now() + (host === elements.bookingDialog ? 20 : 100);
      suppressTimelineClickUntil = Date.now() + 450;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      let done = false;
      const target = shift < 0 ? 0 : shift > 0 ? -2 * width : -width;
      const duration = shift ? Math.max(90, Math.min(260, Math.round(Math.abs(target - (-width + current.dx)) / Math.max(velocity, .6)))) : 180;
      const onTransitionEnd = (event) => { if (event.target === current.track && event.propertyName === "transform") complete(); };
      const complete = () => {
        if (done) return;
        done = true;
        if (pendingFinish === complete) pendingFinish = null;
        current.track.removeEventListener("transitionend", onTransitionEnd);
        if (current.revision !== current.track.dataset.swipeRevision) return;
        current.track.style.transition = "none";
        current.track.style.transform = "";
        if (shift && current.track.isConnected) commit(shift);
      };
      pendingFinish = complete;
      current.track.addEventListener("transitionend", onTransitionEnd);
      current.track.style.transition = reduced ? "none" : "transform " + duration + "ms cubic-bezier(.2,.8,.2,1)";
      current.track.style.transform = "translate3d(" + target + "px,0,0)";
      if (reduced) complete(); else setTimeout(complete, duration + 60);
    };
    host.addEventListener("touchend", (event) => finish(event, false), { passive: true });
    host.addEventListener("touchcancel", (event) => finish(event, true), { passive: true });
  }
  attachPagedSwipe(elements.moduleContent, ".week-swipe-view", ".week-swipe-track", (shift) => {
    state.scheduleDate = formatYmd(addDays(parseDate(state.scheduleDate), shift * 7));
    renderModule();
  });
  attachPagedSwipe(elements.bookingDialog, ".booking-calendar-viewport", ".booking-calendar-track", (shift) => {
    const month = state.bookingDraft.month;
    state.bookingDraft.month = new Date(month.getFullYear(), month.getMonth() + shift, 1);
    renderBookingCalendar();
  });

  let schedulePinch = null;
  const touchDistance = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  const touchesInsideCard = (touches, card) => {
    const bounds = card.getBoundingClientRect();
    return [...touches].every((touch) => touch.clientX >= bounds.left && touch.clientX <= bounds.right && touch.clientY >= bounds.top && touch.clientY <= bounds.bottom);
  };
  elements.moduleContent.addEventListener("touchstart", (event) => {
    if (state.currentModule !== "schedule" || state.scheduleMode !== "week" || state.scheduleDisplay !== "calendar" || event.touches.length !== 2) return;
    const card = event.target.closest?.(".timeline-card");
    if (!card) return;
    if (!touchesInsideCard(event.touches, card)) return;
    schedulePinch = { card, distance: touchDistance(event.touches), zoom: state.scheduleZoom };
  }, { passive: true });
  elements.moduleContent.addEventListener("touchmove", (event) => {
    if (!schedulePinch || event.touches.length !== 2) return;
    event.preventDefault();
    if (!touchesInsideCard(event.touches, schedulePinch.card)) return;
    const zoom = Math.max(50, Math.min(200, schedulePinch.zoom + Math.round((touchDistance(event.touches) - schedulePinch.distance) / 4)));
    if (zoom === state.scheduleZoom) return;
    state.scheduleZoom = zoom;
    const hourHeight = timelineHourHeight(zoom);
    const card = schedulePinch.card;
    card.style.setProperty("--hour-height", hourHeight + "px");
    card.style.setProperty("--slot-height", hourHeight * timelineSlotMinutes(zoom) / 60 + "px");
    card.querySelector(".timeline-body").style.height = Number(card.dataset.totalHours) * hourHeight + "px";
    card.querySelector(".schedule-zoom span").textContent = zoom + "%";
  }, { passive: false });
  const finishSchedulePinch = (event) => {
    if (!schedulePinch || event.touches.length >= 2) return;
    schedulePinch = null;
    suppressTimelineClickUntil = Date.now() + 350;
    renderModule();
  };
  elements.moduleContent.addEventListener("touchend", finishSchedulePinch, { passive: true });
  elements.moduleContent.addEventListener("touchcancel", finishSchedulePinch, { passive: true });

  let lessonDrag;
  let suppressLessonDragClickUntil = 0;
  function beginLessonDrag(card, event) {
    if (!card || lessonDrag) return;
    const drag = { card, pointer: event.pointerId, x: event.clientX, y: event.clientY, offset: event.clientY - card.getBoundingClientRect().top };
    lessonDrag = drag;
    drag.timer = setTimeout(() => {
      if (!card.isConnected) return;
      drag.active = true;
      card.classList.add("is-dragging");
    }, 400);
  }

  elements.moduleContent.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" || !event.isPrimary || event.button !== 0) return;
    beginLessonDrag(event.target.closest(".timeline-event"), event);
  });

  function lessonTouchPoint(touch) {
    return { pointerId: "touch-" + touch.identifier, clientX: touch.clientX, clientY: touch.clientY };
  }

  elements.moduleContent.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1 || event.touches[0].identifier == null) return;
    beginLessonDrag(event.target.closest(".timeline-event"), lessonTouchPoint(event.touches[0]));
  }, { passive: true });

  elements.moduleContent.addEventListener("touchmove", (event) => {
    if (!lessonDrag) return;
    const touch = Array.from(event.changedTouches).find((item) => lessonTouchPoint(item).pointerId === lessonDrag?.pointer);
    if (!touch) return;
    const point = lessonTouchPoint(touch);
    if (event.touches.length !== 1) return finishLessonDrag(point, true);
    if (lessonDrag.active) {
      event.preventDefault();
      updateLessonDrop(lessonDrag, point);
    } else if (Math.hypot(point.clientX - lessonDrag.x, point.clientY - lessonDrag.y) > 12) {
      finishLessonDrag(point, true);
    }
  }, { passive: false });
  for (const type of ["touchend", "touchcancel"]) {
    document.addEventListener(type, (event) => {
      for (const touch of event.changedTouches) {
        const point = lessonTouchPoint(touch);
        if (point.pointerId === lessonDrag?.pointer && lessonDrag.active && event.cancelable) event.preventDefault();
        finishLessonDrag(point, type === "touchcancel");
      }
    }, { passive: false });
  }

  function updateLessonDrop(drag, event) {
    drag.marker?.remove();
    drag.drop = null;
    const column = document.elementFromPoint(event.clientX, event.clientY)?.closest(".timeline-day-column");
    const grid = drag.card.closest(".timeline-card");
    if (!column || !grid || column.closest(".timeline-card") !== grid) return;
    const rect = column.getBoundingClientRect();
    const minutes = Number(grid.dataset.totalHours) * 60;
    const offset = Math.max(0, Math.round((event.clientY - rect.top - drag.offset) / rect.height * minutes / 15) * 15);
    if (offset >= minutes) return;
    const start = minutesText(Number(grid.dataset.openHour) * 60 + offset);
    drag.drop = { date: column.dataset.date, start };
    drag.marker = document.createElement("span");
    drag.marker.className = "timeline-drop-marker";
    drag.marker.style.top = offset / minutes * 100 + "%";
    drag.marker.style.height = Math.min(drag.card.getBoundingClientRect().height, rect.height * (1 - offset / minutes)) + "px";
    drag.marker.textContent = start + " · " + (drag.card.querySelector("strong")?.textContent || "課堂");
    column.append(drag.marker);
  }

  function finishLessonDrag(event, cancelled) {
    const drag = lessonDrag;
    if (!drag || drag.pointer !== event.pointerId) return;
    lessonDrag = null;
    clearTimeout(drag.timer);
    if (!drag.active) return;
    if (!cancelled) updateLessonDrop(drag, event);
    drag.marker?.remove();
    drag.card.classList.remove("is-dragging");
    suppressLessonDragClickUntil = Date.now() + 350;
    if (!cancelled && drag.drop && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) {
      moveTimelineLesson(drag.card.dataset.action, drag.card.dataset.id, drag.drop.date, drag.drop.start);
    }
  }

  document.addEventListener("pointermove", (event) => {
    const drag = lessonDrag;
    if (!drag || drag.pointer !== event.pointerId) return;
    if (drag.active) updateLessonDrop(drag, event);
    else if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 8) finishLessonDrag(event, true);
  });
  document.addEventListener("pointerup", (event) => finishLessonDrag(event, false));
  document.addEventListener("pointercancel", (event) => finishLessonDrag(event, true));
  document.addEventListener("lostpointercapture", (event) => finishLessonDrag(event, true));
  elements.moduleContent.addEventListener("contextmenu", (event) => {
    if (event.target.closest(".timeline-event")) event.preventDefault();
  });

  document.addEventListener("touchstart", (event) => {
    // iOS can begin native page zoom before touchmove; cancel the second touch at the start.
    if (state.currentModule === "schedule" && event.touches.length > 1) event.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener("gesturestart", (event) => {
    if (state.currentModule === "schedule") event.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener("gesturechange", (event) => {
    if (state.currentModule === "schedule") event.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener("gestureend", (event) => {
    if (state.currentModule === "schedule") event.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener("touchmove", (event) => {
    if (state.currentModule === "schedule" && event.touches.length > 1) event.preventDefault();
  }, { passive: false });
  elements.moduleContent.addEventListener("wheel", (event) => {
    if (!event.ctrlKey || !event.deltaY || state.currentModule !== "schedule" || state.scheduleMode !== "week" || !event.target.closest(".timeline-card")) return;
    event.preventDefault();
    const next = Math.max(50, Math.min(200, state.scheduleZoom + (event.deltaY < 0 ? 10 : -10)));
    if (next === state.scheduleZoom) return;
    state.scheduleZoom = next;
    renderModule();
  }, { passive: false });

  for (const unit of ["hour", "minute"]) {
    document.querySelector(unit === "hour" ? "#lesson-time-hours" : "#lesson-time-minutes")
      .addEventListener("scroll", () => syncTimePickerScroll(unit), { passive: true });
  }

  elements.themeToggle.addEventListener("click", () => {
    state.suite.settings.theme = state.suite.settings.theme === "dark" ? "light" : "dark";
    saveAll();
    renderShell();
  });

  elements.bottomNav.addEventListener("mouseenter", () => document.body.classList.add("nav-expanded"));
  elements.bottomNav.addEventListener("mouseleave", () => document.body.classList.remove("nav-expanded"));
  elements.bottomNav.addEventListener("focusin", () => document.body.classList.add("nav-expanded"));
  elements.bottomNav.addEventListener("focusout", (event) => {
    if (!elements.bottomNav.contains(event.relatedTarget)) document.body.classList.remove("nav-expanded");
  });

  document.querySelector("#send-message").addEventListener("click", () => {
    const student = findById(state.students, state.messageStudentId);
    const phone = window.SwimPhone.normalizeExisting(student?.whatsapp);
    const message = elements.messageText.value.trim();
    if (!phone) { showToast("請先喺學生資料設定有效嘅國際聯絡號碼。"); return; }
    if (!message) { showToast("請先填寫訊息內容。"); return; }
    const url = window.SwimPhone.whatsappUrl(phone, message);
    window.open(url, "_blank", "noopener,noreferrer");
    showToast("已開啟 WhatsApp 草稿；請核對後自行發送。");
  });

  elements.importData.addEventListener("change", () => {
    const file = elements.importData.files[0];
    if (file) importData(file);
  });

  document.querySelectorAll(".modal").forEach((dialog) => {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog && !dialog.classList.contains("student-dialog")) {
        dialog.close();
        document.body.classList.toggle("modal-open", Boolean(document.querySelector("dialog[open]")));
      }
    });
    dialog.addEventListener("close", () => {
      document.body.classList.toggle("modal-open", Boolean(document.querySelector("dialog[open]")));
    });
  });
  elements.studentBookingPromptDialog.addEventListener("close", () => {
    document.body.classList.toggle("modal-open", Boolean(document.querySelector("dialog[open]")));
  });

  elements.formDialog.addEventListener("cancel", (event) => {
    if (elements.formDialog.classList.contains("student-dialog")) event.preventDefault();
  });

  elements.announcementImageDialog.addEventListener('close', () => {
    state.announcementViewer = null;
    elements.announcementImageFull.removeAttribute('src');
    document.body.classList.remove('modal-open');
  });

  elements.formDialog.addEventListener("cancel", (event) => {
    if (elements.formDialog.classList.contains("student-dialog")) event.preventDefault();
  });

  window.AdminAuth?.setOnExpired(() => {
    state.loggedIn = false;
    showLoggedOut(true);
    elements.adminLoginError.textContent = "登入已到期，請重新登入。";
  });

  if (typeof ResizeObserver === "function") {
    const loginLayoutObserver = new ResizeObserver(syncLoginViewport);
    loginLayoutObserver.observe(elements.loggedOutView);
    loginLayoutObserver.observe(elements.loggedOutView.querySelector(".auth-page"));
  }
  window.addEventListener?.("resize", syncLoginViewport);
  window.visualViewport?.addEventListener("resize", syncLoginViewport);

  async function completeCloudLogin(role, generation, restoredModule = null) {
      if (role === "tutor") {
        const portal = await window.AdminAuth.getTutorPortal();
        if (generation !== loginGeneration) return;
        state.tutorPortal = portal;
      } else if (role === "parent") {
        const portal = await window.AdminAuth.getParentPortal();
        if (generation !== loginGeneration) return;
        state.parentPortal = portal;
      } else {
        const catalog = await window.AdminAuth.getCatalog();
        if (generation !== loginGeneration) return;
        window.SwimCourseImport.setReferenceRows(catalog.courses);
        window.SwimLocationImport.setReferenceRows(catalog.locations);
        if (!hadPoolLocationsAtStartup) {
          state.suite.poolLocations = catalog.locations.map((row) => ({ id: makeId(), ...row }));
          saveAll();
        }
      }
      if (generation !== loginGeneration) return;
      state.role = role;
      state.loggedIn = true;
      loginGeneration += 1;
      elements.adminLoginForm.elements.password.value = "";
      renderShell();
      if (role === "admin") {
        if (restoredModule && moduleMeta[restoredModule]) openModule(restoredModule);
        await checkCloudData();
      }
      await checkAppVersion();
  }

  elements.adminLoginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const generation = loginGeneration;
    loginAttemptActive = true;
    const email = elements.adminLoginForm.elements.email.value.trim();
    const password = elements.adminLoginForm.elements.password.value;
    elements.adminLoginError.textContent = "";
    window.LoginUI?.setLoginBusy(true);
    try {
      if (!window.AdminAuth) throw new Error("登入服務尚未載入，請重新整理頁面。");
      const role = await window.AdminAuth.signIn(email, password) || "admin";
      if (generation !== loginGeneration) return;
      await completeCloudLogin(role, generation);
    } catch (error) {
      if (generation === loginGeneration) elements.adminLoginError.textContent = error.message || "登入失敗，請稍後再試。";
    } finally {
      loginAttemptActive = false;
      if (generation === loginGeneration || state.loggedIn) window.LoginUI?.setLoginBusy(false);
    }
  });

  const recovery = window.AdminAuth?.getRecoveryState?.();
  if (recovery?.active) {
    elements.adminLoginForm.hidden = true;
    elements.adminResetForm.hidden = false;
    window.AdminAuth.checkRecovery().then((valid) => {
      if (valid) return;
      elements.adminResetForm.hidden = true;
      elements.adminLoginForm.hidden = false;
      elements.adminLoginError.textContent = window.AdminAuth.getRecoveryState().error;
    });
  } else if (recovery?.error) {
    elements.adminLoginError.textContent = recovery.error;
  }

  elements.adminResetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = elements.adminResetForm.elements.newPassword.value;
    const confirmation = elements.adminResetForm.elements.confirmPassword.value;
    elements.adminResetError.textContent = "";
    if (password !== confirmation) {
      elements.adminResetError.textContent = "兩次輸入的密碼不一致。";
      return;
    }
    elements.adminResetSubmit.disabled = true;
    try {
      await window.AdminAuth.resetPassword(password);
      elements.adminResetForm.reset();
      elements.adminResetForm.hidden = true;
      elements.adminLoginForm.hidden = false;
      elements.adminLoginError.textContent = "密碼已更新，請使用新密碼登入。";
    } catch (error) {
      elements.adminResetError.textContent = error.message || "無法設定密碼，請稍後再試。";
    } finally {
      elements.adminResetSubmit.disabled = false;
    }
  });

  const studentTemplateLink = document.querySelector('#student-import-dialog a[download]');
  studentTemplateLink?.addEventListener("click", async (event) => {
    templateDownloadPending = true;
    templateWasHidden = false;
    elements.studentImportDialog.close();
    document.body.classList.remove("modal-open");
    showHome();
    let canShareTemplate = false;
    if (window.matchMedia?.("(max-width: 767px)").matches && !studentTemplateShareFailed && studentTemplateFile && navigator.share && navigator.canShare) {
      try { canShareTemplate = navigator.canShare({ files: [studentTemplateFile] }); }
      catch { canShareTemplate = false; }
    }
    if (canShareTemplate) {
      event.preventDefault();
      try { await navigator.share({ files: [studentTemplateFile] }); }
      catch (error) {
        if (error.name !== "AbortError") {
          studentTemplateFile = null;
          studentTemplateShareFailed = true;
          showToast("分享選單無法開啟；請重新開啟匯入，再按下載使用獨立頁面。");
        }
      }
      if (document.visibilityState === "visible") templateDownloadPending = false;
      return;
    }
    setTimeout(() => { if (!templateWasHidden) templateDownloadPending = false; }, 3000);
  });

  function logOutAfterMobileExit() {
    if (versionReloading || !window.matchMedia?.("(max-width: 767px)").matches || (!state.loggedIn && !loginAttemptActive) || templateDownloadPending) return;
    state.loggedIn = false;
    showLoggedOut(true);
    elements.adminLoginError.textContent = "離開 App 後請重新登入。";
    window.AdminAuth?.signOut();
  }

  if (typeof window.addEventListener === "function") window.addEventListener("pagehide", logOutAfterMobileExit);
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible") {
      if (templateDownloadPending) templateWasHidden = true;
      return;
    }
    if (templateWasHidden) {
      templateWasHidden = false;
      templateDownloadPending = false;
    }
    if (!state.loggedIn) return;
    await checkAppVersion();
    const generation = loginGeneration;
    if (!await window.AdminAuth.check() && state.loggedIn && generation === loginGeneration) {
      showLoggedOut(true);
      elements.adminLoginError.textContent = "登入已失效，請重新登入。";
    } else if (state.loggedIn && state.role === "admin" && generation === loginGeneration) {
      await checkCloudData();
    } else if (state.loggedIn && state.role === "parent" && generation === loginGeneration) {
      try { state.parentPortal = await window.AdminAuth.getParentPortal(); renderParentPortal(); }
      catch { /* Keep the last authorized view until the connection returns. */ }
    }
  });

  if (typeof window.addEventListener === "function") {
    const refresh = () => { if (state.loggedIn) { checkCloudData(); checkAppVersion(); } };
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", () => {
      if (state.loggedIn && state.role === "admin") setCloudStatus("已離線；本機變更保留，恢復網絡後自動同步。");
    });
    // Poll metadata only in the foreground. Online/focus events recover suspended mobile tabs.
    if (typeof window.setInterval === "function") {
      window.setInterval(() => { if (document.visibilityState !== "hidden") checkCloudData(); }, 10000);
      window.setInterval(() => { if (document.visibilityState !== "hidden") checkAppVersion(); }, 60000);
    }
  }

  if (typeof window.addEventListener === "function") window.addEventListener("message", (event) => {
    const frame = elements.moduleContent.querySelector(".month-pass-frame");
    if (event.origin !== location.origin || event.source !== frame?.contentWindow) return;
    if (event.data?.type === "month-pass:overlay" && state.loggedIn && state.role === "admin" && state.currentModule === "month-pass") {
      setMonthPassChrome(event.data.open === true);
      return;
    }
    if (event.data?.type === "month-pass:home" && state.loggedIn && state.role === "admin") return showHome();
    if (event.data?.type === "month-pass:asset-request" && state.loggedIn && state.role === "admin") {
      const name = event.data.name;
      window.AdminAuth.getMonthPassAsset(name).then((blob) => {
        if (frame.isConnected) frame.contentWindow.postMessage({ type: "month-pass:asset", name, blob }, location.origin);
      }).catch((error) => {
        if (frame.isConnected) frame.contentWindow.postMessage({ type: "month-pass:asset-error", name, message: error.message }, location.origin);
      });
    }
  });

  renderShell();
  if (!recovery?.active && !recovery?.error && window.AdminAuth?.resumeUpdate) {
    const generation = loginGeneration;
    window.AdminAuth.resumeUpdate().then(async saved => {
      if (!saved || generation !== loginGeneration || loginAttemptActive) return;
      await completeCloudLogin(saved.role, generation, saved.module);
    }).catch(() => { /* A failed handoff returns to the login screen. */ });
  }
})();
