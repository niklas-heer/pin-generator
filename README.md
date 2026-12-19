# pin-generator

A tool to generate encrypted PINs to write them down.

## Live website

Try the interactive calculator at [pin.nheer.io](https://pin.nheer.io/#demo).

![The PIN calculator encrypting the real PIN 4313 with the secret PIN 9796](docs/screenshot.png)

The website in [`website/`](website/) keeps the exact digit-by-digit math from the original 2016 CoffeeScript tool (`index.html` and `assets/`). Switch between encrypting and decrypting PINs to inspect each column with its wrap or dropped carry digit. You can also open a printable paper wallet card that never includes your secret PIN. Every calculation runs locally in your browser.

## Usage

Pick one secret PIN that you keep in your head. Enter the real PIN you want to write down and the secret PIN. The tool subtracts the secret digit by digit and adds 10 when a digit would go below zero:

```text
real PIN     4 3 1 3
secret PIN   9 7 9 6
encrypted    5 6 2 7
```

Write down `5627`. To recover the real PIN, add the secret PIN digit by digit and drop any carry: 5+9=14 gives 4, 6+7=13 gives 3, and so on. **Decrypt PIN** does this for you. Both PINs need the same length and at least 4 digits.

## Run locally

You need Node.js 24 or later. The build writes the site to `website/dist`, and any static file server can show it:

```sh
node website/build.mjs
node --test website/unit.test.mjs
python3 -m http.server --directory website/dist 8000
```

Then open <http://localhost:8000/>. The [website guide](website/README.md#check-the-website) covers the browser tests and deployment.
