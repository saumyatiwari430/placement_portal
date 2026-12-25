const PROFILE_BRANCH = "CS/IT";
const PROFILE_CGPA = 8.40;
const DEFAULT_BRANCHES = ["CS/IT", "ECE", "EE", "ME"];
const DEFAULT_YEARS = [2026, 2025];
const PAGE_SIZE = 10;

const state = {
  view: "student",
  year: "All",
  branch: "All",
  roll_no: "",
  sort: "default",
  tpoPin: "",
  page: 1,
  years: [...DEFAULT_YEARS],
  branches: [...DEFAULT_BRANCHES],
  drives: [],
  applications: [],
  pendingDrive: null,
};

const charts = {};

const els = {
  profileName: document.getElementById("profileName"),
  profileRole: document.getElementById("profileRole"),
  viewStudentBtn: document.getElementById("viewStudentBtn"),
  viewTpoBtn: document.getElementById("viewTpoBtn"),
  studentSection: document.getElementById("studentSection"),
  tpoSection: document.getElementById("tpoSection"),
  tpoAuthBtn: document.getElementById("tpoAuthBtn"),
  openDriveModalBtn: document.getElementById("openDriveModalBtn"),
  exportCsvBtn: document.getElementById("exportCsvBtn"),
  yearDropdown: document.getElementById("yearDropdown"),
  branchDropdown: document.getElementById("branchDropdown"),
  rollFilter: document.getElementById("rollFilter"),
  sortPkgBtn: document.getElementById("sortPkgBtn"),
  openApplyBtn: document.getElementById("openApplyBtn"),
  resetFiltersBtn: document.getElementById("resetFiltersBtn"),
  studentBranchHint: document.getElementById("studentBranchHint"),
  appsCountBadge: document.getElementById("appsCountBadge"),
  toast: document.getElementById("toast"),
  kpiApps: document.getElementById("kpiApps"),
  kpiSelected: document.getElementById("kpiSelected"),
  kpiRate: document.getElementById("kpiRate"),
  kpiAvgPkg: document.getElementById("kpiAvgPkg"),
  drivesGrid: document.getElementById("drivesGrid"),
  appsTableBody: document.getElementById("appsTableBody"),
  pageInfo: document.getElementById("pageInfo"),
  pageIndicator: document.getElementById("pageIndicator"),
  prevPageBtn: document.getElementById("prevPageBtn"),
  nextPageBtn: document.getElementById("nextPageBtn"),
  interviewsList: document.getElementById("interviewsList"),
  placementMeta: document.getElementById("placementMeta"),
  packageMeta: document.getElementById("packageMeta"),
  skillsMeta: document.getElementById("skillsMeta"),
  funnelMeta: document.getElementById("funnelMeta"),
  confirmApplyModal: document.getElementById("confirmApplyModal"),
  confirmApplyText: document.getElementById("confirmApplyText"),
  cancelConfirmApply: document.getElementById("cancelConfirmApply"),
  proceedConfirmApply: document.getElementById("proceedConfirmApply"),
  applyModal: document.getElementById("applyModal"),
  applyForm: document.getElementById("applyForm"),
  applyDriveDropdown: document.getElementById("applyDriveDropdown"),
  applyDriveId: document.getElementById("applyDriveId"),
  applyBranchDropdown: document.getElementById("applyBranchDropdown"),
  applyBranch: document.getElementById("applyBranch"),
  applyError: document.getElementById("applyError"),
  pinModal: document.getElementById("pinModal"),
  pinInput: document.getElementById("pinInput"),
  pinError: document.getElementById("pinError"),
  driveModal: document.getElementById("driveModal"),
  driveForm: document.getElementById("driveForm"),
  driveError: document.getElementById("driveError"),
};

const isTpo = () => Boolean(state.tpoPin);
const activeBranchForEligibility = () => (state.branch !== "All" ? state.branch : PROFILE_BRANCH);

function syncProfileHeader() {
  if (!els.profileName || !els.profileRole) return;
  if (state.view === "student") {
    els.profileName.textContent = "Saumya Tiwari";
    els.profileRole.textContent = "Student • 23CSE104";
  } else {
    els.profileName.textContent = "TPO Admin";
    els.profileRole.textContent = "Placement Cell";
  }
}

function closeAllMenus(except = null) {
  document.querySelectorAll(".c-select").forEach((el) => {
    if (el !== except) {
      el.classList.remove("open");
      el.querySelector(".c-select-menu")?.classList.add("hidden");
    }
  });
}

function renderCustomDropdown(container, options, currentValue) {
  if (!container) return;
  const active = options.find((o) => String(o.value) === String(currentValue)) || options[0];
  container.innerHTML = `
    <button type="button" class="c-select-btn">
      <span>${active ? active.label : currentValue}</span>
      <span>▾</span>
    </button>
    <div class="c-select-menu hidden">
      ${options.map((o) => `<button type="button" class="c-select-opt ${String(o.value) === String(currentValue) ? "active" : ""}" data-value="${o.value}">${o.label}</button>`).join("")}
    </div>
  `;
}

function renderFilterDropdowns() {
  renderCustomDropdown(els.yearDropdown, [{ value: "All", label: "All Batches" }, ...state.years.map((y) => ({ value: y, label: String(y) }))], state.year);
  renderCustomDropdown(els.branchDropdown, [{ value: "All", label: "All Branches" }, ...state.branches.map((b) => ({ value: b, label: b }))], state.branch);
}

function renderApplyModalDropdowns(selectedDriveId = null, selectedBranch = null) {
  const driveOpts = state.drives.map((d) => ({ value: d.id, label: `${d.company_name} — ${d.role_title} (${d.package_lpa} LPA)` }));
  const activeDrive = selectedDriveId || (driveOpts[0] ? driveOpts[0].value : "");
  els.applyDriveId.value = activeDrive;
  renderCustomDropdown(els.applyDriveDropdown, driveOpts.length ? driveOpts : [{ value: "", label: "No drives available" }], activeDrive);

  const branchOpts = DEFAULT_BRANCHES.map((b) => ({ value: b, label: b }));
  const activeBranch = selectedBranch || els.applyBranch.value || activeBranchForEligibility();
  els.applyBranch.value = activeBranch;
  renderCustomDropdown(els.applyBranchDropdown, branchOpts, activeBranch);
}

function showError(el, msg) { el.textContent = msg || ""; el.classList.toggle("hidden", !msg); }
function showToast(msg, isErr = false) {
  els.toast.style.color = isErr ? "#fb7185" : "#34d399";
  els.toast.textContent = msg;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => (els.toast.textContent = ""), 3800);
}
function syncTpoUI() {
  els.tpoAuthBtn.classList.toggle("unlocked", isTpo());
  els.tpoAuthBtn.textContent = isTpo() ? "TPO Unlocked" : "TPO Lock";
  els.openDriveModalBtn.classList.toggle("hidden", !isTpo());
}

function resetApplyFormInputs(driveId = null) {
  els.applyForm.querySelector('[name="student_name"]').value = "";
  els.applyForm.querySelector('[name="roll_no"]').value = "";
  els.applyForm.querySelector('[name="batch_year"]').value = "";
  els.applyForm.querySelector('[name="student_skills"]').value = "";
  const branch = activeBranchForEligibility();
  els.applyBranch.value = branch;
  renderApplyModalDropdowns(driveId, branch);
  showError(els.applyError, "");
}

function renderDrives(drives) {
  const checkBranch = activeBranchForEligibility();
  els.studentBranchHint.textContent = `Checking eligibility for: ${checkBranch} • ${PROFILE_CGPA} CGPA`;

  if (!drives.length) {
    els.drivesGrid.innerHTML = `<p class="meta">No placement drives available.</p>`;
    return;
  }

  els.drivesGrid.innerHTML = drives.map((d) => {
    const eligibleList = String(d.eligible_branches || "").split(",").map((b) => b.trim().toLowerCase()).filter(Boolean);
    const minCgpa = Number(d.min_cgpa || 6.5);
    const branchOk = !eligibleList.length || eligibleList.includes(checkBranch.toLowerCase());
    const cgpaOk = PROFILE_CGPA >= minCgpa;
    const isEligible = branchOk && cgpaOk;
    const reason = `Requires: ${d.eligible_branches} | Min CGPA: ${minCgpa} (Your CGPA: ${PROFILE_CGPA})`;
    const skills = String(d.required_skills || "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => `<span class="skill-tag">${s}</span>`).join("");
    const delBtn = isTpo() ? `<button class="btn-del" data-del-drive="${d.id}">Delete</button>` : "";
    const days = Number(d.days_left || 1);

    return `
      <article class="drive-card">
        <div class="drive-top">
          <div><h3>${d.company_name}</h3><div class="meta">${d.role_title} • Batch ${d.batch_year} • ${d.drive_type}</div></div>
          <span class="pkg-pill">${d.package_lpa} LPA</span>
        </div>
        <div class="meta">Branches: ${d.eligible_branches} • Min CGPA: ${minCgpa}</div>
        <div class="meta-row">
          <span class="elig-badge ${isEligible ? "elig-yes" : "elig-no"}" title="${reason}">${isEligible ? "You are Eligible" : "Not Eligible"}</span>
          <span class="deadline-text">Last date: ${days} ${days === 1 ? "day" : "days"} left</span>
        </div>
        <div class="skill-tags">${skills}</div>
        <div class="card-actions">
          <button class="btn-apply" data-confirm-drive="${d.id}" data-company="${d.company_name}" ${isEligible ? "" : "disabled"}>Apply Now</button>
          ${delBtn}
        </div>
      </article>`;
  }).join("");
}

function renderStageControls(app) {
  const s = app.stage;
  const chip = `<span class="status-chip status-${s}">${s}</span>`;

  if (s === "Applied") {
    return `
      <div class="stage-row">
        ${chip}
        <button type="button" class="btn-next" data-stage-action="${app.id}" data-stage="Interview">→ Interview</button>
        <button type="button" class="btn-reject" data-stage-action="${app.id}" data-stage="Rejected">Reject</button>
        <button type="button" class="btn-withdraw" data-stage-action="${app.id}" data-stage="Withdrawn">Withdraw</button>
      </div>`;
  }
  if (s === "Interview") {
    return `
      <div class="stage-row">
        ${chip}
        <button type="button" class="btn-next" data-stage-action="${app.id}" data-stage="Selected">→ Select</button>
        <button type="button" class="btn-reject" data-stage-action="${app.id}" data-stage="Rejected">Reject</button>
        <button type="button" class="btn-withdraw" data-stage-action="${app.id}" data-stage="Withdrawn">Withdraw</button>
      </div>`;
  }
  if (isTpo()) {
    return `
      <div class="stage-row">
        ${chip}
        <button type="button" class="btn-reset-row" data-stage-action="${app.id}" data-stage="Applied">Reopen (TPO)</button>
      </div>`;
  }
  return `<div class="stage-row">${chip}<span class="locked-tag">Locked</span></div>`;
}

function renderApplications(apps) {
  const total = apps.length;
  els.appsCountBadge.textContent = `${total} record${total === 1 ? "" : "s"}`;

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (state.page > totalPages) state.page = totalPages;
  if (state.page < 1) state.page = 1;

  const startIdx = (state.page - 1) * PAGE_SIZE;
  const pageRows = apps.slice(startIdx, startIdx + PAGE_SIZE);

  els.pageInfo.textContent = total ? `Showing ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, total)} of ${total}` : "Showing 0 of 0";
  els.pageIndicator.textContent = `Page ${state.page} / ${totalPages}`;
  els.prevPageBtn.disabled = state.page <= 1;
  els.nextPageBtn.disabled = state.page >= totalPages;

  if (!pageRows.length) {
    els.appsTableBody.innerHTML = `<tr><td colspan="6" class="meta">No applications found for this filter.</td></tr>`;
    return;
  }
  els.appsTableBody.innerHTML = pageRows.map((a) => {
    const matched = (a.matched_skills || []).join(", ") || "None";
    const missing = (a.missing_skills || []).join(", ") || "None";
    const tip = `Matched: ${matched} | Missing: ${missing}`;
    return `
    <tr>
      <td><strong>${a.student_name}</strong><span class="student-sub">${a.roll_no} • ${a.branch}</span></td>
      <td><strong>${a.company_name}</strong><span class="student-sub">${a.role_title}</span></td>
      <td class="nowrap"><strong class="deadline-text">${a.package_lpa} LPA</strong></td>
      <td><span class="match-badge" title="${tip}">${Math.min(100, Number(a.match_score || 0))}%</span></td>
      <td>${renderStageControls(a)}</td>
      <td class="nowrap"><button class="btn-del" data-del-app="${a.id}" ${isTpo() ? "" : 'disabled title="Unlock TPO Mode to remove"'}>Remove</button></td>
    </tr>`;
  }).join("");
}

function renderInterviews(items) {
  if (!items.length) {
    els.interviewsList.innerHTML = `<li class="schedule-item"><strong>No upcoming interviews</strong><span class="meta">All active applications are completed.</span></li>`;
    return;
  }
  els.interviewsList.innerHTML = items.map((i) => `
    <li class="schedule-item">
      <strong>${i.company_name} — ${i.role_title}</strong>
      <span>${i.interview_date}</span>
      <div class="meta">${i.candidates_count} candidate${i.candidates_count === 1 ? "" : "s"} • ${i.stage_summary}</div>
    </li>`).join("");
}

function upsertChart(key, canvasId, config) {
  const canvas = document.getElementById(canvasId);
  if (!canvas || typeof Chart === "undefined") return;
  if (charts[key]) charts[key].destroy();
  config.options = { ...config.options, devicePixelRatio: Math.min(Math.max(window.devicePixelRatio || 1, 2), 3) };
  charts[key] = new Chart(canvas.getContext("2d"), config);
}

function resizeAllCharts() { Object.values(charts).forEach((ch) => ch && ch.resize()); }

function renderCharts(data) {
  const branches = (data.branches && data.branches.length) ? data.branches : ["CS/IT", "ECE", "EE", "ME"];
  const placementPct = (data.placement_pct && data.placement_pct.length) ? data.placement_pct : branches.map(() => 0);
  const avgPkg = (data.avg_package && data.avg_package.length) ? data.avg_package : branches.map(() => 0);
  const skillLabels = data.skill_labels || [];
  const skillValues = data.skill_values || [];
  const st = data.stages || {};

  els.placementMeta.innerHTML = branches.map((b, i) => `<span class="readout-chip">${b}: ${placementPct[i] ?? 0}%</span>`).join("");
  els.packageMeta.innerHTML = branches.map((b, i) => `<span class="readout-chip">${b}: ${avgPkg[i] ?? 0} LPA</span>`).join("");
  els.skillsMeta.innerHTML = skillLabels.slice(0, 4).map((s, i) => `<span class="readout-chip">${s}: ${skillValues[i] ?? 0}</span>`).join("");
  els.funnelMeta.innerHTML = ["Applied", "Interview", "Selected", "Rejected", "Withdrawn"].map((k) => `<span class="readout-chip">${k}: ${st[k] || 0}</span>`).join("");

  const tickFont = { size: 13, weight: "600" };
  const tickColor = "#f5f5f4";
  const gridColor = "rgba(245, 245, 244, 0.2)";

  upsertChart("placement", "placementChart", {
    type: "bar",
    data: { labels: branches, datasets: [{ label: "Placement %", data: placementPct, backgroundColor: "#34d399", borderRadius: 8, minBarLength: 6 }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { x: { ticks: { color: tickColor, font: tickFont }, grid: { display: false } }, y: { beginAtZero: true, suggestedMax: 100, ticks: { color: tickColor, font: tickFont }, grid: { color: gridColor } } }, plugins: { legend: { display: false } } },
  });
  upsertChart("package", "packageChart", {
    type: "bar",
    data: { labels: branches, datasets: [{ label: "Avg LPA", data: avgPkg, backgroundColor: "#fb923c", borderRadius: 8, minBarLength: 6 }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { x: { ticks: { color: tickColor, font: tickFont }, grid: { display: false } }, y: { beginAtZero: true, suggestedMax: Math.max(15, ...avgPkg), ticks: { color: tickColor, font: tickFont }, grid: { color: gridColor } } }, plugins: { legend: { display: false } } },
  });
  upsertChart("skills", "skillsChart", {
    type: "bar",
    data: { labels: skillLabels, datasets: [{ label: "Drives", data: skillValues, backgroundColor: "#14b8a6", borderRadius: 8, minBarLength: 6 }] },
    options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, scales: { x: { beginAtZero: true, ticks: { color: tickColor, font: tickFont }, grid: { color: gridColor } }, y: { ticks: { color: tickColor, font: tickFont }, grid: { display: false } } }, plugins: { legend: { display: false } } },
  });
  const funnelVals = [st.Applied || 0, st.Interview || 0, st.Selected || 0, st.Rejected || 0, st.Withdrawn || 0];
  const hasData = funnelVals.some((v) => v > 0);
  upsertChart("funnel", "funnelChart", {
    type: "doughnut",
    data: { labels: ["Applied", "Interview", "Selected", "Rejected", "Withdrawn"], datasets: [{ data: hasData ? funnelVals : [1, 1, 1, 1, 1], backgroundColor: ["#14b8a6", "#fb923c", "#34d399", "#fb7185", "#71717a"], borderColor: "#1a1a1a", borderWidth: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom", labels: { color: tickColor, font: tickFont, padding: 14 } } } },
  });
}

async function loadDashboard() {
  const params = new URLSearchParams({ year: state.year, branch: state.branch, roll_no: state.roll_no, sort: state.sort });
  els.exportCsvBtn.href = `/api/export.csv?${params.toString()}`;
  renderFilterDropdowns();

  try {
    const res = await fetch(`/api/dashboard?${params.toString()}`);
    if (!res.ok) return showToast("Failed to load placement data.", true);
    const payload = await res.json();

    state.drives = payload.drives || [];
    state.applications = payload.applications || [];
    state.years = [...new Set([...DEFAULT_YEARS, ...(payload.years || [])])].sort((a, b) => b - a);
    state.branches = [...new Set([...DEFAULT_BRANCHES, ...(payload.branches || [])])].sort();

    renderFilterDropdowns();
    renderApplyModalDropdowns(els.applyDriveId.value || null, els.applyBranch.value || null);
    els.kpiApps.textContent = payload.summary.total_applications;
    els.kpiSelected.textContent = payload.summary.selected_count;
    els.kpiRate.textContent = `${payload.summary.placement_rate}%`;
    els.kpiAvgPkg.textContent = `${payload.summary.avg_package_lpa} LPA`;

    renderDrives(state.drives);
    renderApplications(state.applications);
    renderInterviews(payload.upcoming_interviews || []);
    renderCharts(payload.charts);
    if (state.view === "tpo") requestAnimationFrame(resizeAllCharts);
  } catch {
    showToast("Backend server unreachable. Run python app.py.", true);
  }
}

async function updateApplicationStage(appId, stage) {
  const headers = { "Content-Type": "application/json" };
  if (state.tpoPin) headers["X-TPO-Pin"] = state.tpoPin;

  const res = await fetch(`/api/applications/${appId}/stage`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ stage }),
  });
  const data = await res.json();
  if (!res.ok) return showToast(data.error || "Action blocked.", true);
  showToast(`Stage updated to ${stage} (${data.changed_by || "Updated"}).`);
  await loadDashboard();
}

els.prevPageBtn.addEventListener("click", () => {
  if (state.page > 1) { state.page -= 1; renderApplications(state.applications); }
});
els.nextPageBtn.addEventListener("click", () => {
  const totalPages = Math.max(1, Math.ceil(state.applications.length / PAGE_SIZE));
  if (state.page < totalPages) { state.page += 1; renderApplications(state.applications); }
});

document.addEventListener("click", async (e) => {
  const btn = e.target.closest(".c-select-btn");
  if (btn) {
    const wrap = btn.closest(".c-select");
    const menu = wrap.querySelector(".c-select-menu");
    const open = menu.classList.contains("hidden");
    closeAllMenus(open ? wrap : null);
    wrap.classList.toggle("open", open);
    menu.classList.toggle("hidden", !open);
    return;
  }
  const opt = e.target.closest(".c-select-opt");
  if (opt) {
    const wrap = opt.closest(".c-select");
    const val = opt.dataset.value;
    closeAllMenus();
    if (wrap.id === "yearDropdown") { state.year = val; state.page = 1; await loadDashboard(); }
    else if (wrap.id === "branchDropdown") { state.branch = val; state.page = 1; await loadDashboard(); }
    else if (wrap.id === "applyDriveDropdown") { els.applyDriveId.value = val; renderApplyModalDropdowns(val, els.applyBranch.value); }
    else if (wrap.id === "applyBranchDropdown") { els.applyBranch.value = val; renderApplyModalDropdowns(els.applyDriveId.value, val); }
    return;
  }
  if (!e.target.closest(".c-select")) closeAllMenus();
});

els.appsTableBody.addEventListener("click", async (e) => {
  const actionBtn = e.target.closest("[data-stage-action]");
  if (actionBtn) return updateApplicationStage(actionBtn.dataset.stageAction, actionBtn.dataset.stage);

  const delBtn = e.target.closest("[data-del-app]");
  if (delBtn && !delBtn.disabled) {
    const res = await fetch(`/api/applications/${delBtn.dataset.delApp}`, {
      method: "DELETE",
      headers: { "X-TPO-Pin": state.tpoPin },
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error || "TPO authorization required.", true);
    showToast("Application removed.");
    loadDashboard();
  }
});

function switchView(view) {
  state.view = view;
  const isStudent = view === "student";
  els.viewStudentBtn.classList.toggle("active", isStudent);
  els.viewTpoBtn.classList.toggle("active", !isStudent);
  els.studentSection.classList.toggle("hidden", !isStudent);
  els.tpoSection.classList.toggle("hidden", isStudent);
  syncProfileHeader();
  if (!isStudent) { loadDashboard(); setTimeout(resizeAllCharts, 60); }
}
els.viewStudentBtn.addEventListener("click", () => switchView("student"));
els.viewTpoBtn.addEventListener("click", () => switchView("tpo"));

els.sortPkgBtn.addEventListener("click", () => {
  state.sort = state.sort === "package_desc" ? "default" : "package_desc";
  state.page = 1;
  els.sortPkgBtn.classList.toggle("active", state.sort === "package_desc");
  loadDashboard();
});

let rollTimer = null;
els.rollFilter.addEventListener("input", (e) => {
  clearTimeout(rollTimer);
  rollTimer = setTimeout(() => { state.roll_no = e.target.value.trim(); state.page = 1; loadDashboard(); }, 200);
});

els.resetFiltersBtn.addEventListener("click", () => {
  state.year = "All"; state.branch = "All"; state.roll_no = ""; state.sort = "default"; state.page = 1;
  els.rollFilter.value = ""; els.sortPkgBtn.classList.remove("active");
  loadDashboard();
});

els.drivesGrid.addEventListener("click", async (e) => {
  const applyBtn = e.target.closest("[data-confirm-drive]");
  if (applyBtn && !applyBtn.disabled) {
    state.pendingDrive = { id: applyBtn.dataset.confirmDrive, company: applyBtn.dataset.company };
    els.confirmApplyText.textContent = `Are you sure you want to apply for ${state.pendingDrive.company}?`;
    els.confirmApplyModal.classList.remove("hidden");
    return;
  }
  const delBtn = e.target.closest("[data-del-drive]");
  if (delBtn) {
    const res = await fetch(`/api/drives/${delBtn.dataset.delDrive}`, { method: "DELETE", headers: { "X-TPO-Pin": state.tpoPin } });
    if (!res.ok) return showToast("TPO authorization required.", true);
    showToast("Drive deleted.");
    loadDashboard();
  }
});

els.cancelConfirmApply.addEventListener("click", () => { state.pendingDrive = null; els.confirmApplyModal.classList.add("hidden"); });
els.proceedConfirmApply.addEventListener("click", () => {
  if (!state.pendingDrive) return;
  resetApplyFormInputs(state.pendingDrive.id);
  els.confirmApplyModal.classList.add("hidden");
  els.applyModal.classList.remove("hidden");
  state.pendingDrive = null;
});

els.openApplyBtn.addEventListener("click", () => { resetApplyFormInputs(); els.applyModal.classList.remove("hidden"); });
document.getElementById("cancelApplyBtn").addEventListener("click", () => els.applyModal.classList.add("hidden"));

els.applyForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target).entries());
  const res = await fetch("/api/applications", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (res.ok) {
    els.applyModal.classList.add("hidden");
    state.page = 1;
    showToast(`Application logged (${Math.min(100, data.application.match_score)}% skill match).`);
    loadDashboard();
  } else showError(els.applyError, data.error || "Could not submit application.");
});

els.tpoAuthBtn.addEventListener("click", () => {
  if (isTpo()) { state.tpoPin = ""; syncTpoUI(); loadDashboard(); showToast("TPO mode locked."); }
  else { els.pinInput.value = ""; showError(els.pinError, ""); els.pinModal.classList.remove("hidden"); els.pinInput.focus(); }
});
document.getElementById("cancelPinBtn").addEventListener("click", () => els.pinModal.classList.add("hidden"));
document.getElementById("submitPinBtn").addEventListener("click", async () => {
  const pin = els.pinInput.value.trim();
  const res = await fetch("/api/auth/tpo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
  if (res.ok) { state.tpoPin = pin; els.pinModal.classList.add("hidden"); syncTpoUI(); loadDashboard(); showToast("TPO unlocked."); }
  else showError(els.pinError, "Invalid TPO PIN.");
});

els.openDriveModalBtn.addEventListener("click", () => { showError(els.driveError, ""); els.driveModal.classList.remove("hidden"); });
document.getElementById("cancelDriveBtn").addEventListener("click", () => els.driveModal.classList.add("hidden"));

els.driveForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target).entries());
  const res = await fetch("/api/drives", { method: "POST", headers: { "Content-Type": "application/json", "X-TPO-Pin": state.tpoPin }, body: JSON.stringify(body) });
  const data = await res.json();
  if (res.ok) { els.driveModal.classList.add("hidden"); e.target.reset(); showToast("Placement drive added."); loadDashboard(); }
  else showError(els.driveError, data.error || "Could not add drive.");
});

syncProfileHeader();
syncTpoUI();
renderFilterDropdowns();
loadDashboard();