// QR code as an SVG element (built with DOM calls, no innerHTML).
import qrcode from "../vendor/qrcode-generator-2.0.4.mjs";

const NS = "http://www.w3.org/2000/svg";

export function qrSvg(text, { margin = 0, level = "M" } = {}) {
  const qr = qrcode(0, level);
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + margin} ${y + margin}h1v1h-1z`;
  const size = n + margin * 2;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "QR code");
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", d);
  svg.append(path);
  return svg;
}

// QR drawn on a canvas (for the "Save as image" pass). Black squares on white, `quiet` modules of margin.
export function drawQr(ctx, text, x, y, size, { quiet = 2, level = "M" } = {}) {
  const qr = qrcode(0, level);
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const cell = Math.floor(size / (n + quiet * 2));
  const off = Math.round((size - cell * n) / 2);
  ctx.fillStyle = "#fff";
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(x + off + c * cell, y + off + r * cell, cell, cell);
}
