import sharp from "sharp";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.join(root, "public/assets/logo.jpeg");
const outputDir = path.join(root, "public/icons");
const brand = "#6b101b";
await mkdir(outputDir, { recursive: true });

async function render(name, size, scale) {
  const inner = Math.round(size * scale);
  const left = Math.floor((size - inner) / 2);
  const top = Math.floor((size - inner) / 2);
  const circle = Buffer.from(`<svg width="${inner}" height="${inner}" viewBox="0 0 ${inner} ${inner}"><circle cx="${inner / 2}" cy="${inner / 2}" r="${inner / 2}" fill="white"/></svg>`);
  const logo = await sharp(source).resize(inner, inner, { fit: "contain", background: brand }).ensureAlpha().composite([{ input: circle, blend: "dest-in" }]).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: brand } })
    .composite([{ input: logo, left, top }]).png().toFile(path.join(outputDir, name));
}

await render("icon-192.png", 192, 0.86);
await render("icon-512.png", 512, 0.86);
await render("icon-maskable-192.png", 192, 0.68);
await render("icon-maskable-512.png", 512, 0.68);
await render("apple-touch-icon.png", 180, 0.86);
await render("badge-96.png", 96, 0.68);
await render("favicon-48.png", 48, 0.86);
await copyFile(path.join(outputDir, "favicon-48.png"), path.join(root, "src/app/icon.png"));
await copyFile(path.join(outputDir, "apple-touch-icon.png"), path.join(root, "src/app/apple-icon.png"));
console.log("Generated PWA icons from public/assets/logo.jpeg without changing the source asset.");
