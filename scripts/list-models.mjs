// Lists the Adaption models your key can use, so you can set ADAPTION_MODEL.
// Usage: npm run models   (reads ADAPTION_API_KEY from .env.local)
import { readFileSync } from "node:fs";

function loadEnvLocal() {
  try {
    for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    // no .env.local; rely on the environment
  }
}

loadEnvLocal();
const key = process.env.ADAPTION_API_KEY;
const base = (process.env.ADAPTION_API_BASE || "https://api.prod.adaptionlabs.ai/api/v1").replace(/\/+$/, "");
if (!key) {
  console.error("Set ADAPTION_API_KEY in .env.local first.");
  process.exit(1);
}
const res = await fetch(`${base}/models`, { headers: { Authorization: `Bearer ${key}` } });
if (!res.ok) {
  console.error(`Adaption returned HTTP ${res.status}. Check the key.`);
  process.exit(1);
}
const data = await res.json();
const ids = (data.data ?? data.models ?? []).map((m) => m.id ?? m.name).filter(Boolean);
console.log(ids.length ? ids.join("\n") : JSON.stringify(data, null, 2));
