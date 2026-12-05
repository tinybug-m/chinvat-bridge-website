/*
 * SVG building blocks for the Insights covers. Every shape carries a role class, not a colour:
 * the renderer draws the subject twice, left of the seam as ink line work ("drawn") and right of it
 * in the site's cobalt, saffron and slab ("built"). Roles:
 *   p  slab (raised paper)      c  cobalt glass       s  saffron glass
 *   h  haze                     k  solid ink          ln ink line, no fill
 *   cl cobalt line              t  mono text          tw text on cobalt
 * Coordinates are in the cover's 1600 × 900 space; the seam is x = 800.
 */

export const r = (n) => Math.round(n * 10) / 10;

export function rect(x, y, w, h, cls = "p", rx = 14) {
  return `<rect class="${cls}" x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" rx="${rx}"/>`;
}

export function circle(cx, cy, rad, cls = "p") {
  return `<circle class="${cls}" cx="${r(cx)}" cy="${r(cy)}" r="${r(rad)}"/>`;
}

export function line(x1, y1, x2, y2, cls = "ln") {
  return `<path class="${cls}" d="M${r(x1)} ${r(y1)} L${r(x2)} ${r(y2)}"/>`;
}

export function path(d, cls = "ln") {
  return `<path class="${cls}" d="${d}"/>`;
}

export function text(x, y, str, { size = 22, cls = "t", anchor = "start", weight = 500, spacing = 0.08 } = {}) {
  const safe = String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<text class="${cls}" font-family="Mono, monospace" x="${r(x)}" y="${r(y)}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" letter-spacing="${spacing}em">${safe}</text>`;
}

/** Bars standing in for lines of text. */
export function bars(x, y, w, n, { gap = 26, h = 10, cls = "h", ragged = true } = {}) {
  let out = "";
  for (let i = 0; i < n; i++) {
    const width = ragged ? w * [1, 0.86, 0.94, 0.72, 0.9, 0.64][i % 6] : w;
    out += rect(x, y + i * gap, width, h, cls, h / 2);
  }
  return out;
}

/** A browser or app window: frame, title bar and three dots. */
export function windowFrame(x, y, w, h, { cls = "p", bar = "h" } = {}) {
  return (
    rect(x, y, w, h, cls, 18) +
    `<path class="${bar}" d="M${x + 18} ${y} H${x + w - 18} Q${x + w} ${y} ${x + w} ${y + 18} V${y + 46} H${x} V${y + 18} Q${x} ${y} ${x + 18} ${y} Z"/>` +
    circle(x + 26, y + 23, 6, "k") +
    circle(x + 46, y + 23, 6, "k") +
    circle(x + 66, y + 23, 6, "k")
  );
}

/** A page with a folded corner. */
export function doc(x, y, w, h, { cls = "p", lines = 5, fold = 34 } = {}) {
  return (
    `<path class="${cls}" d="M${x + 12} ${y} H${x + w - fold} L${x + w} ${y + fold} V${y + h - 12} Q${x + w} ${y + h} ${x + w - 12} ${y + h} H${x + 12} Q${x} ${y + h} ${x} ${y + h - 12} V${y + 12} Q${x} ${y} ${x + 12} ${y} Z"/>` +
    `<path class="ln" d="M${x + w - fold} ${y} V${y + fold} H${x + w}"/>` +
    (lines ? bars(x + 26, y + fold + 26, w - 70, lines, { gap: Math.min(28, (h - fold - 50) / lines) }) : "")
  );
}

export function tick(x, y, s = 1, cls = "ln") {
  return `<path class="${cls}" d="M${x} ${y} l${10 * s} ${10 * s} l${20 * s} ${-22 * s}"/>`;
}

export function cross(x, y, s = 1, cls = "ln") {
  return `<path class="${cls}" d="M${x} ${y} l${20 * s} ${20 * s} M${x + 20 * s} ${y} l${-20 * s} ${20 * s}"/>`;
}

/** Arrow from (x1,y1) to (x2,y2), straight, with an open head. */
export function arrow(x1, y1, x2, y2, cls = "ln") {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const l = 16;
  const h1 = [x2 - l * Math.cos(a - 0.5), y2 - l * Math.sin(a - 0.5)];
  const h2 = [x2 - l * Math.cos(a + 0.5), y2 - l * Math.sin(a + 0.5)];
  return path(`M${r(x1)} ${r(y1)} L${r(x2)} ${r(y2)} M${r(h1[0])} ${r(h1[1])} L${r(x2)} ${r(y2)} L${r(h2[0])} ${r(h2[1])}`, cls);
}

/** Curved arrow through a control point. */
export function curveArrow(x1, y1, cx, cy, x2, y2, cls = "ln") {
  const a = Math.atan2(y2 - cy, x2 - cx);
  const l = 16;
  const h1 = [x2 - l * Math.cos(a - 0.5), y2 - l * Math.sin(a - 0.5)];
  const h2 = [x2 - l * Math.cos(a + 0.5), y2 - l * Math.sin(a + 0.5)];
  return path(`M${r(x1)} ${r(y1)} Q${r(cx)} ${r(cy)} ${r(x2)} ${r(y2)} M${r(h1[0])} ${r(h1[1])} L${r(x2)} ${r(y2)} L${r(h2[0])} ${r(h2[1])}`, cls);
}

/** Database cylinder, top ellipse centred on (cx, y). */
export function cylinder(cx, y, rx, h, cls = "c") {
  const ry = rx * 0.28;
  return (
    `<path class="${cls}" d="M${cx - rx} ${y} V${y + h} A${rx} ${ry} 0 0 0 ${cx + rx} ${y + h} V${y} Z"/>` +
    `<ellipse class="${cls}" cx="${cx}" cy="${y}" rx="${rx}" ry="${ry}"/>` +
    `<path class="ln" d="M${cx - rx} ${y + h / 3} A${rx} ${ry} 0 0 0 ${cx + rx} ${y + h / 3} M${cx - rx} ${y + (2 * h) / 3} A${rx} ${ry} 0 0 0 ${cx + rx} ${y + (2 * h) / 3}"/>`
  );
}

export function gear(cx, cy, rad, { teeth = 10, cls = "c", hole = 0.38 } = {}) {
  const pts = [];
  const inner = rad * 0.8;
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const rr = i % 4 < 2 ? rad : inner;
    pts.push(`${r(cx + rr * Math.cos(a))} ${r(cy + rr * Math.sin(a))}`);
  }
  return `<path class="${cls}" d="M${pts.join(" L")} Z"/>` + circle(cx, cy, rad * hole, "p");
}

export function magnifier(cx, cy, rad, cls = "c") {
  const a = Math.PI / 4;
  const x1 = cx + rad * Math.cos(a);
  const y1 = cy + rad * Math.sin(a);
  return (
    `<path class="k" d="M${r(x1 - 6)} ${r(y1 + 6)} L${r(x1 + rad * 0.75 - 8)} ${r(y1 + rad * 0.75 + 8)} L${r(x1 + rad * 0.75 + 8)} ${r(y1 + rad * 0.75 - 8)} L${r(x1 + 6)} ${r(y1 - 6)} Z"/>` +
    circle(cx, cy, rad, cls) +
    circle(cx, cy, rad * 0.78, "p")
  );
}

export function padlock(x, y, s = 1, cls = "s") {
  return (
    path(`M${x + 18 * s} ${y + 46 * s} V${y + 28 * s} A${22 * s} ${22 * s} 0 0 1 ${x + 62 * s} ${y + 28 * s} V${y + 46 * s}`, "ln") +
    rect(x, y + 44 * s, 80 * s, 62 * s, cls, 10 * s) +
    circle(x + 40 * s, y + 70 * s, 7 * s, "k") +
    rect(x + 37 * s, y + 72 * s, 6 * s, 18 * s, "k", 2)
  );
}

export function shield(cx, y, w, h, cls = "c") {
  const hw = w / 2;
  return path(`M${cx} ${y} L${cx + hw} ${y + h * 0.16} V${y + h * 0.48} Q${cx + hw} ${y + h * 0.82} ${cx} ${y + h} Q${cx - hw} ${y + h * 0.82} ${cx - hw} ${y + h * 0.48} V${y + h * 0.16} Z`, cls);
}

export function clock(cx, cy, rad, cls = "p") {
  let ticks = "";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ticks += line(cx + rad * 0.82 * Math.cos(a), cy + rad * 0.82 * Math.sin(a), cx + rad * 0.92 * Math.cos(a), cy + rad * 0.92 * Math.sin(a));
  }
  return circle(cx, cy, rad, cls) + ticks + line(cx, cy, cx, cy - rad * 0.6) + line(cx, cy, cx + rad * 0.45, cy + rad * 0.12) + circle(cx, cy, 6, "k");
}

/** An "AI" chip: a square with pins on every side. */
export function chip(cx, cy, s, cls = "c") {
  let pins = "";
  for (let i = 0; i < 4; i++) {
    const o = -s * 0.3 + (i * s * 0.6) / 3;
    pins += line(cx + o, cy - s / 2 - 18, cx + o, cy - s / 2) + line(cx + o, cy + s / 2, cx + o, cy + s / 2 + 18);
    pins += line(cx - s / 2 - 18, cy + o, cx - s / 2, cy + o) + line(cx + s / 2, cy + o, cx + s / 2 + 18, cy + o);
  }
  return pins + rect(cx - s / 2, cy - s / 2, s, s, cls, 14) + text(cx, cy + s * 0.12, "AI", { size: s * 0.32, cls: "tw", anchor: "middle", weight: 700, spacing: 0.02 });
}

export function person(cx, y, s = 1, cls = "p") {
  return circle(cx, y + 22 * s, 20 * s, cls) + path(`M${cx - 38 * s} ${y + 96 * s} Q${cx - 38 * s} ${y + 52 * s} ${cx} ${y + 52 * s} Q${cx + 38 * s} ${y + 52 * s} ${cx + 38 * s} ${y + 96 * s} Z`, cls);
}

export function pin(cx, y, s = 1, cls = "s") {
  return path(`M${cx} ${y + 80 * s} C${cx - 10 * s} ${y + 58 * s} ${cx - 34 * s} ${y + 46 * s} ${cx - 34 * s} ${y + 30 * s} A${34 * s} ${34 * s} 0 0 1 ${cx + 34 * s} ${y + 30 * s} C${cx + 34 * s} ${y + 46 * s} ${cx + 10 * s} ${y + 58 * s} ${cx} ${y + 80 * s} Z`, cls) + circle(cx, y + 30 * s, 12 * s, "p");
}

/** A spreadsheet grid: header row in haze, optional highlighted cells. */
export function grid(x, y, cols, rows, cw, ch, { cls = "p", head = "h", marks = [] } = {}) {
  let out = rect(x, y, cols * cw, rows * ch, cls, 8);
  out += rect(x, y, cols * cw, ch, head, 8);
  for (const [cx, cy, mcls] of marks) out += rect(x + cx * cw + 6, y + cy * ch + 6, cw - 12, ch - 12, mcls, 4);
  for (let i = 1; i < cols; i++) out += line(x + i * cw, y, x + i * cw, y + rows * ch);
  for (let j = 1; j < rows; j++) out += line(x, y + j * ch, x + cols * cw, y + j * ch);
  return out;
}

/** A simple line chart polyline through points. */
export function polyline(points, cls = "cl") {
  return path("M" + points.map(([x, y]) => `${r(x)} ${r(y)}`).join(" L"), cls);
}
