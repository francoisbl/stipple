import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Tested neutral-basemap profile, including pinned external import readers. */
export function playgroundCsp(html, { importWorker = false } = {}) {
  const hashes = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
    .map((match) => match[1]).filter((body) => body.trim())
    .map((body) => `'sha256-${createHash("sha256").update(body).digest("base64")}'`);
  return ["default-src 'none'", `script-src 'self' ${hashes.join(" ")} 'wasm-unsafe-eval' https://cdn.jsdelivr.net`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:", "connect-src 'self' https://cdn.jsdelivr.net",
    `worker-src 'self'${importWorker ? " https://cdn.jsdelivr.net" : ""}`,
    "object-src 'none'", "base-uri 'self'", "form-action 'none'"].join("; ");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const html = await readFile(new URL("../_site/index.html", import.meta.url), "utf8");
  console.log(`Content-Security-Policy: ${playgroundCsp(html, { importWorker: process.argv.includes("--import-worker") })}`);
}
