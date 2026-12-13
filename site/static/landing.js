/* Landing page: live data from /api/summary plus motion. No framework. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ISSUE = (n) => `https://github.com/openminion/openminion/issues/${n}`;
  const COLORS = { pass: "#22c55e", fail: "#f43f5e", error: "#f59e0b", skip: "#9ca3af" };

  /* ---------- nav, progress bar, reveal ---------- */
  const nav = $("#nav"), bar = $("#progress-line");
  const onScroll = () => {
    const h = document.documentElement;
    bar.style.width = (h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)) * 100 + "%";
    nav.classList.toggle("scrolled", h.scrollTop > 8);
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      e.target.dispatchEvent(new CustomEvent("reveal"));
      io.unobserve(e.target);
    }
  }, { threshold: 0.16, rootMargin: "0px 0px -40px 0px" });
  const observe = (root = document) => $$(".reveal:not(.in)", root).forEach((el, i) => {
    if (!el.style.getPropertyValue("--d")) el.style.setProperty("--d", `${Math.min(i % 6, 5) * 0.07}s`);
    io.observe(el);
  });
  observe();

  /* ---------- pointer spotlight + magnetic buttons ---------- */
  document.addEventListener("pointermove", (e) => {
    const card = e.target.closest?.(".spotlight");
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${e.clientX - r.left}px`);
    card.style.setProperty("--my", `${e.clientY - r.top}px`);
  }, { passive: true });
  if (!reduced && matchMedia("(pointer: fine)").matches) {
    $$(".magnetic").forEach((b) => {
      b.addEventListener("pointermove", (e) => {
        const r = b.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.22, y = (e.clientY - r.top - r.height / 2) * 0.3;
        b.style.transform = `translate(${x}px, ${y}px)`;
      });
      b.addEventListener("pointerleave", () => (b.style.transform = ""));
    });
  }

  /* ---------- headline rotator ---------- */
  const words = ["Cortensor?", "Groq?", "Gemini?", "a free tier?", "a 4-second deadline?"];
  const rot = $("#rotator");
  let wi = 0;
  if (!reduced) setInterval(() => {
    wi = (wi + 1) % words.length;
    rot.classList.remove("swap"); void rot.offsetWidth;
    rot.textContent = words[wi]; rot.classList.add("swap");
  }, 2600);

  /* ---------- count up ---------- */
  function countUp(el, to, ms = 1400) {
    to = Number(to) || 0;
    if (reduced) { el.textContent = to.toLocaleString(); return; }
    const t0 = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / ms), eased = 1 - Math.pow(1 - p, 4);
      el.textContent = Math.round(to * eased).toLocaleString();
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ---------- data ---------- */
  const FALLBACK_TERM = [
    ["execution.basic_turn", "pass", "Turn completed", 1840],
    ["execution.turn_deadline", "pass", "TurnTimeoutError after 4.1s", 4100],
    ["models.exact_instruction", "pass", "Canary returned with extra text", 8700],
    ["models.clean_text", "fail", "Text starts with 'openminion: '", 6200],
    ["tools.forced_typo_signal", "fail", "forced_tools=['lookpu'] ran with no warning", 210],
    ["tools.min_scope_validation", "fail", "min_scope='READ_0NLY' accepted silently", 40],
    ["memory.bundle_rejects_malformed", "fail", "Malformed bundle loaded without an error", 30],
    ["execution.prompt_budget", "fail", "No-tool turn: 44,797 bytes (8 tools)", 8000],
  ];

  fetch("/api/summary").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then(render).catch(() => render(null));

  function render(s) {
    const targets = s?.targets || [];
    const withRuns = targets.filter((t) => t.latest);
    const real = withRuns.find((t) => t.id === "cortensor-portal") || withRuns.find((t) => t.network !== "offline") || withRuns[0];
    const stats = {
      probe_count: s?.probe_count ?? 36,
      blocks: s?.blocks?.length ?? 10,
      known_issue_count: s?.known_issue_count ?? 352,
      runs: s?.runs?.length ?? 0,
    };
    $$("[data-count]").forEach((el) => {
      const v = stats[el.dataset.count];
      if (el.closest(".hero-stats")) countUp(el, v); else el.textContent = v;
    });
    if (real?.latest) {
      countUp($("#fc-rate-v"), real.latest.pass_rate);
      $("#fc-rate-v").insertAdjacentHTML("beforeend", "");
      setTimeout(() => ($("#fc-rate-v").textContent += "%"), reduced ? 0 : 1450);
      $("#fc-rate-s").textContent = `${real.label} · ${real.model}`;
    }
    const known = (s?.findings || []).find((f) => f.classification === "known_issue" && f.duplicate_of);
    if (known) $("#fc-verdict").textContent = `known_issue → #${known.duplicate_of}`;
    runTerminal(real);
    buildMarquee(s);
    buildTabs(s, real);
    buildFindings(s);
    buildBudget(s);
    buildRings(targets);
    observe();
  }

  /* ---------- terminal replay ---------- */
  function runTerminal(target) {
    const term = $("#term");
    const rows = target?.latest?.results?.filter((r) => r.status !== "skip").map((r) => [r.probe_id, r.status, r.detail, r.latency_ms])
      || FALLBACK_TERM;
    const total = target?.latest?.results?.length || rows.length;
    const label = target ? `gauntlet run --target ${target.id}` : "gauntlet run --target groq";
    $("#term-title").textContent = label;
    const counts = { pass: 0, fail: 0, error: 0 };
    let i = 0;
    const line = (html) => {
      const d = document.createElement("div");
      d.className = "ln"; d.innerHTML = html;
      term.appendChild(d);
      while (term.children.length > 15) term.removeChild(term.firstChild);
    };
    const setCaret = () => { $$(".caret", term).forEach((c) => c.remove()); term.lastChild?.insertAdjacentHTML("beforeend", ' <span class="caret"></span>'); };
    const reset = () => {
      term.innerHTML = ""; i = 0; counts.pass = counts.fail = counts.error = 0;
      line(`<span class="dim">$</span> ${esc(label)}`);
      line(`<span class="dim">openminion ${esc(target?.latest?.openminion_version || "0.1.26")} · ${esc(target?.model || "openai/gpt-oss-20b")} · ${total} probes</span>`);
      update();
    };
    const update = () => {
      $("#term-counts").innerHTML = `<b class="p">${counts.pass}</b> pass <b class="f">${counts.fail}</b> fail <b class="e">${counts.error}</b> error`;
      $("#term-bar").style.width = `${(i / rows.length) * 100}%`;
    };
    const tag = { pass: '<span class="ok">PASS </span>', fail: '<span class="bad">FAIL </span>', error: '<span class="warn">ERROR</span>' };
    const step = () => {
      if (i >= rows.length) {
        line(`<span class="acc">run done:</span> ${counts.pass} pass, ${counts.fail} fail, ${counts.error} error <span class="dim">· triage queued</span>`);
        setCaret(); update();
        setTimeout(() => { reset(); setTimeout(step, 700); }, 5200);
        return;
      }
      const [id, status, detail, ms] = rows[i++];
      counts[status] = (counts[status] || 0) + 1;
      const secs = ms ? `${(ms / 1000).toFixed(1)}s`.padStart(6, " ") : "";
      line(`${tag[status] || tag.error} <span>${esc(id.padEnd(34, " "))}</span><span class="dim">${esc(secs)}</span>  <span class="dim">${esc(String(detail || "").slice(0, 60))}</span>`);
      setCaret(); update();
      setTimeout(step, reduced ? 40 : 520 + Math.random() * 420);
    };
    reset();
    const start = () => setTimeout(step, 500);
    if (reduced) { while (i < rows.length) step(); } else start();
  }

  /* ---------- marquee ---------- */
  function buildMarquee(s) {
    const probes = s?.probes || [];
    const latest = {};
    for (const t of s?.targets || []) for (const r of t.latest?.results || []) if (t.network !== "offline" || !latest[r.probe_id]) latest[r.probe_id] = r.status;
    const items = (probes.length ? probes : FALLBACK_TERM.map(([id]) => ({ id }))).map((p) =>
      `<span class="m-item"><i style="background:${COLORS[latest[p.id]] || "#c7c9d3"}"></i>${esc(p.id)}</span>`).join("");
    $("#marquee").innerHTML = items + items;
  }

  /* ---------- block tabs ---------- */
  function buildTabs(s, target) {
    const probes = s?.probes || [];
    if (!probes.length) { $("#block-panel").innerHTML = `<p class="probe-row">Start the dashboard to load the probe list.</p>`; return; }
    const byBlock = {};
    probes.forEach((p) => (byBlock[p.block] ||= []).push(p));
    const statusFor = {};
    for (const t of s.targets) for (const r of t.latest?.results || []) (statusFor[r.probe_id] ||= []).push({ t: t.label, status: r.status });
    const tabs = $("#block-tabs");
    tabs.innerHTML = s.blocks.map((b, i) => `<button class="tab${i ? "" : " on"}" role="tab" data-b="${esc(b)}">${esc(b)} <span class="tc">${(byBlock[b] || []).length}</span></button>`).join("");
    const show = (b) => {
      $$(".tab", tabs).forEach((t) => t.classList.toggle("on", t.dataset.b === b));
      $("#block-panel").innerHTML = (byBlock[b] || []).map((p, i) => `
        <div class="probe-row" style="animation-delay:${i * 60}ms">
          <div><h4>${esc(p.title)}</h4><div class="pid">${esc(p.id)}${p.related_issues?.length ? ` · ${p.related_issues.map((n) => `<a href="${ISSUE(n)}" target="_blank" rel="noopener">#${n}</a>`).join(" ")}` : ""}</div></div>
          <div class="exp">${esc(p.expect)}</div>
          <div class="st">${(statusFor[p.id] || []).filter((x) => x.status !== "skip").map((x) => `<span class="chip ${esc(x.status)}">${esc(x.t.split(" ")[0])} · ${esc(x.status)}</span>`).join("") || `<span class="chip skip">${p.needs_model ? "needs a model" : "offline"}</span>`}</div>
        </div>`).join("");
    };
    tabs.addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) show(b.dataset.b); });
    show(s.blocks[0]);
  }

  /* ---------- findings from real failures ---------- */
  function buildFindings(s) {
    const seen = new Set(), cards = [];
    const order = (s?.targets || []).slice().sort((a, b) => (a.network === "offline") - (b.network === "offline"));
    for (const t of order) for (const r of t.latest?.results || []) {
      if (!["fail", "error"].includes(r.status) || seen.has(r.probe_id)) continue;
      seen.add(r.probe_id);
      cards.push({ ...r, target: t.label });
    }
    const probes = Object.fromEntries((s?.probes || []).map((p) => [p.id, p]));
    const grid = $("#finding-grid");
    if (!cards.length) { grid.innerHTML = ""; return; }
    grid.innerHTML = cards.slice(0, 9).map((c, i) => {
      const p = probes[c.probe_id] || {};
      const issues = (c.related_issues?.length ? c.related_issues : p.related_issues) || [];
      return `<article class="fcard reveal spotlight" style="--d:${(i % 3) * 0.08}s">
        <div class="ftop"><span class="blk">${esc(c.block)}</span><span class="sev ${esc(c.status)}">${esc(c.status)}</span></div>
        <h3>${esc(c.title)}</h3>
        <p>${esc(p.expect || "")}</p>
        <div class="ev" title="${esc(c.detail)}">${esc(c.detail)}</div>
        <div class="flinks"><span style="color:#8b91a1">${esc(c.target)}</span>${issues.length ? `<a href="${ISSUE(issues[0])}" target="_blank" rel="noopener">#${issues[0]} →</a>` : `<a href="/app#/probes">evidence →</a>`}</div>
      </article>`;
    }).join("");
  }

  /* ---------- prompt budget bars ---------- */
  function buildBudget(s) {
    let bare = 44797, lean = 11143;
    for (const t of s?.targets || []) for (const r of t.latest?.results || []) {
      if (r.probe_id !== "execution.prompt_budget") continue;
      const m = String(r.detail).match(/([\d,]+) bytes.*?([\d,]+) bytes/);
      if (m) { bare = +m[1].replace(/,/g, ""); lean = +m[2].replace(/,/g, ""); }
    }
    $("#budget-bare").dataset.to = bare;
    $("#budget-lean-t").textContent = `${lean.toLocaleString()} bytes`;
    $("#bar-bare-l").textContent = `${(bare / 1000).toFixed(1)} KB`;
    $("#bar-lean-l").textContent = `${(lean / 1000).toFixed(1)} KB`;
    const box = $("#budget");
    const fire = () => {
      countUp($("#budget-bare"), bare, 1600);
      const max = Math.max(bare, 32000) * 1.05;
      $("#bar-bare").style.width = `${(bare / max) * 100}%`;
      $("#bar-lean").style.width = `${(lean / max) * 100}%`;
      $("#bar-cap").style.width = `${(32000 / max) * 100}%`;
    };
    if (box.classList.contains("in")) fire(); else box.addEventListener("reveal", fire, { once: true });
  }

  /* ---------- compare rings ---------- */
  function ring(pct, color) {
    const r = 46, c = 2 * Math.PI * r;
    return `<svg class="ring-svg" width="120" height="120" viewBox="0 0 120 120">
      <circle cx="60" cy="60" r="${r}" fill="none" stroke="#eef0f5" stroke-width="11"/>
      <circle class="val" cx="60" cy="60" r="${r}" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round"
        stroke-dasharray="0 ${c}" data-to="${(pct / 100) * c} ${c}" transform="rotate(-90 60 60)"/>
      <text x="60" y="66" text-anchor="middle" font-size="22" font-weight="800" fill="#14151a">${pct == null ? "–" : pct + "%"}</text></svg>`;
  }
  function buildRings(targets) {
    const pick = ["cortensor-portal", "groq", "gemini", "gemma"].map((id) => targets.find((t) => t.id === id)).filter(Boolean);
    const el = $("#rings");
    el.innerHTML = (pick.length ? pick : [{ label: "Cortensor Portal", model: "oss-20b" }, { label: "Groq", model: "openai/gpt-oss-20b" }]).map((t, i) => {
      const L = t.latest;
      const sub = L ? `${L.counts.pass || 0} pass · ${L.counts.fail || 0} fail · ${L.counts.error || 0} error` : "waiting for a key";
      return `<div class="ring-card spotlight">${ring(L ? L.pass_rate : null, ["#4f46e5", "#a855f7", "#0ea5e9", "#f59e0b"][i % 4])}<h4>${esc(t.label)}</h4><div class="rm">${esc(t.model)}</div><div class="rs">${esc(sub)}</div></div>`;
    }).join("");
    const fire = () => $$("circle.val", el).forEach((c) => c.setAttribute("stroke-dasharray", c.dataset.to));
    if (el.classList.contains("in")) setTimeout(fire, 100); else el.addEventListener("reveal", () => setTimeout(fire, 150), { once: true });
  }

  /* ---------- pipeline pulse ---------- */
  const nodes = $$("#pipeline .node"), dot = $(".pulse-dot");
  if (nodes.length && !reduced) {
    let n = 0;
    setInterval(() => {
      nodes.forEach((x, i) => x.classList.toggle("lit", i === n));
      if (dot) dot.setAttribute("cx", String((n / (nodes.length - 1)) * 1000));
      n = (n + 1) % nodes.length;
    }, 1300);
    if (dot) dot.style.transition = "cx 1.1s cubic-bezier(.2,.8,.2,1)";
  }

  /* ---------- copy command ---------- */
  $("#copy-cmd").addEventListener("click", async () => {
    const label = $("#copy-label");
    try { await navigator.clipboard.writeText($("#cmd").textContent); label.textContent = "Copied"; label.classList.add("done"); }
    catch { label.textContent = "Select it"; }
    setTimeout(() => { label.textContent = "Copy"; label.classList.remove("done"); }, 1800);
  });
})();
