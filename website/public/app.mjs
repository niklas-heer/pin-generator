import { count } from "./count.js";
import { compute, presets } from "./model.mjs";

const one = (selector) => document.querySelector(selector);
const primaryInput = one("#primary-pin");
const secretInput = one("#secret-pin");
const primaryLabel = one("#primary-label");
const mathTitle = one("#math-title");
const mathRule = one("#math-rule");
const mathGrid = one("#math-grid");
const validation = one("#validation");
const outputHeading = one("#output-heading");
const stage = one("#stage");
const resultCaption = one("#result-caption");
const outputPin = one("#output-pin");
const resultCheck = one("#result-check");
const formula = one("#formula");
const copyButton = one("#copy");
const copyLabel = copyButton.querySelector("span");
const toggleCard = one("#toggle-card");
const walletPanel = one("#wallet-panel");
const cardLabelInput = one("#card-label");
const cardTitle = one("#card-title");
const cardPin = one("#card-pin");
const printCard = one("#print-card");
const swapMode = one("#swap-mode");
const swapLabel = swapMode.querySelector("span");

let mode = "encrypt";
let activePreset = "example";
let lastResult = null;
let copyTimer;

function resetCopyLabel() {
  clearTimeout(copyTimer);
  copyLabel.textContent = "Copy encrypted PIN";
}

function renderSteps(result) {
  mathGrid.replaceChildren();
  const op = result.mode === "decrypt" ? "+" : "−";
  result.steps.forEach((step, index) => {
    const col = document.createElement("div");
    col.className = "digit-col";
    col.setAttribute("role", "listitem");

    const pos = document.createElement("span");
    pos.className = "digit-pos";
    pos.textContent = "#" + (index + 1);

    const top = document.createElement("span");
    top.className = "digit-top";
    top.textContent = String(step.top);

    const sec = document.createElement("span");
    sec.className = "digit-sec";
    sec.textContent = `${op} ${step.secret}`;

    const div = document.createElement("span");
    div.className = "digit-divider";
    div.setAttribute("aria-hidden", "true");

    const note = document.createElement("span");
    if (result.mode === "encrypt") {
      note.className = step.wrapped ? "digit-note highlight" : "digit-note";
      note.textContent = step.wrapped ? `${step.diff} + 10` : `${step.top} − ${step.secret}`;
    } else if (step.carry) {
      note.className = "digit-note highlight";
      const struck = document.createElement("del");
      struck.textContent = "1";
      const kept = document.createElement("span");
      kept.className = "kept";
      kept.textContent = String(step.out);
      note.append(struck, kept);
    } else {
      note.className = "digit-note";
      note.textContent = `= ${step.out}`;
    }

    const out = document.createElement("span");
    out.className = "digit-out";
    out.textContent = String(step.out);

    col.append(pos, top, sec, div, note, out);
    mathGrid.append(col);
  });
}

function updateCardText() {
  const title = cardLabelInput.value.trim() || "PIN backup";
  cardTitle.textContent = title;
  cardPin.textContent = lastResult?.ok ? lastResult.encrypted : "----";
}

function render() {
  const isDecrypt = mode === "decrypt";
  for (const btn of document.querySelectorAll("[data-mode]")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.mode === mode));
  }
  for (const btn of document.querySelectorAll("[data-preset]")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.preset === activePreset));
  }

  primaryLabel.textContent = isDecrypt ? "Encrypted PIN" : "Real PIN";
  mathTitle.textContent = isDecrypt ? "Digit-by-digit addition" : "Digit-by-digit subtraction";
  mathRule.textContent = isDecrypt
    ? "Drop the leading 1 when the sum is 10 or more"
    : "Add 10 when the difference is below 0";
  outputHeading.textContent = isDecrypt ? "Real PIN" : "Encrypted PIN";
  swapLabel.textContent = isDecrypt ? "Back to encrypt" : "Verify by decrypting";

  const primary = primaryInput.value.trim();
  const secret = secretInput.value.trim();
  const result = compute(mode, primary, secret);
  lastResult = result;
  resetCopyLabel();

  if (result.ok) {
    validation.hidden = true;
    validation.textContent = "";
    mathGrid.hidden = false;
    renderSteps(result);

    stage.textContent = `${result.output.length} digits · ${isDecrypt ? "Decrypted" : "Encrypted"}`;
    resultCaption.textContent = isDecrypt
      ? "Original PIN recovered from your paper note"
      : "Safe to write down on paper";
    outputPin.textContent = result.output;
    resultCheck.textContent = isDecrypt
      ? `Paper backup ${result.encrypted} plus secret ${result.secret} recovers ${result.real}.`
      : `Check in your head: add ${result.secret} digit by digit and drop carries to recover ${result.real}.`;
    formula.textContent = isDecrypt
      ? `${result.encrypted} + ${result.secret} (drop carries) = ${result.real}`
      : `${result.real} − ${result.secret} (mod 10) = ${result.encrypted}`;
    copyButton.disabled = false;
    printCard.disabled = false;
    swapMode.disabled = false;
  } else {
    mathGrid.replaceChildren();
    mathGrid.hidden = true;
    validation.hidden = false;
    validation.textContent = result.message;

    stage.textContent = "Waiting for valid PINs";
    resultCaption.textContent = "Enter matching digits to calculate";
    outputPin.textContent = "----";
    resultCheck.textContent = result.message;
    formula.textContent = "Enter matching digit PINs (4 or more digits)";
    copyButton.disabled = true;
    printCard.disabled = true;
    swapMode.disabled = false;
  }

  updateCardText();
}

function setMode(nextMode, userTriggered) {
  if (nextMode === mode) {
    if (userTriggered) count(nextMode);
    return;
  }
  const previous = lastResult;
  mode = nextMode;
  if (previous?.ok) {
    primaryInput.value = nextMode === "decrypt" ? previous.encrypted : previous.real;
  }
  render();
  if (userTriggered) count(nextMode);
}

for (const btn of document.querySelectorAll("[data-mode]")) {
  btn.addEventListener("click", () => setMode(btn.dataset.mode, true));
}

swapMode.addEventListener("click", () => {
  setMode(mode === "encrypt" ? "decrypt" : "encrypt", true);
});

for (const btn of document.querySelectorAll("[data-preset]")) {
  btn.addEventListener("click", () => {
    const preset = presets[btn.dataset.preset];
    if (!preset) return;
    activePreset = preset.id;
    const encrypted = compute("encrypt", preset.pin, preset.secret).encrypted;
    primaryInput.value = mode === "decrypt" ? encrypted : preset.pin;
    secretInput.value = preset.secret;
    cardLabelInput.value = preset.label;
    render();
    count("preset");
  });
}

function handlePinInput() {
  activePreset = null;
  render();
  if (lastResult?.ok) {
    count(mode);
  }
}

primaryInput.addEventListener("input", handlePinInput);
secretInput.addEventListener("input", handlePinInput);
cardLabelInput.addEventListener("input", updateCardText);

toggleCard.addEventListener("click", () => {
  const open = walletPanel.hidden;
  walletPanel.hidden = !open;
  toggleCard.setAttribute("aria-expanded", String(open));
  if (open) {
    updateCardText();
    count("card");
  }
});

printCard.addEventListener("click", () => {
  window.print();
});

copyButton.addEventListener("click", async () => {
  if (!lastResult?.ok) return;
  const text = lastResult.encrypted;
  try {
    await navigator.clipboard.writeText(text);
    count("copy");
    if (!lastResult?.ok || lastResult.encrypted !== text) return;
    copyLabel.textContent = "Copied encrypted PIN";
  } catch {
    copyLabel.textContent = "Select the PIN instead";
  }
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copyLabel.textContent = "Copy encrypted PIN";
  }, 2800);
});

render();
