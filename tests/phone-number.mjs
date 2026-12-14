import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const context = { Intl };
context.window = context;
vm.runInNewContext(await readFile(new URL("../dist/vendor/libphonenumber-min.js", import.meta.url), "utf8"), context);
vm.runInNewContext(await readFile(new URL("../dist/phone.js", import.meta.url), "utf8"), context);
const phone = context.SwimPhone;

assert.ok(phone.countries.length > 200, "all supported country codes appear in the selector");
assert.equal(phone.parse("96027301").needsCountry, true, "national numbers require an explicit region");
assert.equal(phone.parse("+852 9047 2918").e164, "+85290472918");
assert.equal(phone.parse("9047 2918", "HK").e164, "+85290472918");
assert.equal(phone.normalizeExisting("9047 2918"), "+85290472918", "legacy Hong Kong numbers can match prefixed numbers");
assert.equal(phone.parse("13800138000", "CN").e164, "+8613800138000");
assert.equal(phone.parse("+852 123").e164, undefined, "invalid local length is rejected");
assert.equal(phone.whatsappUrl("+85290472918", "上堂提醒\n12月15日"), "https://wa.me/85290472918?text=%E4%B8%8A%E5%A0%82%E6%8F%90%E9%86%92%0A12%E6%9C%8815%E6%97%A5");
console.log("Phone number tests passed: country codes, validation, legacy matching and WhatsApp draft link.");
