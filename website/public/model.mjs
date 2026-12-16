export const MIN_LENGTH = 4;

export const presets = Object.freeze({
  example: Object.freeze({
    id: "example",
    name: "Original 2016 example",
    label: "Bank card (sample)",
    pin: "4313",
    secret: "9796",
  }),
  bike: Object.freeze({
    id: "bike",
    name: "Bike lock (4 digits)",
    label: "Bike lock (sample)",
    pin: "0482",
    secret: "7195",
  }),
  phone: Object.freeze({
    id: "phone",
    name: "Phone passcode (6 digits)",
    label: "Phone passcode (sample)",
    pin: "250914",
    secret: "684279",
  }),
});

export function isDigits(value) {
  return typeof value === "string" && /^\d+$/.test(value);
}

export function validate(primary, secret) {
  if (!primary || !secret) {
    return {
      ok: false,
      reason: "empty",
      message: "Enter both PINs using digits 0 to 9.",
    };
  }
  if (!isDigits(primary) || !isDigits(secret)) {
    return {
      ok: false,
      reason: "digits",
      message: "Use digits 0 to 9 only.",
    };
  }
  if (primary.length < MIN_LENGTH || secret.length < MIN_LENGTH) {
    return {
      ok: false,
      reason: "short",
      message: `Use at least ${MIN_LENGTH} digits for each PIN.`,
    };
  }
  if (primary.length !== secret.length) {
    return {
      ok: false,
      reason: "length",
      message: `Both PINs must have the same length (${primary.length} vs ${secret.length} digits).`,
    };
  }
  return { ok: true };
}

export function encryptDigit(pinDigit, secretDigit) {
  const diff = pinDigit - secretDigit;
  const wrapped = diff < 0;
  const out = wrapped ? diff + 10 : diff;
  return {
    top: pinDigit,
    secret: secretDigit,
    diff,
    wrapped,
    out,
  };
}

export function decryptDigit(encDigit, secretDigit) {
  const sum = encDigit + secretDigit;
  const carry = sum >= 10;
  const out = sum % 10;
  return {
    top: encDigit,
    secret: secretDigit,
    sum,
    carry,
    out,
  };
}

export function encrypt(pin, secret) {
  const check = validate(pin, secret);
  if (!check.ok) return { ...check, mode: "encrypt" };
  const steps = [];
  let output = "";
  for (let i = 0; i < pin.length; i++) {
    const step = encryptDigit(Number(pin[i]), Number(secret[i]));
    steps.push(step);
    output += String(step.out);
  }
  return {
    ok: true,
    mode: "encrypt",
    input: pin,
    secret,
    output,
    encrypted: output,
    real: pin,
    steps,
  };
}

export function decrypt(encrypted, secret) {
  const check = validate(encrypted, secret);
  if (!check.ok) return { ...check, mode: "decrypt" };
  const steps = [];
  let output = "";
  for (let i = 0; i < encrypted.length; i++) {
    const step = decryptDigit(Number(encrypted[i]), Number(secret[i]));
    steps.push(step);
    output += String(step.out);
  }
  return {
    ok: true,
    mode: "decrypt",
    input: encrypted,
    secret,
    output,
    encrypted,
    real: output,
    steps,
  };
}

export function compute(mode, primary, secret) {
  return mode === "decrypt" ? decrypt(primary, secret) : encrypt(primary, secret);
}
