(() => {
  "use strict";
  const dialog = document.querySelector("#company-profile-dialog");
  const form = document.querySelector("#company-profile-form");
  const fields = document.querySelector("#company-profile-fields");
  const fileInput = document.querySelector("#company-asset-file");
  const toggle = document.querySelector("#payment-settings-toggle");
  const menu = document.querySelector("#payment-settings-menu");
  const recordToggle = document.querySelector("#payment-record-top");
  const recordMenu = document.querySelector("#payment-record-menu");
  const paymentActions = document.querySelector("#payment-top-actions");
  const groups = {
    companyLogos: { title: "公司 logo", prefix: "Co Logo", limit: 10 },
    stamps: { title: "公司圓印", prefix: "Round logo", limit: 5 },
    centerLogos: { title: "公司水印 logo", prefix: "Watermark", limit: 5 }
  };
  let draft = {};
  let mode = "company";
  let pendingGroup = "";
  let pendingFile = null;
  let renameTarget = "";
  let busy = false;
  function syncVisibleViewport() {
    const viewport = window.visualViewport;
    dialog.style.setProperty("--company-visible-height", (viewport?.height || window.innerHeight) + "px");
    dialog.style.setProperty("--company-visible-top", (viewport?.offsetTop || 0) + "px");
  }
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  function setMenu(button, panel, opened) {
    panel.hidden = !opened;
    button.setAttribute("aria-expanded", String(opened));
  }
  function closeMenu() { setMenu(toggle, menu, false); }
  function closeRecordMenu() { setMenu(recordToggle, recordMenu, false); }
  function closePaymentMenus() { closeMenu(); closeRecordMenu(); }
  // Clicks inside the sandbox do not bubble into the parent document.
  window.addEventListener?.("blur", () => setTimeout(() => {
    if (document.activeElement?.classList?.contains("billing-workbench-frame")) closePaymentMenus();
  }, 0));
  new MutationObserver(() => {
    if (paymentActions.hidden) closePaymentMenus();
  }).observe(paymentActions, { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const openToggle = !recordMenu.hidden ? recordToggle : !menu.hidden ? toggle : null;
    if (!openToggle) return;
    closePaymentMenus();
    openToggle.focus();
  });
  function field(name, label, long = false, type = "text") {
    const value = escape(draft[name] || "");
    return '<label class="company-floating' + (value ? ' is-filled' : '') + '">' + (long
      ? '<textarea name="' + name + '" placeholder=" ">' + value + '</textarea>'
      : '<input type="' + type + '" name="' + name + '" value="' + value + '" placeholder=" ">') + '<span>' + label + '</span></label>';
  }
  function assetsHtml(group) {
    const config = groups[group];
    const records = draft.assets[group] || [];
    const rows = records.map((item) => '<div class="company-asset-row" data-id="' + escape(item.id) + '">' +
      (renameTarget === item.id ? '<input class="company-asset-rename-input" value="' + escape(item.name) + '" maxlength="80" aria-label="新圖片名稱"><button type="button" data-asset-rename-save="' + group + '" data-id="' + escape(item.id) + '">確認</button>' :
      '<button class="company-asset-link" type="button" data-asset-view="' + group + '" data-id="' + escape(item.id) + '">' + escape(item.name) + '</button>') +
      (draft.defaults[group] === item.id ? '<span class="company-default-tag">預設</span>' : '') +
      '<div class="company-asset-actions"><button type="button" class="company-asset-delete" data-asset-delete="' + group + '" data-id="' + escape(item.id) + '" aria-label="刪除' + escape(item.name) + '">▤</button>' +
      '<button type="button" data-asset-default="' + group + '" data-id="' + escape(item.id) + '">預設</button>' +
      '<button type="button" data-asset-rename="' + group + '" data-id="' + escape(item.id) + '" aria-label="修改' + escape(item.name) + '名稱">✎</button></div></div>').join("");
    const add = records.length < config.limit ? '<div class="company-asset-entry"><input type="text" data-asset-path="' + group + '" value="' + escape(draft.paths[group] || "") + '" placeholder="圖片位置或直接圖片網址" aria-label="' + config.title + '圖片位置"><button type="button" class="company-asset-upload" data-asset-add="' + group + '">' + (draft.paths[group] ? '上載' : '新增') + '</button></div>' : '';
    return '<section class="company-asset-section"><h3>' + config.title + ' <small>最多 ' + config.limit + ' 張，每張 1MB 以內</small></h3>' + rows + add + '</section>';
  }
  function render() {
    document.querySelector("#company-profile-title").textContent = mode === "company" ? "公司資料設定" : "收款設定";
    if (mode === "collection") {
      fields.innerHTML = '<div class="company-fields-stack">' + field("fps", "轉數快 FPS") + field("payme", "PayMe 收款資料") + field("wechat", "WeChat 收款資料") + field("alipay", "Alipay 收款資料") + '</div>';
      return;
    }
    fields.innerHTML = '<div class="company-fields-stack">' +
      field("legalChinese", "註冊公司全名 (中文)") + field("legalEnglish", "註冊公司全名 (英文)") +
      field("centerChinese", "教育中心名稱 (中文)") + field("centerEnglish", "教育中心名稱 (英文)") + '</div>' +
      Object.keys(groups).map(assetsHtml).join("") +
      '<div class="company-fields-stack">' + field("phone", "聯絡電話") + field("email", "公司電郵", false, "email") +
      field("address", "公司註冊地址") + field("website", "公司網址") +
      field("invoiceTerms", "帳單條款及細則", true) + field("receiptTerms", "收據條款及細則", true) + '</div>' +
      '<div id="company-asset-preview" class="company-asset-preview" hidden></div>';
  }
  function open(nextMode) {
    mode = nextMode;
    dialog.classList.toggle("standard-modal", mode === "company");
    renameTarget = "";
    const saved = window.SwimCompanyProfile.get();
    draft = { ...saved, assets: structuredClone(saved.assets || {}), defaults: { ...(saved.defaults || {}) }, paths: {} };
    for (const group of Object.keys(groups)) draft.assets[group] ||= [];
    for (const item of draft.assets.centerLogos) {
      item.name = item.name.replace(/^Center Logo ([1-5])$/, "Watermark $1");
    }
    render();
    syncVisibleViewport();
    dialog.showModal();
    document.body.classList.add("modal-open");
  }
  function close() { dialog.close(); document.body.classList.remove("modal-open"); pendingFile = null; }
  function rememberFields() {
    fields.querySelectorAll("[name]").forEach((input) => { draft[input.name] = input.value; });
    fields.querySelectorAll("[data-asset-path]").forEach((input) => { draft.paths[input.dataset.assetPath] = input.value; });
  }
  function persistDraft() {
    const { paths, ...profile } = draft;
    window.SwimCompanyProfile.save(profile);
  }
  function fileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () => reject(new Error("無法讀取圖片。"));
      reader.readAsDataURL(file);
    });
  }
  async function removePlainWhiteBackground(file) {
    if (file.type !== "image/jpeg" && file.type !== "image/png" && file.type !== "image/webp") return file;
    let bitmap;
    try { bitmap = await createImageBitmap(file); } catch { return file; }
    if (bitmap.width * bitmap.height > 4000000) { bitmap.close(); return file; }
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const width = canvas.width;
    const height = canvas.height;
    const data = pixels.data;
    const corners = [0, width - 1, (height - 1) * width, height * width - 1];
    if (!corners.every((index) => data[index * 4] > 245 && data[index * 4 + 1] > 245 && data[index * 4 + 2] > 245)) return file;
    const seen = new Uint8Array(width * height);
    const queue = [];
    for (let x = 0; x < width; x += 1) { queue.push(x, (height - 1) * width + x); }
    for (let y = 0; y < height; y += 1) { queue.push(y * width, y * width + width - 1); }
    for (let head = 0; head < queue.length; head += 1) {
      const index = queue[head];
      if (seen[index]) continue;
      seen[index] = 1;
      const offset = index * 4;
      if (data[offset] < 240 || data[offset + 1] < 240 || data[offset + 2] < 240) continue;
      data[offset + 3] = 0;
      const x = index % width;
      if (x > 0) queue.push(index - 1);
      if (x < width - 1) queue.push(index + 1);
      if (index >= width) queue.push(index - width);
      if (index < width * (height - 1)) queue.push(index + width);
    }
    context.putImageData(pixels, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob || blob.size > 1024 * 1024) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".png", { type: "image/png" });
  }
  async function upload(group) {
    if (busy) return;
    const path = (draft.paths[group] || "").trim();
    if (!path) { pendingGroup = group; fileInput.value = ""; fileInput.click(); return; }
    let file = pendingGroup === group ? pendingFile : null;
    if (!file) {
      if (!/^https:\/\//i.test(path)) throw new Error("請用「新增」選擇本機圖片，或貼上可直接讀取圖片的 HTTPS 網址。瀏覽器不能讀取人手輸入的本機路徑。");
      const response = await fetch(path, { mode: "cors", credentials: "omit" });
      if (!response.ok) throw new Error("圖片網址無法讀取；請使用可公開讀取的直接圖片連結。Google Drive 分享頁面未必可直接讀取。");
      const blob = await response.blob();
      file = new File([blob], "image", { type: blob.type });
    }
    if (file.size > 1024 * 1024) throw new Error("圖片不可超過 1MB。");
    if (!["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"].includes(file.type)) throw new Error("只接受 JPG、PNG、WebP 或 HEIC 圖片。");
    file = await removePlainWhiteBackground(file);
    busy = true;
    try {
      const result = await window.AdminAuth.brandAsset("upload", { mime: file.type, image: await fileAsBase64(file), group });
      const records = draft.assets[group];
      const { prefix, limit } = groups[group];
      const names = Array.from({ length: limit }, (_, index) => prefix + " " + (index + 1));
      const name = names.find((candidate) => records.every((record) => record.name !== candidate));
      records.push({ id: result.id, name, mime: file.type });
      if (!draft.defaults[group]) draft.defaults[group] = result.id;
      draft.paths[group] = "";
      pendingFile = null;
      pendingGroup = "";
      persistDraft();
      render();
    } finally { busy = false; }
  }
  document.addEventListener("click", async (event) => {
    if (window.AdminAuth.getRole() !== "admin") return;
    if (event.target.closest("#payment-settings-toggle")) {
      closeRecordMenu();
      setMenu(toggle, menu, menu.hidden);
      return;
    }
    if (event.target.closest("#payment-record-top")) {
      closeMenu();
      setMenu(recordToggle, recordMenu, recordMenu.hidden);
      return;
    }
    const choice = event.target.closest("[data-payment-settings]");
    if (choice) { closePaymentMenus(); open(choice.dataset.paymentSettings); return; }
    if (event.target.closest("[data-payment-record]")) return; // Destinations are intentionally pending.
    if (!event.target.closest(".payment-settings-anchor")) closePaymentMenus();
    if (event.target.closest("[data-company-close]")) return close();
    const add = event.target.closest("[data-asset-add]");
    if (add) { rememberFields(); try { await upload(add.dataset.assetAdd); } catch (error) { alert(error.message); } return; }
    for (const action of ["view", "default", "renameSave", "rename", "delete"]) {
      const attribute = action === "renameSave" ? "rename-save" : action;
      const button = event.target.closest("[data-asset-" + attribute + "]");
      if (!button) continue;
      rememberFields();
      const group = button.dataset["asset" + action[0].toUpperCase() + action.slice(1)];
      const item = draft.assets[group].find((record) => record.id === button.dataset.id);
      if (!item) return;
      try {
        if (action === "view") {
          const result = await window.AdminAuth.brandAsset("read", { id: item.id });
          const preview = document.querySelector("#company-asset-preview");
          preview.innerHTML = '<img src="data:' + escape(result.mime) + ';base64,' + result.image + '" alt="' + escape(item.name) + '"><button type="button" data-asset-preview-close>關閉圖片</button>';
          preview.hidden = false;
        } else if (action === "default") {
          if (confirm("將「" + item.name + "」設為日後收據及帳單的預設圖片？")) { draft.defaults[group] = item.id; persistDraft(); render(); }
        } else if (action === "rename") {
          renameTarget = item.id;
          render();
          fields.querySelector(".company-asset-rename-input")?.focus();
        } else if (action === "renameSave") {
          const next = button.closest(".company-asset-row")?.querySelector(".company-asset-rename-input")?.value.trim();
          if (next) { item.name = next.slice(0, 80); renameTarget = ""; persistDraft(); render(); }
        } else if (confirm("確定從 Supabase 永久刪除「" + item.name + "」？")) {
          await window.AdminAuth.brandAsset("delete", { id: item.id });
          draft.assets[group] = draft.assets[group].filter((record) => record.id !== item.id);
          if (draft.defaults[group] === item.id) draft.defaults[group] = draft.assets[group][0]?.id || "";
          persistDraft();
          render();
        }
      } catch (error) { alert(error.message); }
      return;
    }
    if (event.target.closest("[data-asset-preview-close]")) document.querySelector("#company-asset-preview").hidden = true;
  });
  fields.addEventListener("input", (event) => {
    const input = event.target;
    if (input.name) draft[input.name] = input.value;
    if (input.dataset.assetPath) {
      draft.paths[input.dataset.assetPath] = input.value;
      if (pendingGroup === input.dataset.assetPath && pendingFile && pendingFile.name !== input.value) pendingFile = null;
      input.nextElementSibling.textContent = input.value ? "上載" : "新增";
    }
  });
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file || !pendingGroup) return;
    pendingFile = file;
    draft.paths[pendingGroup] = file.name;
    const input = fields.querySelector('[data-asset-path="' + pendingGroup + '"]');
    if (input) { input.value = file.name; input.nextElementSibling.textContent = "上載"; }
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    rememberFields();
    persistDraft();
    close();
  });
  dialog.addEventListener("close", () => document.body.classList.remove("modal-open"));
  window.addEventListener("resize", syncVisibleViewport);
  window.visualViewport?.addEventListener("resize", syncVisibleViewport);
  window.visualViewport?.addEventListener("scroll", syncVisibleViewport);
})();
