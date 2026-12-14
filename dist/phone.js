(() => {
  "use strict";
  const library = window.libphonenumber;
  const names = new Intl.DisplayNames(["zh-HK", "en"], { type: "region" });

  function clean(value) {
    return String(value || "").trim().replace(/[\s\u00a0()\-.]/g, "").replace(/^00/, "+");
  }

  function parse(value, country = "") {
    const input = clean(value);
    if (!input) return { error: "請輸入聯絡號碼。" };
    if (!/^\+?\d+$/.test(input)) return { error: "電話號碼只可包含數字、空格及國際區號。" };
    if (!input.startsWith("+") && !country) return { needsCountry: true, national: input };
    const phone = library.parsePhoneNumberFromString(input, country || undefined);
    if (!phone || !phone.isPossible() || !phone.isValid()) return { error: "電話號碼與所選國家／地區嘅格式不符，請檢查區號同數字。" };
    return { e164: phone.number, display: phone.formatInternational(), country: phone.country || country,
      national: phone.nationalNumber, digits: phone.number.slice(1) };
  }

  function normalizeExisting(value) {
    const input = clean(value);
    if (!input) return "";
    const result = parse(input, input.startsWith("+") ? "" : /^\d{8}$/.test(input) ? "HK" : "");
    return result.e164 || "";
  }

  const countries = library.getCountries().map((code) => ({
    code, name: names.of(code) || code, callingCode: library.getCountryCallingCode(code)
  })).sort((a, b) => a.name.localeCompare(b.name, "zh-HK"));

  function whatsappUrl(e164, message) {
    const phone = parse(e164);
    if (!phone.e164) return "";
    return "https://wa.me/" + phone.digits + "?text=" + encodeURIComponent(message);
  }

  window.SwimPhone = { parse, clean, normalizeExisting, countries, whatsappUrl };
})();
