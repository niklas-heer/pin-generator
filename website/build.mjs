import { cpSync, rmSync } from "node:fs";

const dist = new URL("dist/", import.meta.url);
rmSync(dist, { recursive: true, force: true });
cpSync(new URL("public/", import.meta.url), dist, { recursive: true });
console.log("Built pin-generator in website/dist");
