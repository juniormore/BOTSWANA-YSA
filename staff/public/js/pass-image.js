// "Save QR" on the pass (user, 2026-12-16): an image of the pass to keep in the phone's gallery, for
// check-in without internet. It holds what the pass shows at that moment (check-in state, and after
// check-in the roommate and room), with an "as of" time so an old copy is recognisable.
// Saving: the page shows the image and people press and hold it ("Save to Photos" on iPhone, "Download
// image" on Android): the share sheet and file downloads did not reach the gallery (user, 2026-12-16).
import { drawQr } from "./qr.js";

const W = 1080;

function fitFont(ctx, text, maxWidth, font, sizes) {
  for (const s of sizes) { ctx.font = font(s); if (ctx.measureText(text).width <= maxWidth) return; }
}

const asOf = () => new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Gaborone", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
}).format(new Date());

// info: { first, last, unit, number, qrText, logo, checkedIn, hasRoom, roommate: {name, unit}|null, place }
export async function buildPassImage(info) {
  await document.fonts?.ready;
  const roomRows = info.checkedIn ? 2 : 0;
  const H = 1600 + roomRows * 140 + (roomRows ? 40 : 0);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";

  // Header: logo + dates, then the flag stripe.
  const { logo } = info;
  if (logo?.complete && logo.naturalWidth) {
    const lh = 300, lw = Math.round(lh * logo.naturalWidth / logo.naturalHeight);
    ctx.drawImage(logo, (W - lw) / 2, 36, lw, lh);
  }
  ctx.fillStyle = "#0f2b46"; ctx.font = "500 34px Poppins, sans-serif";
  ctx.fillText("17–21 December, Palapye", W / 2, 384);
  let y = 410;
  for (const [col, h] of [["#75aadb", 13], ["#fff", 5], ["#000", 14], ["#fff", 5], ["#75aadb", 13]]) {
    ctx.fillStyle = col; ctx.fillRect(0, y, W, h); y += h;
  }

  // Name, unit, check-in state.
  ctx.fillStyle = "#0f2b46";
  fitFont(ctx, info.first, W - 120, (s) => `800 ${s}px Bricolage, Poppins, sans-serif`, [96, 84, 72, 60, 48]);
  ctx.fillText(info.first, W / 2, 560);
  ctx.fillStyle = "#1c2a38";
  fitFont(ctx, info.last, W - 120, (s) => `600 ${s}px Bricolage, Poppins, sans-serif`, [60, 52, 44, 36]);
  ctx.fillText(info.last, W / 2, 630);
  if (info.unit) {
    ctx.fillStyle = "#5d6c7b";
    fitFont(ctx, info.unit, W - 120, (s) => `500 ${s}px Poppins, sans-serif`, [32, 28, 24, 20]);
    ctx.fillText(info.unit, W / 2, 685);
  }
  const state = info.checkedIn ? "Checked in" : "Not checked in yet";
  ctx.font = "500 32px Poppins, sans-serif";
  const sw = ctx.measureText(state).width + 64;
  ctx.fillStyle = info.checkedIn ? "#e3f4ea" : "#fbf1dc";
  roundRect(ctx, (W - sw) / 2, 712, sw, 56, 28); ctx.fill();
  ctx.fillStyle = info.checkedIn ? "#1f7a4a" : "#7a5a12";
  ctx.fillText(state, W / 2, 751);

  // QR + number.
  const q = 600, qx = (W - q) / 2, qy = 800;
  ctx.strokeStyle = "#dbe4ec"; ctx.lineWidth = 3; ctx.strokeRect(qx - 12, qy - 12, q + 24, q + 24);
  drawQr(ctx, info.qrText, qx, qy, q);
  ctx.fillStyle = "#1c2a38"; ctx.font = "600 36px Poppins, sans-serif";
  ctx.fillText(info.number, W / 2, 1470);

  // After check-in: roommate, then room.
  y = 1510;
  if (roomRows) {
    ctx.fillStyle = "#e4f0fa"; roundRect(ctx, 60, y, W - 120, roomRows * 140 + 20, 28); ctx.fill();
    const rows = [
      ["ROOMMATE", info.roommate ? info.roommate.name : (info.hasRoom ? "None, the room is yours" : "Not assigned yet"),
        info.roommate?.unit ?? ""],
      ["ROOM", !info.hasRoom ? "Not assigned yet" : (info.place || "To be added"), ""],
    ];
    ctx.textAlign = "left";
    rows.forEach(([label, value, sub], i) => {
      const top = y + 20 + i * 140;
      ctx.fillStyle = "#5d6c7b"; ctx.font = "500 26px Poppins, sans-serif"; ctx.fillText(label, 110, top + 34);
      ctx.fillStyle = "#0f2b46";
      fitFont(ctx, value, W - 220, (s) => `700 ${s}px Poppins, sans-serif`, [42, 36, 30, 26]);
      ctx.fillText(value, 110, top + 84);
      if (sub) { ctx.fillStyle = "#5d6c7b"; fitFont(ctx, sub, W - 220, (s) => `400 ${s}px Poppins, sans-serif`, [28, 24, 20]); ctx.fillText(sub, 110, top + 122); }
    });
    ctx.textAlign = "center";
    y += roomRows * 140 + 40;
  }
  ctx.fillStyle = "#5d6c7b"; ctx.font = "400 28px Poppins, sans-serif";
  ctx.fillText(`As of ${asOf()}`, W / 2, y + 50);

  return new Promise((resolve) => c.toBlob((b) => resolve(b), "image/png"));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
