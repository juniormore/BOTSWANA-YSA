// "Save as image" on the pass (user, 2026-12-16): an offline copy of the QR for the check-in desk.
// Only name, registration number and QR: room details stay on the live page (a saved copy can't update).
// The image is built when the pass loads, so the tap can open the share sheet straight away (Safari only
// allows sharing directly from a tap). Phones with file sharing: share sheet ("Save Image" → Photos).
// Others: a normal download.
import { drawQr } from "./qr.js";

const W = 1080, H = 1560;

function fitText(ctx, text, maxWidth, font, sizes) {
  for (const s of sizes) { ctx.font = font(s); if (ctx.measureText(text).width <= maxWidth) return; }
}

export async function buildPassImage({ first, last, full, unit, number, qrText, logo }) {
  await document.fonts?.ready;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  // Top: logo + dates, then the Botswana flag stripe (as on the pass page).
  const lh = 340, lw = Math.round(lh * (logo.naturalWidth || 400) / (logo.naturalHeight || 490));
  if (logo.complete && logo.naturalWidth) ctx.drawImage(logo, (W - lw) / 2, 40, lw, lh);
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = "#0f2b46";
  ctx.font = "500 34px Poppins, sans-serif";
  ctx.fillText("17–21 December, Palapye", W / 2, 430);
  const stripe = [["#75aadb", 13], ["#fff", 5], ["#000", 14], ["#fff", 5], ["#75aadb", 13]];
  let y = 460;
  for (const [col, h] of stripe) { ctx.fillStyle = col; ctx.fillRect(0, y, W, h); y += h; }
  // Name, full name, unit.
  ctx.fillStyle = "#0f2b46";
  fitText(ctx, first, W - 120, (s) => `800 ${s}px Bricolage, Poppins, sans-serif`, [96, 84, 72, 60, 48]);
  ctx.fillText(first, W / 2, 620);
  ctx.fillStyle = "#1c2a38";
  fitText(ctx, last, W - 120, (s) => `600 ${s}px Bricolage, Poppins, sans-serif`, [60, 52, 44, 36]);
  ctx.fillText(last, W / 2, 690);
  ctx.fillStyle = "#5d6c7b";
  fitText(ctx, full, W - 120, (s) => `400 ${s}px Poppins, sans-serif`, [34, 30, 26]);
  ctx.fillText(full, W / 2, 745);
  if (unit) { fitText(ctx, unit, W - 120, (s) => `500 ${s}px Poppins, sans-serif`, [32, 28, 24, 20]); ctx.fillStyle = "#1c2a38"; ctx.fillText(unit, W / 2, 795); }
  // QR, big, with a border.
  const q = 600, qx = (W - q) / 2, qy = 830;
  ctx.strokeStyle = "#dbe4ec"; ctx.lineWidth = 3; ctx.strokeRect(qx - 12, qy - 12, q + 24, q + 24);
  drawQr(ctx, qrText, qx, qy, q);
  ctx.fillStyle = "#1c2a38"; ctx.font = "400 34px Poppins, sans-serif";
  ctx.fillText(`Registration ${number}`, W / 2, 1500);
  return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
}

export async function savePassImage(blob, fileName) {
  const file = new File([blob], fileName, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "My YSA Conference pass" }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancelled"; /* fall through to download */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = fileName;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}
