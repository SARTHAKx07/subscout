const MAX_FILE_BYTES = 3 * 1024 * 1024;
const SESSION_KEY = "subscout_transcript_v2";
const BINS = 50;

const STOP_WORDS = new Set([
  "the","and","for","that","this","with","you","your","are","was","were","have","has",
  "had","not","but","what","all","can","when","how","why","who","from","they","them",
  "their","will","would","could","should","about","into","then","than","there","here",
  "just","like","very","also","some","more","only","each","which","while","where","been",
  "being","does","did","done","using","used","use","make","makes","need","needs",
  "lets","one","two","next","today","back","well","good","over","both","such","same"
]);

const SAMPLE_LECTURE = {
  source: "demo",
  video_id: null,
  title: "CS-301: Operating Systems — Processes & Deadlocks (Sample)",
  duration: 1840,
  word_count: 186,
  segments: [
    { start: 12, duration: 9, text: "Welcome back. Today we are breaking down processes, threads, and why deadlocks happen in operating systems." },
    { start: 95, duration: 10, text: "A process is a program in execution with its own isolated memory space, registers, and file descriptors." },
    { start: 210, duration: 11, text: "Threads share the same heap and address space inside a process, which makes context switching much faster." },
    { start: 340, duration: 12, text: "Because threads share memory, we need mutex locks and semaphores to prevent race conditions on shared state." },
    { start: 520, duration: 10, text: "If Thread A holds Lock 1 and waits for Lock 2 while Thread B holds Lock 2, you have a classic deadlock." },
    { start: 680, duration: 11, text: "Deadlocks require four Coffman conditions: mutual exclusion, hold and wait, no preemption, and circular wait." },
    { start: 890, duration: 10, text: "To break circular wait in production code, enforce a strict global lock ordering across every thread." },
    { start: 1120, duration: 12, text: "CPU schedulers like round robin use a fixed time quantum so no single thread starves the rest of the system." },
    { start: 1380, duration: 11, text: "When a deadlock is suspected, the OS can either abort one process or roll back state using checkpoints." },
    { start: 1610, duration: 12, text: "Key interview takeaway: compare processes versus threads by memory isolation, creation cost, and IPC overhead." },
    { start: 1790, duration: 10, text: "Next lecture we will cover virtual memory, page tables, and how TLB caches speed up address translation." },
  ],
};

let currentData = null;
let selectedIndices = new Set();
let visibleMatches = [];
let focusedPos = -1;

const el = (id) => document.getElementById(id);

const landingView = el("landingView");
const workbench = el("workbench");
const headerBreadcrumb = el("headerBreadcrumb");
const crumbTitle = el("crumbTitle");
const kbdHint = el("kbdHint");
const resetBtn = el("resetBtn");
const demoBtn = el("demoBtn");
const youtubeUrl = el("youtubeUrl");
const fetchBtn = el("fetchBtn");
const dropZone = el("dropZone");
const fileInput = el("fileInput");
const statusBanner = el("statusBanner");
const searchInput = el("searchInput");
const clearSearchBtn = el("clearSearchBtn");
const matchCounter = el("matchCounter");
const heatmapBars = el("heatmapBars");
const timelineEnd = el("timelineEnd");
const playerWrap = el("playerWrap");
const fileSourceCard = el("fileSourceCard");
const fileSourceName = el("fileSourceName");
const sourceBadge = el("sourceBadge");
const resultsHeading = el("resultsHeading");
const resultsList = el("resultsList");
const emptyState = el("emptyState");
const selectAllVisibleBtn = el("selectAllVisibleBtn");
const selectedCountBadge = el("selectedCountBadge");
const clearNotesBtn = el("clearNotesBtn");
const notesEmpty = el("notesEmpty");
const notesList = el("notesList");
const copyNotesBtn = el("copyNotesBtn");
const downloadNotesBtn = el("downloadNotesBtn");
const toast = el("toast");

function formatTime(sec) {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function escapeHtml(str) {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function highlightText(text, query) {
  const safe = escapeHtml(text);
  if (!query) return safe;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return safe.replace(new RegExp(`(${escaped})`, "gi"), "<mark>$1</mark>");
}

function showStatus(msg, isError = false) {
  statusBanner.textContent = msg;
  statusBanner.classList.toggle("error", isError);
  statusBanner.classList.remove("hidden");
}

function hideStatus() {
  statusBanner.classList.add("hidden");
}

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.add("hidden"), 2200);
}

function mountSource(data, startSec = 0) {
  if (data.video_id) {
    sourceBadge.textContent = "YouTube";
    playerWrap.classList.remove("hidden");
    fileSourceCard.classList.add("hidden");
    const autoplay = startSec > 0 ? "&autoplay=1" : "";
    playerWrap.innerHTML = `<iframe
      src="https://www.youtube.com/embed/${data.video_id}?start=${Math.floor(startSec)}${autoplay}&rel=0"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
      allowfullscreen
    ></iframe>`;
  } else {
    sourceBadge.textContent = data.source === "demo" ? "Demo" : "Local File";
    playerWrap.classList.add("hidden");
    playerWrap.innerHTML = "";
    fileSourceCard.classList.remove("hidden");
    fileSourceName.textContent = data.title;
  }
}

function renderQuickChips(data) {
  const container = el("quickChips");
  if (!container || !data?.segments?.length) return;

  const freq = new Map();
  data.segments.forEach((seg) => {
    const words = seg.text.toLowerCase().match(/[\p{L}\p{M}]{3,}/gu) || [];
    words.forEach((w) => {
      if (!STOP_WORDS.has(w)) freq.set(w, (freq.get(w) || 0) + 1);
    });
  });

  const top = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7)
    .map(([word]) => word);

  if (top.length === 0) {
    container.classList.add("hidden");
    return;
  }

  container.classList.remove("hidden");
  container.innerHTML = `<span class="chip-label">Top topics:</span>`;
  top.forEach((word) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "topic-chip";
    btn.textContent = word;
    btn.addEventListener("click", () => {
      searchInput.value = word;
      renderResults(word);
      container.querySelectorAll(".topic-chip").forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
    });
    container.appendChild(btn);
  });
}

function loadTranscript(data) {
  currentData = data;
  selectedIndices.clear();
  focusedPos = -1;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors for large transcripts
  }

  landingView.classList.add("hidden");
  workbench.classList.remove("hidden");
  headerBreadcrumb.classList.remove("hidden");
  kbdHint.classList.remove("hidden");
  resetBtn.classList.remove("hidden");

  crumbTitle.textContent = data.title;
  el("metaDuration").textContent = formatTime(data.duration);
  el("metaSegments").textContent = String(data.segments.length);
  el("metaWords").textContent = data.word_count.toLocaleString();
  timelineEnd.textContent = formatTime(data.duration);

  mountSource(data, 0);
  renderQuickChips(data);
  renderNotes();
  renderResults("");
  searchInput.focus();
}

function renderHeatmap(matches) {
  heatmapBars.innerHTML = "";
  const duration = currentData?.duration || 0;
  const counts = new Array(BINS).fill(0);
  const firstIdxInBin = new Array(BINS).fill(-1);

  if (duration > 0) {
    matches.forEach(({ seg, idx }) => {
      const bin = Math.min(BINS - 1, Math.max(0, Math.floor((seg.start / duration) * BINS)));
      counts[bin] += 1;
      if (firstIdxInBin[bin] === -1) firstIdxInBin[bin] = idx;
    });
  }

  const maxCount = Math.max(1, ...counts);
  const hasQuery = searchInput.value.trim().length > 0;

  for (let i = 0; i < BINS; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hm-bin";
    const c = counts[i];
    if (c > 0 && hasQuery) {
      btn.classList.add("active");
      const pct = Math.max(28, Math.round((c / maxCount) * 100));
      btn.style.height = `${pct}%`;
      const binTime = formatTime((i / BINS) * duration);
      btn.title = `${binTime} · ${c} match${c === 1 ? "" : "es"}`;
      btn.addEventListener("click", () => jumpToSegment(firstIdxInBin[i]));
    } else {
      btn.style.height = "18%";
      btn.disabled = true;
    }
    heatmapBars.appendChild(btn);
  }
}

function jumpToSegment(idx) {
  const pos = visibleMatches.findIndex((m) => m.idx === idx);
  if (pos !== -1) setFocusedPos(pos, true);
  const seg = currentData?.segments[idx];
  if (!seg) return;
  if (currentData.video_id) {
    mountSource(currentData, seg.start);
  } else {
    const t = formatTime(seg.start);
    navigator.clipboard?.writeText(t);
    showToast(`Copied timestamp ${t}`);
  }
}

function setFocusedPos(pos, scroll = false) {
  const cards = resultsList.querySelectorAll(".result-card");
  cards.forEach((c) => c.classList.remove("focused"));
  focusedPos = pos;
  if (pos >= 0 && pos < cards.length) {
    cards[pos].classList.add("focused");
    if (scroll) cards[pos].scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function renderResults(rawQuery) {
  if (!currentData) return;
  const query = rawQuery.trim();
  const qLower = query.toLowerCase();
  clearSearchBtn.classList.toggle("hidden", !query);

  const matches = [];
  currentData.segments.forEach((seg, idx) => {
    if (!query || seg.text.toLowerCase().includes(qLower)) {
      matches.push({ seg, idx });
    }
  });

  visibleMatches = query ? matches : matches.slice(0, 80);
  focusedPos = -1;

  matchCounter.textContent = query
    ? `${matches.length} match${matches.length === 1 ? "" : "es"}`
    : `${matches.length} total`;
  resultsHeading.textContent = query
    ? `Matches for "${query}"`
    : `Transcript Preview (${visibleMatches.length} of ${matches.length})`;

  renderHeatmap(matches);

  resultsList.innerHTML = "";
  emptyState.classList.toggle("hidden", visibleMatches.length > 0);
  selectAllVisibleBtn.classList.toggle("hidden", visibleMatches.length === 0);

  visibleMatches.forEach(({ seg, idx }, pos) => {
    const prev = currentData.segments[idx - 1]?.text || "";
    const next = currentData.segments[idx + 1]?.text || "";
    const timeStr = formatTime(seg.start);
    const ytHref = currentData.video_id
      ? `https://youtu.be/${currentData.video_id}?t=${Math.floor(seg.start)}`
      : null;

    const card = document.createElement("article");
    card.className = "result-card";
    card.dataset.idx = idx;

    card.innerHTML = `
      <input
        type="checkbox"
        class="result-check"
        ${selectedIndices.has(idx) ? "checked" : ""}
        aria-label="Pin note at ${timeStr}"
      />
      <div>
        <div class="result-head">
          <button class="ts-pill" type="button">${timeStr}</button>
          ${ytHref ? `<a class="ext-link" href="${ytHref}" target="_blank" rel="noopener">Open on YouTube ↗</a>` : ""}
        </div>
        <p class="result-text">${highlightText(seg.text, query)}</p>
        ${query && (prev || next) ? `<p class="result-context">${escapeHtml(prev)} ${escapeHtml(next)}</p>` : ""}
      </div>
    `;

    card.querySelector(".result-check").addEventListener("change", (e) => {
      if (e.target.checked) selectedIndices.add(idx);
      else selectedIndices.delete(idx);
      renderNotes();
    });

    card.querySelector(".ts-pill").addEventListener("click", () => {
      setFocusedPos(pos, false);
      jumpToSegment(idx);
    });

    resultsList.appendChild(card);
  });
}

function renderNotes() {
  const sorted = Array.from(selectedIndices).sort((a, b) => a - b);
  selectedCountBadge.textContent = String(sorted.length);
  const hasNotes = sorted.length > 0;

  notesEmpty.classList.toggle("hidden", hasNotes);
  clearNotesBtn.classList.toggle("hidden", !hasNotes);
  copyNotesBtn.disabled = !hasNotes;
  downloadNotesBtn.disabled = !hasNotes;

  notesList.innerHTML = "";
  sorted.forEach((idx) => {
    const seg = currentData.segments[idx];
    const t = formatTime(seg.start);
    const item = document.createElement("div");
    item.className = "note-item";
    item.innerHTML = `
      <div class="note-item-head">
        <button type="button" class="ts-pill">${t}</button>
        <button type="button" class="icon-btn" aria-label="Remove note">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <p>${escapeHtml(seg.text)}</p>
    `;
    item.querySelector(".ts-pill").addEventListener("click", () => jumpToSegment(idx));
    item.querySelector(".icon-btn").addEventListener("click", () => {
      selectedIndices.delete(idx);
      const cb = resultsList.querySelector(`.result-card[data-idx="${idx}"] .result-check`);
      if (cb) cb.checked = false;
      renderNotes();
    });
    notesList.appendChild(item);
  });
}

function buildMarkdown() {
  const sorted = Array.from(selectedIndices).sort((a, b) => a - b);
  const lines = [`# Notes — ${currentData.title}`, ""];
  sorted.forEach((idx) => {
    const seg = currentData.segments[idx];
    const t = formatTime(seg.start);
    if (currentData.video_id) {
      lines.push(`- **[${t}](https://youtu.be/${currentData.video_id}?t=${Math.floor(seg.start)})** — ${seg.text}`);
    } else {
      lines.push(`- **${t}** — ${seg.text}`);
    }
  });
  return lines.join("\n");
}

async function handleYouTubeFetch() {
  const url = youtubeUrl.value.trim();
  if (!url) {
    showStatus("Paste a YouTube URL or 11-character video ID first.", true);
    return;
  }
  hideStatus();
  fetchBtn.disabled = true;
  fetchBtn.textContent = "Loading…";

  try {
    const res = await fetch("/api/fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Failed to fetch captions.");
    loadTranscript(data);
  } catch (err) {
    showStatus(err.message, true);
  } finally {
    fetchBtn.disabled = false;
    fetchBtn.textContent = "Load";
  }
}

async function handleFileUpload(file) {
  if (!file) return;
  if (file.size > MAX_FILE_BYTES) {
    showStatus("File exceeds the 3 MB limit. Please upload a smaller .srt or .vtt file.", true);
    return;
  }
  showStatus(`Parsing ${file.name}…`);
  const form = new FormData();
  form.append("file", file);

  try {
    const res = await fetch("/api/parse", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Failed to parse subtitle file.");
    loadTranscript(data);
  } catch (err) {
    showStatus(err.message, true);
  }
}

// Events
demoBtn.addEventListener("click", () => loadTranscript(SAMPLE_LECTURE));
fetchBtn.addEventListener("click", handleYouTubeFetch);
youtubeUrl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleYouTubeFetch();
});

fileInput.addEventListener("change", (e) => handleFileUpload(e.target.files[0]));

["dragenter", "dragover"].forEach((evt) => {
  dropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
});

["dragleave", "drop"].forEach((evt) => {
  dropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
  });
});

dropZone.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (file) handleFileUpload(file);
});

searchInput.addEventListener("input", (e) => renderResults(e.target.value));
clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  renderResults("");
  searchInput.focus();
});

selectAllVisibleBtn.addEventListener("click", () => {
  visibleMatches.forEach(({ idx }) => selectedIndices.add(idx));
  resultsList.querySelectorAll(".result-check").forEach((cb) => {
    cb.checked = true;
  });
  renderNotes();
  showToast(`Added ${visibleMatches.length} lines to notes`);
});

clearNotesBtn.addEventListener("click", () => {
  selectedIndices.clear();
  resultsList.querySelectorAll(".result-check").forEach((cb) => {
    cb.checked = false;
  });
  renderNotes();
});

copyNotesBtn.addEventListener("click", async () => {
  if (!currentData || selectedIndices.size === 0) return;
  await navigator.clipboard.writeText(buildMarkdown());
  showToast(`Copied ${selectedIndices.size} notes as Markdown`);
});

downloadNotesBtn.addEventListener("click", () => {
  if (!currentData || selectedIndices.size === 0) return;
  const blob = new Blob([buildMarkdown()], { type: "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  const safeName = currentData.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  a.href = URL.createObjectURL(blob);
  a.download = `${safeName || "subscout"}-notes.md`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast("Downloaded Markdown notes");
});

resetBtn.addEventListener("click", () => {
  sessionStorage.removeItem(SESSION_KEY);
  currentData = null;
  selectedIndices.clear();
  visibleMatches = [];
  focusedPos = -1;
  searchInput.value = "";
  youtubeUrl.value = "";
  playerWrap.innerHTML = "";
  hideStatus();
  workbench.classList.add("hidden");
  headerBreadcrumb.classList.add("hidden");
  kbdHint.classList.add("hidden");
  resetBtn.classList.add("hidden");
  landingView.classList.remove("hidden");
});

// Keyboard shortcuts
document.addEventListener("keydown", (e) => {
  if (workbench.classList.contains("hidden")) return;
  const inInput = document.activeElement === searchInput;

  if (e.key === "/" && !inInput) {
    e.preventDefault();
    searchInput.focus();
  } else if (e.key === "Escape") {
    if (searchInput.value) {
      searchInput.value = "";
      renderResults("");
    }
    searchInput.blur();
  } else if (e.key === "ArrowDown" && visibleMatches.length > 0) {
    e.preventDefault();
    const next = Math.min(visibleMatches.length - 1, focusedPos + 1);
    setFocusedPos(next, true);
  } else if (e.key === "ArrowUp" && visibleMatches.length > 0) {
    e.preventDefault();
    const prev = Math.max(0, focusedPos - 1);
    setFocusedPos(prev, true);
  } else if (e.key === "Enter" && focusedPos >= 0 && visibleMatches[focusedPos]) {
    e.preventDefault();
    jumpToSegment(visibleMatches[focusedPos].idx);
  }
});

// Theme toggle (persisted)
const THEME_KEY = "subscout_theme";
const themeBtn = el("themeBtn");
const themeIconSun = el("themeIconSun");
const themeIconMoon = el("themeIconMoon");

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  themeIconSun.classList.toggle("hidden", !isDark);
  themeIconMoon.classList.toggle("hidden", isDark);
  try {
    localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
  } catch {
    // Ignore storage errors
  }
}

const savedTheme = localStorage.getItem(THEME_KEY) || "light";
applyTheme(savedTheme);

themeBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

// Help modal
const helpBtn = el("helpBtn");
const helpModal = el("helpModal");
const closeHelpBtn = el("closeHelpBtn");

function closeHelp() {
  helpModal.classList.add("hidden");
}

helpBtn.addEventListener("click", () => helpModal.classList.remove("hidden"));
closeHelpBtn.addEventListener("click", closeHelp);
helpModal.addEventListener("click", (e) => {
  if (e.target === helpModal) closeHelp();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !helpModal.classList.contains("hidden")) {
    closeHelp();
  }
});

// One-click Paste URL button
const pasteUrlBtn = el("pasteUrlBtn");
pasteUrlBtn?.addEventListener("click", async () => {
  try {
    const text = (await navigator.clipboard.readText()).trim();
    if (!text) return showToast("Clipboard is empty");
    youtubeUrl.value = text;
    youtubeUrl.focus();
    showToast("Pasted from clipboard");
  } catch {
    showToast("Clipboard permission denied — press Ctrl+V");
  }
});

// Font size accessibility controls (persisted)
let transcriptSize = Number(localStorage.getItem("subscout_font_px")) || 14;
function applyFontSize(px) {
  transcriptSize = Math.min(20, Math.max(12, px));
  document.documentElement.style.setProperty("--transcript-size", `${transcriptSize}px`);
  try {
    localStorage.setItem("subscout_font_px", String(transcriptSize));
  } catch {
    // Ignore storage errors
  }
}
applyFontSize(transcriptSize);
el("fontDownBtn")?.addEventListener("click", () => applyFontSize(transcriptSize - 1));
el("fontUpBtn")?.addEventListener("click", () => applyFontSize(transcriptSize + 1));

// Restore session on reload
const cached = sessionStorage.getItem(SESSION_KEY);
if (cached) {
  try {
    loadTranscript(JSON.parse(cached));
  } catch {
    sessionStorage.removeItem(SESSION_KEY);
  }
}