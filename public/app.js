const el = (id) => document.getElementById(id);

const state = { user: null, snapshot: null };

function showLoading(text) {
  el("loading-text").textContent = text || "Yükleniyor...";
  el("loading").classList.remove("hidden");
}

function hideLoading() {
  el("loading").classList.add("hidden");
}

function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const PRIORITY_LABEL = { yuksek: "Yüksek", orta: "Orta", dusuk: "Düşük" };

async function api(path, options) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (res.status === 401) {
    state.user = null;
    renderLanding();
    throw new Error("unauthorized");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Hata (${res.status})`);
  return data;
}

function renderLanding() {
  el("dashboard").classList.add("hidden");
  el("landing").classList.remove("hidden");
  const params = new URLSearchParams(location.search);
  const err = params.get("error");
  if (err) {
    const node = el("landing-error");
    node.textContent = "Bağlantı hatası: " + err;
    node.classList.remove("hidden");
  }
}

function renderStats(snapshot) {
  const stats = el("stats");
  if (!snapshot) {
    stats.innerHTML = "";
    return;
  }
  const lookbackDays = Math.round((snapshot.lookbackMinutes || 1440) / 1440);
  stats.innerHTML = [
    { num: snapshot.mailCount ?? 0, label: "Mail (son " + lookbackDays + " gün)" },
    { num: snapshot.groupCount ?? 0, label: "Konu grubu" },
    { num: fmtDate(snapshot.syncedAt) || "-", label: "Son senkron" },
  ]
    .map(
      (s) =>
        `<div class="stat-box"><div class="num">${escapeHtml(s.num)}</div><div class="label">${escapeHtml(
          s.label
        )}</div></div>`
    )
    .join("");
}

function renderGroups(snapshot) {
  const container = el("groups");
  const summaryCard = el("summary-card");

  if (!snapshot) {
    summaryCard.classList.add("hidden");
    container.innerHTML =
      '<div class="empty">Henüz senkron yapılmadı. <br />“Şimdi Senkronla” ile başlayın.</div>';
    return;
  }

  if (snapshot.overallSummary) {
    el("overall-summary").textContent = snapshot.overallSummary;
    summaryCard.classList.remove("hidden");
  } else {
    summaryCard.classList.add("hidden");
  }

  const groups = snapshot.groups || [];
  if (!groups.length) {
    container.innerHTML =
      '<div class="empty">Bu süre içinde gelen kutusunda yeni mail bulunamadı.</div>';
    return;
  }

  container.innerHTML = groups
    .map((g, i) => {
      const senders = (g.senders || []).slice(0, 3).join(", ");
      const mails = (g.messages || [])
        .map(
          (m) => `
        <div class="mail-row">
          <div class="mail-from">${escapeHtml(m.from)}</div>
          <div class="mail-meta">${escapeHtml(m.subject)} · ${escapeHtml(fmtDate(m.date))}</div>
          <div class="mail-snippet">${escapeHtml(m.snippet)}</div>
        </div>`
        )
        .join("");

      const priority = g.priority || "orta";
      return `
      <div class="group" data-idx="${i}">
        <div class="group-head">
          <span class="priority-badge ${priority}">${escapeHtml(PRIORITY_LABEL[priority] || priority)}</span>
          <div class="group-main">
            <div class="group-subject">${escapeHtml(g.displaySubject)} <span class="count-pill">${g.count}</span></div>
            <div class="group-senders">${escapeHtml(senders)}</div>
            ${g.aiSummary ? `<div class="group-summary">${escapeHtml(g.aiSummary)}</div>` : ""}
            ${g.action ? `<div class="group-action">→ ${escapeHtml(g.action)}</div>` : ""}
          </div>
          <span class="chevron">▶</span>
        </div>
        <div class="group-body">${mails}</div>
      </div>`;
    })
    .join("");

  container.querySelectorAll(".group-head").forEach((head) => {
    head.addEventListener("click", () => head.parentElement.classList.toggle("open"));
  });
}

function renderDashboard() {
  el("landing").classList.add("hidden");
  el("dashboard").classList.remove("hidden");
  el("user-email").textContent = state.user.email;
  renderStats(state.snapshot);
  renderGroups(state.snapshot);
}

async function doSync() {
  const btn = el("sync-btn");
  btn.disabled = true;
  showLoading("Mailler çekiliyor ve yapay zeka ile analiz ediliyor...");
  try {
    const { snapshot } = await api("/api/sync", { method: "POST" });
    state.snapshot = snapshot;
    renderStats(snapshot);
    renderGroups(snapshot);
  } catch (err) {
    if (err.message !== "unauthorized") {
      el("status-message").textContent = "Senkron hatası: " + err.message;
    }
  } finally {
    hideLoading();
    btn.disabled = false;
  }
}

async function doLogout() {
  await api("/auth/logout", { method: "POST" }).catch(() => {});
  state.user = null;
  state.snapshot = null;
  location.href = "/";
}

async function init() {
  showLoading("Yükleniyor...");
  try {
    const me = await api("/api/me");
    state.user = me.user;
    const snap = await api("/api/snapshot");
    state.snapshot = snap.snapshot;
    renderDashboard();
  } catch (err) {
    if (err.message === "unauthorized") {
      renderLanding();
    } else {
      renderLanding();
    }
  } finally {
    hideLoading();
  }

  el("sync-btn").addEventListener("click", doSync);
  el("logout-btn").addEventListener("click", doLogout);
}

init();
