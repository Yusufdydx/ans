(function () {
  "use strict";

  const STORAGE_KEY = "leer_academy_progress_v1";
  const BASE_PATH = (window.LEER_BASE_PATH || ".").replace(/\/+$/, "");
  const appEl = document.getElementById("app");
  const printBtn = document.getElementById("btn-print-view");

  function resolveAsset(relPath) {
    if (!relPath) return "";
    if (/^https?:\/\//i.test(relPath)) return relPath;
    return BASE_PATH + "/" + String(relPath).replace(/^\.\//, "");
  }

  let catalogueCache = null;
  const courseCache = new Map();

  function loadProgress() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : { completed: {}, quizAnswers: {} };
    } catch (_err) {
      return { completed: {}, quizAnswers: {} };
    }
  }

  function saveProgress(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore storage errors inside restricted contexts
    }
  }

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseRoute() {
    const hash = window.location.hash.replace(/^#/, "") || "/";
    const parts = hash.split("/").filter(Boolean);
    if (parts.length === 0) return { view: "catalogue" };
    if (parts[0] === "certifications") return { view: "certifications" };
    if (parts[0] === "course" && parts[1]) {
      const courseId = parts[1].padStart(2, "0");
      if (parts[2] === "resources") return { view: "resources", courseId };
      const lessonNum = parts[2] === "lesson" && parts[3] ? Number(parts[3]) : 1;
      return {
        view: "lesson",
        courseId,
        lessonNum: Number.isFinite(lessonNum) && lessonNum >= 1 ? lessonNum : 1,
      };
    }
    return { view: "catalogue" };
  }

  function updateNavHighlight(view) {
    document.querySelectorAll(".topnav a").forEach((link) => {
      const navKey = link.getAttribute("data-nav");
      const active =
        (view === "catalogue" && navKey === "catalogue") ||
        (view === "certifications" && navKey === "certifications") ||
        (view === "resources" && navKey === "resources");
      link.classList.toggle("is-active", active);
    });
  }

  async function fetchJson(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      throw new Error("Could not load " + url + " (status " + res.status + ")");
    }
    return res.json();
  }

  async function getCatalogue() {
    if (catalogueCache) return catalogueCache;
    catalogueCache = await fetchJson(resolveAsset("./courses/catalogue.json"));
    return catalogueCache;
  }

  async function getCourse(courseId, meta) {
    if (courseCache.has(courseId)) return courseCache.get(courseId);
    const data = await fetchJson(resolveAsset(meta.jsonFile));
    courseCache.set(courseId, data);
    return data;
  }

  function completedCountForCourse(progress, courseId) {
    const bucket = progress.completed[courseId] || {};
    return Object.keys(bucket).filter((k) => Boolean(bucket[k])).length;
  }

  function renderError(message) {
    const fileProtocolNote =
      window.location.protocol === "file:"
        ? '<p class="muted">Modern browsers block JSON fetching from local file paths. Open this folder with any static web server to browse all courses.</p>'
        : "";
    appEl.innerHTML =
      '<div class="state-box">' +
      '<h2 class="section-heading">Unable to load this page</h2>' +
      "<p>" + escapeHtml(message) + "</p>" +
      fileProtocolNote +
      '<p><a class="btn-secondary" href="#/">Return to Courses</a></p>' +
      "</div>";
  }

  /* -------------------------------------------------------------
     Pure-JSON SVG & HTML diagram builders (zero raw SVG in JSON!)
     ------------------------------------------------------------- */

  function buildHorizontalBarSvg(visual) {
    const items = visual.items || [];
    const maxVal = visual.maxValue || 100;
    const unit = visual.unit || "%";
    const rowH = 38;
    const topPad = 24;
    const labelW = 200;
    const barAreaW = 400;
    const height = topPad + items.length * rowH + 34;
    const colours = ["#1E3A8A", "#2A4C9F", "#3B5DB0", "#4C6FC1", "#14532D", "#8A3A18"];

    const ticks = [0, 0.25, 0.5, 0.75, 1]
      .map((frac) => {
        const x = labelW + frac * barAreaW;
        const val = Math.round(maxVal * frac);
        return (
          '<line x1="' + x + '" y1="' + topPad + '" x2="' + x + '" y2="' + (height - 32) + '" stroke="' + (frac === 0 || frac === 1 ? "#E5E0D8" : "#F0ECE4") + '" />' +
          '<text x="' + x + '" y="' + (height - 14) + '" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="11" fill="#6B655D">' + val + escapeHtml(unit) + "</text>"
        );
      })
      .join("");

    const bars = items
      .map((item, idx) => {
        const y = topPad + idx * rowH + 8;
        const w = Math.max(4, Math.min(barAreaW, (item.value / maxVal) * barAreaW));
        const fill = item.tone === "forest" ? "#14532D" : item.tone === "rust" ? "#8A3A18" : colours[idx % colours.length];
        return (
          '<text x="' + (labelW - 14) + '" y="' + (y + 15) + '" text-anchor="end" font-family="DM Sans, sans-serif" font-size="12.5" fill="#1F1C19">' + escapeHtml(item.label) + "</text>" +
          '<rect x="' + labelW + '" y="' + y + '" width="' + w.toFixed(1) + '" height="22" rx="3" fill="' + fill + '" />' +
          '<text x="' + (labelW + w + 8).toFixed(1) + '" y="' + (y + 16) + '" font-family="IBM Plex Mono, monospace" font-size="12" fill="#1F1C19">' + escapeHtml(item.display || (item.value + unit)) + "</text>"
        );
      })
      .join("");

    return (
      '<svg viewBox="0 0 680 ' + height + '" role="img" aria-label="' + escapeHtml(visual.ariaLabel || visual.title || "Bar chart") + '">' +
      '<rect x="0" y="0" width="680" height="' + height + '" fill="#FFFFFF" />' +
      ticks + bars + "</svg>"
    );
  }

  function buildGroupedBarSvg(visual) {
    const groups = visual.groups || [];
    const maxVal = visual.maxValue || 100;
    const unit = visual.unit || "%";
    const seriesA = visual.seriesLabels ? visual.seriesLabels[0] : "Top Performers";
    const seriesB = visual.seriesLabels ? visual.seriesLabels[1] : "The Rest";
    const colourA = visual.colourA || "#1E3A8A";
    const colourB = visual.colourB || "#CFC7BA";
    const labelW = 212;
    const barAreaW = 380;
    const rowH = 52;
    const topPad = 42;
    const height = topPad + groups.length * rowH + 34;

    const legend =
      '<g font-family="DM Sans, sans-serif" font-size="12" fill="#443F39">' +
      '<rect x="' + labelW + '" y="14" width="12" height="12" rx="2" fill="' + colourA + '" />' +
      '<text x="' + (labelW + 18) + '" y="24">' + escapeHtml(seriesA) + "</text>" +
      '<rect x="' + (labelW + 210) + '" y="14" width="12" height="12" rx="2" fill="' + colourB + '" />' +
      '<text x="' + (labelW + 228) + '" y="24">' + escapeHtml(seriesB) + "</text>" +
      "</g>";

    const ticks = [0, 0.25, 0.5, 0.75, 1]
      .map((frac) => {
        const x = labelW + frac * barAreaW;
        const val = maxVal === 5 ? (maxVal * frac).toFixed(1) : Math.round(maxVal * frac);
        return (
          '<line x1="' + x + '" y1="' + topPad + '" x2="' + x + '" y2="' + (height - 32) + '" stroke="' + (frac === 0 || frac === 1 ? "#E5E0D8" : "#F0ECE4") + '" />' +
          '<text x="' + x + '" y="' + (height - 14) + '" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="11" fill="#6B655D">' + val + escapeHtml(unit) + "</text>"
        );
      })
      .join("");

    const rows = groups
      .map((g, idx) => {
        const y = topPad + idx * rowH + 10;
        const wA = Math.max(4, Math.min(barAreaW, (g.a / maxVal) * barAreaW));
        const wB = Math.max(4, Math.min(barAreaW, (g.b / maxVal) * barAreaW));
        return (
          '<text x="' + (labelW - 14) + '" y="' + (y + 20) + '" text-anchor="end" font-family="DM Sans, sans-serif" font-size="12.5" fill="#1F1C19">' + escapeHtml(g.label) + "</text>" +
          '<rect x="' + labelW + '" y="' + y + '" width="' + wA.toFixed(1) + '" height="16" rx="2" fill="' + colourA + '" />' +
          '<text x="' + (labelW + wA + 7).toFixed(1) + '" y="' + (y + 13) + '" font-family="IBM Plex Mono, monospace" font-size="11.5" fill="#1F1C19">' + escapeHtml(g.aLabel || (g.a + unit)) + "</text>" +
          '<rect x="' + labelW + '" y="' + (y + 19) + '" width="' + wB.toFixed(1) + '" height="16" rx="2" fill="' + colourB + '" />' +
          '<text x="' + (labelW + wB + 7).toFixed(1) + '" y="' + (y + 32) + '" font-family="IBM Plex Mono, monospace" font-size="11.5" fill="#443F39">' + escapeHtml(g.bLabel || (g.b + unit)) + "</text>"
        );
      })
      .join("");

    return (
      '<svg viewBox="0 0 680 ' + height + '" role="img" aria-label="' + escapeHtml(visual.ariaLabel || visual.title || "Comparison chart") + '">' +
      '<rect x="0" y="0" width="680" height="' + height + '" fill="#FFFFFF" />' +
      legend + ticks + rows + "</svg>"
    );
  }

  function buildVennSvg(visual) {
    const circles = visual.circles || [];
    const positions = [
      { cx: 245, cy: 145, fill: "#1E3A8A" },
      { cx: 435, cy: 145, fill: "#14532D" },
      { cx: 340, cy: 235, fill: "#8A3A18" },
    ];
    const items = circles
      .slice(0, 3)
      .map((c, i) => {
        const p = positions[i];
        const textX = i === 0 ? 186 : i === 1 ? 494 : 340;
        const textY = i === 2 ? 268 : 130;
        return (
          '<circle cx="' + p.cx + '" cy="' + p.cy + '" r="108" fill="' + p.fill + '" fill-opacity="0.14" stroke="' + p.fill + '" stroke-width="1.8" />' +
          '<text x="' + textX + '" y="' + textY + '" text-anchor="middle" font-family="Fraunces, serif" font-size="15" font-weight="600" fill="' + p.fill + '">' + escapeHtml(c.title) + "</text>" +
          '<text x="' + textX + '" y="' + (textY + 19) + '" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11.2" fill="#443F39">' + escapeHtml(c.line1 || "") + "</text>" +
          '<text x="' + textX + '" y="' + (textY + 34) + '" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11.2" fill="#443F39">' + escapeHtml(c.line2 || "") + "</text>"
        );
      })
      .join("");

    return (
      '<svg viewBox="0 0 680 365" role="img" aria-label="' + escapeHtml(visual.ariaLabel || visual.title || "Relationship diagram") + '">' +
      '<rect x="0" y="0" width="680" height="365" fill="#FFFFFF" />' +
      items +
      '<circle cx="340" cy="176" r="44" fill="#FFFFFF" stroke="#CFC7BA" stroke-width="1.2" />' +
      '<text x="340" y="172" text-anchor="middle" font-family="Fraunces, serif" font-size="12.5" font-weight="600" fill="#1F1C19">' + escapeHtml(visual.centreTop || "Shared") + "</text>" +
      '<text x="340" y="188" text-anchor="middle" font-family="Fraunces, serif" font-size="12.5" font-weight="600" fill="#1F1C19">' + escapeHtml(visual.centreBottom || "Revenue") + "</text>" +
      "</svg>"
    );
  }

  function buildConcentricModelSvg(visual) {
    const core = visual.core || "Value";
    const env = visual.environment || ["Sales Training", "Sales Management and Coaching"];
    const outer = visual.outerRing || ["Productivity", "Influences", "Conversations", "Relationships"];
    const middle = visual.middleRing || "Account Management";
    const inner = visual.innerCycle || ["Prospecting", "Discover needs", "Solution crafting", "Presenting", "Negotiating", "Winning"];

    return (
      '<svg viewBox="0 0 640 468" role="img" aria-label="' + escapeHtml(visual.ariaLabel || visual.title || "Concentric model") + '">' +
      '<rect x="0" y="0" width="640" height="468" fill="#FFFFFF" />' +
      '<g transform="translate(320,236)" font-family="DM Sans, sans-serif" text-anchor="middle">' +
      '<circle r="212" fill="none" stroke="#CFC7BA" stroke-width="1" stroke-dasharray="4 4" />' +
      '<circle r="186" fill="#1F2D4A" stroke="#FFFFFF" stroke-width="2" />' +
      '<circle r="149" fill="#3B5683" stroke="#FFFFFF" stroke-width="2" />' +
      '<circle r="115" fill="#7D96BC" stroke="#FFFFFF" stroke-width="2" />' +
      '<circle r="83" fill="#B8C8DF" stroke="#FFFFFF" stroke-width="2" />' +
      '<circle r="42" fill="#FFFFFF" stroke="#1E3A8A" stroke-width="2" />' +
      '<text y="5" font-family="Fraunces, serif" font-size="15.5" font-weight="600" fill="#1F1C19">' + escapeHtml(core) + "</text>" +
      '<text y="-164" font-size="11.5" font-weight="600" fill="#FFFFFF">' + escapeHtml(outer[0]) + "</text>" +
      '<text y="172" font-size="11.5" font-weight="600" fill="#FFFFFF">' + escapeHtml(outer[2]) + "</text>" +
      '<text x="-167" y="4" font-size="11.2" font-weight="600" fill="#FFFFFF" transform="rotate(-90 -167 4)">' + escapeHtml(outer[3]) + "</text>" +
      '<text x="167" y="4" font-size="11.2" font-weight="600" fill="#FFFFFF" transform="rotate(90 167 4)">' + escapeHtml(outer[1]) + "</text>" +
      '<text y="-128" font-size="11.2" font-weight="600" fill="#FFFFFF">' + escapeHtml(middle) + "</text>" +
      '<text y="-95" font-size="10.5" font-weight="600" fill="#1F2D4A">' + escapeHtml(visual.innerTitle || "Opportunity Management") + "</text>" +
      '<text y="-58" font-size="10" font-weight="600" fill="#1F1C19">' + escapeHtml(inner[0]) + "</text>" +
      '<text x="56" y="-18" font-size="9.5" font-weight="600" fill="#1F1C19">' + escapeHtml(inner[1]) + "</text>" +
      '<text x="54" y="34" font-size="9.5" font-weight="600" fill="#1F1C19">' + escapeHtml(inner[2]) + "</text>" +
      '<text y="67" font-size="10" font-weight="600" fill="#1F1C19">' + escapeHtml(inner[3]) + "</text>" +
      '<text x="-56" y="34" font-size="9.5" font-weight="600" fill="#1F1C19">' + escapeHtml(inner[4]) + "</text>" +
      '<text x="-56" y="-18" font-size="10" font-weight="600" fill="#1F1C19">' + escapeHtml(inner[5]) + "</text>" +
      '<text y="-205" font-size="10.8" fill="#6B655D">' + escapeHtml(env[0]) + "</text>" +
      '<text y="220" font-size="10.8" fill="#6B655D">' + escapeHtml(env[1]) + "</text>" +
      '<text x="-226" y="4" font-size="10.5" fill="#6B655D" transform="rotate(-90 -226 4)">Sales Performance</text>' +
      '<text x="226" y="4" font-size="10.5" fill="#6B655D" transform="rotate(90 226 4)">Environment</text>' +
      "</g></svg>"
    );
  }

  function buildWheelModelSvg(visual) {
    const keys = visual.keys || [];
    const colours = ["#8A3A18", "#1E3A8A", "#14532D"];
    const paths = [
      "M 0,0 L 0,-152 A 152,152 0 0,1 131.6,76 Z",
      "M 0,0 L 131.6,76 A 152,152 0 0,1 -131.6,76 Z",
      "M 0,0 L -131.6,76 A 152,152 0 0,1 0,-152 Z",
    ];
    const wedgeLabels = [
      { x: 64, y: -76 },
      { x: 0, y: 112 },
      { x: -64, y: -76 },
    ];

    const wedges = keys
      .slice(0, 3)
      .map((k, idx) => {
        const wl = wedgeLabels[idx];
        const parts = (k.shortLabel || k.title).split("|");
        return (
          '<path d="' + paths[idx] + '" fill="' + colours[idx] + '" />' +
          '<text x="' + wl.x + '" y="' + wl.y + '" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11" font-weight="600" fill="#FFFFFF">' + escapeHtml(parts[0]) + "</text>" +
          (parts[1] ? '<text x="' + wl.x + '" y="' + (wl.y + 15) + '" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11" font-weight="600" fill="#FFFFFF">' + escapeHtml(parts[1]) + "</text>" : "")
        );
      })
      .join("");

    let listY = 48;
    const keyList = keys
      .map((k, idx) => {
        let block =
          '<text y="' + listY + '" font-weight="700" font-size="12.5" fill="' + colours[idx] + '">' + escapeHtml(k.title) + "</text>";
        listY += 20;
        (k.habits || []).forEach((h) => {
          block += '<text y="' + listY + '" font-size="12" fill="#1F1C19">' + escapeHtml(h) + "</text>";
          listY += 19;
        });
        listY += 18;
        return block;
      })
      .join("");

    return (
      '<svg viewBox="0 0 680 398" role="img" aria-label="' + escapeHtml(visual.ariaLabel || visual.title || "Three key wheel diagram") + '">' +
      '<rect x="0" y="0" width="680" height="398" fill="#FFFFFF" />' +
      '<g transform="translate(210,198)">' +
      '<circle r="172" fill="#F3EFE7" stroke="#E5E0D8" />' +
      wedges +
      '<circle r="72" fill="#FFFFFF" stroke="#E5E0D8" stroke-width="1.5" />' +
      '<text y="-8" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11" fill="#6B655D">' + escapeHtml(visual.centreTop || "The") + "</text>" +
      '<text y="11" text-anchor="middle" font-family="Fraunces, serif" font-size="15" font-weight="600" fill="#1F1C19">' + escapeHtml(visual.centreLine1 || "Productivity") + "</text>" +
      '<text y="28" text-anchor="middle" font-family="Fraunces, serif" font-size="15" font-weight="600" fill="#1F1C19">' + escapeHtml(visual.centreLine2 || "Code Model") + "</text>" +
      "</g>" +
      '<g transform="translate(418,0)" font-family="DM Sans, sans-serif">' +
      keyList +
      (visual.footnote ? '<line x1="0" y1="336" x2="232" y2="336" stroke="#E5E0D8" /><text y="356" font-size="11.2" fill="#6B655D">' + escapeHtml(visual.footnote) + "</text>" : "") +
      "</g></svg>"
    );
  }

  function buildLoopDiagramSvg(visual) {
    const nodes = visual.nodes || [];
    const xs = [18, 186, 354, 522];
    const fills = ["#F3EFE7", "#EEF2FB", "#F3EFE7", "#ECF5EF"];
    const strokes = ["#CFC7BA", "#1E3A8A", "#CFC7BA", "#14532D"];
    const titleColours = ["#1F1C19", "#1E3A8A", "#1F1C19", "#14532D"];

    const boxes = nodes
      .slice(0, 4)
      .map((n, i) => {
        const x = xs[i];
        const arrow = i < 3 ? '<line x1="' + (x + 142) + '" y1="76" x2="' + (xs[i + 1] - 4) + '" y2="76" stroke="#1E3A8A" stroke-width="1.8" marker-end="url(#loopArr)" />' : "";
        return (
          '<rect x="' + x + '" y="40" width="142" height="72" rx="6" fill="' + fills[i] + '" stroke="' + strokes[i] + '" />' +
          '<text x="' + (x + 71) + '" y="65" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="13" font-weight="600" fill="' + titleColours[i] + '">' + escapeHtml(n.title) + "</text>" +
          '<text x="' + (x + 71) + '" y="84" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11" fill="#443F39">' + escapeHtml(n.detail || "") + "</text>" +
          '<text x="' + (x + 71) + '" y="99" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="10.2" fill="#6B655D">' + escapeHtml(n.note || "") + "</text>" +
          arrow
        );
      })
      .join("");

    return (
      '<svg viewBox="0 0 680 186" role="img" aria-label="' + escapeHtml(visual.ariaLabel || visual.title || "Loop diagram") + '">' +
      '<rect x="0" y="0" width="680" height="186" fill="#FFFFFF" />' +
      '<defs><marker id="loopArr" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#1E3A8A" /></marker>' +
      '<marker id="loopSoft" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#6B655D" /></marker></defs>' +
      boxes +
      '<path d="M 593,112 C 593,156 257,156 257,116" fill="none" stroke="#6B655D" stroke-width="1.3" stroke-dasharray="4 4" marker-end="url(#loopSoft)" />' +
      '<text x="425" y="166" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11" fill="#6B655D">' + escapeHtml(visual.feedbackLabel || "Feedback loop") + "</text>" +
      "</svg>"
    );
  }

  function buildCurveCompareSvg(visual) {
    return (
      '<svg viewBox="0 0 680 206" role="img" aria-label="' + escapeHtml(visual.ariaLabel || visual.title || "Activation curve comparison") + '">' +
      '<rect x="0" y="0" width="680" height="206" fill="#FFFFFF" />' +
      '<g transform="translate(36,22)" font-family="DM Sans, sans-serif">' +
      '<text x="135" y="12" text-anchor="middle" font-size="13" font-weight="600" fill="#8A3A18">' + escapeHtml(visual.leftTitle || "Without a catalyst") + "</text>" +
      '<line x1="26" y1="142" x2="265" y2="142" stroke="#CFC7BA" stroke-width="1.2" />' +
      '<line x1="26" y1="26" x2="26" y2="142" stroke="#CFC7BA" stroke-width="1.2" />' +
      '<path d="M 32,124 C 72,124 98,36 134,36 C 170,36 190,114 258,114" fill="none" stroke="#8A3A18" stroke-width="2.5" />' +
      '<text x="134" y="29" text-anchor="middle" font-size="10.5" fill="#8A3A18">' + escapeHtml(visual.leftPeak || "High effort to start") + "</text>" +
      '<text x="218" y="106" text-anchor="middle" font-size="10.5" fill="#6B655D">' + escapeHtml(visual.continueLabel || "Work continues") + "</text>" +
      '<text x="145" y="164" text-anchor="middle" font-size="11" fill="#6B655D">Progress</text>' +
      "</g>" +
      '<line x1="340" y1="24" x2="340" y2="180" stroke="#E5E0D8" />' +
      '<g transform="translate(372,22)" font-family="DM Sans, sans-serif">' +
      '<text x="135" y="12" text-anchor="middle" font-size="13" font-weight="600" fill="#14532D">' + escapeHtml(visual.rightTitle || "With a catalyst") + "</text>" +
      '<line x1="26" y1="142" x2="265" y2="142" stroke="#CFC7BA" stroke-width="1.2" />' +
      '<line x1="26" y1="26" x2="26" y2="142" stroke="#CFC7BA" stroke-width="1.2" />' +
      '<path d="M 32,124 C 72,124 98,82 134,82 C 170,82 190,114 258,114" fill="none" stroke="#14532D" stroke-width="2.5" />' +
      '<text x="134" y="73" text-anchor="middle" font-size="10.5" fill="#14532D">' + escapeHtml(visual.rightPeak || "Lower start barrier") + "</text>" +
      '<text x="218" y="106" text-anchor="middle" font-size="10.5" fill="#6B655D">' + escapeHtml(visual.continueLabel || "Work continues") + "</text>" +
      '<text x="145" y="164" text-anchor="middle" font-size="11" fill="#6B655D">Progress</text>' +
      "</g></svg>"
    );
  }

  function buildArchModelSvg(visual) {
    const items = (visual.items || []).slice(0, 9);
    const cx = 340;
    const cy = 278;
    const outerR = 216;
    const innerR = 96;
    const badgeR = 236;
    const count = items.length || 9;
    const step = Math.PI / count;
    const fills = ["#1A4D62", "#1E5B70", "#22687C", "#257587", "#216A78", "#1E5E6F", "#1B5265", "#19485C", "#163F53"];

    const wedges = items
      .map((item, i) => {
        const a0 = Math.PI - i * step;
        const a1 = Math.PI - (i + 1) * step;
        const aMid = (a0 + a1) / 2;

        const x0o = cx + outerR * Math.cos(a0);
        const y0o = cy - outerR * Math.sin(a0);
        const x1o = cx + outerR * Math.cos(a1);
        const y1o = cy - outerR * Math.sin(a1);
        const x1i = cx + innerR * Math.cos(a1);
        const y1i = cy - innerR * Math.sin(a1);
        const x0i = cx + innerR * Math.cos(a0);
        const y0i = cy - innerR * Math.sin(a0);

        const d =
          "M " + x0i.toFixed(1) + "," + y0i.toFixed(1) +
          " L " + x0o.toFixed(1) + "," + y0o.toFixed(1) +
          " A " + outerR + "," + outerR + " 0 0,1 " + x1o.toFixed(1) + "," + y1o.toFixed(1) +
          " L " + x1i.toFixed(1) + "," + y1i.toFixed(1) +
          " A " + innerR + "," + innerR + " 0 0,0 " + x0i.toFixed(1) + "," + y0i.toFixed(1) + " Z";

        const bx = cx + badgeR * Math.cos(aMid);
        const by = cy - badgeR * Math.sin(aMid);

        const tx = cx + 156 * Math.cos(aMid);
        const ty = cy - 156 * Math.sin(aMid);
        let deg = -(aMid * 180) / Math.PI;
        if (deg < -90) deg += 180;
        if (deg > 90) deg -= 180;

        return (
          '<path d="' + d + '" fill="' + fills[i % fills.length] + '" stroke="#FFFFFF" stroke-width="2" />' +
          '<text x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" text-anchor="middle" dominant-baseline="middle" font-family="DM Sans, sans-serif" font-size="10.5" font-weight="600" fill="#FFFFFF" transform="rotate(' + deg.toFixed(1) + " " + tx.toFixed(1) + " " + ty.toFixed(1) + ')">' + escapeHtml(item.label) + "</text>" +
          '<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="18" fill="#1E3A8A" stroke="#FFFFFF" stroke-width="2.5" />' +
          '<text x="' + bx.toFixed(1) + '" y="' + (by + 4).toFixed(1) + '" text-anchor="middle" font-family="Fraunces, serif" font-size="13.5" font-weight="600" fill="#FFFFFF">' + escapeHtml(item.code) + "</text>"
        );
      })
      .join("");

    return (
      '<svg viewBox="0 0 680 302" role="img" aria-label="' + escapeHtml(visual.ariaLabel || visual.title || "Arch framework diagram") + '">' +
      '<rect x="0" y="0" width="680" height="302" fill="#FFFFFF" />' +
      wedges +
      '<text x="' + cx + '" y="' + (cy - 44) + '" text-anchor="middle" font-family="Fraunces, serif" font-size="14" font-weight="600" fill="#1F1C19">' + escapeHtml(visual.centreLine1 || "Principles of") + "</text>" +
      '<text x="' + cx + '" y="' + (cy - 26) + '" text-anchor="middle" font-family="Fraunces, serif" font-size="14" font-weight="600" fill="#1F1C19">' + escapeHtml(visual.centreLine2 || "Executive") + "</text>" +
      '<text x="' + cx + '" y="' + (cy - 8) + '" text-anchor="middle" font-family="Fraunces, serif" font-size="14" font-weight="600" fill="#1E3A8A">' + escapeHtml(visual.centreLine3 || "Engagement") + "</text>" +
      '<line x1="90" y1="' + cy + '" x2="590" y2="' + cy + '" stroke="#E5E0D8" stroke-width="1.2" />' +
      "</svg>"
    );
  }

  function buildZoneRingsSvg(visual) {
    const inner = visual.inner || { title: "Comfort Zone", sub: "No fear", note: "Buyers resistant to change" };
    const middle = visual.middle || { title: "Learning Zone", sub: "Open curiosity", note: "Buyers most open to insight" };
    const outer = visual.outer || { title: "Paralysis Zone", sub: "Debilitating fear", note: "Buyers shut down everything" };
    const steps = visual.steps || ["Disrupt", "Reframe", "Direct"];
    const stepColours = ["#8A3A18", "#1E3A8A", "#14532D"];
    const stepBoxes = steps
      .slice(0, 3)
      .map((label, idx) => {
        const bx = 66 + idx * 144;
        return (
          '<rect x="' + bx + '" y="306" width="122" height="32" rx="4" fill="' + stepColours[idx % stepColours.length] + '" />' +
          '<text x="' + (bx + 61) + '" y="326" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="12" font-weight="600" fill="#FFFFFF">' + escapeHtml(label) + "</text>" +
          (idx < 2 ? '<line x1="' + (bx + 124) + '" y1="322" x2="' + (bx + 142) + '" y2="322" stroke="#6B655D" stroke-width="1.6" />' : "")
        );
      })
      .join("");

    return (
      '<svg viewBox="0 0 680 356" role="img" aria-label="' + escapeHtml(visual.ariaLabel || visual.title || "Zone diagram") + '">' +
      '<rect x="0" y="0" width="680" height="356" fill="#FFFFFF" />' +
      '<circle cx="240" cy="148" r="132" fill="#1F4E5F" stroke="#FFFFFF" stroke-width="2" />' +
      '<circle cx="240" cy="148" r="96" fill="#4D8A99" stroke="#FFFFFF" stroke-width="2" />' +
      '<circle cx="240" cy="148" r="60" fill="#CBE0E4" stroke="#FFFFFF" stroke-width="2" />' +
      '<text x="240" y="42" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11.2" font-weight="700" fill="#FFFFFF">' + escapeHtml(outer.title) + "</text>" +
      '<text x="240" y="266" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="10.2" fill="#E6F2F4">' + escapeHtml(outer.sub) + "</text>" +
      '<text x="240" y="76" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11" font-weight="700" fill="#FFFFFF">' + escapeHtml(middle.title) + "</text>" +
      '<text x="240" y="229" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="10" fill="#EEF6F8">' + escapeHtml(middle.sub) + "</text>" +
      '<text x="240" y="143" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11" font-weight="700" fill="#1F1C19">' + escapeHtml(inner.title) + "</text>" +
      '<text x="240" y="160" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="10" fill="#3C3731">' + escapeHtml(inner.sub) + "</text>" +
      '<line x1="340" y1="60" x2="424" y2="60" stroke="#8A3A18" stroke-width="1.5" />' +
      '<rect x="424" y="42" width="218" height="36" rx="4" fill="#FBF1EC" stroke="#8A3A18" stroke-width="1.2" />' +
      '<text x="533" y="64" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11.2" font-weight="600" fill="#1F1C19">' + escapeHtml(outer.note) + "</text>" +
      '<line x1="322" y1="112" x2="424" y2="112" stroke="#14532D" stroke-width="1.5" />' +
      '<rect x="424" y="94" width="218" height="36" rx="4" fill="#EDF5F0" stroke="#14532D" stroke-width="1.2" />' +
      '<text x="533" y="116" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11.2" font-weight="600" fill="#14532D">' + escapeHtml(middle.note) + "</text>" +
      '<line x1="296" y1="164" x2="424" y2="164" stroke="#1E3A8A" stroke-width="1.5" />' +
      '<rect x="424" y="146" width="218" height="36" rx="4" fill="#EEF2FA" stroke="#1E3A8A" stroke-width="1.2" />' +
      '<text x="533" y="168" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="11.2" font-weight="600" fill="#1E3A8A">' + escapeHtml(inner.note) + "</text>" +
      stepBoxes +
      '<text x="272" y="298" text-anchor="middle" font-family="DM Sans, sans-serif" font-size="9.5" fill="#6B655D">Balance advocacy and inquiry throughout</text>' +
      "</svg>"
    );
  }

  function renderVisualBlock(visual) {
    if (!visual) return "";
    let inner = "";

    if (visual.type === "barChart") {
      inner = '<div class="figure-svg-wrap">' + buildHorizontalBarSvg(visual) + "</div>";
    } else if (visual.type === "groupedBarChart") {
      inner = '<div class="figure-svg-wrap">' + buildGroupedBarSvg(visual) + "</div>";
    } else if (visual.type === "vennDiagram") {
      inner = '<div class="figure-svg-wrap">' + buildVennSvg(visual) + "</div>";
    } else if (visual.type === "concentricModel") {
      inner = '<div class="figure-svg-wrap">' + buildConcentricModelSvg(visual) + "</div>";
    } else if (visual.type === "wheelModel") {
      inner = '<div class="figure-svg-wrap">' + buildWheelModelSvg(visual) + "</div>";
    } else if (visual.type === "loopDiagram") {
      inner = '<div class="figure-svg-wrap">' + buildLoopDiagramSvg(visual) + "</div>";
    } else if (visual.type === "curveCompare") {
      inner = '<div class="figure-svg-wrap">' + buildCurveCompareSvg(visual) + "</div>";
    } else if (visual.type === "archModel") {
      inner = '<div class="figure-svg-wrap">' + buildArchModelSvg(visual) + "</div>";
    } else if (visual.type === "zoneRings") {
      inner = '<div class="figure-svg-wrap">' + buildZoneRingsSvg(visual) + "</div>";
    } else if (visual.type === "table") {
      const headers = (visual.headers || []).map((h) => "<th>" + escapeHtml(h) + "</th>").join("");
      const rows = (visual.rows || [])
        .map((row) => {
          const cells = row
            .map((cell, idx) => {
              const cls = visual.numericColumns && visual.numericColumns.includes(idx) ? ' class="num"' : "";
              return "<td" + cls + ">" + escapeHtml(cell) + "</td>";
            })
            .join("");
          return "<tr>" + cells + "</tr>";
        })
        .join("");
      inner = '<div class="metrics-table-wrap"><table class="diagram-matrix"><thead><tr>' + headers + "</tr></thead><tbody>" + rows + "</tbody></table></div>";
    } else if (visual.type === "flow") {
      const steps = (visual.steps || [])
        .map(
          (step) =>
            '<div class="flow-step">' +
            '<div class="flow-step-num">' + escapeHtml(step.label) + "</div>" +
            "<strong>" + escapeHtml(step.title) + "</strong>" +
            "<span>" + escapeHtml(step.detail) + "</span>" +
            "</div>"
        )
        .join("");
      inner = '<div class="diagram-flow">' + steps + "</div>";
    } else if (visual.type === "balance") {
      const leftItems = (visual.left.items || []).map((i) => "<li>" + escapeHtml(i) + "</li>").join("");
      const rightItems = (visual.right.items || []).map((i) => "<li>" + escapeHtml(i) + "</li>").join("");
      inner =
        '<div class="balance-grid">' +
        '<div class="balance-side accent"><h5>' + escapeHtml(visual.left.title) + "</h5><ul>" + leftItems + "</ul></div>" +
        '<div class="balance-pivot">' + escapeHtml(visual.pivotLabel || "balanced with") + "</div>" +
        '<div class="balance-side forest"><h5>' + escapeHtml(visual.right.title) + "</h5><ul>" + rightItems + "</ul></div>" +
        "</div>";
    } else if (visual.type === "stakeholderMap") {
      const cards = (visual.roles || [])
        .map(
          (r) =>
            '<div class="stakeholder-card">' +
            '<div class="stakeholder-role">' + escapeHtml(r.role) + "</div>" +
            "<p><strong>Focus:</strong> " + escapeHtml(r.focus) + "</p>" +
            "<p><strong>Common worry:</strong> " + escapeHtml(r.worry) + "</p>" +
            "</div>"
        )
        .join("");
      inner = '<div class="stakeholder-grid">' + cards + "</div>";
    } else if (visual.type === "careerLadder") {
      const rungs = (visual.stages || [])
        .map(
          (st) =>
            '<div class="ladder-rung ' + (st.highlight ? "top" : "") + '">' +
            '<div class="ladder-stage">' + escapeHtml(st.role) + "<small>" + escapeHtml(st.level) + "</small></div>" +
            '<div class="ladder-focus">' + escapeHtml(st.focus) + "</div>" +
            '<div class="ladder-metric">' + escapeHtml(st.metrics) + "</div>" +
            "</div>"
        )
        .join("");
      inner = '<div class="ladder-stack">' + rungs + "</div>";
    } else if (visual.type === "shieldLayers") {
      const layers = (visual.layers || [])
        .map(
          (l) =>
            '<div class="shield-layer">' +
            '<div class="shield-num">' + escapeHtml(l.label) + "</div>" +
            "<strong>" + escapeHtml(l.title) + "</strong>" +
            "<span>" + escapeHtml(l.detail) + "</span>" +
            "</div>"
        )
        .join("");
      inner = '<div class="shield-grid">' + layers + "</div>";
    } else if (visual.type === "impactBoard") {
      const cols = (visual.columns || [])
        .map((col) => {
          const rows = (col.items || [])
            .map((item) => '<div class="impact-row"><span>' + escapeHtml(item.label) + "</span><strong>" + escapeHtml(item.value) + "</strong></div>")
            .join("");
          return '<div class="impact-col ' + (col.highlight ? "highlight" : "") + '"><h5>' + escapeHtml(col.title) + "</h5>" + rows + "</div>";
        })
        .join("");
      inner = '<div class="impact-board">' + cols + "</div>";
    } else if (visual.type === "triad") {
      const cards = (visual.cards || [])
        .map(
          (card) =>
            '<div class="triad-card">' +
            "<strong>" + escapeHtml(card.title) + "</strong>" +
            "<p>" + escapeHtml(card.description) + "</p>" +
            '<div class="triad-outcome">' + escapeHtml(card.missingResult) + "</div>" +
            "</div>"
        )
        .join("");
      inner = '<div class="triad-grid">' + cards + "</div>";
    }

    return (
      '<figure class="figure-card">' +
      (visual.title ? '<div class="figure-title">' + escapeHtml(visual.title) + "</div>" : "") +
      (visual.subtitle ? '<div class="figure-subtitle">' + escapeHtml(visual.subtitle) + "</div>" : "") +
      inner +
      (visual.caption ? '<figcaption class="figure-caption">' + escapeHtml(visual.caption) + "</figcaption>" : "") +
      "</figure>"
    );
  }

  function renderComparison(comp) {
    if (!comp) return "";
    const leftItems = (comp.left.items || []).map((i) => "<li>" + escapeHtml(i) + "</li>").join("");
    const rightItems = (comp.right.items || []).map((i) => "<li>" + escapeHtml(i) + "</li>").join("");
    return (
      '<div class="comparison-grid">' +
      '<div class="comparison-col"><h4>' + escapeHtml(comp.left.title) + "</h4><ul>" + leftItems + "</ul></div>" +
      '<div class="comparison-col"><h4>' + escapeHtml(comp.right.title) + "</h4><ul>" + rightItems + "</ul></div>" +
      "</div>"
    );
  }

  /* -------------------------------------------------------------
     Views
     ------------------------------------------------------------- */

  function renderCatalogue(catalogue) {
    const progress = loadProgress();
    const courseCards = catalogue.courses
      .map((course) => {
        const isReady = course.status === "ready";
        const done = completedCountForCourse(progress, course.courseId);
        const statusLabel = isReady ? '<span class="status-ready">Available now</span>' : "<span>Upcoming</span>";
        const actionHtml = isReady
          ? '<a class="btn-primary" href="#/course/' + escapeHtml(course.courseId) + '">Open course</a>'
          : '<span class="muted">Pending drop</span>';
        const progressText = isReady
          ? '<span class="progress-inline">' + done + " / " + course.lessonCount + " lessons completed</span>"
          : '<span class="progress-inline">' + course.lessonCount + " planned lessons</span>";
        return (
          '<article class="course-card ' + (isReady ? "is-ready" : "is-upcoming") + '">' +
          '<div class="course-meta">' + escapeHtml(course.courseNumber) + '<span class="sep" aria-hidden="true">·</span>' + escapeHtml(course.certification) + '<span class="sep" aria-hidden="true">·</span>' + statusLabel + "</div>" +
          "<h3>" + escapeHtml(course.title) + "</h3>" +
          "<p>" + escapeHtml(course.description) + "</p>" +
          '<div class="course-card-foot">' + progressText + actionHtml + "</div>" +
          "</article>"
        );
      })
      .join("");

    const certCards = catalogue.certifications
      .map((cert) => {
        return (
          '<article class="cert-card">' +
          '<div class="course-meta">' + escapeHtml(cert.level) + '<span class="sep" aria-hidden="true">·</span>' + escapeHtml(cert.requiredCourses) + "</div>" +
          "<h3>" + escapeHtml(cert.title) + "</h3>" +
          "<p>" + escapeHtml(cert.summary) + "</p>" +
          "</article>"
        );
      })
      .join("");

    appEl.innerHTML =
      '<section class="hero">' +
      '<p class="kicker">ANASORT LEER · Nine Courses · Forty Five Lessons · Four Certifications</p>' +
      "<h1>" + escapeHtml(catalogue.subtitle) + "</h1>" +
      "<p>" + escapeHtml(catalogue.programmeObjective) + "</p>" +
      '<div class="hero-actions">' +
      '<a class="btn-primary" href="#/course/01">Start Course 01</a>' +
      '<a class="btn-secondary" href="#/course/01/resources">View PDF Guides &amp; Metrics</a>' +
      "</div>" +
      "</section>" +
      '<section aria-labelledby="courses-heading">' +
      '<h2 id="courses-heading" class="section-heading">Programme Courses</h2>' +
      '<p class="section-sub">Every course is stored in its own clean JSON file with structured diagrams, quizzes, expected outcomes, and companion PDF guides.</p>' +
      '<div class="course-grid">' + courseCards + "</div>" +
      "</section>" +
      '<section aria-labelledby="certs-heading">' +
      '<h2 id="certs-heading" class="section-heading">Stackable Certifications</h2>' +
      '<p class="section-sub">Awarded on demonstrated competence through practical assessments, not lesson reading alone.</p>' +
      '<div class="cert-grid">' + certCards + "</div>" +
      "</section>";
  }

  function renderCertifications(catalogue) {
    const certCards = catalogue.certifications
      .map((cert) => {
        return (
          '<article class="cert-card">' +
          '<div class="course-meta">' + escapeHtml(cert.level) + '<span class="sep" aria-hidden="true">·</span>' + escapeHtml(cert.requiredCourses) + "</div>" +
          "<h3>" + escapeHtml(cert.title) + "</h3>" +
          "<p>" + escapeHtml(cert.summary) + "</p>" +
          "</article>"
        );
      })
      .join("");

    appEl.innerHTML =
      '<section class="hero">' +
      '<p class="kicker">LEER Sales Academy · Competency Framework</p>' +
      "<h1>Four Stackable Certifications</h1>" +
      "<p>Learners earn certification in stages as they build verified commercial capability from foundational selling through full business development execution.</p>" +
      '<div class="hero-actions">' +
      '<a class="btn-primary" href="#/course/01">Open Course 01</a>' +
      '<a class="btn-secondary" href="#/">Back to Courses</a>' +
      "</div>" +
      "</section>" +
      '<div class="cert-grid">' + certCards + "</div>";
  }

  function renderCourseHeader(course, activeTab, currentLessonNum) {
    return (
      '<div class="course-header">' +
      '<div class="breadcrumb"><a href="#/">Courses</a><span class="sep" aria-hidden="true">/</span>' +
      escapeHtml(course.courseNumber) + '<span class="sep" aria-hidden="true">·</span>' + escapeHtml(course.certificationTier) + "</div>" +
      "<h1>" + escapeHtml(course.title) + "</h1>" +
      "<p>" + escapeHtml(course.objective) + "</p>" +
      '<div class="course-tabs" role="tablist" aria-label="Course view">' +
      '<button type="button" role="tab" class="tab-btn ' + (activeTab === "lesson" ? "is-active" : "") + '" aria-selected="' + (activeTab === "lesson") + '" data-tab-href="#/course/' + escapeHtml(course.courseId) + "/lesson/" + (currentLessonNum || 1) + '">Lessons</button>' +
      '<button type="button" role="tab" class="tab-btn ' + (activeTab === "resources" ? "is-active" : "") + '" aria-selected="' + (activeTab === "resources") + '" data-tab-href="#/course/' + escapeHtml(course.courseId) + '/resources">Resources &amp; Key Metrics</button>' +
      "</div>" +
      "</div>"
    );
  }

  function renderLesson(course, lessonNum) {
    const progress = loadProgress();
    const courseDone = progress.completed[course.courseId] || {};
    const lesson = course.lessons.find((l) => l.lessonNumber === lessonNum) || course.lessons[0];
    const doneTotal = completedCountForCourse(progress, course.courseId);
    const pct = Math.round((doneTotal / course.lessons.length) * 100);
    const isLessonDone = Boolean(courseDone[String(lesson.lessonNumber)]);

    const lessonLinks = course.lessons
      .map((l) => {
        const active = l.lessonNumber === lesson.lessonNumber;
        const done = Boolean(courseDone[String(l.lessonNumber)]);
        return (
          '<li><a class="lesson-link ' + (active ? "is-active" : "") + '" href="#/course/' + escapeHtml(course.courseId) + "/lesson/" + l.lessonNumber + '">' +
          '<span class="lesson-num">0' + l.lessonNumber + "</span>" +
          "<span>" + escapeHtml(l.title) + (done ? '<span class="lesson-check-mark">Completed</span>' : "") + "</span>" +
          "</a></li>"
        );
      })
      .join("");

    const tocEntries = [{ id: "sec-story", label: "Opening story" }];
    (lesson.sections || []).forEach((sec, idx) => {
      tocEntries.push({ id: "sec-" + idx, label: sec.shortLabel || sec.h2 });
    });
    if (lesson.sampleScenario) tocEntries.push({ id: "sec-scenario", label: "Sample scenario" });
    if (lesson.caseStudy) tocEntries.push({ id: "sec-case", label: "Case study" });
    if (lesson.practicalExercise) tocEntries.push({ id: "sec-exercise", label: "Practical exercise" });
    if (lesson.knowledgeCheck && lesson.knowledgeCheck.length) tocEntries.push({ id: "sec-check", label: "Knowledge check (" + lesson.knowledgeCheck.length + " questions)" });

    const tocHtml = tocEntries
      .map((entry) => '<li><a href="javascript:void(0)" data-scroll-to="' + escapeHtml(entry.id) + '">' + escapeHtml(entry.label) + "</a></li>")
      .join("");

    const outcomesList = (lesson.expectedOutcomes || [])
      .map((item) => "<li>" + escapeHtml(item) + "</li>")
      .join("");

    const objectiveAndOutcomesHtml =
      '<div class="outcomes-grid">' +
      '<div class="outcome-card"><strong>Learning objective</strong><p style="margin:0;">' + escapeHtml(lesson.learningObjective) + "</p></div>" +
      '<div class="outcome-card"><strong>Expected outcomes</strong><ul class="outcome-list">' + outcomesList + "</ul></div>" +
      "</div>";

    const roadmapHtml =
      lesson.lessonRoadmap && lesson.lessonRoadmap.length
        ? '<nav class="roadmap-card" aria-label="Progressive lesson contents">' +
          '<div class="roadmap-heading">Progressive lesson path · click any step to jump there</div>' +
          '<div class="roadmap-steps">' +
          lesson.lessonRoadmap
            .map(
              (step) =>
                '<button type="button" class="roadmap-step" data-scroll-to="' + escapeHtml(step.targetId) + '">' +
                '<span class="roadmap-step-num">' + escapeHtml(step.step) + "</span>" +
                '<span class="roadmap-step-title">' + escapeHtml(step.title) + "</span>" +
                '<span class="roadmap-step-desc">' + escapeHtml(step.summary) + "</span>" +
                "</button>"
            )
            .join("") +
          "</div></nav>"
        : "";

    function renderOpeningStory(story) {
      if (!story) return "";
      const setupItems = Array.isArray(story.setup)
        ? story.setup
        : story.setup
        ? [story.setup]
        : story.paragraphs || [];
      const setupHtml = setupItems.length
        ? '<div class="story-setup">' + setupItems.map((p) => "<p>" + escapeHtml(p) + "</p>").join("") + "</div>"
        : "";

      let dialogueHtml = "";
      if (Array.isArray(story.dialogue) && story.dialogue.length) {
        const sceneHeader = story.sceneLabel
          ? '<div class="story-scene-bar">' + escapeHtml(story.sceneLabel) + "</div>"
          : "";
        const turnsHtml = story.dialogue
          .map((turn) => {
            if (turn.type === "divider") {
              return '<div class="story-scene-divider"><span>' + escapeHtml(turn.label || "") + "</span></div>";
            }
            const side = turn.side === "rep" ? "is-rep" : turn.side === "other" ? "is-other" : "is-buyer";
            const initial = (turn.speaker || "?").trim().charAt(0).toUpperCase();
            const roleHtml = turn.role ? '<span class="story-role">' + escapeHtml(turn.role) + "</span>" : "";
            return (
              '<div class="story-turn ' + side + '">' +
              '<div class="story-avatar" aria-hidden="true">' + escapeHtml(initial) + "</div>" +
              '<div class="story-bubble">' +
              '<div class="story-meta"><strong class="story-speaker">' + escapeHtml(turn.speaker || "") + "</strong>" + roleHtml + "</div>" +
              '<p class="story-text">' + escapeHtml(turn.text || "") + "</p>" +
              "</div>" +
              "</div>"
            );
          })
          .join("");
        dialogueHtml = '<div class="story-dialogue" role="region" aria-label="Case conversation">' + sceneHeader + '<div class="story-turns">' + turnsHtml + "</div></div>";
      }

      const conclusionItems = Array.isArray(story.conclusion)
        ? story.conclusion
        : story.conclusion
        ? [story.conclusion]
        : [];
      const conclusionHtml = conclusionItems.length
        ? '<div class="story-conclusion">' +
          '<div class="story-conclusion-title">' + escapeHtml(story.conclusionTitle || "What this means before we start") + "</div>" +
          conclusionItems.map((p) => "<p>" + escapeHtml(p) + "</p>").join("") +
          "</div>"
        : "";

      return (
        '<section id="sec-story" class="story-block">' +
        '<div class="block-label">Opening story</div>' +
        "<h3>" + escapeHtml(story.title) + "</h3>" +
        setupHtml +
        dialogueHtml +
        conclusionHtml +
        "</section>"
      );
    }

    const storyHtml = renderOpeningStory(lesson.openingStory);

    const sectionsHtml = (lesson.sections || [])
      .map((sec, idx) => {
        const kicker = sec.partLabel ? '<div class="section-part-kicker">' + escapeHtml(sec.partLabel) + "</div>" : "";
        const why = sec.whyItMatters ? '<div class="section-why"><strong>Why this section matters:</strong> ' + escapeHtml(sec.whyItMatters) + "</div>" : "";
        const paras = (sec.paragraphs || []).map((p) => "<p>" + escapeHtml(p) + "</p>").join("");
        const subs = (sec.subsections || [])
          .map((sub) => {
            const sp = (sub.paragraphs || []).map((p) => "<p>" + escapeHtml(p) + "</p>").join("");
            const sv = sub.visual ? renderVisualBlock(sub.visual) : "";
            return "<h3>" + escapeHtml(sub.h3) + "</h3>" + sp + sv;
          })
          .join("");
        const comp = sec.comparison ? renderComparison(sec.comparison) : "";
        const visual = sec.visual ? renderVisualBlock(sec.visual) : "";
        const quote = sec.quote
          ? '<blockquote class="pull-quote">&ldquo;' + escapeHtml(sec.quote.text) + "&rdquo;" + (sec.quote.source ? "<cite>" + escapeHtml(sec.quote.source) + "</cite>" : "") + "</blockquote>"
          : "";
        const bridge = sec.leadsTo ? '<div class="section-bridge"><strong>What comes next:</strong> ' + escapeHtml(sec.leadsTo) + "</div>" : "";
        return (
          '<section id="sec-' + idx + '" class="prose-section">' +
          kicker +
          "<h2>" + escapeHtml(sec.h2) + "</h2>" +
          why + paras + comp + visual + subs + quote + bridge +
          "</section>"
        );
      })
      .join("");

    const scenarioHtml = lesson.sampleScenario
      ? '<section id="sec-scenario" class="panel-block soft">' +
        '<div class="block-label">Sample workplace scenario</div>' +
        "<h3>" + escapeHtml(lesson.sampleScenario.title) + "</h3>" +
        (lesson.sampleScenario.paragraphs || []).map((p) => "<p>" + escapeHtml(p) + "</p>").join("") +
        "</section>"
      : "";

    const caseHtml = lesson.caseStudy
      ? '<section id="sec-case" class="panel-block">' +
        '<div class="block-label">Case study' + (lesson.caseStudy.context ? " · " + escapeHtml(lesson.caseStudy.context) : "") + "</div>" +
        "<h3>" + escapeHtml(lesson.caseStudy.title) + "</h3>" +
        (lesson.caseStudy.paragraphs || []).map((p) => "<p>" + escapeHtml(p) + "</p>").join("") +
        "</section>"
      : "";

    const exerciseHtml = lesson.practicalExercise
      ? '<section id="sec-exercise" class="panel-block soft">' +
        '<div class="block-label">Practical learner exercise</div>' +
        "<h3>" + escapeHtml(lesson.practicalExercise.title) + "</h3>" +
        "<p>" + escapeHtml(lesson.practicalExercise.prompt) + "</p>" +
        '<ol class="exercise-steps">' + (lesson.practicalExercise.steps || []).map((s) => "<li>" + escapeHtml(s) + "</li>").join("") + "</ol>" +
        (lesson.practicalExercise.deliverable ? '<p class="muted" style="margin-top:14px;font-family:var(--font-ui);font-size:0.88rem;"><strong>Expected output:</strong> ' + escapeHtml(lesson.practicalExercise.deliverable) + "</p>" : "") +
        "</section>"
      : "";

    const quizBucket = progress.quizAnswers[course.courseId + "-" + lesson.lessonNumber] || {};
    let answeredCount = 0;
    let correctCount = 0;
    (lesson.knowledgeCheck || []).forEach((item, qIdx) => {
      const ch = quizBucket[String(qIdx)];
      if (typeof ch === "number") {
        answeredCount += 1;
        if (ch === item.correctIndex) correctCount += 1;
      }
    });

    const quizHtml =
      lesson.knowledgeCheck && lesson.knowledgeCheck.length
        ? '<section id="sec-check" class="panel-block">' +
          '<div class="block-label">Competency check · ' + lesson.knowledgeCheck.length + " questions</div>" +
          "<h3>Check your understanding</h3>" +
          '<div class="quiz-score-bar">' +
          "<span>Answered: <strong>" + answeredCount + " / " + lesson.knowledgeCheck.length + "</strong> · Correct: <strong>" + correctCount + " / " + lesson.knowledgeCheck.length + "</strong></span>" +
          (answeredCount > 0 ? '<button type="button" class="text-btn" id="btn-reset-quiz">Reset answers</button>' : "") +
          "</div>" +
          lesson.knowledgeCheck
            .map((item, qIdx) => {
              const chosen = quizBucket[String(qIdx)];
              const hasChoice = typeof chosen === "number";
              const isCorrect = hasChoice && chosen === item.correctIndex;
              const optionsHtml = item.options
                .map((opt, oIdx) => {
                  let cls = "quiz-opt";
                  if (hasChoice) {
                    if (oIdx === item.correctIndex) cls += " is-correct";
                    else if (oIdx === chosen) cls += " is-wrong";
                  }
                  return '<button type="button" class="' + cls + '" data-quiz-q="' + qIdx + '" data-quiz-o="' + oIdx + '">' + escapeHtml(opt) + "</button>";
                })
                .join("");
              const feedbackHtml = hasChoice
                ? '<div class="quiz-feedback ' + (isCorrect ? "correct" : "wrong") + '"><strong>' + (isCorrect ? "Correct answer. " : "Review this point. ") + "</strong>" + escapeHtml(item.explanation) + "</div>"
                : "";
              return '<div class="quiz-item"><p class="quiz-q">' + (qIdx + 1) + ". " + escapeHtml(item.question) + '</p><div class="quiz-options">' + optionsHtml + "</div>" + feedbackHtml + "</div>";
            })
            .join("") +
          "</section>"
        : "";

    const summaryHtml = lesson.summary
      ? '<section class="panel-block"><div class="block-label">Lesson takeaway</div><p>' + escapeHtml(lesson.summary) + "</p></section>"
      : "";

    const prevLesson = lesson.lessonNumber > 1 ? lesson.lessonNumber - 1 : null;
    const nextLesson = lesson.lessonNumber < course.lessons.length ? lesson.lessonNumber + 1 : null;

    appEl.innerHTML =
      renderCourseHeader(course, "lesson", lesson.lessonNumber) +
      '<div class="reader-layout">' +
      '<aside class="rail" aria-label="Course lessons">' +
      '<div class="rail-title">Lessons</div>' +
      '<ul class="lesson-list">' + lessonLinks + "</ul>" +
      '<div class="progress-box">' +
      '<div class="progress-inline">' + doneTotal + " of " + course.lessons.length + " lessons completed (" + pct + "%)</div>" +
      '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
      "</div></aside>" +
      '<article class="lesson-article">' +
      '<div class="lesson-meta">' + escapeHtml(course.courseNumber) + '<span class="sep" aria-hidden="true">·</span>Lesson ' + lesson.lessonNumber + '<span class="sep" aria-hidden="true">·</span>' + escapeHtml(lesson.estimatedReadMinutes) + " min read</div>" +
      '<h2 class="lesson-title">' + escapeHtml(lesson.title) + "</h2>" +
      objectiveAndOutcomesHtml +
      roadmapHtml +
      storyHtml +
      sectionsHtml +
      scenarioHtml +
      caseHtml +
      exerciseHtml +
      quizHtml +
      summaryHtml +
      '<div class="lesson-nav-bar">' +
      '<button type="button" id="btn-toggle-complete" class="btn-secondary ' + (isLessonDone ? "btn-done" : "") + '">' + (isLessonDone ? "Completed · mark unread" : "Mark lesson complete") + "</button>" +
      '<div class="lesson-nav-group">' +
      (prevLesson ? '<a class="btn-secondary" href="#/course/' + escapeHtml(course.courseId) + "/lesson/" + prevLesson + '">Previous lesson</a>' : "") +
      (nextLesson ? '<a class="btn-primary" href="#/course/' + escapeHtml(course.courseId) + "/lesson/" + nextLesson + '">Next lesson</a>' : '<a class="btn-primary" href="#/course/' + escapeHtml(course.courseId) + '/resources">Open Course Resources</a>') +
      "</div></div></article>" +
      '<aside class="rail toc-rail" aria-label="On this page">' +
      '<div class="rail-title">In this lesson</div>' +
      '<ul class="toc-list">' + tocHtml + "</ul>" +
      '<div class="progress-box"><a href="#/course/' + escapeHtml(course.courseId) + '/resources">PDF guides and key metrics</a></div>' +
      "</aside></div>";

    wireCourseTabs();
    document.querySelectorAll("[data-scroll-to]").forEach((el) => {
      el.addEventListener("click", () => {
        const target = document.getElementById(el.getAttribute("data-scroll-to"));
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    const toggleBtn = document.getElementById("btn-toggle-complete");
    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        const st = loadProgress();
        if (!st.completed[course.courseId]) st.completed[course.courseId] = {};
        const key = String(lesson.lessonNumber);
        st.completed[course.courseId][key] = !st.completed[course.courseId][key];
        saveProgress(st);
        renderLesson(course, lesson.lessonNumber);
      });
    }

    const resetQuizBtn = document.getElementById("btn-reset-quiz");
    if (resetQuizBtn) {
      resetQuizBtn.addEventListener("click", () => {
        const st = loadProgress();
        delete st.quizAnswers[course.courseId + "-" + lesson.lessonNumber];
        saveProgress(st);
        renderLesson(course, lesson.lessonNumber);
      });
    }

    document.querySelectorAll(".quiz-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        const qIdx = btn.getAttribute("data-quiz-q");
        const oIdx = Number(btn.getAttribute("data-quiz-o"));
        const st = loadProgress();
        const k = course.courseId + "-" + lesson.lessonNumber;
        if (!st.quizAnswers[k]) st.quizAnswers[k] = {};
        st.quizAnswers[k][qIdx] = oIdx;
        saveProgress(st);
        renderLesson(course, lesson.lessonNumber);
      });
    });
  }

  function renderResources(course) {
    const resources = course.resources || {};
    const state = { filter: "all", query: "" };

    function paint() {
      const q = state.query.trim().toLowerCase();
      const match = (str) => !q || String(str || "").toLowerCase().includes(q);

      const showPdfs = state.filter === "all" || state.filter === "pdfs";
      const showMetrics = state.filter === "all" || state.filter === "metrics";
      const showLinks = state.filter === "all" || state.filter === "links";

      const pdfs = (resources.localPdfs || []).filter((item) => match(item.title + " " + item.description + " " + item.category));
      const metrics = (resources.keyMetrics || []).filter((item) => match(item.metric + " " + item.value + " " + item.comparison + " " + item.source));
      const extLinks = (resources.externalReferences || []).filter((item) => match(item.title + " " + item.applicationNote + " " + item.mappedLessons));

      const pdfHtml = showPdfs
        ? '<section class="metrics-section"><h2 class="section-heading">Stored PDF Guides and Worksheets</h2>' +
          '<p class="section-sub">Saved inside this workspace so learners can open or download every guide offline.</p>' +
          (pdfs.length
            ? '<div class="resource-grid">' +
              pdfs
                .map(
                  (pdf) =>
                    '<article class="resource-card">' +
                    '<div class="course-meta">' + escapeHtml(pdf.category) + '<span class="sep" aria-hidden="true">·</span>' + escapeHtml(pdf.pagesOrSize) + "</div>" +
                    "<h4>" + escapeHtml(pdf.title) + "</h4>" +
                    "<p>" + escapeHtml(pdf.description) + "</p>" +
                    '<div><a class="btn-secondary" href="' + escapeHtml(resolveAsset(pdf.path)) + '" target="_blank" rel="noopener">Open PDF guide</a></div>' +
                    "</article>"
                )
                .join("") +
              "</div>"
            : '<p class="muted">No PDF guides matched your search.</p>') +
          "</section>"
        : "";

      const metricsHtml = showMetrics
        ? '<section class="metrics-section"><h2 class="section-heading">Key Metrics Reference Sheet</h2>' +
          '<p class="section-sub">All verified research figures extracted from the Course 01 source PDFs, kept cleanly together for revision and workplace reference.</p>' +
          (metrics.length
            ? '<div class="metrics-table-wrap"><table class="diagram-matrix"><thead><tr><th>Topic</th><th>Metric</th><th>Verified figure</th><th>Comparison or context</th><th>Source</th></tr></thead><tbody>' +
              metrics
                .map(
                  (m) =>
                    "<tr><td>" + escapeHtml(m.topic) + "</td><td><strong>" + escapeHtml(m.metric) + '</strong></td><td class="num">' + escapeHtml(m.value) + "</td><td>" + escapeHtml(m.comparison) + "</td><td>" + escapeHtml(m.source) + "</td></tr>"
                )
                .join("") +
              "</tbody></table></div>"
            : '<p class="muted">No metrics matched your search.</p>') +
          "</section>"
        : "";

      const linksHtml = showLinks
        ? '<section class="metrics-section"><h2 class="section-heading">Mapped Source References</h2>' +
          '<p class="section-sub">Official RAIN Group library links tied directly to Course 01 lessons.</p>' +
          (extLinks.length
            ? '<div class="resource-grid">' +
              extLinks
                .map(
                  (ref) =>
                    '<article class="resource-card">' +
                    '<div class="course-meta">' + escapeHtml(ref.source) + '<span class="sep" aria-hidden="true">·</span>' + escapeHtml(ref.mappedLessons) + "</div>" +
                    "<h4>" + escapeHtml(ref.title) + "</h4>" +
                    "<p>" + escapeHtml(ref.applicationNote) + "</p>" +
                    '<div><a class="btn-secondary" href="' + escapeHtml(ref.url) + '" target="_blank" rel="noopener noreferrer">Open source page</a></div>' +
                    "</article>"
                )
                .join("") +
              "</div>"
            : '<p class="muted">No external references matched your search.</p>') +
          "</section>"
        : "";

      appEl.innerHTML =
        renderCourseHeader(course, "resources", 1) +
        '<div class="resource-toolbar"><div class="filter-group" role="tablist" aria-label="Filter resources">' +
        ["all", "pdfs", "metrics", "links"]
          .map((key) => {
            const labels = { all: "All resources", pdfs: "PDF guides", metrics: "Key metrics", links: "Source links" };
            return '<button type="button" class="tab-btn ' + (state.filter === key ? "is-active" : "") + '" data-res-filter="' + key + '">' + labels[key] + "</button>";
          })
          .join("") +
        '</div><input id="resource-search" class="search-input" type="search" placeholder="Search guides or metrics…" value="' + escapeHtml(state.query) + '" aria-label="Search resources" /></div>' +
        pdfHtml + metricsHtml + linksHtml;

      wireCourseTabs();
      document.querySelectorAll("[data-res-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.filter = btn.getAttribute("data-res-filter");
          paint();
        });
      });
      const searchInput = document.getElementById("resource-search");
      if (searchInput) {
        searchInput.addEventListener("input", (ev) => {
          state.query = ev.target.value;
          paint();
          const refreshed = document.getElementById("resource-search");
          if (refreshed) {
            refreshed.focus();
            refreshed.setSelectionRange(state.query.length, state.query.length);
          }
        });
      }
    }

    paint();
  }

  function wireCourseTabs() {
    document.querySelectorAll("[data-tab-href]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.location.hash = btn.getAttribute("data-tab-href");
      });
    });
  }

  async function render() {
    const route = parseRoute();
    updateNavHighlight(route.view);

    try {
      const catalogue = await getCatalogue();
      if (route.view === "catalogue") {
        renderCatalogue(catalogue);
        window.scrollTo({ top: 0, behavior: "instant" });
        return;
      }
      if (route.view === "certifications") {
        renderCertifications(catalogue);
        window.scrollTo({ top: 0, behavior: "instant" });
        return;
      }
      const meta = catalogue.courses.find((c) => c.courseId === route.courseId);
      if (!meta || meta.status !== "ready") {
        renderError("That course has not been added yet. Courses 01, 02, 03, and 04 are ready to review now.");
        return;
      }
      appEl.innerHTML = '<div class="state-box"><p class="muted">Loading ' + escapeHtml(meta.courseNumber) + "…</p></div>";
      const course = await getCourse(meta.courseId, meta);
      if (route.view === "resources") {
        renderResources(course);
      } else {
        renderLesson(course, route.lessonNum);
      }
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (err) {
      renderError(err instanceof Error ? err.message : "Could not load course content.");
    }
  }

  if (printBtn) {
    printBtn.addEventListener("click", () => window.print());
  }

  window.addEventListener("hashchange", render);
  render();
})();
