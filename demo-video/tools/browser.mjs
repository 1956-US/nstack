import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

export function headlessShellPath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const full = chromium.executablePath();
  const m = full.match(/^(.*)[\\/]chromium-(\d+)[\\/]/);
  const dir = m ? join(m[1], `chromium_headless_shell-${m[2]}`) : "";
  const sub = dir && existsSync(dir) ? readdirSync(dir).find((n) => n.startsWith("chrome-headless-shell")) : undefined;
  if (!sub) throw new Error(`no Chrome headless shell for playwright-core at ${dir || full}; run: npx playwright-core install chromium-headless-shell`);
  return join(dir, sub, "chrome-headless-shell");
}

export function hostArgs(allowHosts) {
  const hosts = ["localhost", "127.0.0.1", "::1", ...allowHosts];
  for (const h of hosts) if (!/^[a-z0-9.:-]+$/i.test(h)) throw new Error(`refusing host ${JSON.stringify(h)}`);
  return [`--host-resolver-rules=MAP * ~NOTFOUND, ${hosts.map((h) => `EXCLUDE ${h}`).join(", ")}`, "--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--no-proxy-server"];
}

export async function launchApp(allowHosts = []) {
  return chromium.launch({ executablePath: headlessShellPath(), headless: true, args: hostArgs(allowHosts) });
}

export async function launchRenderer() {
  return chromium.launch({ executablePath: headlessShellPath(), headless: true });
}
