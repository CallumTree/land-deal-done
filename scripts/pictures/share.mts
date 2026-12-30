// Makes the picture that shows when a link to Arnor is shared, and the icons
// for the browser tab and a phone's home screen. Run it after the front page
// pictures or the mark change: npx tsx scripts/pictures/share.mts

import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const file = (path: string, type: string) => `data:${type};base64,${readFileSync(path).toString("base64")}`;
/** The same mark as src/ui/icons.tsx, heavier when it has to be read very small. */
const mark = (px: number, weight = 2.2) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none"><path d="M4 7.5 13.5 3l7 6.5L17.5 20 5.5 21Z" stroke="#ff6b6b" stroke-width="${weight}" stroke-linejoin="round"/><path d="M11.5 20.5 12 13.5M12 13.5l4.5-2.5M12 13.5 8.5 10" stroke="#fff" stroke-width="${weight}" stroke-linecap="round"/></svg>`;

const browser = await chromium.launch({ channel: "chrome", args: ["--no-sandbox"] });
/** `clear` leaves whatever isn't drawn on see-through. */
async function picture(width: number, height: number, html: string, type: "png" | "jpeg", { quality, clear = false }: { quality?: number; clear?: boolean } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>@font-face{font-family:Mona;src:url(${file("src/fonts/MonaSans.woff2", "font/woff2")});font-weight:400 800;font-stretch:100% 125%}*{margin:0}body{width:${width}px;height:${height}px;overflow:hidden;background:${clear ? "none" : "#000"}}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  const shot = await page.screenshot({ type, quality, omitBackground: clear });
  await page.close();
  return shot;
}

writeFileSync(
  "src/app/opengraph-image.jpg",
  await picture(
    1200,
    630,
    `<div style="position:absolute;inset:0;background:url(${file("src/front/pictures/homes-wide.webp", "image/webp")}) 50% 42%/cover"></div>
     <div style="position:absolute;inset:0;background:linear-gradient(transparent 60%,rgb(0 0 0/.72))"></div>
     <div style="position:absolute;left:56px;bottom:48px;display:flex;align-items:center;gap:18px;color:#fff;font:700 52px Mona;font-stretch:118%;letter-spacing:-.02em">${mark(62)}Arnor</div>`,
    "jpeg",
    { quality: 86 }
  )
);
writeFileSync("src/app/opengraph-image.alt.txt", "A new estate at dusk, designed by Arnor");
/** On a black tile, or its white half would vanish in a light browser. */
const tile = mark(32, 2.6).replace('fill="none">', 'fill="none"><rect width="24" height="24" rx="5" fill="#000"/>');
writeFileSync("src/app/icon.svg", `${tile}\n`);
writeFileSync("src/app/apple-icon.png", await picture(180, 180, `<div style="padding:30px">${mark(120)}</div>`, "png"));

// Old browsers and some apps still ask for favicon.ico: one 32px picture in the smallest wrapper there is.
const small = await picture(32, 32, tile, "png", { clear: true });
const head = Buffer.alloc(22);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(1, 4);
head.writeUInt8(32, 6);
head.writeUInt8(32, 7);
head.writeUInt16LE(1, 10);
head.writeUInt16LE(32, 12);
head.writeUInt32LE(small.length, 14);
head.writeUInt32LE(22, 18);
writeFileSync("src/app/favicon.ico", Buffer.concat([head, small]));
await browser.close();
