// ==UserScript==
// @name         Ollama Cloud Usage Cost Analyzer
// @namespace    https://github.com/joshua-lehmann/browser-scripts
// @version      2.3.0
// @description  Adds cost, intelligence, and combined value analysis to the Ollama settings usage page with weekly and long-term tracking.
// @author       Joshua
// @match        https://ollama.com/settings*
// @grant        none
// @run-at       document-idle
// @downloadURL https://raw.githubusercontent.com/joshua-lehmann/browser-scripts/main/ollama-cloud-usage-cost-analyzer.user.js
// @updateURL https://raw.githubusercontent.com/joshua-lehmann/browser-scripts/main/ollama-cloud-usage-cost-analyzer.user.js
// ==/UserScript==

(function () {
  "use strict";

  const SCRIPT_ID = "ollama-cost-analyzer";
  const CARD_ID = `${SCRIPT_ID}-card`;
  const BADGE_ID = `${SCRIPT_ID}-badge`;

  const STORAGE = {
    minRequests: `${SCRIPT_ID}:minRequests`,
    includeLowSamples: `${SCRIPT_ID}:includeLowSamples`,
    showHidden: `${SCRIPT_ID}:showHidden`,
    hiddenModels: `${SCRIPT_ID}:hiddenModels`,
    wideLayout: `${SCRIPT_ID}:wideLayout`,
    rankingMode: `${SCRIPT_ID}:rankingMode`,
    minRecommendedIntelligence: `${SCRIPT_ID}:minRecommendedIntelligence`,
  };

  const HISTORY_KEY = `${SCRIPT_ID}:history:v1`;
  const VIEW_MODE_KEY = `${SCRIPT_ID}:viewMode`;
  const MAX_HISTORY_KEY = `${SCRIPT_ID}:maxHistory`;
  const DEFAULT_MAX_SNAPSHOTS = 52;

  const DEFAULT_MIN_REQUESTS = 10;
  const DEFAULT_MIN_RECOMMENDED_INTELLIGENCE = 80;
  const DEFAULT_RANKING_MODE = "recommended";

  const MODEL_INTELLIGENCE = {
    "gemma4:31b": {
      score: 82,
      confidence: "medium",
      source: "Ollama model reference + benchmark positioning",
      note: "Strong value model. Good default fallback.",
      label: "Best value",
      tier: "value",
    },
    "gpt-oss:20b": {
      score: 68,
      confidence: "medium",
      source: "Smaller open-weight model class",
      note: "Very cheap. Useful for simple jobs.",
      label: "Cheap",
      tier: "value",
    },
    "gpt-oss:120b": {
      score: 80,
      confidence: "medium",
      source: "Larger open-weight model class",
      note: "Good efficiency for a larger model.",
      label: "Efficient",
      tier: "value",
    },
    "nemotron-3-super": {
      score: 86,
      confidence: "medium-high",
      source: "NVIDIA/Ollama agentic workload positioning",
      note: "Good middle tier for smarter jobs.",
      label: "Balanced",
      tier: "balanced",
    },
    "minimax-m2.5": {
      score: 87,
      confidence: "medium-high",
      source: "MiniMax/Ollama coding-agent positioning",
      note: "Useful coding-agent middle option.",
      label: "Coding middle",
      tier: "balanced",
    },
    "nemotron-3-ultra": {
      score: 95,
      confidence: "high",
      source: "NVIDIA/Ollama premium agentic model positioning",
      note: "Premium smart fallback. Use for hard jobs.",
      label: "Smart",
      tier: "smart",
    },
    "minimax-m3": {
      score: 92,
      confidence: "medium-high",
      source: "MiniMax/Ollama premium coding-agent positioning",
      note: "Strong model, but costly for normal fallback use.",
      label: "Premium",
      tier: "smart",
    },
    "minimax-m2.1": {
      score: 80,
      confidence: "low-medium",
      source: "Older MiniMax cloud model",
      note: "Usually poor value compared with newer options.",
      label: "Avoid",
      tier: "expensive",
    },
    "glm-4.7": {
      score: 86,
      confidence: "medium",
      source: "Strong general model, but poor observed cost efficiency",
      note: "Smart enough, but expensive in your usage data.",
      label: "Costly",
      tier: "expensive",
    },
    "qwen3-coder-next": {
      score: 84,
      confidence: "low",
      source: "Too little local usage data",
      note: "Low local sample. Do not trust ranking yet.",
      label: "Tiny sample",
      tier: "unknown",
    },
  };

  function getBool(key, fallback) {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === "true";
  }

  function setBool(key, value) {
    localStorage.setItem(key, String(value));
  }

  function getMinRequests() {
    const value = Number(localStorage.getItem(STORAGE.minRequests));
    return Number.isFinite(value) && value >= 1 ? value : DEFAULT_MIN_REQUESTS;
  }

  function setMinRequests(value) {
    localStorage.setItem(
      STORAGE.minRequests,
      String(Math.max(1, Number(value) || DEFAULT_MIN_REQUESTS))
    );
  }

  function getMinRecommendedIntelligence() {
    const value = Number(localStorage.getItem(STORAGE.minRecommendedIntelligence));
    return Number.isFinite(value) && value >= 0
      ? value
      : DEFAULT_MIN_RECOMMENDED_INTELLIGENCE;
  }

  function setMinRecommendedIntelligence(value) {
    localStorage.setItem(
      STORAGE.minRecommendedIntelligence,
      String(Math.max(0, Math.min(100, Number(value) || DEFAULT_MIN_RECOMMENDED_INTELLIGENCE)))
    );
  }

  function getRankingMode() {
    return localStorage.getItem(STORAGE.rankingMode) || DEFAULT_RANKING_MODE;
  }

  function setRankingMode(value) {
    localStorage.setItem(STORAGE.rankingMode, value || DEFAULT_RANKING_MODE);
  }

  function getHiddenModels() {
    try {
      return new Set(JSON.parse(localStorage.getItem(STORAGE.hiddenModels) || "[]"));
    } catch {
      return new Set();
    }
  }

  function setHiddenModels(models) {
    localStorage.setItem(STORAGE.hiddenModels, JSON.stringify([...models].sort()));
  }

  function getViewMode() {
    return localStorage.getItem(VIEW_MODE_KEY) || "weekly";
  }

  function setViewMode(mode) {
    localStorage.setItem(VIEW_MODE_KEY, mode);
  }

  function getMaxSnapshots() {
    const value = Number(localStorage.getItem(MAX_HISTORY_KEY));
    return Number.isFinite(value) && value >= 1 ? value : DEFAULT_MAX_SNAPSHOTS;
  }

  function setMaxSnapshots(value) {
    localStorage.setItem(
      MAX_HISTORY_KEY,
      String(Math.max(1, Number(value) || DEFAULT_MAX_SNAPSHOTS))
    );
  }

  function injectStyles() {
    if (document.getElementById(`${SCRIPT_ID}-styles`)) return;

    const style = document.createElement("style");
    style.id = `${SCRIPT_ID}-styles`;
    style.textContent = `
      #${BADGE_ID} {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin-left: 8px;
        padding: 3px 8px;
        border-radius: 999px;
        background: #ecfdf5;
        color: #047857;
        border: 1px solid #a7f3d0;
        font-size: 11px;
        font-weight: 500;
        white-space: nowrap;
      }

      .ocu-wide-layout {
        max-width: min(96rem, calc(100vw - 3rem)) !important;
      }

      #${CARD_ID} {
        margin-top: 18px;
        border: 1px solid #e5e5e5;
        border-radius: 16px;
        background: #ffffff;
        box-shadow: 0 8px 24px rgba(0,0,0,0.04);
        overflow: hidden;
        font-size: 12px;
      }

      #${CARD_ID} * {
        box-sizing: border-box;
      }

      .ocu-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
        padding: 12px 14px;
        border-bottom: 1px solid #eee;
      }

      .ocu-title {
        font-size: 14px;
        font-weight: 600;
        color: #111827;
      }

      .ocu-subtitle {
        margin-top: 2px;
        color: #737373;
        line-height: 1.35;
      }

      .ocu-controls {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        padding: 10px 14px;
        border-bottom: 1px solid #eee;
        background: #fafafa;
      }

      .ocu-control {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border: 1px solid #e5e5e5;
        background: #fff;
        border-radius: 999px;
        padding: 5px 9px;
        font-size: 11px;
        color: #262626;
      }

      .ocu-control input[type="number"] {
        width: 52px;
        border: 0;
        outline: none;
        background: transparent;
        font-size: 11px;
      }

      .ocu-control select {
        border: 0;
        outline: none;
        background: transparent;
        font-size: 11px;
      }

      .ocu-summary {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 8px;
        padding: 10px 14px;
        border-bottom: 1px solid #eee;
        background: #fafafa;
      }

      .ocu-pill {
        display: inline-flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
        padding: 8px 10px;
        border: 1px solid #e5e5e5;
        border-radius: 12px;
        background: white;
      }

      .ocu-pill-label {
        color: #737373;
        font-size: 11px;
      }

      .ocu-pill-value {
        color: #111827;
        font-size: 13px;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .ocu-table-wrap {
        overflow-x: auto;
      }

      .ocu-table {
        width: 100%;
        border-collapse: collapse;
        min-width: 1180px;
      }

      .ocu-table th,
      .ocu-table td {
        padding: 8px 10px;
        border-bottom: 1px solid #f0f0f0;
        text-align: left;
        white-space: nowrap;
      }

      .ocu-table th {
        font-size: 11px;
        color: #737373;
        font-weight: 500;
        background: #fafafa;
      }

      .ocu-table td {
        color: #111827;
      }

      .ocu-muted {
        color: #737373;
      }

      .ocu-model {
        font-weight: 600;
      }

      .ocu-low-sample {
        opacity: 0.62;
      }

      .ocu-hidden-row {
        opacity: 0.45;
      }

      .ocu-score {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
      }

      .ocu-tag {
        display: inline-flex;
        align-items: center;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 11px;
        border: 1px solid #e5e5e5;
        background: #fafafa;
      }

      .ocu-tag-value {
        background: #ecfdf5;
        border-color: #a7f3d0;
        color: #047857;
      }

      .ocu-tag-balanced {
        background: #eff6ff;
        border-color: #bfdbfe;
        color: #1d4ed8;
      }

      .ocu-tag-smart {
        background: #f5f3ff;
        border-color: #ddd6fe;
        color: #6d28d9;
      }

      .ocu-tag-expensive {
        background: #fff1f2;
        border-color: #fecdd3;
        color: #be123c;
      }

      .ocu-tag-unknown {
        background: #f5f5f5;
        border-color: #e5e5e5;
        color: #525252;
      }

      .ocu-action {
        border: 1px solid #e5e5e5;
        background: #fff;
        border-radius: 999px;
        padding: 4px 8px;
        font-size: 11px;
        cursor: pointer;
      }

      .ocu-action:hover {
        background: #fafafa;
      }

      .ocu-export-status {
        color: #737373;
        font-size: 11px;
      }

      .ocu-footer {
        padding: 10px 14px;
        color: #737373;
        line-height: 1.4;
        background: #fafafa;
      }

      .ocu-toggle {
        border: 1px solid #e5e5e5;
        background: #fff;
        border-radius: 999px;
        padding: 5px 9px;
        font-size: 11px;
        cursor: pointer;
      }

      .ocu-toggle:hover {
        background: #fafafa;
      }

      .ocu-hidden {
        display: none;
      }

      .ocu-tab-active {
        background: #111827 !important;
        color: #fff !important;
        border-color: #111827 !important;
      }

      .ocu-tab-inactive {
        background: #fff;
        color: #262626;
      }

      .ocu-trend-cheaper { color: #047857; }
      .ocu-trend-expensive { color: #be123c; }
      .ocu-trend-stable { color: #737373; }

      .ocu-low-confidence {
        background: #fffbeb;
        border-color: #fde68a;
        color: #92400e;
      }

      .ocu-file-input {
        display: none;
      }

      .ocu-long-term-min-width {
        min-width: 1100px;
      }

      @media (max-width: 1100px) {
        .ocu-summary {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
    `;

    document.head.appendChild(style);
  }

  function applyWideLayout() {
    const enabled = getBool(STORAGE.wideLayout, true);
    const container = document.querySelector(".mx-auto.max-w-\\[50rem\\]");
    if (container) {
      container.classList.toggle("ocu-wide-layout", enabled);
    }
  }

  function parsePercent(value) {
    if (!value) return null;
    const match = String(value).match(/([\d.]+)\s*%/);
    return match ? Number(match[1]) : null;
  }

  function parseWidthPercent(el) {
    return parsePercent(el.getAttribute("style"));
  }

  function getMeterTitle(meter) {
    const track = meter.querySelector("[data-usage-track]");
    const label = track?.getAttribute("aria-label") || "";

    if (/weekly/i.test(label)) return "Weekly";
    if (/session/i.test(label)) return "Session";

    return "Usage";
  }

  function getMeterUsedPercent(meter) {
    const track = meter.querySelector("[data-usage-track]");
    const aria = track?.getAttribute("aria-label") || "";
    const fromAria = parsePercent(aria);

    if (fromAria !== null) return fromAria;

    const fill = track?.firstElementChild;
    return parseWidthPercent(fill);
  }

  function getModelMeta(model) {
    return MODEL_INTELLIGENCE[model] || {
      score: 50,
      confidence: "unknown",
      source: "No intelligence mapping configured",
      note: "Unknown model. Add it to MODEL_INTELLIGENCE.",
      label: "Unrated",
      tier: "unknown",
    };
  }

  function analyzeMeter(meter) {
    const title = getMeterTitle(meter);
    const usedPercent = getMeterUsedPercent(meter);
    const segments = [...meter.querySelectorAll("[data-usage-segment]")];

    if (!usedPercent || segments.length === 0) return null;

    const hiddenModels = getHiddenModels();
    const minRequests = getMinRequests();

    const rows = segments
      .map((segment) => {
        const model = segment.dataset.model || "unknown";
        const requests = Number(segment.dataset.requests || "0");
        const segmentPercent = parseWidthPercent(segment) ?? 0;

        const actualUsagePercent = usedPercent * segmentPercent / 100;
        const usagePerRequest =
          requests > 0 ? actualUsagePercent / requests : null;

        const isLowSample = requests < minRequests;
        const isHidden = hiddenModels.has(model);
        const meta = getModelMeta(model);

        return {
          model,
          requests,
          segmentPercent,
          actualUsagePercent,
          usagePerRequest,
          isLowSample,
          isHidden,
          intelligenceScore: meta.score,
          intelligenceConfidence: meta.confidence,
          intelligenceSource: meta.source,
          note: meta.note,
          label: meta.label,
          tier: meta.tier,
          costScore: 0,
          recScore: 0,
          relativeCost: null,
        };
      })
      .filter((row) => row.requests > 0);

    return {
      title,
      usedPercent,
      rows,
    };
  }

  function getEligibleRows(rows) {
    const includeLowSamples = getBool(STORAGE.includeLowSamples, false);
    const showHidden = getBool(STORAGE.showHidden, false);

    return rows.filter((row) => {
      if (row.isHidden && !showHidden) return false;
      if (row.isLowSample && !includeLowSamples) return false;
      return true;
    });
  }

  function enrichRowsWithScores(rows) {
    const eligibleByCost = [...getEligibleRows(rows)]
      .filter((row) => row.usagePerRequest !== null && row.usagePerRequest > 0)
      .sort((a, b) => a.usagePerRequest - b.usagePerRequest);

    const cheapest = eligibleByCost[0] || null;

    return rows.map((row) => {
      const relativeCost =
        cheapest?.usagePerRequest && row.usagePerRequest
          ? row.usagePerRequest / cheapest.usagePerRequest
          : null;

      const costScore =
        relativeCost && relativeCost > 0
          ? Math.min(100, 100 / relativeCost)
          : 0;

      const weightedScore = (row.intelligenceScore * 0.7) + (costScore * 0.3);

      const recScore = row.intelligenceScore >= getMinRecommendedIntelligence()
        ? weightedScore
        : 0;

      return {
        ...row,
        relativeCost,
        costScore,
        recScore,
      };
    });
  }

  function sortRows(rows, mode) {
    const copy = [...rows];

    if (mode === "intelligence") {
      return copy.sort((a, b) => {
        if (b.intelligenceScore !== a.intelligenceScore) {
          return b.intelligenceScore - a.intelligenceScore;
        }
        return (a.usagePerRequest || Infinity) - (b.usagePerRequest || Infinity);
      });
    }

    if (mode === "cost") {
      return copy.sort((a, b) => {
        return (a.usagePerRequest || Infinity) - (b.usagePerRequest || Infinity);
      });
    }

    if (mode === "raw") {
      return copy.sort((a, b) => {
        const aRawValue = a.relativeCost ? a.intelligenceScore / a.relativeCost : 0;
        const bRawValue = b.relativeCost ? b.intelligenceScore / b.relativeCost : 0;

        if (bRawValue !== aRawValue) {
          return bRawValue - aRawValue;
        }

        return b.intelligenceScore - a.intelligenceScore;
      });
    }

    if (mode === "recommended") {
      return copy.sort((a, b) => {
        if ((b.recScore || 0) !== (a.recScore || 0)) {
          return (b.recScore || 0) - (a.recScore || 0);
        }

        if (b.intelligenceScore !== a.intelligenceScore) {
          return b.intelligenceScore - a.intelligenceScore;
        }

        return (a.usagePerRequest || Infinity) - (b.usagePerRequest || Infinity);
      });
    }

    return copy.sort((a, b) => {
      if ((b.recScore || 0) !== (a.recScore || 0)) {
        return (b.recScore || 0) - (a.recScore || 0);
      }

      if (b.intelligenceScore !== a.intelligenceScore) {
        return b.intelligenceScore - a.intelligenceScore;
      }

      return (a.usagePerRequest || Infinity) - (b.usagePerRequest || Infinity);
    });
  }

  function formatNumber(value, digits = 2) {
    if (value === null || value === undefined || Number.isNaN(value)) return "n/a";
    return Number(value).toFixed(digits);
  }

  function formatCost(row) {
    if (!row?.relativeCost) return "n/a";
    return `${formatNumber(row.relativeCost, 2)}x`;
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function getWeekKey(date) {
    const d = new Date(date);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    d.setHours(0, 0, 0, 0);
    return d.toISOString().split("T")[0];
  }

  function loadSnapshots() {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function saveSnapshots(snapshots) {
    try {
      const max = getMaxSnapshots();
      const trimmed = snapshots.slice(-max);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
    } catch (e) {
      console.warn("Ollama Cost Analyzer: Failed to save history", e);
    }
  }

  function normalizeSnapshot(weekly) {
    const { enriched, cheapest, smartest, raw, recommended, biggestUsage } = getBestRows(weekly.rows);

    return {
      capturedAt: new Date().toISOString(),
      weekKey: getWeekKey(new Date()),
      usedPercent: weekly.usedPercent,
      settings: {
        rankingMode: getRankingMode(),
        minRequests: getMinRequests(),
        minRecommendedIntelligence: getMinRecommendedIntelligence(),
        includeLowSamples: getBool(STORAGE.includeLowSamples, false),
        showHidden: getBool(STORAGE.showHidden, false),
        hiddenModels: [...getHiddenModels()].sort(),
      },
      allModels: enriched.map((row) => ({
        model: row.model,
        requests: row.requests,
        actualUsagePercent: row.actualUsagePercent,
        segmentPercent: row.segmentPercent,
        usagePerRequest: row.usagePerRequest,
        relativeCost: row.relativeCost,
        costScore: row.costScore,
        intelligenceScore: row.intelligenceScore,
        recommendationScore: row.recScore,
        intelligenceConfidence: row.intelligenceConfidence,
        intelligenceSource: row.intelligenceSource,
        label: row.label,
        tier: row.tier,
        note: row.note,
        isLowSample: row.isLowSample,
        isHidden: row.isHidden,
      })),
      summary: {
        cheapestModel: cheapest?.model || null,
        smartestModel: smartest?.model || null,
        bestRawValueModel: raw?.model || null,
        recommendedModel: recommended?.model || null,
        biggestUsageShareModel: biggestUsage?.model || null,
      },
    };
  }

  function hasSnapshotChanged(existing, current) {
    if (!existing) return true;
    if (existing.usedPercent !== current.usedPercent) return true;
    const a = existing.allModels || [];
    const b = current.allModels || [];
    if (a.length !== b.length) return true;
    for (let i = 0; i < a.length; i++) {
      if (a[i].model !== b[i].model || a[i].requests !== b[i].requests || a[i].segmentPercent !== b[i].segmentPercent) {
        return true;
      }
    }
    return false;
  }

  function captureSnapshot(analyses) {
    const weekly = analyses.find((a) => a.title === "Weekly") || analyses[0];
    if (!weekly || weekly.rows.length === 0) return null;

    const weekKey = getWeekKey(new Date());
    const normalized = normalizeSnapshot(weekly);
    const snapshots = loadSnapshots();
    const existingIdx = snapshots.findIndex((s) => s.weekKey === weekKey);

    if (existingIdx >= 0) {
      if (hasSnapshotChanged(snapshots[existingIdx], normalized)) {
        snapshots[existingIdx] = normalized;
        saveSnapshots(snapshots);
      }
    } else {
      snapshots.push(normalized);
      saveSnapshots(snapshots);
    }

    return normalized;
  }

  function aggregateModels(snapshots) {
    const map = {};

    snapshots.forEach((snap) => {
      (snap.allModels || []).forEach((row) => {
        if (!row.model || row.requests == null) return;
        if (!map[row.model]) {
          map[row.model] = {
            model: row.model,
            weeksSeen: 0,
            totalRequests: 0,
            usageValues: [],
            costScores: [],
            intelScores: [],
            recScores: [],
            relativeCosts: [],
            weekKeys: [],
          };
        }
        const m = map[row.model];
        m.weeksSeen++;
        m.totalRequests += row.requests || 0;
        if (row.usagePerRequest != null) {
          m.usageValues.push({ value: row.usagePerRequest, week: snap.weekKey });
        }
        if (row.costScore != null) m.costScores.push(row.costScore);
        if (row.intelligenceScore != null) m.intelScores.push(row.intelligenceScore);
        if (row.recommendationScore != null) m.recScores.push(row.recommendationScore);
        if (row.relativeCost != null) m.relativeCosts.push(row.relativeCost);
        m.weekKeys.push(snap.weekKey);
      });
    });

    const results = [];
    for (const [, data] of Object.entries(map)) {
      const usageVals = data.usageValues.map((v) => v.value).sort((a, b) => a - b);
      const n = usageVals.length;
      const avg = n > 0 ? usageVals.reduce((s, v) => s + v, 0) / n : null;
      const median = n > 0
        ? n % 2 === 1 ? usageVals[Math.floor(n / 2)] : (usageVals[n / 2 - 1] + usageVals[n / 2]) / 2
        : null;
      const avgCost = data.costScores.length > 0
        ? data.costScores.reduce((s, v) => s + v, 0) / data.costScores.length : null;
      const avgIntel = data.intelScores.length > 0
        ? data.intelScores.reduce((s, v) => s + v, 0) / data.intelScores.length : null;
      const avgRec = data.recScores.length > 0
        ? data.recScores.reduce((s, v) => s + v, 0) / data.recScores.length : null;
      const avgRelCost = data.relativeCosts.length > 0
        ? data.relativeCosts.reduce((s, v) => s + v, 0) / data.relativeCosts.length : null;

      const sortedByUsage = [...data.usageValues].sort((a, b) => a.value - b.value);
      const bestWeek = sortedByUsage[0] || null;
      const worstWeek = sortedByUsage[sortedByUsage.length - 1] || null;
      const latest = data.usageValues[data.usageValues.length - 1] || null;
      const previous = data.usageValues.length >= 2 ? data.usageValues[data.usageValues.length - 2] : null;

      let trend = "stable";
      if (latest && previous && previous.value > 0) {
        const pctChange = ((latest.value - previous.value) / previous.value) * 100;
        if (pctChange > 10) trend = "more expensive";
        else if (pctChange < -10) trend = "cheaper";
      }

      const variance = n > 1 ? usageVals.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / n : 0;
      const stddev = Math.sqrt(variance);

      const meta = getModelMeta(data.model);

      results.push({
        model: data.model,
        weeksSeen: data.weeksSeen,
        totalRequests: data.totalRequests,
        avgUsagePerRequest: avg,
        medianUsagePerRequest: median,
        avgRelativeCost: avgRelCost,
        avgCostScore: avgCost,
        avgIntelScore: avgIntel,
        avgRecScore: avgRec,
        bestWeek: bestWeek ? { week: bestWeek.week, value: bestWeek.value } : null,
        worstWeek: worstWeek ? { week: worstWeek.week, value: worstWeek.value } : null,
        latestUsagePerRequest: latest ? latest.value : null,
        trend,
        usageStddev: stddev,
        intelligenceScore: meta.score,
        intelligenceConfidence: meta.confidence,
        label: meta.label,
        tier: meta.tier,
        note: meta.note,
      });
    }

    return results;
  }

  function enrichLongTermRows(rows) {
    const eligible = rows.filter((r) => r.avgUsagePerRequest != null && r.avgUsagePerRequest > 0);
    const cheapest = eligible.length > 0
      ? [...eligible].sort((a, b) => a.avgUsagePerRequest - b.avgUsagePerRequest)[0]
      : null;

    return rows.map((r) => {
      const intelScore = r.avgIntelScore || r.intelligenceScore || 50;
      const relativeCost = cheapest && cheapest.avgUsagePerRequest && r.avgUsagePerRequest
        ? r.avgUsagePerRequest / cheapest.avgUsagePerRequest
        : null;
      const costScore = relativeCost && relativeCost > 0 ? Math.min(100, 100 / relativeCost) : 0;
      const weightedScore = intelScore * 0.7 + costScore * 0.3;
      const recScore = intelScore >= getMinRecommendedIntelligence() ? weightedScore : 0;

      return { ...r, relativeCost, costScore, recScore };
    });
  }

  function sortLongTermRows(rows, mode) {
    const copy = [...rows];

    if (mode === "intelligence") {
      return copy.sort((a, b) => {
        const aIntel = a.avgIntelScore || a.intelligenceScore || 0;
        const bIntel = b.avgIntelScore || b.intelligenceScore || 0;
        if (bIntel !== aIntel) return bIntel - aIntel;
        return (a.avgUsagePerRequest || Infinity) - (b.avgUsagePerRequest || Infinity);
      });
    }

    if (mode === "cost") {
      return copy.sort((a, b) => (a.avgUsagePerRequest || Infinity) - (b.avgUsagePerRequest || Infinity));
    }

    if (mode === "raw") {
      return copy.sort((a, b) => {
        const aIntel = a.avgIntelScore || a.intelligenceScore || 0;
        const bIntel = b.avgIntelScore || b.intelligenceScore || 0;
        const aRaw = a.relativeCost ? aIntel / a.relativeCost : 0;
        const bRaw = b.relativeCost ? bIntel / b.relativeCost : 0;
        if (bRaw !== aRaw) return bRaw - aRaw;
        return bIntel - aIntel;
      });
    }

    if (mode === "recommended") {
      return copy.sort((a, b) => {
        if ((b.recScore || 0) !== (a.recScore || 0)) return (b.recScore || 0) - (a.recScore || 0);
        const bIntel = b.avgIntelScore || b.intelligenceScore || 0;
        const aIntel = a.avgIntelScore || a.intelligenceScore || 0;
        if (bIntel !== aIntel) return bIntel - aIntel;
        return (a.avgUsagePerRequest || Infinity) - (b.avgUsagePerRequest || Infinity);
      });
    }

    return copy.sort((a, b) => {
      if ((b.recScore || 0) !== (a.recScore || 0)) return (b.recScore || 0) - (a.recScore || 0);
      const bIntel = b.avgIntelScore || b.intelligenceScore || 0;
      const aIntel = a.avgIntelScore || a.intelligenceScore || 0;
      if (bIntel !== aIntel) return bIntel - aIntel;
      return (a.avgUsagePerRequest || Infinity) - (b.avgUsagePerRequest || Infinity);
    });
  }

  function makeHistoryExportFilename() {
    const stamp = new Date()
      .toISOString()
      .replaceAll(":", "-")
      .replaceAll(".", "-");
    return `ollama-cloud-usage-history-${stamp}.json`;
  }

  function makeLongTermRow(row, index) {
    const tr = document.createElement("tr");
    const lowWeeks = row.weeksSeen < 3;
    tr.classList.toggle("ocu-low-sample", lowWeeks);
    tr.classList.toggle("ocu-low-confidence", lowWeeks);

    const trendSymbol = row.trend === "cheaper" ? "↓"
      : row.trend === "more expensive" ? "↑"
      : row.latestUsagePerRequest != null ? "→" : "—";
    const trendClass = row.trend === "cheaper" ? "ocu-trend-cheaper"
      : row.trend === "more expensive" ? "ocu-trend-expensive"
      : "ocu-trend-stable";
    const trendLabel = row.trend === "cheaper" ? "Cheaper"
      : row.trend === "more expensive" ? "More expensive"
      : row.latestUsagePerRequest != null ? "Stable" : "n/a";

    tr.innerHTML = `
      <td>${index + 1}</td>
      <td>
        <div class="ocu-model">${escapeHtml(row.model)}</div>
        <div class="ocu-muted">${escapeHtml(row.note)}</div>
      </td>
      <td>${row.weeksSeen}</td>
      <td>${row.totalRequests}</td>
      <td>${formatNumber(row.avgUsagePerRequest, 4)}</td>
      <td>${formatNumber(row.medianUsagePerRequest, 4)}</td>
      <td>${formatNumber(row.costScore, 0)}</td>
      <td>${formatNumber(row.avgIntelScore || row.intelligenceScore, 0)}</td>
      <td>${formatNumber(row.recScore, 1)}</td>
      <td><span class="${trendClass}" title="${escapeHtml(trendLabel)}">${trendSymbol}</span></td>
      <td>
        <span class="ocu-tag ocu-tag-${escapeHtml(row.tier)}">
          ${escapeHtml(row.label)}
        </span>
      </td>
    `;

    return tr;
  }

  function makeRow(row, index) {
    const tr = document.createElement("tr");
    tr.classList.toggle("ocu-low-sample", row.isLowSample);
    tr.classList.toggle("ocu-hidden-row", row.isHidden);

    const sampleNote = row.isLowSample
      ? `Low, needs ${getMinRequests()}+`
      : "OK";

    tr.innerHTML = `
      <td>${index + 1}</td>
      <td>
        <div class="ocu-model">${escapeHtml(row.model)}</div>
        <div class="ocu-muted">${escapeHtml(row.note)}</div>
      </td>
      <td>${row.requests}</td>
      <td>${formatNumber(row.actualUsagePercent, 2)}%</td>
      <td>${formatNumber(row.usagePerRequest, 4)}</td>
      <td>${formatCost(row)}</td>
      <td><span class="ocu-score">${formatNumber(row.costScore, 0)}</span></td>
      <td><span class="ocu-score">${formatNumber(row.intelligenceScore, 0)}</span></td>
      <td><span class="ocu-score">${formatNumber(row.recScore, 1)}</span></td>
      <td>${escapeHtml(row.intelligenceConfidence)}</td>
      <td>${escapeHtml(sampleNote)}</td>
      <td>
        <span class="ocu-tag ocu-tag-${escapeHtml(row.tier)}">
          ${escapeHtml(row.label)}
        </span>
      </td>
      <td>
        <button class="ocu-action" type="button" data-ocu-hide-model="${escapeHtml(row.model)}">
          ${row.isHidden ? "Unhide" : "Hide"}
        </button>
      </td>
    `;

    tr.title = `Smartness source: ${row.intelligenceSource}`;
    return tr;
  }

  function findCloudUsageContainer() {
    const headings = [...document.querySelectorAll("h2")];
    const heading = headings.find((h) => /cloud usage/i.test(h.textContent || ""));
    return heading?.closest(".flex.flex-col.space-y-6") || heading?.parentElement || null;
  }

  function getBestRows(rows) {
    const enriched = enrichRowsWithScores(rows);
    const eligible = getEligibleRows(enriched);

    const cheapest = sortRows(eligible, "cost")[0] || null;
    const smartest = sortRows(eligible, "intelligence")[0] || null;
    const raw = sortRows(eligible, "raw")[0] || null;
    const recommended = sortRows(eligible, "recommended")[0] || null;

    const biggestUsage =
      [...eligible].sort((a, b) => {
        return (b.actualUsagePercent || 0) - (a.actualUsagePercent || 0);
      })[0] || null;

    return {
      enriched,
      eligible,
      cheapest,
      smartest,
      raw,
      recommended,
      biggestUsage,
    };
  }

  function buildExportData(weekly) {
    const {
      enriched,
      eligible,
      cheapest,
      smartest,
      raw,
      recommended,
      biggestUsage,
    } = getBestRows(weekly.rows);

    const rankingMode = getRankingMode();
    const visibleRows = sortRows(getEligibleRows(enriched), rankingMode);

    return {
      exportedAt: new Date().toISOString(),
      pageUrl: window.location.href,
      script: {
        id: SCRIPT_ID,
        version: "2.3.0",
      },
      settings: {
        rankingMode,
        minRequests: getMinRequests(),
        minRecommendedIntelligence: getMinRecommendedIntelligence(),
        includeLowSamples: getBool(STORAGE.includeLowSamples, false),
        showHidden: getBool(STORAGE.showHidden, false),
        wideLayout: getBool(STORAGE.wideLayout, true),
        hiddenModels: [...getHiddenModels()].sort(),
      },
      weekly: {
        usedPercent: weekly.usedPercent,
        modelCount: weekly.rows.length,
        eligibleCount: eligible.length,
        hiddenCount: weekly.rows.filter((row) => row.isHidden).length,
        lowSampleCount: weekly.rows.filter((row) => row.isLowSample).length,
        cheapestModel: cheapest?.model || null,
        smartestModel: smartest?.model || null,
        bestRawValueModel: raw?.model || null,
        recommendedModel: recommended?.model || null,
        biggestUsageShareModel: biggestUsage?.model || null,
      },
      rankings: {
        currentMode: rankingMode,
        rows: visibleRows.map((row, index) => ({
          rank: index + 1,
          model: row.model,
          requests: row.requests,
          actualUsagePercent: row.actualUsagePercent,
          segmentPercent: row.segmentPercent,
          usagePerRequest: row.usagePerRequest,
          relativeCost: row.relativeCost,
          costScore: row.costScore,
          intelligenceScore: row.intelligenceScore,
          recommendationScore: row.recScore,
          intelligenceConfidence: row.intelligenceConfidence,
          intelligenceSource: row.intelligenceSource,
          label: row.label,
          tier: row.tier,
          note: row.note,
          isLowSample: row.isLowSample,
          isHidden: row.isHidden,
        })),
      },
      allModels: enriched.map((row) => ({
        model: row.model,
        requests: row.requests,
        actualUsagePercent: row.actualUsagePercent,
        segmentPercent: row.segmentPercent,
        usagePerRequest: row.usagePerRequest,
        relativeCost: row.relativeCost,
        costScore: row.costScore,
        intelligenceScore: row.intelligenceScore,
        recommendationScore: row.recScore,
        intelligenceConfidence: row.intelligenceConfidence,
        intelligenceSource: row.intelligenceSource,
        label: row.label,
        tier: row.tier,
        note: row.note,
        isLowSample: row.isLowSample,
        isHidden: row.isHidden,
      })),
    };
  }

  function downloadJson(data, filename) {
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function makeExportFilename() {
    const stamp = new Date()
      .toISOString()
      .replaceAll(":", "-")
      .replaceAll(".", "-");

    return `ollama-cloud-usage-analysis-${stamp}.json`;
  }

  function renderBadge(weekly) {
    const heading = [...document.querySelectorAll("h2")]
      .find((h) => /cloud usage/i.test(h.textContent || ""));

    if (!heading || !weekly) return;

    const { raw, cheapest, smartest, recommended } = getBestRows(weekly.rows);

    document.getElementById(BADGE_ID)?.remove();

    const mode = getRankingMode();
    let badgeText = `No model with ${getMinRequests()}+ requests`;

    if (mode === "cost" && cheapest) {
      badgeText = `Cheapest: ${cheapest.model}`;
    } else if (mode === "intelligence" && smartest) {
      badgeText = `Smartest: ${smartest.model}`;
    } else if (mode === "raw" && raw) {
      badgeText = `Best raw value: ${raw.model}`;
    } else if (mode === "recommended" && recommended) {
      badgeText = `Recommended: ${recommended.model}`;
    }

    const badge = document.createElement("span");
    badge.id = BADGE_ID;
    badge.textContent = badgeText;
    heading.appendChild(badge);
  }

  function getLongTermSummary(sortedLong, enrichedLong, snapshots) {
    const ltCheapest = sortedLong.filter((r) => r.avgUsagePerRequest != null && r.avgUsagePerRequest > 0)
      .sort((a, b) => a.avgUsagePerRequest - b.avgUsagePerRequest)[0] || null;
    const ltBestRec = sortedLong.filter((r) => r.recScore > 0)
      .sort((a, b) => (b.recScore || 0) - (a.recScore || 0))[0] || null;
    const ltMostStable = sortedLong.filter((r) => r.weeksSeen >= 3)
      .sort((a, b) => (a.usageStddev || Infinity) - (b.usageStddev || Infinity))[0] || null;
    const ltCostIncrease = sortedLong.filter((r) => r.trend === "more expensive" && r.weeksSeen >= 2)
      .sort((a, b) => {
        const aPct = a.latestUsagePerRequest && a.avgUsagePerRequest
          ? (a.latestUsagePerRequest - a.avgUsagePerRequest) / a.avgUsagePerRequest : 0;
        const bPct = b.latestUsagePerRequest && b.avgUsagePerRequest
          ? (b.latestUsagePerRequest - b.avgUsagePerRequest) / b.avgUsagePerRequest : 0;
        return bPct - aPct;
      })[0] || null;
    return { ltCheapest, ltBestRec, ltMostStable, ltCostIncrease };
  }

  function renderCard(analyses) {
    const container = findCloudUsageContainer();
    if (!container) return;

    document.getElementById(CARD_ID)?.remove();

    const weekly = analyses.find((item) => item.title === "Weekly") || analyses[0];
    if (!weekly || weekly.rows.length === 0) return;

    const viewMode = getViewMode();
    const rankingMode = getRankingMode();

    const {
      enriched,
      eligible,
      cheapest,
      smartest,
      raw,
      recommended,
      biggestUsage,
    } = getBestRows(weekly.rows);
    const visibleRows = sortRows(getEligibleRows(enriched), rankingMode);
    const hiddenCount = weekly.rows.filter((row) => row.isHidden).length;
    const lowSampleCount = weekly.rows.filter((row) => row.isLowSample).length;

    const snapshots = loadSnapshots();
    const aggregated = aggregateModels(snapshots);
    const enrichedLong = enrichLongTermRows(aggregated);
    const ltEligible = enrichedLong.filter((r) => {
      if (getHiddenModels().has(r.model) && !getBool(STORAGE.showHidden, false)) return false;
      const isLow = r.weeksSeen < 2 || r.totalRequests < getMinRequests() * Math.min(r.weeksSeen, 4);
      if (isLow && !getBool(STORAGE.includeLowSamples, false)) return false;
      return true;
    });
    const sortedLong = sortLongTermRows(ltEligible, rankingMode);
    const { ltCheapest, ltBestRec, ltMostStable, ltCostIncrease } = getLongTermSummary(sortedLong, enrichedLong, snapshots);

    const isWeekly = viewMode === "weekly";

    const card = document.createElement("div");
    card.id = CARD_ID;

    card.innerHTML = `
      <div class="ocu-header">
        <div>
          <div class="ocu-title">Usage cost analysis</div>
          <div class="ocu-subtitle">
            Live cost from Ollama's weekly usage meter. Intelligence uses a curated benchmark/model-reference score table.
          </div>
        </div>
        <button class="ocu-toggle" type="button" data-ocu-toggle>Hide</button>
      </div>

      <div class="ocu-controls">
        <label class="ocu-control">
          Ranking
          <select data-ocu-ranking-mode>
            <option value="recommended" ${rankingMode === "recommended" ? "selected" : ""}>Recommended</option>
            <option value="raw" ${rankingMode === "raw" ? "selected" : ""}>Raw value</option>
            <option value="cost" ${rankingMode === "cost" ? "selected" : ""}>Cheapest</option>
            <option value="intelligence" ${rankingMode === "intelligence" ? "selected" : ""}>Intelligence</option>
          </select>
        </label>

        <label class="ocu-control">
          Min requests
          <input type="number" min="1" step="1" value="${getMinRequests()}" data-ocu-min-requests>
        </label>

        <label class="ocu-control">
          Min intel
          <input type="number" min="0" max="100" step="1" value="${getMinRecommendedIntelligence()}" data-ocu-min-intel>
        </label>

        <label class="ocu-control">
          <input type="checkbox" data-ocu-include-low ${getBool(STORAGE.includeLowSamples, false) ? "checked" : ""}>
          Include low samples
        </label>

        <label class="ocu-control">
          <input type="checkbox" data-ocu-show-hidden ${getBool(STORAGE.showHidden, false) ? "checked" : ""}>
          Show hidden models
        </label>

        <label class="ocu-control">
          <input type="checkbox" data-ocu-wide-layout ${getBool(STORAGE.wideLayout, true) ? "checked" : ""}>
          Wide layout
        </label>

        <button class="ocu-action" type="button" data-ocu-export-json>Export JSON</button>

        <button class="ocu-action ${isWeekly ? "ocu-tab-active" : "ocu-tab-inactive"}" type="button" data-ocu-view-weekly>Weekly</button>
        <button class="ocu-action ${!isWeekly ? "ocu-tab-active" : "ocu-tab-inactive"}" type="button" data-ocu-view-longterm>Long-term</button>

        <button class="ocu-action" type="button" data-ocu-export-history>Export History</button>
        <button class="ocu-action" type="button" data-ocu-import-history>Import History</button>
        <button class="ocu-action" type="button" data-ocu-clear-history>Clear History</button>
        <input type="file" data-ocu-import-file class="ocu-file-input" accept=".json">

        <span class="ocu-export-status" data-ocu-export-status></span>

        <span class="ocu-muted">
          Eligible: ${eligible.length}, hidden: ${hiddenCount}, low sample: ${lowSampleCount}
        </span>
      </div>

      <div class="ocu-weekly-view ${isWeekly ? "" : "ocu-hidden"}">
        <div class="ocu-summary">
          <div class="ocu-pill">
            <span class="ocu-pill-label">Weekly used</span>
            <span class="ocu-pill-value">${formatNumber(weekly.usedPercent, 1)}%</span>
          </div>
          <div class="ocu-pill">
            <span class="ocu-pill-label">Cheapest</span>
            <span class="ocu-pill-value">${escapeHtml(cheapest?.model || "n/a")}</span>
          </div>
          <div class="ocu-pill">
            <span class="ocu-pill-label">Smartest</span>
            <span class="ocu-pill-value">${escapeHtml(smartest?.model || "n/a")}</span>
          </div>
          <div class="ocu-pill">
            <span class="ocu-pill-label">Recommended</span>
            <span class="ocu-pill-value">${escapeHtml(recommended?.model || "n/a")}</span>
          </div>
          <div class="ocu-pill">
            <span class="ocu-pill-label">Biggest usage share</span>
            <span class="ocu-pill-value">${escapeHtml(biggestUsage?.model || "n/a")}</span>
          </div>
        </div>

        <div class="ocu-body">
          <div class="ocu-table-wrap">
            <table class="ocu-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Model</th>
                  <th>Req</th>
                  <th>Usage</th>
                  <th>Usage/req</th>
                  <th>Cost vs best</th>
                  <th>Cost score</th>
                  <th>Intel score</th>
                  <th>Rec score</th>
                  <th>Confidence</th>
                  <th>Sample</th>
                  <th>Tag</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody data-ocu-weekly-body></tbody>
            </table>
          </div>

          <div class="ocu-footer">
            Cost score = cheapest usage/request ÷ model usage/request × 100.
            Recommended score = 70% intelligence + 30% cost (applies only to models meeting Min intel).
            Raw value = intelligence ÷ relative cost.
            Low-sample models are excluded by default because 1-5 requests can produce misleading winners.
          </div>
        </div>
      </div>

      <div class="ocu-long-term-view ${isWeekly ? "ocu-hidden" : ""}">
        <div class="ocu-summary">
          <div class="ocu-pill">
            <span class="ocu-pill-label">Stored weeks</span>
            <span class="ocu-pill-value">${snapshots.length}</span>
          </div>
          <div class="ocu-pill">
            <span class="ocu-pill-label">LT cheapest</span>
            <span class="ocu-pill-value">${escapeHtml(ltCheapest?.model || "n/a")}</span>
          </div>
          <div class="ocu-pill">
            <span class="ocu-pill-label">LT best rec</span>
            <span class="ocu-pill-value">${escapeHtml(ltBestRec?.model || "n/a")}</span>
          </div>
          <div class="ocu-pill">
            <span class="ocu-pill-label">Most stable</span>
            <span class="ocu-pill-value">${escapeHtml(ltMostStable?.model || "n/a")}</span>
          </div>
          <div class="ocu-pill">
            <span class="ocu-pill-label">Recent cost inc.</span>
            <span class="ocu-pill-value">${escapeHtml(ltCostIncrease?.model || "n/a")}</span>
          </div>
        </div>

        <div class="ocu-body">
          <div class="ocu-table-wrap">
            <table class="ocu-table ocu-long-term-min-width">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Model</th>
                  <th>Wk</th>
                  <th>Req</th>
                  <th>Avg u/r</th>
                  <th>Med u/r</th>
                  <th>Cost</th>
                  <th>Intel</th>
                  <th>Rec</th>
                  <th>Trend</th>
                  <th>Tag</th>
                </tr>
              </thead>
              <tbody data-ocu-longterm-body></tbody>
            </table>
          </div>

          <div class="ocu-footer">
            Long-term view aggregates all saved weekly snapshots.
            Models with &lt;3 weeks data are low-confidence. Trend compares latest vs previous snapshot usage/request.
            Cost, Intel, Rec scores use same formulas as weekly view but on aggregate data.
          </div>
        </div>
      </div>
    `;

    const weeklyBody = card.querySelector("[data-ocu-weekly-body]");
    if (visibleRows.length === 0) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td colspan="13" class="ocu-muted">
          No eligible models. Lower the minimum request count, include low samples, or show hidden models.
        </td>
      `;
      weeklyBody.appendChild(tr);
    } else {
      visibleRows.forEach((row, index) => {
        weeklyBody.appendChild(makeRow(row, index));
      });
    }

    const longBody = card.querySelector("[data-ocu-longterm-body]");
    if (sortedLong.length === 0) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td colspan="11" class="ocu-muted">
          No long-term data yet. Snapshots are captured automatically on each page load.
          ${snapshots.length === 0 ? "No snapshots saved." : `${snapshots.length} snapshot(s) available but no models match current filters.`}
        </td>
      `;
      longBody.appendChild(tr);
    } else {
      sortedLong.forEach((row, index) => {
        longBody.appendChild(makeLongTermRow(row, index));
      });
    }

    bindCardEvents(card);

    const weeklyMeter = [...document.querySelectorAll("[data-usage-meter]")]
      .find((meter) => getMeterTitle(meter) === "Weekly");

    const target = weeklyMeter?.parentElement || container;
    target.insertAdjacentElement("afterend", card);
  }

  function setCardStatus(card, message) {
    const status = card.querySelector("[data-ocu-export-status]");
    if (status) {
      status.textContent = message;
      setTimeout(() => { status.textContent = ""; }, 2000);
    }
  }

  function bindCardEvents(card) {
    const toggle = card.querySelector("[data-ocu-toggle]");

    toggle.addEventListener("click", () => {
      const activeBody = card.querySelector(
        ".ocu-weekly-view:not(.ocu-hidden) .ocu-body, .ocu-long-term-view:not(.ocu-hidden) .ocu-body"
      );
      if (activeBody) {
        activeBody.classList.toggle("ocu-hidden");
        toggle.textContent = activeBody.classList.contains("ocu-hidden") ? "Show" : "Hide";
      }
    });

    card.querySelector("[data-ocu-ranking-mode]")?.addEventListener("change", (event) => {
      setRankingMode(event.target.value);
      run();
    });

    card.querySelector("[data-ocu-min-requests]")?.addEventListener("change", (event) => {
      setMinRequests(event.target.value);
      run();
    });

    card.querySelector("[data-ocu-include-low]")?.addEventListener("change", (event) => {
      setBool(STORAGE.includeLowSamples, event.target.checked);
      run();
    });

    card.querySelector("[data-ocu-show-hidden]")?.addEventListener("change", (event) => {
      setBool(STORAGE.showHidden, event.target.checked);
      run();
    });

    card.querySelector("[data-ocu-wide-layout]")?.addEventListener("change", (event) => {
      setBool(STORAGE.wideLayout, event.target.checked);
      run();
    });

    card.querySelector("[data-ocu-min-intel]")?.addEventListener("change", (event) => {
      setMinRecommendedIntelligence(event.target.value);
      run();
    });

    card.querySelector("[data-ocu-export-json]")?.addEventListener("click", () => {
      const meters = [...document.querySelectorAll("[data-usage-meter]")];
      const analyses = meters.map(analyzeMeter).filter(Boolean);
      const weekly = analyses.find((item) => item.title === "Weekly") || analyses[0];

      if (!weekly) return;

      downloadJson(buildExportData(weekly), makeExportFilename());
      setCardStatus(card, "Exported");
    });

    // Tab switching
    card.querySelector("[data-ocu-view-weekly]")?.addEventListener("click", () => {
      if (getViewMode() === "weekly") return;
      setViewMode("weekly");
      run();
    });

    card.querySelector("[data-ocu-view-longterm]")?.addEventListener("click", () => {
      if (getViewMode() === "longterm") return;
      setViewMode("longterm");
      run();
    });

    // Export history
    card.querySelector("[data-ocu-export-history]")?.addEventListener("click", () => {
      const snapshots = loadSnapshots();
      if (snapshots.length === 0) {
        setCardStatus(card, "No history to export");
        return;
      }
      downloadJson({
        exportedAt: new Date().toISOString(),
        script: { id: SCRIPT_ID, version: "2.3.0" },
        snapshotCount: snapshots.length,
        maxSnapshots: getMaxSnapshots(),
        snapshots,
      }, makeHistoryExportFilename());
      setCardStatus(card, `Exported ${snapshots.length} snapshots`);
    });

    // Import history
    const fileInput = card.querySelector("[data-ocu-import-file]");
    card.querySelector("[data-ocu-import-history]")?.addEventListener("click", () => {
      fileInput?.click();
    });

    fileInput?.addEventListener("change", (event) => {
      const file = event.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = JSON.parse(e.target.result);
          const imported = Array.isArray(data) ? data : (data.snapshots || []);

          if (!Array.isArray(imported) || imported.length === 0) {
            setCardStatus(card, "No valid snapshots found in file");
            return;
          }

          const existing = loadSnapshots();
          const weekKeys = new Set(existing.map((s) => s.weekKey));
          let added = 0;

          imported.forEach((snap) => {
            if (snap && snap.weekKey && Array.isArray(snap.allModels) && typeof snap.usedPercent === "number") {
              if (!weekKeys.has(snap.weekKey)) {
                existing.push(snap);
                weekKeys.add(snap.weekKey);
                added++;
              }
            }
          });

          saveSnapshots(existing);
          setCardStatus(card, `Imported ${added} new snapshot(s)`);
          run();
        } catch (err) {
          setCardStatus(card, "Invalid JSON file");
        }
      };
      reader.readAsText(file);
      event.target.value = "";
    });

    // Clear history
    card.querySelector("[data-ocu-clear-history]")?.addEventListener("click", () => {
      if (confirm("Clear all saved usage history snapshots? This cannot be undone.")) {
        localStorage.removeItem(HISTORY_KEY);
        setCardStatus(card, "History cleared");
        run();
      }
    });

    card.querySelectorAll("[data-ocu-hide-model]").forEach((button) => {
      button.addEventListener("click", () => {
        const model = button.dataset.ocuHideModel;
        const hidden = getHiddenModels();

        if (hidden.has(model)) {
          hidden.delete(model);
        } else {
          hidden.add(model);
        }

        setHiddenModels(hidden);
        run();
      });
    });
  }

  function run() {
    injectStyles();
    applyWideLayout();

    const meters = [...document.querySelectorAll("[data-usage-meter]")];
    const analyses = meters.map(analyzeMeter).filter(Boolean);

    if (analyses.length === 0) return;

    const weekly = analyses.find((item) => item.title === "Weekly") || analyses[0];

    captureSnapshot(analyses);

    renderBadge(weekly);
    renderCard(analyses);
  }

  function debounce(fn, wait) {
    let timeout = null;
    return function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  const debouncedRun = debounce(run, 200);

  run();

  const observer = new MutationObserver(() => {
    debouncedRun();
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
  });
})();