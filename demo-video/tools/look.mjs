import { readFileSync } from "node:fs";

const BASE = JSON.parse(readFileSync(new URL("./look.json", import.meta.url), "utf8"));

export function lookFor(board = {}) {
  return { ...BASE, ...(board.brand ?? {}) };
}

export const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function markNumber(text) {
  let done = false;
  return esc(text)
    .split(" ")
    .map((w) => {
      if (!done && /[0-9$¢]/.test(w)) {
        done = true;
        return `<span class="m">${w}</span>`;
      }
      return w;
    })
    .join(" ");
}

export function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}
