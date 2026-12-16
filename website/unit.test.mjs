import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import worker from "./worker.mjs";
import { compute, decrypt, encrypt, presets, validate } from "./public/model.mjs";

const at = (path) => fileURLToPath(new URL(path, import.meta.url));

function createLegacyHelper() {
  const source = readFileSync(at("../assets/js/pin-helper.js"), "utf8");
  const values = { "#pin_to_encrypt": "", "#secret_pin": "", "#enc_pin": "" };
  const classes = new Set(["hidden"]);
  let keyupHandler = null;
  const parentObj = {
    removeClass(name) {
      for (const token of name.split(/\s+/)) classes.delete(token);
      return parentObj;
    },
    addClass(name) {
      for (const token of name.split(/\s+/)) classes.add(token);
      return parentObj;
    },
  };
  const $ = (selector) => ({
    keyup(fn) {
      keyupHandler = fn;
    },
    val(next) {
      if (next !== undefined) values[selector] = String(next);
      return values[selector] ?? "";
    },
    parent() {
      return parentObj;
    },
  });
  vm.runInNewContext(source, { $, parseInt, isNaN });
  return (pin, secret) => {
    values["#pin_to_encrypt"] = pin;
    values["#secret_pin"] = secret;
    values["#enc_pin"] = "";
    classes.add("hidden");
    keyupHandler();
    return {
      encrypted: values["#enc_pin"],
      hidden: classes.has("hidden"),
    };
  };
}

test("only fixed, empty, same-origin POSTs reach the private counters", async () => {
  const origin = "https://pin.nheer.io";
  const calls = [];
  const limits = [];
  const env = {
    COUNTERS: { record: async (action) => calls.push(action) > 0 },
    EVENT_LIMIT: { limit: async ({ key }) => ({ success: limits.push(key) > 0 }) },
  };
  const send = async (action, headers = {}, options = {}) =>
    (
      await worker.fetch(
        new Request((options.origin ?? origin) + "/_events/" + action, {
          method: "POST",
          headers: {
            Origin: origin,
            "Sec-Fetch-Site": "same-origin",
            "X-Site-Event": "1",
            ...headers,
          },
          ...options,
        }),
        env,
      )
    ).status;

  for (const headers of [
    { DNT: "1" },
    { "Sec-GPC": "1" },
    { Origin: "https://example.org" },
    { "Sec-Fetch-Site": "same-site" },
    { "User-Agent": "HeadlessChrome" },
    { "User-Agent": "Googlebot/2.1" },
    { "X-Site-Event": "0" },
  ]) {
    assert.equal(await send("view", headers), 204);
  }
  assert.equal(await send("encrypt", {}, { body: "5627" }), 204);
  assert.equal(await send("view", {}, { origin: "https://pin-generator.example.workers.dev" }), 204);
  assert.equal(await send("view?pin=4313"), 404);
  for (const action of ["other", "edit/1", "", "constructor"]) {
    assert.equal(await send(action), 404);
  }
  assert.equal(await send("view", {}, { method: "GET" }), 405);
  assert.deepEqual([calls, limits], [[], []]);

  const actions = ["view", "encrypt", "decrypt", "preset", "card", "copy", "github"];
  for (const action of actions) assert.equal(await send(action), 204);
  assert.deepEqual([calls, limits], [actions, actions]);

  env.EVENT_LIMIT.limit = async () => ({ success: false });
  assert.equal(await send("view"), 204);
  assert.deepEqual(calls, actions);

  env.EVENT_LIMIT.limit = async () => {
    throw Error("unavailable");
  };
  assert.equal(await send("view"), 503);
});

test("the production configuration needs a Worker name and keeps it out of Git", () => {
  const file = at(".wrangler/production.json");
  const kept = existsSync(file) ? readFileSync(file) : null;
  const configure = (name) =>
    spawnSync(process.execPath, [at("config.mjs")], {
      env: { ...process.env, COUNTER_SERVICE: name },
    }).status;
  try {
    assert.notEqual(configure(""), 0);
    assert.notEqual(configure("https://example.org"), 0);
    assert.equal(configure("example-counters"), 0);
    const config = JSON.parse(readFileSync(file, "utf8"));
    assert.deepEqual(config.services, [
      { binding: "COUNTERS", service: "example-counters", entrypoint: "PinGeneratorMetrics" },
    ]);
    assert.equal(config.name, "pin-generator");
    assert.equal(config.compatibility_date, "2026-12-01");
    assert.equal(config.main, "../worker.mjs");
    assert.equal(config.assets.directory, "../dist");
    assert.deepEqual(config.ratelimits, [
      { name: "EVENT_LIMIT", namespace_id: "16122114", simple: { limit: 120, period: 60 } },
    ]);
    assert.deepEqual([config.workers_dev, config.preview_urls], [false, false]);
    assert.deepEqual(config.routes, [{ pattern: "pin.nheer.io/*", zone_name: "nheer.io" }]);
    assert.equal(spawnSync("git", ["check-ignore", "-q", file], { cwd: at("..") }).status, 0);
  } finally {
    if (kept) writeFileSync(file, kept, { mode: 0o600 });
    else rmSync(file, { force: true });
  }
});

test("the public build ships only website/public assets with zero third-party assets", () => {
  const page = readFileSync(at("dist/index.html"), "utf8");
  assert.ok(page.includes('href="https://pin.nheer.io/"'));
  assert.ok(page.includes('src="/app.mjs"'));
  assert.equal(page.includes("fonts.googleapis.com"), false);
  assert.equal(page.includes("cdnjs.cloudflare.com"), false);
  for (const required of [
    "index.html",
    "404.html",
    "_headers",
    "robots.txt",
    "style.css",
    "app.mjs",
    "model.mjs",
    "count.js",
    "icon.svg",
    "og-card.svg",
    "bricolage-grotesque.woff2",
    "bricolage-grotesque-LICENSE.txt",
  ]) {
    assert.equal(existsSync(at("dist/" + required)), true, required);
  }
  for (const forbidden of [
    "assets",
    "LICENSE",
    "README.md",
    "config.mjs",
    "worker.mjs",
    "wrangler.jsonc",
    ".wrangler",
    "node_modules",
    "shots",
  ]) {
    assert.equal(existsSync(at("dist/" + forbidden)), false, forbidden);
  }
});

test("model math matches assets/js/pin-helper.js across edge cases and round-trips", () => {
  const legacyEncrypt = createLegacyHelper();

  // Original 2016 example from root index.html
  const original = encrypt("4313", "9796");
  assert.equal(original.ok, true);
  assert.equal(original.output, "5627");
  assert.equal(legacyEncrypt("4313", "9796").encrypted, "5627");
  assert.equal(decrypt("5627", "9796").output, "4313");
  assert.deepEqual(
    decrypt("5627", "9796").steps.map((s) => [s.sum, s.carry, s.out]),
    [
      [14, true, 4],
      [13, true, 3],
      [11, true, 1],
      [13, true, 3],
    ],
  );

  // Presets and explicit edge cases
  const pairs = [
    [presets.example.pin, presets.example.secret],
    [presets.bike.pin, presets.bike.secret],
    [presets.phone.pin, presets.phone.secret],
    ["0007", "0009"],
    ["0000", "0000"],
    ["0000", "9999"],
    ["9999", "0000"],
    ["9999", "9999"],
    ["1234", "9876"],
    ["004200", "995800"],
    ["01234567", "98765432"],
    ["102938475610", "564738291098"],
  ];

  // Deterministic pseudo-random generator for 120 additional pairs across lengths 4, 5, 6, 8
  let seed = 20160705;
  const nextDigit = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return String(seed % 10);
  };
  for (let i = 0; i < 120; i++) {
    const len = [4, 5, 6, 8][i % 4];
    let pin = "";
    let secret = "";
    for (let j = 0; j < len; j++) {
      pin += nextDigit();
      secret += nextDigit();
    }
    pairs.push([pin, secret]);
  }

  for (const [pin, secret] of pairs) {
    const enc = encrypt(pin, secret);
    const legacy = legacyEncrypt(pin, secret);
    assert.equal(enc.ok, true, `${pin}/${secret}`);
    assert.equal(legacy.hidden, false, `${pin}/${secret}`);
    assert.equal(enc.output, legacy.encrypted, `parity failed for ${pin}/${secret}`);
    const dec = decrypt(enc.output, secret);
    assert.equal(dec.ok, true);
    assert.equal(dec.output, pin, `round-trip failed for ${pin}/${secret}`);
    assert.equal(compute("encrypt", pin, secret).output, enc.output);
    assert.equal(compute("decrypt", enc.output, secret).output, pin);
  }
});

test("invalid, short, non-digit, and mismatched inputs are rejected cleanly", () => {
  assert.equal(validate("", "1234").reason, "empty");
  assert.equal(validate("1234", "").reason, "empty");
  assert.equal(validate("12a4", "5678").reason, "digits");
  assert.equal(validate("-123", "5678").reason, "digits");
  assert.equal(validate("12.3", "5678").reason, "digits");
  assert.equal(validate("12 4", "5678").reason, "digits");
  assert.equal(validate("123", "456").reason, "short");
  assert.equal(validate("1234", "12345").reason, "length");
  assert.equal(encrypt("123", "456").ok, false);
  assert.equal(decrypt("1234", "12345").ok, false);
});
