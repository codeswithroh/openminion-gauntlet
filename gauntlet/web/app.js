/* Gauntlet dashboard. No build step: plain JS, hash routing, SVG charts. */
"use strict";

const COLORS = { pass: "#16a34a", fail: "#e5484d", error: "#e8a317", skip: "#c9ccd5" };
const SOFT = { pass: "#e7f7ed", fail: "#fdecec", error: "#fdf5e3", skip: "#f1f2f5" };
const ISSUE_URL = "https://github.com/openminion/openminion/issues/";
const state = { summary: null, focus: null, page: "overview", liveRun: null };
const $ = (sel, root = document) => root.querySelector(sel);

// ------------------------------------------------------------ helpers
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function fmtMs(ms) {
  if (ms == null) return "–";
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}
function ago(ts) {
  if (!ts) return "";
  const s = Math.max(1, Math.round(Date.now() / 1000 - ts));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
function chip(status, label) {
  return `<span class="chip ${esc(status)}">${esc(label ?? status.replace("_", " "))}</span>`;
}
function issueLinks(nums) {
  return (nums || []).map((n) => `<a class="issue-link" href="${ISSUE_URL}${n}" target="_blank" rel="noopener">#${n}</a>`).join(" ");
}
async function api(path, opts = {}) {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = (await res.json()).detail || msg; } catch (_) {}
    throw new Error(msg);
  }
  const type = res.headers.get("content-type") || "";
  return type.includes("json") ? res.json() : res.text();
}
const STATIC = !!window.GAUNTLET_STATIC;
const REPO = "https://github.com/codeswithroh/openminion-gauntlet";
function localOnly(title, why, cmds) {
  openDrawer(title, `<span class="chip skip">runs on your machine</span>`, `
    <p class="muted">${esc(why)}</p>
    <ol class="cmd-steps">${cmds.map(([label, cmd]) => `<li><span>${esc(label)}</span><button class="cmd" data-copy="${esc(cmd)}"><code>${esc(cmd)}</code><b>Copy</b></button></li>`).join("")}</ol>
    <p class="muted small">This page is a read-only snapshot built with <code>gauntlet publish</code>. Every number here came from a stored run.</p>`);
  document.querySelectorAll("#drawer [data-copy]").forEach((b) => b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); b.querySelector("b").textContent = "Copied"; } catch (_) { toast("Copy failed"); }
  }));
}
const SETUP = [
  ["Get the code", `git clone ${REPO} && cd openminion-gauntlet`],
  ["Install", "python3.11 -m venv .venv && . .venv/bin/activate && pip install -e ."],
  ["Add a key (Groq is free)", "cp .env.example .env  # then set GROQ_API_KEY or CORTENSOR_API_KEY"],
];
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("show"), 2600);
}
function counted(c) { return (c.pass || 0) + (c.fail || 0) + (c.error || 0); }
function rate(c) { const n = counted(c); return n ? Math.round((100 * (c.pass || 0)) / n) : null; }

// ------------------------------------------------------------- charts
function donut(counts, size = 150) {
  const keys = ["pass", "fail", "error", "skip"];
  const total = keys.reduce((a, k) => a + (counts[k] || 0), 0);
  const r = size / 2 - 12, c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = keys.map((k) => {
    const v = counts[k] || 0;
    if (!v) return "";
    const len = (v / total) * c;
    const seg = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${COLORS[k]}" stroke-width="14" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
    offset += len;
    return seg;
  }).join("");
  const pct = rate(counts);
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Status breakdown">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#f1f2f5" stroke-width="14"/>${arcs}
    <text x="50%" y="48%" text-anchor="middle" font-size="26" font-weight="750" fill="#14151a">${pct == null ? "–" : pct + "%"}</text>
    <text x="50%" y="63%" text-anchor="middle" font-size="11" fill="#8a8f9c">pass rate</text></svg>`;
}
function ring(pct, size = 56, color = "#fff", track = "rgba(255,255,255,.25)") {
  const r = size / 2 - 5, c = 2 * Math.PI * r, len = ((pct || 0) / 100) * c;
  return `<svg class="ring" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="6"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${len} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`;
}
function stackBar(c) {
  const total = (c.pass || 0) + (c.fail || 0) + (c.error || 0) + (c.skip || 0) || 1;
  return `<div class="bar" title="${c.pass || 0} pass · ${c.fail || 0} fail · ${c.error || 0} error · ${c.skip || 0} skip">${["pass", "fail", "error", "skip"].map((k) => `<span style="width:${(100 * (c[k] || 0)) / total}%;background:${COLORS[k]}"></span>`).join("")}</div>`;
}
function heatColor(c) {
  const n = counted(c);
  if (!n) return { bg: SOFT.skip, fg: "#8a8f9c", label: "skip" };
  const p = (c.pass || 0) / n;
  if (p === 1) return { bg: "#d5f1de", fg: "#11803a", label: `${c.pass}/${n}` };
  if (p >= 0.5) return { bg: "#fbeccb", fg: "#9a6500", label: `${c.pass}/${n}` };
  return { bg: "#fbd9da", fg: "#c22d33", label: `${c.pass}/${n}` };
}

// ---------------------------------------------------------- markdown
function md(src) {
  const lines = String(src || "").split("\n");
  const out = [];
  let i = 0;
  const inline = (t) => esc(t)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|\s)_([^_]+)_(?=\s|$|[.,])/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/(^|[\s(])#(\d{3,5})\b/g, `$1<a class="issue-link" href="${ISSUE_URL}$2" target="_blank" rel="noopener">#$2</a>`);
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const buf = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) buf.push(lines[i++]);
      i++;
      out.push(`<pre class="block"><code>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }
    const h = line.match(/^(#{1,3})\s+(.*)/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); i++; continue; }
    if (line.startsWith("|")) {
      const rows = [];
      while (i < lines.length && lines[i].startsWith("|")) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const body = rows.filter((r, k) => !(k === 1 && /^\|[\s:|-]+\|$/.test(r)));
      out.push("<table>" + body.map((r, k) => `<tr>${cells(r).map((c) => k === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`).join("")}</tr>`).join("") + "</table>");
      continue;
    }
    if (/^(\s*[-*]|\s*\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items = [];
      while (i < lines.length && /^(\s*[-*]|\s*\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^(\s*[-*]|\s*\d+\.)\s+/, ""));
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((t) => `<li>${inline(t)}</li>`).join("")}</${tag}>`);
      continue;
    }
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
    i++;
  }
  return out.join("\n");
}

// ------------------------------------------------------------ drawer
function openDrawer(title, meta, html) {
  $("#drawer-title").textContent = title;
  $("#drawer-meta").innerHTML = meta || "";
  $("#drawer-body").innerHTML = html;
  $("#drawer").classList.add("open");
  $("#drawer").setAttribute("aria-hidden", "false");
  $("#scrim").classList.add("open");
}
function closeDrawer() {
  $("#drawer").classList.remove("open");
  $("#drawer").setAttribute("aria-hidden", "true");
  $("#scrim").classList.remove("open");
  state.drawerRun = null;
}

// ------------------------------------------------------------ data
async function refresh() {
  state.summary = await api("/api/summary");
  const s = state.summary;
  const withRuns = s.targets.filter((t) => t.latest);
  if (!state.focus || !s.targets.find((t) => t.id === state.focus && t.latest)) {
    // Prefer Cortensor; otherwise the model run with the fewest quota errors, so the
    // first screen shows SDK results rather than free-tier limits.
    const done = (t) => (t.latest.counts.pass || 0) + (t.latest.counts.fail || 0);
    const models = withRuns.filter((t) => t.network !== "offline").sort((a, b) => done(b) - done(a));
    state.focus = (withRuns.find((t) => t.network === "cortensor") || models[0] || withRuns[0] || {}).id || null;
  }
  const select = $("#run-target");
  const current = select.value;
  if (STATIC) {
    const chipEl = $("#snapshot-chip");
    chipEl.hidden = false;
    chipEl.textContent = `Snapshot · ${new Date(s.generated_at * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
    chipEl.title = "Read-only build of stored runs. Run and triage locally.";
  }
  const usable = (t) => STATIC || t.ready;
  select.innerHTML = s.targets.map((t) => `<option value="${t.id}" ${usable(t) ? "" : "disabled"}>${esc(t.label)}${usable(t) ? "" : " (add key)"}</option>`).join("");
  const preferred = current && s.targets.find((t) => t.id === current && usable(t)) ? current : (state.focus || (s.targets.find((t) => t.ready && t.network === "cortensor") || s.targets.find((t) => t.ready && t.network !== "offline") || s.targets.find((t) => t.ready) || {}).id);
  if (preferred) select.value = preferred;
  const newBugs = s.findings.filter((f) => f.classification === "new_bug").length;
  const badge = $("#nav-findings");
  badge.hidden = !newBugs;
  badge.textContent = newBugs;
  const ver = withRuns[0]?.latest?.openminion_version;
  $("#side-foot").textContent = ver ? `OpenMinion ${ver} · ${s.probe_count} probes` : `${s.probe_count} probes`;
}

// ------------------------------------------------------------ pages
const PAGES = { overview: viewOverview, runs: viewRuns, probes: viewProbes, compare: viewCompare, findings: viewFindings, report: viewReport };
const TITLES = { overview: "Overview", runs: "Runs", probes: "Probes", compare: "Compare providers", findings: "Findings", report: "Building Blocks Tested" };

async function route() {
  const page = (location.hash.replace(/^#\//, "").split(/[/?]/)[0]) || "overview";
  state.page = PAGES[page] ? page : "overview";
  document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("active", a.dataset.page === state.page));
  $("#title").textContent = TITLES[state.page];
  $("#sidebar").classList.remove("open");
  try {
    await refresh();
    $("#view").innerHTML = await PAGES[state.page]();
    bindView();
  } catch (err) {
    $("#view").innerHTML = `<div class="card empty"><div class="icon">!</div><h3>Could not load data</h3><p class="muted">${esc(err.message)}</p><button class="btn" onclick="route()">Retry</button></div>`;
  }
}

function keyNotice() {
  const real = state.summary.targets.filter((t) => t.network !== "offline");
  if (real.some((t) => t.ready)) return "";
  return `<div class="notice"><strong>No model keys found.</strong> Add <code>CORTENSOR_API_KEY</code>, <code>GROQ_API_KEY</code> or <code>GEMINI_API_KEY</code> to <code>.env</code> and restart. The offline echo suite still runs.</div>`;
}

function emptyRuns() {
  return `<div class="card empty"><div class="icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M6 4l14 8-14 8z"/></svg></div>
    <h3>No runs yet</h3><p class="muted">Pick a target in the top bar and press Run suite. The echo target needs no key and finishes in about 10 seconds.</p></div>`;
}

async function viewOverview() {
  const s = state.summary;
  const ran = s.targets.filter((t) => t.latest);
  if (!ran.length) return keyNotice() + emptyRuns();
  const focus = s.targets.find((t) => t.id === state.focus) || ran[0];
  const L = focus.latest;
  const newBugs = s.findings.filter((f) => f.classification === "new_bug").length;
  const dups = s.findings.filter((f) => f.classification === "known_issue").length;
  const failing = L.results.filter((r) => r.status === "fail" || r.status === "error");
  const maxP90 = Math.max(1, ...ran.map((t) => t.latest.p90_ms || 0));

  const heat = `<table class="heat"><tr><th></th>${ran.map((t) => `<th class="col">${esc(t.label)}<div class="muted small mono">${esc(t.model)}</div></th>`).join("")}</tr>
    ${s.blocks.map((b) => `<tr><td class="name">${b}</td>${ran.map((t) => {
      const c = t.latest.blocks[b];
      const h = heatColor(c);
      return `<td class="cell" style="background:${h.bg};color:${h.fg}" title="${b} on ${esc(t.label)}: ${c.pass} pass, ${c.fail} fail, ${c.error} error, ${c.skip} skip">${h.label}</td>`;
    }).join("")}</tr>`).join("")}</table>`;

  const latency = ran.filter((t) => t.latest.p50_ms != null).map((t) => `
    <div style="margin:10px 0 14px">
      <div style="display:flex;justify-content:space-between;font-size:12.5px"><span><strong>${esc(t.label)}</strong> ${chip(t.network, t.network)}</span><span class="muted">p50 ${fmtMs(t.latest.p50_ms)} · p90 ${fmtMs(t.latest.p90_ms)}</span></div>
      <div class="lat" style="margin-top:6px"><div class="track"><div class="fill" style="width:${(100 * t.latest.p50_ms) / maxP90}%"></div></div></div>
      <div class="lat" style="margin-top:4px"><div class="track"><div class="fill" style="width:${(100 * t.latest.p90_ms) / maxP90}%;opacity:.35"></div></div></div>
    </div>`).join("") || `<p class="muted">Latency appears after a run on a real model.</p>`;

  const timeline = s.runs.slice(0, 8).map((r) => {
    const c = r.counts || {};
    const color = r.status === "running" ? "#4f46e5" : c.fail || c.error ? COLORS.fail : COLORS.pass;
    return `<li data-run="${r.id}"><span class="dot ${r.status === "running" ? "pulse" : ""}" style="background:${color}"></span><div><div class="t1">${esc(r.target)} <span class="muted small mono">${esc(r.model)}</span></div>
      <div class="t2">${r.status === "running" ? "running…" : `${c.pass || 0} pass · ${(c.fail || 0) + (c.error || 0)} not passing`} · ${ago(r.started_at)}</div></div></li>`;
  }).join("");

  const targets = s.targets.map((t) => `<div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--line)">
      <div style="flex:1;min-width:0"><div style="font-weight:600">${esc(t.label)}</div><div class="muted small mono truncate">${esc(t.model)}</div></div>
      ${t.ready ? chip("pass", "ready") : `<span class="chip skip" title="Add ${esc(t.key_env)} to .env">needs key</span>`}</div>`).join("");

  return keyNotice() + `
  <div class="grid g4" style="margin-bottom:16px">
    <div class="card stat bold indigo">${ring(L.pass_rate)}<div class="label">Pass rate · ${esc(focus.label)}</div><div class="value">${L.pass_rate ?? "–"}%</div><div class="foot">${L.counts.pass} of ${counted(L.counts)} probes that ran</div></div>
    <div class="card stat bold ink"><div class="label">Findings triaged</div><div class="value">${s.findings.length}</div><div class="foot">${newBugs} new bugs · ${dups} known issues</div></div>
    <div class="card stat"><div class="label">Probes</div><div class="value">${s.probe_count}</div><div class="foot">across ${s.blocks.length} building blocks</div></div>
    <div class="card stat"><div class="label">Median probe time</div><div class="value">${fmtMs(L.p50_ms)}</div><div class="foot">p90 ${fmtMs(L.p90_ms)} · ${L.tokens.toLocaleString()} tokens</div></div>
  </div>
  <div class="grid with-rail">
    <div class="grid">
      <div class="card"><div class="card-head"><h3>Building blocks by target</h3><span class="spacer"></span><div class="legend"><span><i style="background:#d5f1de"></i>all pass</span><span><i style="background:#fbeccb"></i>some fail</span><span><i style="background:#fbd9da"></i>mostly fail</span></div></div>
        <p class="sub">Passing probes over probes that ran, latest run per target.</p>${heat}</div>
      <div class="grid g2">
        <div class="card"><div class="card-head"><h3>Status</h3><span class="spacer"></span>
          <select id="focus-select">${ran.map((t) => `<option value="${t.id}" ${t.id === focus.id ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select></div>
          <div style="display:flex;align-items:center;gap:18px;margin-top:10px">${donut(L.counts)}
            <div class="legend" style="flex-direction:column;gap:8px">${["pass", "fail", "error", "skip"].map((k) => `<span><i style="background:${COLORS[k]}"></i>${L.counts[k] || 0} ${k}</span>`).join("")}</div></div></div>
        <div class="card"><h3>Probe time by target</h3><p class="sub">Solid bar p50, faded bar p90, probes that called a model.</p>${latency}</div>
      </div>
      <div class="card"><div class="card-head"><h3>Not passing on ${esc(focus.label)}</h3><span class="spacer"></span><a href="#/runs" class="small">All runs</a></div>
        ${failing.length ? `<table class="table"><tr><th>Probe</th><th>Status</th><th class="hide-sm">What happened</th><th class="hide-sm"></th></tr>
          ${failing.map((r) => `<tr class="click" data-result="${L.run_id}|${r.probe_id}"><td><div style="font-weight:600">${esc(r.title)}</div><div class="muted small mono">${esc(r.probe_id)} ${issueLinks(r.related_issues)}</div></td><td>${chip(r.status)}</td><td class="hide-sm truncate muted">${esc(r.detail)}</td><td class="right hide-sm"><span class="btn sm">Open</span></td></tr>`).join("")}</table>`
          : `<p class="muted">Every probe that ran passed.</p>`}</div>
    </div>
    <div class="grid">
      <div class="card"><h3>Recent runs</h3><p class="sub">Click a run to see every probe.</p><ul class="timeline">${timeline}</ul></div>
      <div class="card"><h3>Targets</h3><p class="sub">Keys are read from .env, never stored.</p>${targets}</div>
    </div>
  </div>`;
}

async function viewRuns() {
  const runs = await api("/api/runs");
  if (!runs.length) return keyNotice() + emptyRuns();
  return `<div class="card"><table class="table">
    <tr><th>Started</th><th>Target</th><th class="hide-sm">Model</th><th>Result</th><th class="hide-sm">Duration</th><th>Status</th></tr>
    ${runs.map((r) => {
      const c = r.counts || {};
      const dur = r.finished_at ? fmtMs(Math.round((r.finished_at - r.started_at) * 1000)) : "–";
      return `<tr class="click" data-run="${r.id}"><td class="nowrap">${ago(r.started_at)}<div class="muted small mono">${esc(r.id)}</div></td>
        <td>${esc(r.target)} ${chip(r.network, r.network)}</td><td class="hide-sm mono small">${esc(r.model)}</td>
        <td style="min-width:160px">${stackBar(c)}<div class="muted small" style="margin-top:4px">${c.pass || 0} pass · ${c.fail || 0} fail · ${c.error || 0} error · ${c.skip || 0} skip</div></td>
        <td class="hide-sm">${dur}</td><td>${chip(r.status)}</td></tr>`;
    }).join("")}</table></div>`;
}

async function viewProbes() {
  const s = state.summary;
  const ran = s.targets.filter((t) => t.latest);
  const byTarget = Object.fromEntries(ran.map((t) => [t.id, Object.fromEntries(t.latest.results.map((r) => [r.probe_id, r]))]));
  return s.blocks.map((b) => {
    const probes = s.probes.filter((p) => p.block === b);
    return `<div class="card" style="margin-bottom:16px"><div class="card-head"><h3 style="text-transform:capitalize">${b}</h3><span class="muted small">${probes.length} probes</span></div>
      <table class="table" style="margin-top:8px"><tr><th>Probe</th><th class="hide-sm">Passes when</th>${ran.map((t) => `<th class="nowrap">${esc(t.label)}</th>`).join("")}</tr>
      ${probes.map((p) => `<tr><td><div style="font-weight:600">${esc(p.title)}</div><div class="muted small mono">${esc(p.id)} ${issueLinks(p.related_issues)}${p.needs_model ? "" : ' <span class="block-pill">no model needed</span>'}</div></td>
        <td class="hide-sm muted small" style="max-width:340px">${esc(p.expect)}</td>
        ${ran.map((t) => { const r = byTarget[t.id][p.id]; return `<td>${r ? `<span class="click" data-result="${t.latest.run_id}|${p.id}" style="cursor:pointer">${chip(r.status)}</span>` : '<span class="muted">–</span>'}</td>`; }).join("")}</tr>`).join("")}</table></div>`;
  }).join("");
}

async function viewCompare() {
  const s = state.summary;
  const ran = s.targets.filter((t) => t.latest);
  if (ran.length < 2) {
    return keyNotice() + `<div class="card empty"><div class="icon">⇄</div><h3>Run at least two targets to compare</h3>
      <p class="muted">The useful pair is Cortensor Portal and Groq: both serve gpt-oss-20b, so differences come from the network and the adapter, not the model.</p></div>`;
  }
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  const pick = (id, fallback) => ran.find((t) => t.id === id) || fallback;
  const a = pick(params.get("a"), ran.find((t) => t.network === "cortensor") || ran[0]);
  const b = pick(params.get("b"), ran.find((t) => t.id !== a.id && t.network !== "offline") || ran.find((t) => t.id !== a.id));
  const ra = Object.fromEntries(a.latest.results.map((r) => [r.probe_id, r]));
  const rb = Object.fromEntries(b.latest.results.map((r) => [r.probe_id, r]));
  const max = Math.max(1, ...s.probes.map((p) => Math.max(ra[p.id]?.latency_ms || 0, rb[p.id]?.latency_ms || 0)));
  const diffs = s.probes.filter((p) => ra[p.id] && rb[p.id] && ra[p.id].status !== rb[p.id].status).length;
  const sel = (name, cur) => `<select data-compare="${name}">${ran.map((t) => `<option value="${t.id}" ${t.id === cur.id ? "selected" : ""}>${esc(t.label)} · ${esc(t.model)}</option>`).join("")}</select>`;
  const card = (t, cls) => `<div class="card stat bold ${cls}">${ring(t.latest.pass_rate)}<div class="label">${esc(t.label)} · ${esc(t.model)}</div><div class="value">${t.latest.pass_rate ?? "–"}%</div><div class="foot">p50 ${fmtMs(t.latest.p50_ms)} · p90 ${fmtMs(t.latest.p90_ms)}</div></div>`;
  return `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;align-items:center">${sel("a", a)}<span class="muted">vs</span>${sel("b", b)}</div>
    <div class="grid g3" style="margin-bottom:16px">${card(a, "indigo")}${card(b, "ink")}
      <div class="card stat"><div class="label">Probes with different outcomes</div><div class="value">${diffs}</div><div class="foot">same probes, same expectations</div></div></div>
    <div class="card"><h3>Probe by probe</h3><p class="sub">Bars show wall time for each probe; indigo ${esc(a.label)}, dark ${esc(b.label)}.</p>
    <table class="table"><tr><th>Probe</th><th>${esc(a.label)}</th><th>${esc(b.label)}</th><th class="hide-sm" style="width:34%">Time</th></tr>
    ${s.probes.map((p) => {
      const x = ra[p.id], y = rb[p.id];
      const differ = x && y && x.status !== y.status;
      return `<tr style="${differ ? "background:#fffaf0" : ""}"><td><div style="font-weight:600">${esc(p.title)}</div><div class="muted small mono">${esc(p.id)}</div></td>
        <td>${x ? chip(x.status) : "–"}</td><td>${y ? chip(y.status) : "–"}</td>
        <td class="hide-sm"><div class="lat"><div class="track"><div class="fill" style="width:${(100 * (x?.latency_ms || 0)) / max}%"></div></div><span class="small muted nowrap" style="width:48px">${fmtMs(x?.latency_ms)}</span></div>
          <div class="lat" style="margin-top:4px"><div class="track"><div class="fill" style="width:${(100 * (y?.latency_ms || 0)) / max}%;background:#34364a"></div></div><span class="small muted nowrap" style="width:48px">${fmtMs(y?.latency_ms)}</span></div></td></tr>`;
    }).join("")}</table></div>`;
}

async function viewFindings() {
  const f = state.summary.findings;
  const count = (k) => f.filter((x) => x.classification === k).length;
  const stats = `<div class="grid g4" style="margin-bottom:16px">
    <div class="card stat bold ink"><div class="label">New bugs</div><div class="value">${count("new_bug")}</div><div class="foot">drafts need your approval</div></div>
    <div class="card stat"><div class="label">Known issues</div><div class="value">${count("known_issue")}</div><div class="foot">matched to ${state.summary.known_issue_count} indexed issues</div></div>
    <div class="card stat"><div class="label">Provider limits</div><div class="value">${count("provider_limit")}</div><div class="foot">model or network, not the SDK</div></div>
    <div class="card stat"><div class="label">Flaky or expected</div><div class="value">${count("flaky") + count("expected")}</div><div class="foot">no report needed</div></div></div>`;
  if (!f.length) {
    return stats + `<div class="card empty"><div class="icon">!</div><h3>No findings yet</h3><p class="muted">Open a failed probe from a run and press Triage. The triage agent classifies it, checks it against known issues and drafts a report.</p></div>`;
  }
  return stats + `<div class="card"><table class="table"><tr><th>Finding</th><th>Class</th><th class="hide-sm">Duplicate of</th><th class="hide-sm">Triaged on</th><th>Draft</th></tr>
    ${f.map((x) => `<tr class="click" data-finding="${x.id}"><td><div style="font-weight:600" class="truncate">${esc(x.title)}</div><div class="muted small mono">${esc(x.probe_id)}</div></td>
      <td>${chip(x.classification)}</td><td class="hide-sm">${x.duplicate_of ? issueLinks([x.duplicate_of]) : "–"}</td>
      <td class="hide-sm small">${esc(x.triage_target)}<div class="muted mono">${esc(x.triage_model)}</div></td>
      <td>${x.approval === "approved" ? chip("pass", "saved") : x.approval === "denied" ? chip("skip", "denied") : x.approval === "pending" ? chip("running", "pending") : '<span class="muted">–</span>'}</td></tr>`).join("")}</table></div>`;
}

async function viewReport() {
  const text = await api("/api/report.md");
  return `<div class="card"><div class="card-head"><h3>Generated from the latest run on each target</h3><span class="spacer"></span>
    <button class="btn sm" id="copy-report">Copy markdown</button><a class="btn sm" href="/api/report.md" download="BUILDING_BLOCKS_TESTED.md">Download</a></div>
    <div class="md" style="margin-top:10px">${md(text)}</div></div>`;
}

// ------------------------------------------------------------ drawers
async function showRun(runId, follow = true) {
  const run = await api(`/api/runs/${runId}`);
  state.drawerRun = runId;
  const c = { pass: 0, fail: 0, error: 0, skip: 0 };
  run.results.forEach((r) => (c[r.status] = (c[r.status] || 0) + 1));
  const done = run.results.length, total = run.total || done;
  const rows = run.results.map((r) => `<tr class="click" data-result="${run.id}|${r.probe_id}"><td><div style="font-weight:600">${esc(r.title)}</div><div class="muted small mono">${esc(r.probe_id)}</div></td>
    <td>${chip(r.status)}</td><td class="nowrap small">${fmtMs(r.latency_ms)}</td><td class="hide-sm muted small truncate" style="max-width:220px">${esc(r.detail)}</td></tr>`).join("");
  const live = run.status === "running";
  openDrawer(`${run.target} · ${run.model}`, chip(run.status, live ? `running ${done}/${total}` : run.status), `
    <div style="display:flex;gap:18px;align-items:center;margin-bottom:16px">${donut(c, 120)}
      <div style="flex:1"><div class="kv"><dt>Run</dt><dd class="mono">${esc(run.id)}</dd><dt>OpenMinion</dt><dd>${esc(run.openminion_version || "–")}</dd>
      <dt>Network</dt><dd>${chip(run.network, run.network)}</dd><dt>Progress</dt><dd>${stackBar(c)}<div class="muted small" style="margin-top:4px">${done} of ${total} probes</div></dd></div>
      ${live ? `<button class="btn sm danger" id="stop-run" data-run="${run.id}">Stop run</button>` : ""}${run.error ? `<div class="notice">${esc(run.error)}</div>` : ""}</div></div>
    <table class="table"><tr><th>Probe</th><th>Status</th><th>Time</th><th class="hide-sm">Detail</th></tr>${rows}
    ${live ? `<tr><td colspan="4" class="muted pulse">Running next probe…</td></tr>` : ""}</table>`);
  bindDrawer();
  if (live && follow) followRun(run.id);
}

function followRun(runId) {
  if (state.liveRun?.id === runId) return;
  if (state.liveRun?.source) state.liveRun.source.close();
  const source = new EventSource(`/api/runs/${runId}/events`);
  state.liveRun = { id: runId, source };
  let timer = null;
  source.onmessage = (msg) => {
    const ev = JSON.parse(msg.data);
    if (ev.event !== "probe_result" && ev.event !== "finished") return;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (state.drawerRun === runId && $("#drawer").classList.contains("open")) await showRun(runId, false);
      if (ev.event === "finished") {
        source.close();
        if (state.liveRun?.id === runId) state.liveRun = null;
        toast(`Run ${ev.status}`);
        route();
      }
    }, 120);
  };
  source.onerror = () => { source.close(); if (state.liveRun?.id === runId) state.liveRun = null; };
}

async function showResult(runId, probeId) {
  const run = await api(`/api/runs/${runId}`);
  const r = run.results.find((x) => x.probe_id === probeId);
  if (!r) return toast("Result not found");
  state.drawerRun = null;
  const tel = r.telemetry || {};
  const canTriage = r.status === "fail" || r.status === "error";
  openDrawer(r.title, chip(r.status), `
    <dl class="kv"><dt>Probe</dt><dd class="mono">${esc(r.probe_id)} ${issueLinks(r.related_issues)}</dd><dt>Target</dt><dd>${esc(run.target)} · <span class="mono">${esc(run.model)}</span></dd>
      <dt>Passes when</dt><dd>${esc(r.expect)}</dd><dt>Expected</dt><dd>${esc(r.expected || "–")}</dd><dt>Actual</dt><dd>${esc(r.actual || "–")}</dd><dt>Detail</dt><dd>${esc(r.detail)}</dd>
      <dt>Telemetry</dt><dd>${fmtMs(r.latency_ms)} · ${tel.turns || 0} turns · ${tel.llm_calls || 0} LLM calls · ${(tel.tokens || 0).toLocaleString()} tokens · ${tel.tool_calls || 0} tool calls</dd></dl>
    ${canTriage ? `<div style="display:flex;gap:10px;align-items:center;margin-bottom:14px"><button class="btn primary" id="triage-btn" data-result="${runId}|${probeId}">Triage with agent</button>
      <span class="muted small">Classifies it, checks ${state.summary.known_issue_count} known issues, drafts a report and asks you before saving.</span></div><div id="triage-live"></div>` : ""}
    <h3 style="font-size:13px">Evidence</h3><pre class="block">${esc(JSON.stringify({ evidence: r.evidence, telemetry: tel }, null, 2))}</pre>`);
  bindDrawer();
}

function startTriage(runId, probeId) {
  if (STATIC) return localOnly("Triage with the agent", "Triage runs four OpenMinion agents on your model and stops for your approval before it writes a report, so it runs locally.",
    [...SETUP, ["Triage this failure", `gauntlet triage --run ${runId} --probe ${probeId}`]]);
  const box = $("#triage-live");
  $("#triage-btn").disabled = true;
  box.innerHTML = `<ol class="steps" id="steps"></ol>`;
  const names = { investigate: "Investigator agent", classify: "Typed verdict", review: "Reviewer subagent", approve: "Human approval", done: "Done" };
  let n = 0;
  const add = (step, text) => {
    n += 1;
    $("#steps").insertAdjacentHTML("beforeend", `<li><span class="n">${n}</span><div><strong>${esc(names[step] || step)}</strong><div class="txt muted">${esc(text)}</div></div></li>`);
  };
  add("investigate", "Starting triage…");
  api("/api/triage", { method: "POST", body: JSON.stringify({ run_id: runId, probe_id: probeId }) }).then(({ job_id }) => {
    const source = new EventSource(`/api/triage/${job_id}/events`);
    source.onmessage = (msg) => {
      const ev = JSON.parse(msg.data);
      if (ev.event === "step") add(ev.step, ev.text);
      if (ev.event === "approval") {
        box.insertAdjacentHTML("beforeend", `<div class="approve-box" id="approve-box"><strong>The publisher agent wants to run save_bug_draft</strong>
          <div class="muted small" style="margin:4px 0 10px">Writes reports/drafts/…md titled “${esc(ev.title)}”. Nothing is posted to GitHub.</div>
          <button class="btn primary sm" data-approve="1" data-job="${job_id}">Allow once</button> <button class="btn sm" data-approve="0" data-job="${job_id}">Deny</button></div>`);
        box.querySelectorAll("[data-approve]").forEach((b) => b.addEventListener("click", async () => {
          await api(`/api/triage/${b.dataset.job}/approval`, { method: "POST", body: JSON.stringify({ allow: b.dataset.approve === "1" }) });
          $("#approve-box").remove();
        }));
      }
      if (ev.event === "finished") {
        source.close();
        if (ev.error) add("error", ev.error);
        else { toast("Finding stored"); box.insertAdjacentHTML("beforeend", `<p><a href="#/findings">Open findings →</a></p>`); refresh(); }
      }
    };
  }).catch((err) => add("error", err.message));
}

async function showFinding(id) {
  const f = state.summary.findings.find((x) => x.id === Number(id));
  if (!f) return;
  state.drawerRun = null;
  openDrawer(f.title || f.probe_id, chip(f.classification), `
    <dl class="kv"><dt>Probe</dt><dd class="mono">${esc(f.probe_id)}</dd><dt>Run</dt><dd class="mono">${esc(f.run_id)}</dd>
    <dt>Duplicate of</dt><dd>${f.duplicate_of ? issueLinks([f.duplicate_of]) : "–"}</dd><dt>Triaged on</dt><dd>${esc(f.triage_target)} · <span class="mono">${esc(f.triage_model)}</span></dd>
    <dt>Reviewer</dt><dd>${esc(f.review || "–")}</dd><dt>Draft</dt><dd>${f.draft_path ? `<span class="mono">${esc(f.draft_path)}</span>` : esc(f.approval)}</dd></dl>
    <div class="md">${md(f.report_md)}</div>`);
}

// ------------------------------------------------------------ events
function bindView() {
  document.querySelectorAll("[data-run]").forEach((el) => el.addEventListener("click", () => showRun(el.dataset.run)));
  bindDrawer($("#view"));
  document.querySelectorAll("[data-finding]").forEach((el) => el.addEventListener("click", () => showFinding(el.dataset.finding)));
  $("#focus-select")?.addEventListener("change", (e) => { state.focus = e.target.value; route(); });
  document.querySelectorAll("[data-compare]").forEach((el) => el.addEventListener("change", () => {
    const a = $('[data-compare="a"]').value, b = $('[data-compare="b"]').value;
    location.hash = `#/compare?a=${a}&b=${b}`;
  }));
  $("#copy-report")?.addEventListener("click", async () => { await navigator.clipboard.writeText(await api("/api/report.md")); toast("Copied"); });
}
function bindDrawer(root = $("#drawer-body")) {
  root.querySelectorAll("[data-result]").forEach((el) => el.addEventListener("click", (e) => {
    e.stopPropagation();
    const [run, probe] = el.dataset.result.split("|");
    if (el.id === "triage-btn") return startTriage(run, probe);
    showResult(run, probe);
  }));
  root.querySelectorAll("#stop-run").forEach((el) => el.addEventListener("click", async () => { await api(`/api/runs/${el.dataset.run}/stop`, { method: "POST" }); toast("Stopping…"); }));
}

$("#run-btn").addEventListener("click", async () => {
  const target = $("#run-target").value;
  if (STATIC) return localOnly("Run the suite", "Runs call your model provider with your key, so they happen on your machine. The dashboard there is the same one, with live progress.",
    [...SETUP, ["Run every probe", `gauntlet run --target ${target || "groq"}`], ["Open this dashboard locally", "gauntlet serve"]]);
  if (!target) return toast("Add a key to .env first");
  $("#run-btn").disabled = true;
  try {
    const { run_id } = await api("/api/runs", { method: "POST", body: JSON.stringify({ target }) });
    toast(`Started ${target}`);
    await showRun(run_id);
  } catch (err) {
    toast(err.message);
  } finally {
    $("#run-btn").disabled = false;
  }
});
$("#drawer-close").addEventListener("click", closeDrawer);
$("#scrim").addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });
$("#menu").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
window.addEventListener("hashchange", route);
route();
