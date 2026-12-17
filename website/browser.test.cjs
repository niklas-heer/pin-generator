const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, webkit } = require("playwright");

const origin = "https://pin.nheer.io";
const live = process.argv.includes("--live");
const policy = fs
  .readFileSync(path.join(__dirname, "public/_headers"), "utf8")
  .match(/Content-Security-Policy: (.*)/)[1];
const errors = [];

async function open(browser, options, mode) {
  const page = await browser.newPage({ reducedMotion: "reduce", ...options });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.origin !== origin || url.pathname.startsWith("/_events/")) errors.push(url.pathname);
  });
  if (live) {
    await page.route("**/_events/**", (route) => route.abort());
  } else {
    // All non-static requests are errors, including any real counter calls.
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || url.pathname.startsWith("/_events/")) return route.abort();
      const file = path.join(__dirname, "dist", url.pathname === "/" ? "index.html" : url.pathname);
      return route.fulfill({ path: file, headers: { "content-security-policy": policy } });
    });
  }
  if (mode) {
    await page.addInitScript((mode) => {
      Object.defineProperties(navigator, {
        webdriver: { value: mode === "automated" },
        doNotTrack: { value: mode === "dnt" ? "1" : "0" },
        globalPrivacyControl: { value: mode === "gpc" },
      });
      if (mode === "hidden") {
        Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      }
      window.sent = [];
      window.fetch = (url, init) => {
        window.sent.push([url, init]);
        return Promise.reject(Error("Offline"));
      };
      document.addEventListener("click", (e) => {
        if (e.target.closest("a")) e.preventDefault();
      });
    }, mode);
  }
  const response = await page.goto(origin + "/#demo");
  assert.equal(response.status(), 200);
  assert.equal(response.headers()["content-security-policy"], policy);
  if (live) {
    assert.equal(response.headers()["referrer-policy"], "no-referrer");
    assert.equal(response.headers()["x-frame-options"], undefined);
    assert.equal(response.headers()["set-cookie"], undefined);
  }
  await page.waitForSelector(".digit-col");
  return page;
}

async function accessibility(page) {
  await page.evaluate(fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8"));
  const issues = await page.evaluate(async () =>
    (await window.axe.run()).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  );
  assert.deepEqual(issues, []);
}

async function clipboard(page, fail = false) {
  await page.evaluate((fail) => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          if (fail) throw Error("Blocked");
          window.lastCopy = text;
        },
      },
    });
  }, fail);
}

async function privacy(browser) {
  for (const mode of ["normal", "automated", "dnt", "gpc", "hidden"]) {
    const page = await open(browser, {}, mode);
    if (mode === "hidden") {
      assert.deepEqual(await page.evaluate(() => window.sent), []);
      await page.evaluate(() => {
        delete document.visibilityState;
        document.dispatchEvent(new Event("visibilitychange"));
      });
    }
    const enabled = ["normal", "hidden"].includes(mode);

    await clipboard(page, true);
    await page.click("#copy");
    assert.ok((await page.innerText("#copy")).includes("Select"));
    assert.deepEqual(
      await page.evaluate(() => window.sent.map(([url]) => url)),
      enabled ? ["/_events/view"] : [],
    );

    await clipboard(page, false);
    for (let pass = 0; pass < 2; pass++) {
      await page.click("[data-preset=bike]");
      await page.click("[data-mode=decrypt]");
      await page.click("[data-mode=encrypt]");
      await page.fill("#primary-pin", "0007");
      await page.fill("#secret-pin", "1234");
      await page.click("#toggle-card");
      await page.click("#copy");
      await page.locator("[data-event=github]").first().click();
    }

    const expected = enabled
      ? ["view", "preset", "decrypt", "encrypt", "card", "copy", "github"]
      : [];
    assert.deepEqual(
      await page.evaluate(() => window.sent),
      expected.map((name) => [
        "/_events/" + name,
        {
          method: "POST",
          headers: { "X-Site-Event": "1" },
          keepalive: true,
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
        },
      ]),
    );
    await page.close();
  }
}

async function desktop(browser) {
  const page = await open(browser, { viewport: { width: 1440, height: 1010 } });

  assert.equal(await page.locator("link[rel=canonical]").getAttribute("href"), origin + "/");
  assert.equal(await page.locator('meta[property="og:image"]').getAttribute("content"), origin + "/og-card.svg");
  for (const href of [
    "https://nheer.io/?v=1",
    "https://github.com/niklas-heer/pin-generator",
    "https://github.com/niklas-heer/pin-generator/blob/master/assets/js/pin-helper.coffee",
    "https://github.com/niklas-heer/pin-generator/blob/master/index.html",
  ]) {
    assert.ok(await page.locator('a[href="' + href + '"]').count(), href);
  }

  // Initial 2016 example: 4313 / 9796 -> 5627
  assert.equal(await page.inputValue("#primary-pin"), "4313");
  assert.equal(await page.inputValue("#secret-pin"), "9796");
  assert.equal(await page.innerText("#output-pin"), "5627");
  assert.equal(await page.locator(".digit-col").count(), 4);
  await accessibility(page);

  // Switch to decrypt mode and check struck-through carry digits
  await page.click("#swap-mode");
  assert.equal(await page.inputValue("#primary-pin"), "5627");
  assert.equal(await page.innerText("#output-pin"), "4313");
  assert.equal(await page.locator("#math-grid del").count(), 4);
  assert.equal(await page.locator("#math-grid del").first().innerText(), "1");

  // Presets work in decrypt mode and encrypt mode
  await page.click("[data-preset=phone]");
  assert.equal(await page.inputValue("#primary-pin"), "676745");
  assert.equal(await page.innerText("#output-pin"), "250914");
  assert.equal(await page.locator(".digit-col").count(), 6);

  await page.click("[data-mode=encrypt]");
  assert.equal(await page.inputValue("#primary-pin"), "250914");
  assert.equal(await page.innerText("#output-pin"), "676745");

  await page.click("[data-preset=bike]");
  assert.equal(await page.innerText("#output-pin"), "3397");

  // Custom PIN input + leading zero + invalid mismatch handling
  await page.fill("#primary-pin", "0007");
  await page.fill("#secret-pin", "12345");
  assert.ok(await page.isVisible("#validation"));
  assert.ok(await page.isDisabled("#copy"));
  await page.fill("#secret-pin", "1234");
  assert.equal(await page.isVisible("#validation"), false);
  assert.equal(await page.innerText("#output-pin"), "9873");

  // Paper wallet card preview never exposes secret PIN
  await page.click("#toggle-card");
  assert.ok(await page.isVisible("#wallet-panel"));
  await page.fill("#card-label", "Debit card");
  const cardText = await page.innerText("#wallet-card");
  assert.ok(cardText.includes("Debit card"));
  assert.ok(cardText.includes("9873"));
  assert.equal(cardText.includes("1234"), false);
  assert.equal(cardText.includes("0007"), false);

  // Copy button copies encrypted PIN and handles clipboard failures cleanly
  await clipboard(page, true);
  await page.click("#copy");
  assert.ok((await page.innerText("#copy")).includes("Select"));
  await clipboard(page, false);
  await page.click("#copy");
  assert.equal(await page.evaluate(() => window.lastCopy), "9873");
  assert.ok((await page.innerText("#copy")).includes("Copied"));

  // Accessibility in both light and dark modes (with card open)
  await accessibility(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await accessibility(page);

  // Responsive overflow sweep from 320px to 1920px
  for (const width of [320, 355, 375, 390, 430, 580, 768, 820, 960, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          "body, header, .intro, h1, .workbench, .workspace, .inspector, .presets, .inputs, .math-board, .math-grid, .result-panel, .wallet-card, .ledger-bar, #how-it-works, footer",
        ),
      )
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.id || el.className || el.nodeName),
    );
    assert.deepEqual(overflow, [], width + " " + overflow);
  }

  assert.deepEqual(await page.context().cookies(), []);
  if (live) assert.equal((await page.request.get(origin + "/unknown-page/")).status(), 404);
  await page.close();
}

async function mobile(browser) {
  for (const viewport of [
    { width: 375, height: 812 },
    { width: 320, height: 568 },
  ]) {
    const page = await open(browser, { viewport, isMobile: true, hasTouch: true });
    await page.tap("[data-preset=phone]");
    assert.equal(await page.innerText("#output-pin"), "676745");
    await page.tap("[data-mode=decrypt]");
    assert.equal(await page.innerText("#output-pin"), "250914");
    await page.tap("#toggle-card");
    assert.ok(await page.isVisible("#wallet-card"));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.equal(overflow, false, `overflow at ${viewport.width}x${viewport.height}`);
    await page.close();
  }
}

async function captureCover(browser) {
  const page = await open(browser, { viewport: { width: 1280, height: 720 } });
  await page.evaluate(() => document.fonts.ready);
  fs.mkdirSync(path.join(__dirname, "shots"), { recursive: true });
  await page.screenshot({ path: path.join(__dirname, "shots", "cover.png") });
  await page.close();
}

(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      await desktop(browser);
      if (engine === chromium && !live) {
        await privacy(browser);
        await captureCover(browser);
      }
      await mobile(browser);
    } finally {
      await browser.close();
    }
    assert.deepEqual(errors, []);
    console.log(engine.name(), live ? "live" : "local", "passed");
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
