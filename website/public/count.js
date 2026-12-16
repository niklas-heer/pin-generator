const sent = new Set();

export function count(action) {
  if (location.origin !== "https://pin.nheer.io" ||
      document.visibilityState !== "visible" || navigator.doNotTrack === "1" ||
      navigator.globalPrivacyControl || navigator.webdriver || sent.has(action)) return;
  sent.add(action);
  fetch("/_events/" + action, {
    method: "POST", headers: { "X-Site-Event": "1" }, keepalive: true,
    credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
  }).catch(() => {});
}

for (const link of document.querySelectorAll("[data-event]"))
  link.addEventListener("click", () => count(link.dataset.event));
document.addEventListener("visibilitychange", () => count("view"));
count("view");
