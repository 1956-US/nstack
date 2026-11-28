import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { launchRenderer } from "./browser.mjs";
import { esc, hexToRgba, markNumber } from "./look.mjs";

const [specPath, outDir] = process.argv.slice(2);
if (!specPath || !outDir) {
  console.error("usage: render-assets.mjs <spec.json> <out-dir>");
  process.exit(64);
}
const spec = JSON.parse(readFileSync(specPath, "utf8"));
const L = spec.look;
const { W, H, WX, WY, WW, WH, R, CAP_H } = L;
const font = `'${L.font}',Inter,system-ui,sans-serif`;
const fontLink = L.fontCss ? `<link rel="stylesheet" href="${esc(L.fontCss)}">` : "";
const soft = "linear-gradient(180deg,#F5F6F8,#E6E9EE)";

const logoTag = () => {
  if (!spec.logo) return "";
  if (/^https?:/.test(spec.logo)) return `<img src="${esc(spec.logo)}" style="height:150px;margin-bottom:44px;border-radius:10px">`;
  if (!existsSync(spec.logo)) throw new Error(`brand logo ${spec.logo} does not exist`);
  const type = { ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" }[extname(spec.logo).toLowerCase()] ?? "image/png";
  return `<img src="data:${type};base64,${readFileSync(spec.logo).toString("base64")}" style="height:150px;margin-bottom:44px;border-radius:10px">`;
};

const browser = await launchRenderer();
const overflow = [];
const shot = async (html, w, h, file, transparent, measure) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.setContent(`<html><head>${fontLink}</head>${html}</html>`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  if (measure) {
    const wide = await page.evaluate(() => {
      const p = document.querySelector("p");
      return p ? p.scrollWidth : 0;
    });
    if (wide > 1500) overflow.push({ file, width: wide });
  }
  await page.screenshot({ path: join(outDir, file), omitBackground: !!transparent });
  await page.close();
};

const card = (title, subtitle) => `<body style="margin:0;width:${W}px;height:${H}px;background:${soft};display:flex;align-items:center;justify-content:center;font-family:${font}">
  <div style="text-align:center;max-width:1500px">${logoTag()}
    <div style="width:96px;height:8px;border-radius:4px;background:${L.accent};margin:0 auto 44px"></div>
    <h1 style="margin:0;color:${L.ink};font-weight:700;font-size:92px;line-height:1.08;letter-spacing:-0.02em">${esc(title)}</h1>
    ${subtitle ? `<p style="margin:36px 0 0;color:#4B5563;font-weight:400;font-size:44px;line-height:1.3">${esc(subtitle)}</p>` : ""}
  </div></body>`;

try {
  await shot(
    `<body style="margin:0;width:${W}px;height:${H}px;background:${soft}">
  <div style="position:absolute;left:${WX}px;top:${WY}px;width:${WW}px;height:${WH}px;border-radius:${R}px;background:#fff;box-shadow:0 0 0 1px rgba(17,24,39,.08),0 24px 60px -12px rgba(17,24,39,.22)"></div></body>`,
    W,
    H,
    "bg.png",
  );
  await shot(`<body style="margin:0;width:${WW}px;height:${WH}px;background:#000"><div style="width:${WW}px;height:${WH}px;border-radius:${R}px;background:#fff"></div></body>`, WW, WH, "mask.png");
  await shot(card(spec.title, spec.subtitle), W, H, "title.png");
  if (spec.end) await shot(card(spec.end.title, spec.end.subtitle), W, H, "end.png");

  const capCss = `body{margin:0;width:${W}px;height:${CAP_H}px;display:flex;align-items:center;justify-content:center;background:transparent}
  p{margin:0;white-space:nowrap;text-align:center;color:${L.ink};font:600 40px/1.25 ${font};letter-spacing:-0.005em;font-feature-settings:"tnum"}
  .m{font-weight:700;background:linear-gradient(transparent 58%,${hexToRgba(L.accent, 0.3)} 58%);padding:0 2px}`;
  for (const c of spec.chunks) {
    await shot(`<head><style>${capCss}</style></head><body><p>${markNumber(c.text)}</p></body>`, W, CAP_H, `cap-${c.id}.png`, true, true);
  }
  const stepCss = `body{margin:0;width:${W}px;height:${WY}px;background:transparent;position:relative}
  span{position:absolute;left:${WX}px;top:9px;height:30px;padding:0 14px;border-radius:15px;background:${L.accent};color:#fff;font:600 17px/30px ${font};letter-spacing:.01em}`;
  for (const s of spec.steps) {
    await shot(`<head><style>${stepCss}</style></head><body><span>${esc(s.text)}</span></body>`, W, WY, `step-${s.id}.png`, true);
  }
  await shot(
    `<body style="margin:0;width:${W}px;height:${H}px;background:transparent;display:flex;align-items:center;justify-content:center">
    <div style="width:220px;height:220px;border-radius:50%;background:${hexToRgba(L.accent, 0.92)};box-shadow:0 20px 60px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center">
    <div style="width:0;height:0;border-top:52px solid transparent;border-bottom:52px solid transparent;border-left:86px solid #fff;margin-left:18px"></div></div></body>`,
    W,
    H,
    "play.png",
    true,
  );
} finally {
  await browser.close();
}
writeFileSync(join(outDir, "overflow.json"), JSON.stringify(overflow));
console.log(`rendered ${spec.chunks.length} captions, ${spec.steps.length} step labels${overflow.length ? `, ${overflow.length} too wide` : ""}`);
