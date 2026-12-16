# PIN Generator website

[Open the PIN calculator](https://pin.nheer.io/#demo). Pick a sample preset or type your own digits to encrypt or decrypt a PIN locally in your browser. Switch between **Encrypt PIN** and **Decrypt PIN** to watch the digit math column by column. Open **Paper wallet card** for a printable backup card that never displays your secret PIN.

## How the math matches the 2016 tool

The original tool in [`assets/js/pin-helper.coffee`](../assets/js/pin-helper.coffee) subtracts each secret digit from the matching real digit. When the difference is negative, it adds 10:

```text
enc[i] = (pin[i] - secret[i] + 10) % 10
```

To recover the real PIN, add the encrypted PIN and secret PIN digit by digit and drop any carry:

```text
real[i] = (enc[i] + secret[i]) % 10
```

Both PINs must use digits `0` to `9`, have the same length, and be at least 4 digits long. The [Bricolage Grotesque license](public/bricolage-grotesque-LICENSE.txt) ships alongside the local font so the page makes zero third-party requests.

## Check the website

Run from the repository root with Node.js 24 or newer. The build copies only `website/public/` into `website/dist/` and never ships root files or private configuration.

```sh
npm install --prefix website --no-save --package-lock=false playwright@1.63.0 axe-core@4.10.3
website/node_modules/.bin/playwright install chromium webkit
node website/build.mjs
node --test website/unit.test.mjs
node website/browser.test.cjs
COUNTER_SERVICE=dry-run-counters node website/deploy.mjs --dry-run
```

The unit tests check the Worker counter gate, configuration safety, build output, and exact digit parity against [`assets/js/pin-helper.js`](../assets/js/pin-helper.js). The browser tests run in Chromium and WebKit across desktop and mobile viewports. They also run light and dark mode accessibility checks with `axe-core`, privacy checks, and interactive flows. Local browser tests intercept all network requests.

## Publish and roll back

Publish the private counter Worker with the `PinGeneratorMetrics` entrypoint first. Set `COUNTER_SERVICE` to that Worker's name. The deploy script writes the binding to the ignored file `website/.wrangler/production.json` and deploys the `pin-generator` Worker onto `pin.nheer.io/*`.

```sh
node website/deploy.mjs
node website/browser.test.cjs --live
```

The live test blocks counter requests. The route attaches to `pin.nheer.io/*` while keeping the previous Netlify CNAME record intact. Removing the route or restoring an earlier Worker version rolls back cleanly.

## Daily totals

The site counts each of seven actions at most once per page load.

| Action | When it counts |
| --- | --- |
| `view` | The page becomes visible |
| `encrypt` | A visitor switches to encrypt mode or edits digits in encrypt mode |
| `decrypt` | A visitor switches to decrypt mode or edits digits in decrypt mode |
| `preset` | A visitor picks a sample preset |
| `card` | A visitor opens the paper wallet card preview |
| `copy` | The browser confirms it copied the encrypted PIN |
| `github` | A visitor follows a GitHub link |

The browser sends an empty same-origin POST. The receiver gets only the action name. No PINs, secret digits, card labels, clipboard text, or visitor identifiers ever leave the browser. Do Not Track, Global Privacy Control, hidden tabs, and browser automation skip counts.
