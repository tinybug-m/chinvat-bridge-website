/*
 * One illustration per article (keyed by slug) and one per category (the fallback for an article
 * that has no bespoke cover yet). `from` and `to` label the two sides of the seam; keep them short
 * and true to the article: no figures, names or claims the article does not make.
 * Alt text lives with the site, in src/data/insight-covers.ts.
 */
import {
  arrow, bars, chip, circle, clock, cross, curveArrow, cylinder, doc, gear, grid, line, magnifier, padlock,
  path, person, pin, polyline, rect, shield, text, tick, windowFrame,
} from "./primitives.mjs";

const codeLines = (x, y, n) => {
  let out = "";
  const pattern = [[0, 120], [28, 180], [28, 90], [56, 150], [28, 200], [0, 70], [28, 130], [56, 100]];
  for (let i = 0; i < n; i++) {
    const [indent, w] = pattern[i % pattern.length];
    out += rect(x + indent, y + i * 30, w, 11, i % 3 === 1 ? "c" : "h", 5);
  }
  return out;
};

export const SUBJECTS = {
  "software-project-rescue": {
    from: "Handover lost",
    to: "Back in control",
    svg:
      windowFrame(330, 200, 940, 470) +
      text(380, 300, "</>", { size: 54, weight: 700, spacing: 0 }) +
      codeLines(380, 340, 8) +
      codeLines(880, 300, 9) +
      // a broken handover path on the left, a key into the lock on the right
      path("M180 720 Q260 640 340 700", "cl") +
      cross(160, 700, 1.2) +
      padlock(1150, 560, 1.3, "s") +
      path("M1000 760 H1120", "ln") + circle(980, 760, 22, "s") + path("M1080 760 v18 M1100 760 v12", "ln") +
      rect(1290, 250, 170, 64, "c", 32) + text(1375, 291, "OWNER", { size: 20, cls: "tw", anchor: "middle", weight: 700 }),
  },

  "google-not-indexing-pages": {
    from: "Discovered",
    to: "Indexed",
    svg:
      doc(170, 260, 170, 220, { lines: 0 }) +
      doc(220, 330, 170, 220, { lines: 0 }) +
      doc(270, 400, 170, 220, { lines: 4 }) +
      rect(286, 556, 140, 40, "s", 20) + text(356, 583, "NOINDEX", { size: 16, anchor: "middle", weight: 700 }) +
      curveArrow(470, 430, 600, 330, 690, 380) +
      magnifier(780, 420, 110, "c") +
      text(780, 434, "INDEX?", { size: 22, anchor: "middle", weight: 700 }) +
      curveArrow(900, 380, 960, 300, 1020, 330) +
      windowFrame(1040, 230, 400, 420) +
      [0, 1, 2, 3].map((i) => rect(1070, 310 + i * 82, 50, 50, i === 2 ? "h" : "c", 12) + (i === 2 ? cross(1085, 325 + i * 82, 1) : tick(1080, 335 + i * 82, 1, "ln")) + bars(1140, 318 + i * 82, 260, 2, { gap: 24 })).join(""),
  },

  "how-to-choose-an-ai-consultant": {
    from: "Candidates",
    to: "The right fit",
    svg:
      [0, 1, 2].map((i) => {
        const x = 220 + i * 400;
        const chosen = i === 2;
        return (
          rect(x, 230, 320, 400, chosen ? "c" : "p", 22) +
          person(x + 160, 270, 1.1, chosen ? "p" : "h") +
          [0, 1, 2].map((j) => rect(x + 40, 430 + j * 52, 32, 32, chosen ? "s" : "h", 8) + (chosen ? tick(x + 44, 448 + j * 52, 0.8) : "") + rect(x + 90, 440 + j * 52, 180 - j * 30, 12, chosen ? "p" : "h", 6)).join("")
        );
      }).join("") +
      chip(1030, 180, 70, "s") +
      path("M380 690 H1340", "cl") + circle(1340, 690, 14, "s"),
  },

  "how-to-connect-business-systems": {
    from: "Out of sync",
    to: "One source of truth",
    svg:
      rect(170, 230, 260, 150, "p", 18) + text(300, 318, "CRM", { size: 30, anchor: "middle", weight: 700 }) +
      rect(170, 520, 260, 150, "p", 18) + text(300, 608, "ORDERS", { size: 30, anchor: "middle", weight: 700 }) +
      rect(1170, 230, 260, 150, "c", 18) + text(1300, 318, "ACCOUNTS", { size: 28, cls: "tw", anchor: "middle", weight: 700 }) +
      rect(1170, 520, 260, 150, "c", 18) + text(1300, 608, "STOCK", { size: 30, cls: "tw", anchor: "middle", weight: 700 }) +
      circle(800, 450, 110, "s") + text(800, 442, "FIELD", { size: 20, anchor: "middle", weight: 700 }) + text(800, 472, "OWNERS", { size: 20, anchor: "middle", weight: 700 }) +
      path("M430 305 C560 305 600 400 690 430", "cl") + path("M430 595 C560 595 600 500 690 470", "cl") +
      path("M910 430 C1000 400 1040 305 1170 305", "cl") + path("M910 470 C1000 500 1040 595 1170 595", "cl") +
      cross(540, 330, 0.9) + cross(540, 548, 0.9) +
      tick(1035, 330, 0.9) + tick(1035, 570, 0.9),
  },

  "how-much-does-seo-cost-uk": {
    from: "What it costs",
    to: "What it's worth",
    svg:
      // a balance: coins on the left pan, a rising chart on the right pan
      path("M800 250 V650", "ln") + rect(740, 650, 120, 26, "k", 8) + circle(800, 240, 18, "s") +
      path("M420 300 L1180 300", "ln") +
      path("M420 300 L330 470 M420 300 L510 470 M1180 300 L1090 470 M1180 300 L1270 470", "ln") +
      path("M310 470 H530 Q520 540 420 540 Q320 540 310 470 Z", "p") +
      path("M1070 470 H1290 Q1280 540 1180 540 Q1080 540 1070 470 Z", "p") +
      [0, 1, 2].map((i) => `<ellipse class="s" cx="${420}" cy="${458 - i * 22}" rx="62" ry="16"/>`).join("") +
      text(420, 400, "£", { size: 64, anchor: "middle", weight: 700, spacing: 0 }) +
      rect(1110, 420, 26, 50, "c", 4) + rect(1150, 390, 26, 80, "c", 4) + rect(1190, 350, 26, 120, "c", 4) + rect(1230, 310, 26, 160, "c", 4) +
      polyline([[1100, 400], [1160, 360], [1200, 320], [1265, 270]], "cl"),
  },

  "why-website-traffic-dropped": {
    from: "Sudden drop",
    to: "Cause found",
    svg:
      line(170, 680, 1440, 680) + line(170, 220, 170, 680) +
      [0, 1, 2, 3, 4].map((i) => line(170, 260 + i * 100, 1440, 260 + i * 100, "h")).join("") +
      polyline([[180, 330], [260, 310], [340, 340], [420, 300], [500, 320], [560, 310], [600, 560], [700, 580], [780, 560]], "cl") +
      polyline([[780, 560], [880, 520], [980, 470], [1080, 420], [1180, 380], [1280, 340], [1420, 300]], "cl") +
      circle(600, 560, 14, "s") +
      magnifier(600, 560, 70, "c") +
      [0, 1, 2, 3].map((i) => rect(950 + i * 120, 590, 90, 56, "c", 12) + tick(978 + i * 120, 618, 0.9)).join(""),
  },

  "software-maintenance-and-support": {
    from: "Launched",
    to: "Looked after",
    svg:
      windowFrame(250, 220, 680, 440) +
      bars(300, 310, 360, 3, { gap: 34 }) +
      rect(300, 440, 270, 170, "h", 14) + rect(600, 440, 280, 170, "h", 14) +
      gear(450, 525, 60, { cls: "c" }) +
      shield(1080, 210, 230, 280, "c") + tick(1035, 350, 2.2, "ln") +
      clock(1260, 560, 100, "p") +
      path("M930 620 Q1020 640 1120 600", "cl") +
      rect(980, 640, 160, 50, "s", 25) + text(1060, 672, "UPDATES", { size: 17, anchor: "middle", weight: 700 }),
  },

  "migrate-from-airtable": {
    from: "Spreadsheet-style base",
    to: "Real database",
    svg:
      grid(150, 260, 5, 7, 96, 56, { marks: [[0, 1, "s"], [2, 2, "c"], [1, 4, "s"], [3, 3, "c"], [4, 5, "s"], [2, 6, "c"]] }) +
      path("M660 450 H820", "cl") + arrow(820, 450, 900, 450, "cl") +
      [0, 1, 2].map((i) => rect(600 + i * 40, 380 + i * 50, 26, 26, i === 1 ? "c" : "s", 6)).join("") +
      cylinder(1180, 280, 210, 330, "c") +
      text(1180, 470, "POSTGRES", { size: 34, cls: "tw", anchor: "middle", weight: 700 }) +
      rect(1060, 650, 240, 54, "s", 27) + text(1180, 685, "PARALLEL RUN", { size: 18, anchor: "middle", weight: 700 }),
  },

  "dpia-for-ai-tools": {
    from: "An AI use",
    to: "Risk screened",
    svg:
      chip(400, 440, 150, "c") +
      person(260, 220, 0.9, "p") + person(560, 600, 0.9, "p") +
      path("M300 320 Q330 380 340 380 M520 600 Q480 560 470 520", "cl") +
      doc(820, 200, 400, 500, { lines: 0 }) +
      text(860, 300, "DPIA", { size: 48, weight: 700, spacing: 0.04 }) +
      [0, 1, 2, 3, 4].map((i) => rect(860, 350 + i * 62, 38, 38, i === 3 ? "s" : "c", 8) + (i === 3 ? "" : tick(866, 371 + i * 62, 0.9)) + rect(920, 362 + i * 62, 230 - (i % 2) * 60, 12, "h", 6)).join("") +
      shield(1320, 300, 190, 240, "s") + text(1320, 440, "ICO", { size: 30, anchor: "middle", weight: 700 }),
  },

  "software-requirements-document": {
    from: "A brief",
    to: "Comparable quotes",
    svg:
      doc(220, 190, 400, 520, { lines: 0 }) +
      text(260, 290, "AS A …", { size: 26, weight: 700 }) + bars(260, 320, 300, 3, { gap: 28 }) +
      text(260, 450, "MUST HAVE", { size: 22, weight: 700 }) +
      [0, 1, 2].map((i) => rect(260, 480 + i * 58, 32, 32, "s", 8) + tick(265, 498 + i * 58, 0.8) + rect(310, 490 + i * 58, 230 - i * 40, 12, "h", 6)).join("") +
      [0, 1, 2].map((i) => path(`M620 450 C720 450 760 ${280 + i * 170} 960 ${280 + i * 170}`, "cl")).join("") +
      [0, 1, 2].map((i) => rect(980, 220 + i * 170, 400, 130, "c", 18) + text(1020, 290 + i * 170, "QUOTE", { size: 26, cls: "tw", weight: 700 }) + rect(1200, 268 + i * 170, 140, 14, "p", 7) + rect(1200, 298 + i * 170, 100, 14, "p", 7)).join(""),
  },

  "change-domain-name-without-losing-seo": {
    from: "Old domain",
    to: "New domain",
    svg:
      windowFrame(150, 210, 520, 470) + rect(250, 226, 380, 26, "p", 13) + text(270, 246, "old-name.co.uk", { size: 16, spacing: 0.02 }) +
      windowFrame(930, 210, 520, 470) + rect(1030, 226, 380, 26, "p", 13) + text(1050, 246, "new-name.co.uk", { size: 16, spacing: 0.02 }) +
      [0, 1, 2, 3].map((i) => {
        const y = 300 + i * 92;
        return (
          rect(190, y, 440, 60, "h", 12) + bars(214, y + 24, 260, 1) +
          rect(970, y, 440, 60, "c", 12) + rect(994, y + 24, 260, 12, "p", 6) +
          arrow(650, y + 30, 950, y + 30, "cl") +
          rect(760, y + 12, 80, 36, "s", 18) + text(800, y + 37, "301", { size: 18, anchor: "middle", weight: 700, spacing: 0.02 })
        );
      }).join(""),
  },

  "replace-spreadsheets-with-custom-software": {
    from: "Spreadsheet",
    to: "System",
    svg:
      grid(160, 220, 6, 8, 100, 58, { marks: [[1, 2, "s"], [4, 3, "s"], [2, 5, "c"], [5, 6, "c"], [0, 7, "s"]] }) +
      windowFrame(820, 220, 620, 464) +
      rect(840, 286, 150, 380, "h", 12) + bars(860, 310, 110, 6, { gap: 40, cls: "p" }) +
      rect(1010, 286, 410, 110, "c", 14) + text(1035, 350, "ORDERS", { size: 24, cls: "tw", weight: 700 }) +
      rect(1010, 414, 195, 110, "s", 14) + rect(1225, 414, 195, 110, "p", 14) +
      bars(1035, 550, 360, 3, { gap: 30 }) +
      rect(1290, 620, 130, 42, "k", 21) + text(1355, 648, "SAVE", { size: 16, cls: "tw", anchor: "middle", weight: 700 }),
  },

  "where-the-name-chinvat-bridge-comes-from": {
    from: "An honest look",
    to: "A way across",
    svg:
      // two banks and one span between them
      path("M100 560 H420 L470 760 H100 Z", "h") + path("M1180 560 H1500 V760 H1130 Z", "h") +
      path("M420 560 Q800 300 1180 560", "ln") +
      path("M420 560 Q800 360 1180 560 L1180 590 Q800 400 420 590 Z", "c") +
      [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
        const t = (i + 1) / 10;
        const x = 420 + 760 * t;
        const y = (1 - t) * (1 - t) * 560 + 2 * (1 - t) * t * 360 + t * t * 560;
        return line(x, y - 120 + Math.abs(t - 0.5) * 120, x, y);
      }).join("") +
      path("M420 450 Q800 210 1180 450", "cl") +
      circle(800, 330, 16, "s") + circle(800, 330, 40, "cl"),
  },

  "where-ai-can-save-your-business-time": {
    from: "Hours by hand",
    to: "Time back",
    svg:
      clock(330, 450, 170, "p") +
      [0, 1, 2].map((i) => doc(600, 220 + i * 160, 110, 130, { lines: 3, fold: 24 })).join("") +
      [0, 1, 2].map((i) => path(`M720 ${285 + i * 160} C800 ${285 + i * 160} 820 450 880 450`, "cl")).join("") +
      chip(980, 450, 160, "c") +
      path("M1080 450 H1180", "cl") + arrow(1180, 450, 1230, 450, "cl") +
      rect(1240, 330, 220, 240, "s", 24) + clock(1350, 450, 80, "p"),
  },

  "what-should-you-automate-first": {
    from: "Everything on the list",
    to: "Start here",
    svg:
      [0, 1, 2, 3, 4, 5].map((i) => rect(150, 210 + i * 84, 300, 58, "p", 12) + rect(170, 232 + i * 84, 180 - (i % 3) * 30, 12, "h", 6)).join("") +
      `<circle class="c" cx="900" cy="390" r="190" fill-opacity="0.55"/>` +
      `<circle class="c" cx="1120" cy="390" r="190" fill-opacity="0.55"/>` +
      `<circle class="c" cx="1010" cy="570" r="190" fill-opacity="0.55"/>` +
      circle(1010, 450, 56, "s") +
      text(910, 330, "REPEATED", { size: 20, cls: "tw", anchor: "middle", weight: 700 }) +
      text(1160, 330, "RULE-BASED", { size: 20, cls: "tw", anchor: "middle", weight: 700 }) +
      text(1010, 680, "MOVES DATA", { size: 20, cls: "tw", anchor: "middle", weight: 700 }) +
      path("M450 450 C560 450 620 450 690 450", "cl") + arrow(690, 450, 720, 450, "cl"),
  },

  "why-your-website-isnt-bringing-you-customers": {
    from: "Visitors",
    to: "Enquiries",
    svg:
      [0, 1, 2, 3, 4].map((i) => person(180 + (i % 2) * 90, 210 + i * 100, 0.7, "h")).join("") +
      path("M330 420 C450 420 470 450 560 450", "cl") +
      rect(600, 190, 300, 540, "k", 40) + rect(620, 230, 260, 460, "p", 20) +
      bars(650, 270, 200, 3, { gap: 30 }) +
      rect(650, 380, 200, 130, "h", 12) +
      rect(650, 560, 200, 64, "s", 32) + text(750, 600, "CONTACT", { size: 18, anchor: "middle", weight: 700 }) +
      path("M900 590 C1000 590 1040 470 1120 470", "cl") +
      rect(1130, 360, 300, 220, "c", 22) + doc(1180, 400, 110, 140, { lines: 3, fold: 24, cls: "p" }) + tick(1320, 470, 1.6) +
      pin(1280, 600, 1.1, "s"),
  },

  "when-should-a-business-build-custom-software": {
    from: "Off the shelf",
    to: "Built to fit",
    svg:
      // a boxed product on the left, blocks fitted to the business on the right
      path("M180 380 L380 300 L580 380 L380 460 Z", "p") + path("M180 380 V600 L380 680 V460 Z", "h") + path("M580 380 V600 L380 680 V460 Z", "p") +
      path("M260 348 L460 428", "ln") + rect(240, 520, 90, 50, "s", 6) +
      path("M640 520 H760", "cl") + arrow(760, 520, 900, 520, "cl") +
      line(800, 520, 800, 300) + path("M800 300 L900 300 L930 330 L900 360 L800 360 Z", "p") + text(820, 340, "FIT?", { size: 20, weight: 700 }) +
      rect(1000, 560, 200, 110, "c", 10) + rect(1210, 560, 200, 110, "c", 10) +
      rect(1000, 440, 130, 110, "s", 10) + rect(1140, 440, 270, 110, "c", 10) +
      rect(1070, 320, 270, 110, "c", 10) + rect(1150, 230, 110, 80, "s", 10),
  },
};

export const FALLBACKS = {
  "ai-workflows": {
    from: "Manual steps",
    to: "Assisted workflow",
    svg:
      [0, 1, 2].map((i) => doc(200, 220 + i * 160, 120, 130, { lines: 3, fold: 24 })).join("") +
      [0, 1, 2].map((i) => path(`M330 ${285 + i * 160} C450 ${285 + i * 160} 520 450 640 450`, "cl")).join("") +
      chip(800, 450, 180, "c") +
      path("M910 450 H1040", "cl") + arrow(1040, 450, 1100, 450, "cl") +
      rect(1120, 330, 300, 240, "s", 24) + tick(1220, 450, 2.4),
  },
  "process-automation": {
    from: "By hand",
    to: "Automated",
    svg:
      gear(560, 400, 140, { teeth: 12, cls: "p" }) + gear(800, 560, 110, { teeth: 10, cls: "c" }) + gear(1040, 380, 150, { teeth: 12, cls: "s" }) +
      path("M180 720 H1420", "cl") + [0, 1, 2, 3, 4].map((i) => rect(240 + i * 250, 660, 120, 60, i % 2 ? "c" : "p", 8)).join(""),
  },
  "seo-discovery": {
    from: "Hard to find",
    to: "Found",
    svg:
      windowFrame(180, 220, 600, 460) + rect(240, 290, 480, 50, "p", 25) + magnifier(690, 315, 16, "c") +
      [0, 1, 2].map((i) => bars(240, 380 + i * 90, 420, 2, { gap: 28 })).join("") +
      magnifier(1000, 420, 150, "c") +
      polyline([[920, 470], [980, 430], [1030, 450], [1090, 380]], "cl") +
      pin(1330, 300, 1.6, "s"),
  },
  "software-strategy": {
    from: "Plan",
    to: "Build",
    svg:
      rect(170, 220, 560, 460, "p", 18) + grid(200, 250, 8, 7, 62, 58, { cls: "p", head: "p" }) +
      path("M260 600 L460 340 L660 600 Z", "cl") +
      windowFrame(860, 220, 580, 460) + text(910, 330, "</>", { size: 54, weight: 700, spacing: 0 }) + codeLines(910, 370, 9),
  },
  "our-name": null, // filled below: the same bridge as the name article
  default: null,
};
FALLBACKS["our-name"] = SUBJECTS["where-the-name-chinvat-bridge-comes-from"];
FALLBACKS.default = { ...SUBJECTS["where-the-name-chinvat-bridge-comes-from"], from: "Current state", to: "Better systems" };
