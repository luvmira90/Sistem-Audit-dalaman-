(function (global) {
  'use strict';

  const {
    CASE_TYPES,
    STATUS_OPTIONS,
    ISSUE_TAGS,
    PRIMARY_RUBRIC,
    SECONDARY_RUBRIC,
    createDemoState,
    createEmptyState,
    loadState,
    saveState,
    generateNextId,
  } = global.CasemixData;

  const {
    round1,
    formatScore,
    clamp,
    getGradeInfo,
    computeRecordScores,
    computeAuditAnalytics,
    exportToCsv,
  } = global.CasemixScoring;

  const {
    renderDeptBarChart,
    renderComponentComparisonChart,
    renderGradeDonut,
  } = global.CasemixCharts;

  let state = loadState();
  let analytics = computeAuditAnalytics(state);

  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getDeptName(deptId) {
    const found = state.departments.find((d) => d.id === deptId);
    return found ? found.name : deptId;
  }

  function getStatusBadgeClass(status) {
    const found = STATUS_OPTIONS.find((s) => s.id === status);
    return found ? found.badgeClass : 'badge-todo';
  }

  function showToast(message) {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3000);
  }

  function persistAndRefresh(skipFullRender = false) {
    saveState(state);
    analytics = computeAuditAnalytics(state);
    updateHeader();
    const saveEl = document.getElementById('save-indicator');
    if (saveEl) {
      saveEl.textContent = 'Disimpan';
    }
    if (!skipFullRender) {
      renderCurrentStage();
    }
  }

  function updateHeader() {
    const sub = document.getElementById('header-session-subtitle');
    sub.textContent = `${state.config.hospitalName} • ${state.config.auditTitle}`;

    document.getElementById('hdr-completion').textContent = `${analytics.sampling.overallCompletionVsTarget}%`;
    document.getElementById('hdr-mortality').textContent = formatScore(analytics.mortalityCategory.avgComposite);
    document.getElementById('hdr-morbidity').textContent = formatScore(analytics.morbidityCategory.avgComposite);
    document.getElementById('hdr-main-score').textContent = formatScore(analytics.finalResult.mainScore);

    document.querySelectorAll('.stage-step').forEach((btn) => {
      const stageNum = Number(btn.getAttribute('data-stage'));
      btn.classList.toggle('active', stageNum === state.ui.activeStage);
    });
  }

  function setStage(stageNum) {
    state.ui.activeStage = clamp(Number(stageNum) || 1, 1, 6);
    saveState(state);
    updateHeader();
    renderCurrentStage();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderStageNavButtons(stageNum) {
    const prevBtn =
      stageNum > 1
        ? `<button type="button" class="btn btn-secondary btn-sm" data-goto-stage="${stageNum - 1}">← Tahap ${stageNum - 1}</button>`
        : '';
    const nextBtn =
      stageNum < 6
        ? `<button type="button" class="btn btn-primary btn-sm" data-goto-stage="${stageNum + 1}">Seterusnya: Tahap ${stageNum + 1} →</button>`
        : '';
    return `<div class="stage-nav-btns no-print">${prevBtn}${nextBtn}</div>`;
  }

  function renderCurrentStage() {
    const container = document.getElementById('main-content');
    const stage = state.ui.activeStage;
    if (stage === 1) container.innerHTML = renderStage1();
    else if (stage === 2) container.innerHTML = renderStage2();
    else if (stage === 3) container.innerHTML = renderStage3();
    else if (stage === 4) container.innerHTML = renderStage4();
    else if (stage === 5) container.innerHTML = renderStage5();
    else container.innerHTML = renderStage6();

    bindStageEvents(stage);
  }

  /* =========================================================
     TAHAP 1: KONFIGURASI SESI AUDIT & PENENTUAN SAMPEL
     ========================================================= */
  function renderStage1() {
    const { config, departments, ui } = state;
    const { sampling } = analytics;
    const s1Tab = ui.stage1Tab || 'info';
    const lockNote = config.locked
      ? `<div class="alert alert-warn" style="margin-bottom:20px;">Sesi audit ini telah <strong>dikunci</strong> pada ${esc(config.lockedAt || '')}. Buka kunci di Tahap 4 jika ingin mengubah konfigurasi atau markah.</div>`
      : '';

    const deptRows = departments
      .map(
        (d, idx) => `
      <tr>
        <td><strong>${esc(d.id)}</strong></td>
        <td style="min-width:230px;">
          <input type="text" class="dept-input" data-idx="${idx}" data-field="name" value="${esc(d.name)}" style="width:100%;" ${config.locked ? 'disabled' : ''} />
        </td>
        <td class="num" style="width:140px;">
          <input type="number" min="0" class="dept-input" data-idx="${idx}" data-field="targetMortality" value="${Number(d.targetMortality) || 0}" style="width:100%;text-align:right;" ${config.locked ? 'disabled' : ''} />
        </td>
        <td class="num" style="width:140px;">
          <input type="number" min="0" class="dept-input" data-idx="${idx}" data-field="targetMorbidity" value="${Number(d.targetMorbidity) || 0}" style="width:100%;text-align:right;" ${config.locked ? 'disabled' : ''} />
        </td>
        <td class="num"><strong>${(Number(d.targetMortality) || 0) + (Number(d.targetMorbidity) || 0)}</strong></td>
        <td class="center">
          <button type="button" class="btn btn-danger-outline btn-sm btn-del-dept" data-idx="${idx}" ${config.locked ? 'disabled' : ''}>Padam</button>
        </td>
      </tr>
    `
      )
      .join('');

    return `
      <div class="stage-header">
        <div>
          <span class="stage-eyebrow">Tahap 1 daripada 6 • Persediaan &amp; Pensampelan</span>
          <h2>Konfigurasi Sesi Audit, Jumlah Sampel &amp; Pemberat Markah</h2>
          <p>Tetapkan maklumat hospital, jumlah populasi discaj, kuota sampel mengikut jabatan bagi Kes Mati (Mortality) dan Kes Hidup (Morbidity), serta formula pengiraan markah.</p>
        </div>
        ${renderStageNavButtons(1)}
      </div>

      ${lockNote}

      <div class="grid-4" style="margin-bottom:16px;">
        <div class="stat-card">
          <div class="stat-label">Populasi Discaj</div>
          <div class="stat-value">${sampling.totalDischarges.toLocaleString()}</div>
          <div class="stat-sub">Kadar sampel berdaftar: ${sampling.samplingRatePct !== null ? sampling.samplingRatePct + '%' : '—'}</div>
        </div>
        <div class="stat-card mortality">
          <div class="stat-label">Sasaran Kes Mati (Mortality)</div>
          <div class="stat-value">${sampling.targetMortality}</div>
          <div class="stat-sub">${sampling.registeredMortality} rekod didaftarkan</div>
        </div>
        <div class="stat-card morbidity">
          <div class="stat-label">Sasaran Kes Hidup (Morbidity)</div>
          <div class="stat-value">${sampling.targetMorbidity}</div>
          <div class="stat-sub">${sampling.registeredMorbidity} rekod didaftarkan</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Jumlah Sasaran Sampel</div>
          <div class="stat-value">${sampling.targetTotal}</div>
          <div class="stat-sub">${departments.length} jabatan klinikal terlibat</div>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;flex-wrap:wrap;gap:12px;">
        <div class="sub-tabs no-print">
          <button type="button" class="sub-tab ${s1Tab === 'info' ? 'active' : ''}" data-s1-tab="info">1A. Maklumat Sesi &amp; Pemberat Markah</button>
          <button type="button" class="sub-tab ${s1Tab === 'departments' ? 'active' : ''}" data-s1-tab="departments">1B. Jabatan Terlibat &amp; Kuota Sampel (${departments.length})</button>
        </div>
        <span class="help-text">Semua perubahan disimpan secara automatik.</span>
      </div>

      ${
        s1Tab === 'departments'
          ? `
      <section class="card">
        <div class="card-header">
          <h3>Jabatan Terlibat &amp; Agihan Kuota Sampel</h3>
          <span class="help-text">Tetapkan bilangan sampel Kes Mati (Mortality) dan Kes Hidup (Morbidity) bagi setiap jabatan.</span>
        </div>
        <div class="table-wrap" style="margin-bottom:18px;">
          <table>
            <thead>
              <tr>
                <th>Kod</th>
                <th>Nama Jabatan Klinikal</th>
                <th class="num">Sasaran Kes Mati (Mortality)</th>
                <th class="num">Sasaran Kes Hidup (Morbidity)</th>
                <th class="num">Jumlah Kuota</th>
                <th class="center">Tindakan</th>
              </tr>
            </thead>
            <tbody>
              ${deptRows}
            </tbody>
            <tfoot>
              <tr style="background:#f8fafc;font-weight:700;">
                <td colspan="2">JUMLAH SASARAN SAMPEL HOSPITAL</td>
                <td class="num">${sampling.targetMortality}</td>
                <td class="num">${sampling.targetMorbidity}</td>
                <td class="num">${sampling.targetTotal}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <form id="form-add-dept" class="form-grid-3" style="align-items:end;background:#f8fafc;padding:16px;border-radius:10px;border:1px solid var(--border);">
          <div class="field">
            <label for="new-dept-id">Kod Jabatan (cth: ENT)</label>
            <input id="new-dept-id" type="text" maxlength="10" placeholder="ENT" required ${config.locked ? 'disabled' : ''} />
          </div>
          <div class="field">
            <label for="new-dept-name">Nama Jabatan</label>
            <input id="new-dept-name" type="text" placeholder="Otorinolaringologi (ORL)" required ${config.locked ? 'disabled' : ''} />
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:10px;align-items:end;">
            <div class="field">
              <label for="new-dept-mort">Sasaran Mati</label>
              <input id="new-dept-mort" type="number" min="0" value="1" ${config.locked ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label for="new-dept-morb">Sasaran Hidup</label>
              <input id="new-dept-morb" type="number" min="0" value="2" ${config.locked ? 'disabled' : ''} />
            </div>
            <button type="submit" class="btn btn-primary" ${config.locked ? 'disabled' : ''}>+ Tambah</button>
          </div>
        </form>
      </section>`
          : `
      <div class="grid-2">
        <section class="card">
          <div class="card-header">
            <h3>Maklumat Sesi &amp; Populasi Sampel</h3>
          </div>
          <div class="form-grid">
            <div class="field full">
              <label for="cfg-hospital">Nama Hospital</label>
              <input id="cfg-hospital" type="text" value="${esc(config.hospitalName)}" ${config.locked ? 'disabled' : ''} />
            </div>
            <div class="field full">
              <label for="cfg-title">Tajuk / Tempoh Sesi Audit</label>
              <input id="cfg-title" type="text" value="${esc(config.auditTitle)}" ${config.locked ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label for="cfg-start">Tarikh Mula</label>
              <input id="cfg-start" type="date" value="${esc(config.periodStart)}" ${config.locked ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label for="cfg-end">Tarikh Tamat</label>
              <input id="cfg-end" type="date" value="${esc(config.periodEnd)}" ${config.locked ? 'disabled' : ''} />
            </div>
            <div class="field full">
              <label for="cfg-lead">Ketua Auditor / Unit Casemix</label>
              <input id="cfg-lead" type="text" value="${esc(config.leadAuditor)}" ${config.locked ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label for="cfg-discharges">Jumlah Keseluruhan Discaj (Populasi)</label>
              <input id="cfg-discharges" type="number" min="0" value="${Number(config.totalDischarges) || 0}" ${config.locked ? 'disabled' : ''} />
            </div>
            <div class="field">
              <label for="cfg-kpi">Sasaran KPI Markah Hospital (%)</label>
              <input id="cfg-kpi" type="number" min="0" max="100" value="${Number(config.kpiTarget) || 80}" ${config.locked ? 'disabled' : ''} />
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-header">
            <h3>Struktur Pemberat &amp; Kaedah Markah Utama</h3>
          </div>
          <div class="stack">
            <div class="form-grid">
              <div class="field">
                <label for="cfg-w-primary">Pemberat Ketepatan Diagnosis Utama (%)</label>
                <input id="cfg-w-primary" type="number" min="0" max="100" value="${Number(config.primaryWeight)}" ${config.locked ? 'disabled' : ''} />
                <span class="help-text">Keadaan utama menentukan kumpulan asas DRG.</span>
              </div>
              <div class="field">
                <label for="cfg-w-secondary">Pemberat Kesempurnaan Diagnosis Lain (%)</label>
                <input id="cfg-w-secondary" type="number" min="0" max="100" value="${Number(config.secondaryWeight)}" ${config.locked ? 'disabled' : ''} />
                <span class="help-text">Komorbiditi &amp; komplikasi (CC/MCC) menentukan tahap keterukan.</span>
              </div>
            </div>

            <div class="field">
              <label for="cfg-rollup">Kaedah Gabungan Markah Utama (Kes Mati + Kes Hidup)</label>
              <select id="cfg-rollup" ${config.locked ? 'disabled' : ''}>
                <option value="fixed_weights" ${config.rollupMethod === 'fixed_weights' ? 'selected' : ''}>Pemberat Kategori Tetap (cth: 50% Kes Mati + 50% Kes Hidup)</option>
                <option value="sample_weighted" ${config.rollupMethod === 'sample_weighted' ? 'selected' : ''}>Purata Berwajaran Mengikut Bilangan Kes Selesai</option>
              </select>
            </div>

            <div class="form-grid" id="category-weight-row" style="${config.rollupMethod === 'sample_weighted' ? 'opacity:0.5;' : ''}">
              <div class="field">
                <label for="cfg-w-mort">Pemberat Audit Kes Mati (Mortality) (%)</label>
                <input id="cfg-w-mort" type="number" min="0" max="100" value="${Number(config.mortalityWeight)}" ${config.locked || config.rollupMethod === 'sample_weighted' ? 'disabled' : ''} />
              </div>
              <div class="field">
                <label for="cfg-w-morb">Pemberat Audit Kes Hidup (Morbidity) (%)</label>
                <input id="cfg-w-morb" type="number" min="0" max="100" value="${Number(config.morbidityWeight)}" ${config.locked || config.rollupMethod === 'sample_weighted' ? 'disabled' : ''} />
              </div>
            </div>

            <label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;cursor:pointer;">
              <input id="cfg-only-completed" type="checkbox" ${config.includeOnlyCompleted ? 'checked' : ''} ${config.locked ? 'disabled' : ''} />
              Kira hanya rekod berstatus <strong>"Selesai"</strong> dalam markah rasmi (disyorkan).
            </label>

            <div class="formula-box">
              Formula Rekod = (Ketepatan Utama × ${config.primaryWeight}%) + (Kesempurnaan Lain × ${config.secondaryWeight}%)
              <br />
              Formula Utama = ${
                config.rollupMethod === 'sample_weighted'
                  ? 'Purata semua kes (Kes Mati + Kes Hidup) mengikut bilangan sampel selesai'
                  : `(Markah Kes Mati × ${config.mortalityWeight}%) + (Markah Kes Hidup × ${config.morbidityWeight}%)`
              }
            </div>
          </div>
        </section>
      </div>`
      }
    `;
  }

  /* =========================================================
     TAHAP 2: JABATAN TERLIBAT & REKOD PESAKIT
     ========================================================= */
  function renderStage2() {
    const { departments, config, ui } = state;
    const { departmentSummaries, enrichedRecords } = analytics;
    const s2Tab = ui.stage2Tab || 'records';

    const mortTotal = enrichedRecords.filter((e) => e.record.caseType === 'mortality').length;
    const morbTotal = enrichedRecords.filter((e) => e.record.caseType === 'morbidity').length;

    const deptCards = departmentSummaries
      .map((ds) => {
        const pct = Math.min(100, ds.completionVsTarget);
        return `
        <div class="stat-card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong style="font-size:0.92rem;">${esc(ds.dept.name)}</strong>
            <span class="badge badge-todo">${esc(ds.dept.id)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:0.8rem;color:var(--text-muted);margin-bottom:8px;">
            <span>Berdaftar: <strong>${ds.registeredTotal}</strong> / ${ds.targetTotal}</span>
            <span>Selesai: <strong>${ds.completedTotal}</strong> (${ds.completionVsTarget}%)</span>
          </div>
          <div class="progress-track" style="margin-bottom:10px;">
            <div class="progress-fill" style="width:${pct}%"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:0.76rem;margin-bottom:10px;">
            <span style="color:var(--mortality);">Mati: ${ds.registeredMortality}/${ds.targetMortality} (Selesai: ${ds.completedMortality})</span>
            <span style="color:var(--morbidity);">Hidup: ${ds.registeredMorbidity}/${ds.targetMorbidity} (Selesai: ${ds.completedMorbidity})</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm btn-filter-dept" data-dept="${esc(ds.dept.id)}" style="width:100%;">Lihat Rekod Jabatan Ini →</button>
        </div>
      `;
      })
      .join('');

    const filtered = filterRecords(enrichedRecords);

    const rowsHtml = filtered.length
      ? filtered
          .map(({ record, computed }) => {
            const typeBadge =
              record.caseType === CASE_TYPES.MORTALITY
                ? '<span class="badge badge-mortality">Kes Mati (Mortality)</span>'
                : '<span class="badge badge-morbidity">Kes Hidup (Morbidity)</span>';
            return `
          <tr>
            <td class="nowrap"><strong>${esc(record.id)}</strong><br /><small style="color:var(--text-light);">${esc(record.rn)}</small></td>
            <td>${esc(record.patientInitial)}<br /><small style="color:var(--text-light);">${esc(record.doctorName || '—')}</small></td>
            <td>${esc(getDeptName(record.departmentId))}</td>
            <td>${typeBadge}</td>
            <td style="max-width:200px;">
              <div style="font-weight:600;font-size:0.81rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(record.doctorPrimaryDx || '—')}</div>
              <small style="color:var(--text-light);display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Lain: ${esc(record.doctorSecondaryDx || 'Tiada direkod')}</small>
            </td>
            <td class="num">${formatScore(computed.primaryScore)}</td>
            <td class="num">${formatScore(computed.secondaryScore)}</td>
            <td class="num"><strong>${formatScore(computed.compositeScore)}</strong></td>
            <td><span class="badge ${getStatusBadgeClass(record.status)}">${esc(record.status)}</span></td>
            <td>
              <div style="display:flex;gap:5px;">
                <button type="button" class="btn btn-primary btn-sm btn-go-audit" data-id="${esc(record.id)}">Audit</button>
                <button type="button" class="btn btn-secondary btn-sm btn-edit-rec" data-id="${esc(record.id)}" ${config.locked ? 'disabled' : ''}>Edit</button>
                <button type="button" class="btn btn-danger-outline btn-sm btn-del-rec" data-id="${esc(record.id)}" ${config.locked ? 'disabled' : ''}>×</button>
              </div>
            </td>
          </tr>
        `;
          })
          .join('')
      : `<tr><td colspan="10" class="center" style="padding:28px;color:var(--text-light);">Tiada rekod pesakit sepadan dengan penapis. Klik "+ Tambah Rekod Pesakit" untuk mendaftar sampel.</td></tr>`;

    return `
      <div class="stage-header">
        <div>
          <span class="stage-eyebrow">Tahap 2 daripada 6 • Pengumpulan &amp; Carian Rekod</span>
          <h2>Jabatan Terlibat &amp; Senarai Rekod Pesakit (BMR)</h2>
          <p>Cari rekod pesakit dengan pantas mengikut kategori kes, jabatan atau status, serta daftarkan diagnosis asal yang ditulis oleh doktor sebelum pemarkahan.</p>
        </div>
        ${renderStageNavButtons(2)}
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;flex-wrap:wrap;gap:12px;">
        <div class="sub-tabs no-print">
          <button type="button" class="sub-tab ${s2Tab === 'records' ? 'active' : ''}" data-s2-tab="records">Senarai Rekod Pesakit (${enrichedRecords.length})</button>
          <button type="button" class="sub-tab ${s2Tab === 'departments' ? 'active' : ''}" data-s2-tab="departments">Ringkasan Kuota Jabatan (${departments.length})</button>
        </div>
        <button type="button" class="btn btn-teal btn-sm" id="btn-open-add-record" ${config.locked ? 'disabled' : ''}>+ Tambah Rekod Pesakit</button>
      </div>

      ${
        s2Tab === 'departments'
          ? `<div class="grid-3">${deptCards}</div>`
          : `
      <section class="card">
        <div class="card-header">
          <h3>Senarai Rekod Pesakit (${filtered.length} dipaparkan daripada ${enrichedRecords.length})</h3>
          <div class="pill-filter-row">
            <button type="button" class="pill-btn ${ui.filterCaseType === 'all' ? 'active' : ''}" data-pill-type="all">Semua (${enrichedRecords.length})</button>
            <button type="button" class="pill-btn pill-mort ${ui.filterCaseType === 'mortality' ? 'active' : ''}" data-pill-type="mortality">Kes Mati (${mortTotal})</button>
            <button type="button" class="pill-btn pill-morb ${ui.filterCaseType === 'morbidity' ? 'active' : ''}" data-pill-type="morbidity">Kes Hidup (${morbTotal})</button>
          </div>
        </div>

        <div class="filter-bar">
          <div class="filter-group">
            <input type="text" id="f-search" placeholder="Cari No. RN / ID / Doktor / Diagnosis..." value="${esc(ui.searchQuery)}" style="min-width:250px;" />
            <select id="f-dept">
              <option value="all" ${ui.filterDept === 'all' ? 'selected' : ''}>Semua Jabatan</option>
              ${departments.map((d) => `<option value="${esc(d.id)}" ${ui.filterDept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
            </select>
            <select id="f-status">
              <option value="all" ${ui.filterStatus === 'all' ? 'selected' : ''}>Semua Status</option>
              ${STATUS_OPTIONS.map((s) => `<option value="${esc(s.id)}" ${ui.filterStatus === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
            </select>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-filters">Set Semula Penapis</button>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID / No. RN</th>
                <th>Pesakit &amp; Doktor</th>
                <th>Jabatan</th>
                <th>Kategori Kes</th>
                <th>Diagnosis Ditulis Doktor</th>
                <th class="num">Utama</th>
                <th class="num">Lain</th>
                <th class="num">Markah Kes</th>
                <th>Status</th>
                <th>Tindakan</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      </section>`
      }
    `;
  }

  /* =========================================================
     TAHAP 3: RUANG MASUKKAN MARKAH
     ========================================================= */
  function renderStage3() {
    const { ui, config } = state;
    const filtered = filterRecords(analytics.enrichedRecords);

    // Ensure a valid selectedRecordId
    let selectedItem =
      analytics.enrichedRecords.find((e) => e.record.id === ui.selectedRecordId) ||
      filtered[0] ||
      analytics.enrichedRecords[0] ||
      null;

    if (selectedItem && ui.selectedRecordId !== selectedItem.record.id) {
      ui.selectedRecordId = selectedItem.record.id;
    }

    return `
      <div class="stage-header">
        <div>
          <span class="stage-eyebrow">Tahap 3 daripada 6 • Penilaian Klinikal &amp; Pemarkahan</span>
          <h2>Ruang Masukkan Markah Audit Diagnosis</h2>
          <p>Audit setiap kes berdasarkan <strong>Ketepatan Diagnosis Utama</strong> dan <strong>Kesempurnaan Diagnosis Lain</strong> (Komorbiditi &amp; Komplikasi). Anda boleh menggunakan borang rubrik terperinci atau jadual masukkan markah pukal.</p>
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <div class="sub-tabs no-print">
            <button type="button" class="sub-tab ${ui.scoringTab === 'detail' ? 'active' : ''}" data-scoring-tab="detail">Borang Terperinci (Satu Kes)</button>
            <button type="button" class="sub-tab ${ui.scoringTab === 'batch' ? 'active' : ''}" data-scoring-tab="batch">Jadual Masukkan Markah Pantas</button>
          </div>
          ${renderStageNavButtons(3)}
        </div>
      </div>

      ${ui.scoringTab === 'batch' ? renderStage3Batch(filtered) : renderStage3Detail(filtered, selectedItem)}
    `;
  }

  function renderStage3Detail(filtered, selectedItem) {
    const { departments, config } = state;
    const { ui } = state;

    const queueHtml = filtered.length
      ? filtered
          .map(({ record, computed }) => {
            const isSel = selectedItem && selectedItem.record.id === record.id;
            const catTag =
              record.caseType === 'mortality'
                ? '<span class="badge badge-mortality">Mati</span>'
                : '<span class="badge badge-morbidity">Hidup</span>';
            return `
          <button type="button" class="queue-item ${isSel ? 'selected' : ''}" data-select-rec="${esc(record.id)}">
            <div class="queue-item-top">
              <span class="queue-item-title">${esc(record.id)} • ${esc(record.rn)}</span>
              ${catTag}
            </div>
            <div class="queue-item-sub">${esc(getDeptName(record.departmentId))} • ${esc(record.doctorPrimaryDx || 'Tiada diagnosis')}</div>
            <div class="queue-item-top" style="margin-top:2px;">
              <span class="badge ${getStatusBadgeClass(record.status)}">${esc(record.status)}</span>
              <strong style="font-size:0.78rem;color:var(--primary);">${formatScore(computed.compositeScore)}</strong>
            </div>
          </button>
        `;
          })
          .join('')
      : `<div style="padding:18px;text-align:center;color:var(--text-light);">Tiada kes sepadan.</div>`;

    if (!selectedItem) {
      return `
        <div class="card center" style="padding:36px;">
          <h3>Tiada Rekod Pesakit untuk Diaudit</h3>
          <p class="help-text" style="margin:8px 0 14px;">Sila tambah rekod pesakit di Tahap 2 terlebih dahulu.</p>
          <button type="button" class="btn btn-primary" data-goto-stage="2">Pergi ke Tahap 2</button>
        </div>
      `;
    }

    const { record, computed } = selectedItem;
    const pRub = record.primaryRubric || { selection: 0, specificity: 0, concordance: 0 };
    const sRub = record.secondaryRubric || { comorbidity: 0, complication: 0, clarity: 0 };
    const mode = record.scoringMode || 'rubric';
    const disabledAttr = config.locked ? 'disabled' : '';

    const primaryRubricRows = PRIMARY_RUBRIC.map((c) => {
      const val = Number(pRub[c.key]) || 0;
      return `
        <div class="rubric-criterion">
          <div class="rubric-criterion-top">
            <label for="pr-${c.key}">${esc(c.label)}</label>
            <span class="help-text">Maks: ${c.max}</span>
          </div>
          <p class="help-text" style="margin-bottom:6px;">${esc(c.desc)}</p>
          <div class="score-pill-input">
            <input type="range" min="0" max="${c.max}" value="${val}" class="rubric-slider" data-group="primary" data-key="${c.key}" ${disabledAttr} />
            <input id="pr-${c.key}" type="number" min="0" max="${c.max}" value="${val}" class="rubric-num" data-group="primary" data-key="${c.key}" ${disabledAttr} />
          </div>
        </div>
      `;
    }).join('');

    const secondaryRubricRows = SECONDARY_RUBRIC.map((c) => {
      const val = Number(sRub[c.key]) || 0;
      return `
        <div class="rubric-criterion">
          <div class="rubric-criterion-top">
            <label for="sr-${c.key}">${esc(c.label)}</label>
            <span class="help-text">Maks: ${c.max}</span>
          </div>
          <p class="help-text" style="margin-bottom:6px;">${esc(c.desc)}</p>
          <div class="score-pill-input">
            <input type="range" min="0" max="${c.max}" value="${val}" class="rubric-slider" data-group="secondary" data-key="${c.key}" ${disabledAttr} />
            <input id="sr-${c.key}" type="number" min="0" max="${c.max}" value="${val}" class="rubric-num" data-group="secondary" data-key="${c.key}" ${disabledAttr} />
          </div>
        </div>
      `;
    }).join('');

    const issueChecks = ISSUE_TAGS.map((tag) => {
      const checked = (record.issues || []).includes(tag);
      return `
        <label class="issue-tag">
          <input type="checkbox" class="issue-chk" value="${esc(tag)}" ${checked ? 'checked' : ''} ${disabledAttr} />
          <span>${esc(tag)}</span>
        </label>
      `;
    }).join('');

    return `
      <div class="scoring-layout">
        <!-- Left Queue -->
        <aside class="case-queue">
          <div class="case-queue-head">
            <strong style="font-size:0.86rem;">Senarai Kes Audit (${filtered.length})</strong>
            <input type="search" id="q-search" placeholder="Cari No. RN / Doktor / Diagnosis..." value="${esc(ui.searchQuery)}" />
            <select id="q-casetype">
              <option value="all" ${ui.filterCaseType === 'all' ? 'selected' : ''}>Semua (Mati &amp; Hidup)</option>
              <option value="mortality" ${ui.filterCaseType === 'mortality' ? 'selected' : ''}>Kes Mati (Mortality)</option>
              <option value="morbidity" ${ui.filterCaseType === 'morbidity' ? 'selected' : ''}>Kes Hidup (Morbidity)</option>
            </select>
            <select id="q-dept">
              <option value="all" ${ui.filterDept === 'all' ? 'selected' : ''}>Semua Jabatan</option>
              ${departments.map((d) => `<option value="${esc(d.id)}" ${ui.filterDept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
            </select>
          </div>
          <div class="case-queue-list">
            ${queueHtml}
          </div>
        </aside>

        <!-- Right Audit Form -->
        <section class="stack">
          <div class="card">
            <div class="card-header" style="flex-wrap:wrap;">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <h3>${esc(record.id)} — ${esc(record.rn)} (${esc(record.patientInitial)})</h3>
                  ${
                    record.caseType === 'mortality'
                      ? '<span class="badge badge-mortality">Audit Kes Mati (Mortality)</span>'
                      : '<span class="badge badge-morbidity">Audit Kes Hidup (Morbidity)</span>'
                  }
                  <span class="badge ${getStatusBadgeClass(record.status)}">${esc(record.status)}</span>
                </div>
                <p class="help-text" style="margin-top:4px;">
                  Jabatan: <strong>${esc(getDeptName(record.departmentId))}</strong> • Doktor Merawat: <strong>${esc(record.doctorName || '—')}</strong> • Masuk: ${esc(record.admissionDate || '—')} • Discaj/Meninggal: ${esc(record.dischargeDate || '—')}
                </p>
              </div>
              <div style="text-align:right;">
                <div class="help-text">Markah Gabungan Kes</div>
                <div style="display:flex;align-items:center;gap:8px;justify-content:flex-end;">
                  <strong id="live-composite" style="font-size:1.55rem;color:var(--primary);">${formatScore(computed.compositeScore)}</strong>
                  <span id="live-grade" class="badge ${computed.grade.badgeClass}">${computed.grade.grade} (${computed.grade.label})</span>
                </div>
              </div>
            </div>

            <!-- Doctor vs Expected Comparison -->
            <div class="grid-2" style="margin-bottom:14px;">
              <div class="field">
                <label>Diagnosis Utama (Ditulis oleh Doktor)</label>
                <textarea id="aud-doc-primary" rows="2" ${disabledAttr}>${esc(record.doctorPrimaryDx)}</textarea>
              </div>
              <div class="field">
                <label>Diagnosis Utama Sepatutnya (Semakan Auditor / Rekod Klinikal / ICD-10)</label>
                <textarea id="aud-exp-primary" rows="2" placeholder="Masukkan diagnosis utama tepat mengikut nota klinikal..." ${disabledAttr}>${esc(record.expectedPrimaryDx)}</textarea>
              </div>
              <div class="field">
                <label>Diagnosis Lain / Sekunder (Ditulis oleh Doktor)</label>
                <textarea id="aud-doc-secondary" rows="2" ${disabledAttr}>${esc(record.doctorSecondaryDx)}</textarea>
              </div>
              <div class="field">
                <label>Diagnosis Lain Sepatutnya (Komorbiditi &amp; Komplikasi dikenal pasti)</label>
                <textarea id="aud-exp-secondary" rows="2" placeholder="Senaraikan komorbiditi/komplikasi (CC/MCC) sepatutnya..." ${disabledAttr}>${esc(record.expectedSecondaryDx)}</textarea>
              </div>
            </div>

            <!-- Scoring Mode Toggle -->
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 12px;background:#f8fafc;border:1px solid var(--border);border-radius:8px;margin-bottom:14px;">
              <div>
                <strong style="font-size:0.84rem;">Kaedah Pemarkahan Rekod</strong>
                <div class="help-text">Gunakan Rubrik Berstruktur (mengira automatik 3 kriteria) atau masukkan terus markah 0–100%.</div>
              </div>
              <div style="display:flex;gap:8px;align-items:center;">
                <select id="aud-scoring-mode" ${disabledAttr} style="padding:6px 10px;border:1px solid var(--border-strong);border-radius:6px;">
                  <option value="rubric" ${mode === 'rubric' ? 'selected' : ''}>Rubrik Terperinci (Disyorkan)</option>
                  <option value="direct" ${mode === 'direct' ? 'selected' : ''}>Markah Terus (0–100%)</option>
                </select>
              </div>
            </div>

            <!-- Dual Scoring Boxes -->
            <div class="grid-2" style="margin-bottom:16px;">
              <!-- Primary Diagnosis Accuracy -->
              <div class="rubric-box primary-dx">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <div>
                    <h4 style="color:var(--primary);">Bahagian A: Ketepatan Diagnosis Utama</h4>
                    <span class="help-text">Pemberat dalam kes: ${config.primaryWeight}%</span>
                  </div>
                  <strong id="live-primary" style="font-size:1.35rem;color:var(--primary);">${formatScore(computed.primaryScore)}</strong>
                </div>

                ${
                  mode === 'rubric'
                    ? primaryRubricRows
                    : `
                  <div class="rubric-criterion">
                    <label for="direct-primary">Markah Ketepatan Diagnosis Utama (0–100%)</label>
                    <div class="score-pill-input" style="margin-top:8px;">
                      <input type="range" min="0" max="100" value="${computed.primaryScore ?? 0}" id="direct-primary-range" ${disabledAttr} />
                      <input type="number" min="0" max="100" value="${computed.primaryScore ?? ''}" id="direct-primary" placeholder="0-100" ${disabledAttr} />
                    </div>
                  </div>
                `
                }
              </div>

              <!-- Secondary Diagnoses Completeness -->
              <div class="rubric-box secondary-dx">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <div>
                    <h4 style="color:var(--teal);">Bahagian B: Kesempurnaan Diagnosis Lain</h4>
                    <span class="help-text">Pemberat dalam kes: ${config.secondaryWeight}%</span>
                  </div>
                  <strong id="live-secondary" style="font-size:1.35rem;color:var(--teal);">${formatScore(computed.secondaryScore)}</strong>
                </div>

                <div class="form-grid" style="margin-bottom:8px;background:#fff;padding:8px 10px;border:1px solid var(--border);border-radius:6px;">
                  <div class="field">
                    <label for="aud-rec-sec-cnt">Bil. Diagnosis Lain Ditulis Doktor</label>
                    <input id="aud-rec-sec-cnt" type="number" min="0" value="${Number(record.recordedSecondaryCount) || 0}" ${disabledAttr} />
                  </div>
                  <div class="field">
                    <label for="aud-exp-sec-cnt">Bil. Diagnosis Lain Sepatutnya</label>
                    <input id="aud-exp-sec-cnt" type="number" min="0" value="${Number(record.expectedSecondaryCount) || 0}" ${disabledAttr} />
                  </div>
                </div>

                ${
                  mode === 'rubric'
                    ? secondaryRubricRows
                    : `
                  <div class="rubric-criterion">
                    <label for="direct-secondary">Markah Kesempurnaan Diagnosis Lain (0–100%)</label>
                    <div class="score-pill-input" style="margin-top:8px;">
                      <input type="range" min="0" max="100" value="${computed.secondaryScore ?? 0}" id="direct-secondary-range" ${disabledAttr} />
                      <input type="number" min="0" max="100" value="${computed.secondaryScore ?? ''}" id="direct-secondary" placeholder="0-100" ${disabledAttr} />
                    </div>
                  </div>
                `
                }
              </div>
            </div>

            <!-- Issue Tags & Completion Status -->
            <div class="stack">
              <div class="field">
                <label>Isu / Kelemahan Dokumentasi Dikesan (Pilih jika berkaitan)</label>
                <div class="issue-tags">${issueChecks}</div>
              </div>

              <div class="form-grid-3">
                <div class="field" style="grid-column:span 2;">
                  <label for="aud-notes">Catatan &amp; Cadangan Pembetulan kepada Doktor / Jabatan</label>
                  <textarea id="aud-notes" rows="2" placeholder="Tulis rumusan klinikal atau teguran penambahbaikan..." ${disabledAttr}>${esc(record.notes)}</textarea>
                </div>
                <div class="stack" style="gap:8px;">
                  <div class="field">
                    <label for="aud-status">Tahap Penyelesaian Rekod</label>
                    <select id="aud-status" ${disabledAttr}>
                      ${STATUS_OPTIONS.map((s) => `<option value="${esc(s.id)}" ${record.status === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field">
                    <label for="aud-auditor">Nama Auditor</label>
                    <input id="aud-auditor" type="text" value="${esc(record.auditorName || state.config.leadAuditor)}" ${disabledAttr} />
                  </div>
                </div>
              </div>

              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--border);">
                <span class="help-text">Kemaskini terakhir: ${esc(record.updatedAt || 'Belum dikemaskini')}</span>
                <div style="display:flex;gap:8px;">
                  <button type="button" class="btn btn-secondary" id="btn-save-case" ${disabledAttr}>Simpan Rekod</button>
                  <button type="button" class="btn btn-teal" id="btn-mark-done-next" ${disabledAttr}>Tandakan Selesai &amp; Kes Seterusnya →</button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  function renderStage3Batch(filtered) {
    const { departments, config, ui } = state;
    const disabledAttr = config.locked ? 'disabled' : '';

    const rows = filtered
      .map(({ record, computed }) => {
        const catBadge =
          record.caseType === 'mortality'
            ? '<span class="badge badge-mortality">Kes Mati</span>'
            : '<span class="badge badge-morbidity">Kes Hidup</span>';
        return `
        <tr data-batch-id="${esc(record.id)}">
          <td><strong>${esc(record.id)}</strong><br /><small>${esc(record.rn)}</small></td>
          <td>${esc(getDeptName(record.departmentId))}</td>
          <td>${catBadge}</td>
          <td style="max-width:240px;">
            <div style="font-weight:600;font-size:0.81rem;">${esc(record.doctorPrimaryDx || '—')}</div>
            <small style="color:var(--text-light);">${esc(record.doctorSecondaryDx || 'Tiada diagnosis lain')}</small>
          </td>
          <td style="width:125px;">
            <input type="number" min="0" max="100" step="0.5" class="batch-p-input" data-id="${esc(record.id)}" value="${computed.primaryScore ?? ''}" placeholder="0-100" style="width:100%;padding:5px 7px;border:1px solid var(--border-strong);border-radius:5px;text-align:right;" ${disabledAttr} />
          </td>
          <td style="width:125px;">
            <input type="number" min="0" max="100" step="0.5" class="batch-s-input" data-id="${esc(record.id)}" value="${computed.secondaryScore ?? ''}" placeholder="0-100" style="width:100%;padding:5px 7px;border:1px solid var(--border-strong);border-radius:5px;text-align:right;" ${disabledAttr} />
          </td>
          <td class="num"><strong class="batch-comp" data-id="${esc(record.id)}">${formatScore(computed.compositeScore)}</strong></td>
          <td style="width:145px;">
            <select class="batch-status" data-id="${esc(record.id)}" style="width:100%;padding:5px;border:1px solid var(--border-strong);border-radius:5px;" ${disabledAttr}>
              ${STATUS_OPTIONS.map((s) => `<option value="${esc(s.id)}" ${record.status === s.id ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}
            </select>
          </td>
          <td>
            <button type="button" class="btn btn-secondary btn-sm btn-open-detail" data-id="${esc(record.id)}">Rubrik</button>
          </td>
        </tr>
      `;
      })
      .join('');

    return `
      <section class="card">
        <div class="card-header">
          <h3>Jadual Masukkan Markah Pantas (Mod Pukal)</h3>
          <span class="help-text">Masukkan markah 0–100% terus bagi Ketepatan Diagnosis Utama &amp; Kesempurnaan Diagnosis Lain.</span>
        </div>

        <div class="filter-bar">
          <div class="filter-group">
            <select id="b-casetype">
              <option value="all" ${ui.filterCaseType === 'all' ? 'selected' : ''}>Semua Kategori Kes</option>
              <option value="mortality" ${ui.filterCaseType === 'mortality' ? 'selected' : ''}>Kes Mati (Mortality)</option>
              <option value="morbidity" ${ui.filterCaseType === 'morbidity' ? 'selected' : ''}>Kes Hidup (Morbidity)</option>
            </select>
            <select id="b-dept">
              <option value="all" ${ui.filterDept === 'all' ? 'selected' : ''}>Semua Jabatan</option>
              ${departments.map((d) => `<option value="${esc(d.id)}" ${ui.filterDept === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
            </select>
          </div>
          <span class="help-text">Pemberat aktif: Utama ${config.primaryWeight}% + Lain ${config.secondaryWeight}%</span>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID / RN</th>
                <th>Jabatan</th>
                <th>Kategori</th>
                <th>Diagnosis Doktor</th>
                <th class="num">Ketepatan Utama (%)</th>
                <th class="num">Kesempurnaan Lain (%)</th>
                <th class="num">Markah Kes</th>
                <th>Tahap Penyelesaian</th>
                <th>Perincian</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  /* =========================================================
     TAHAP 4: TAHAP PENYELESAIAN AUDIT
     ========================================================= */
  function renderStage4() {
    const { sampling, statusCounts, departmentSummaries, mortalityCategory, morbidityCategory, enrichedRecords } = analytics;
    const { config } = state;

    const deptRows = departmentSummaries
      .map((ds) => {
        const mortDone = `${ds.completedMortality} / ${ds.targetMortality}`;
        const morbDone = `${ds.completedMorbidity} / ${ds.targetMorbidity}`;
        const statusText = ds.quotaMet
          ? '<span class="badge badge-done">Kuota Lengkap</span>'
          : ds.completedTotal > 0
            ? '<span class="badge badge-progress">Dalam Proses</span>'
            : '<span class="badge badge-todo">Belum Mula</span>';

        return `
        <tr>
          <td><strong>${esc(ds.dept.name)}</strong> (${esc(ds.dept.id)})</td>
          <td class="center">${mortDone}</td>
          <td class="center">${morbDone}</td>
          <td class="num">${ds.registeredTotal} / ${ds.targetTotal}</td>
          <td class="num"><strong>${ds.completedTotal} / ${ds.targetTotal}</strong></td>
          <td style="width:180px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <div class="progress-track" style="flex:1;">
                <div class="progress-fill ${ds.completionVsTarget < 50 ? 'warn' : ''}" style="width:${Math.min(100, ds.completionVsTarget)}%;"></div>
              </div>
              <strong style="font-size:0.78rem;width:44px;text-align:right;">${ds.completionVsTarget}%</strong>
            </div>
          </td>
          <td class="center">${statusText}</td>
        </tr>
      `;
      })
      .join('');

    const pendingCases = enrichedRecords.filter((e) => e.record.status !== 'Selesai');
    const pendingRows = pendingCases.length
      ? pendingCases
          .map(
            ({ record }) => `
        <tr>
          <td class="nowrap"><strong>${esc(record.id)}</strong> <small>(${esc(record.rn)})</small></td>
          <td>${esc(getDeptName(record.departmentId))}</td>
          <td>${record.caseType === 'mortality' ? '<span class="badge badge-mortality">Kes Mati</span>' : '<span class="badge badge-morbidity">Kes Hidup</span>'}</td>
          <td>${esc(record.doctorPrimaryDx || '—')}</td>
          <td><span class="badge ${getStatusBadgeClass(record.status)}">${esc(record.status)}</span></td>
          <td><button type="button" class="btn btn-primary btn-sm btn-go-audit" data-id="${esc(record.id)}">Lengkapkan</button></td>
        </tr>
      `
          )
          .join('')
      : `<tr><td colspan="6" class="center" style="padding:20px;color:var(--success);font-weight:600;">Semua rekod pesakit yang berdaftar telah selesai diaudit!</td></tr>`;

    return `
      <div class="stage-header">
        <div>
          <span class="stage-eyebrow">Tahap 4 daripada 6 • Pemantauan &amp; Pengesahan</span>
          <h2>Tahap Penyelesaian &amp; Pematuhan Kuota Sampel</h2>
          <p>Semak kemajuan proses audit merentas jabatan dan kategori kes sebelum mengesahkan serta mengunci markah muktamad hospital.</p>
        </div>
        ${renderStageNavButtons(4)}
      </div>

      <div class="grid-3" style="margin-bottom:16px;">
        <div class="stat-card">
          <div class="stat-label">Penyelesaian Keseluruhan (vs Sasaran)</div>
          <div class="stat-value">${sampling.overallCompletionVsTarget}%</div>
          <div class="progress-track" style="margin:6px 0;"><div class="progress-fill" style="width:${Math.min(100, sampling.overallCompletionVsTarget)}%;"></div></div>
          <div class="stat-sub">${sampling.completedTotal} selesai daripada ${sampling.targetTotal} sasaran (${sampling.registeredTotal} berdaftar)</div>
        </div>

        <div class="stat-card mortality">
          <div class="stat-label">Penyelesaian Kes Mati (Mortality)</div>
          <div class="stat-value">${mortalityCategory.completionVsTarget}%</div>
          <div class="progress-track" style="margin:6px 0;"><div class="progress-fill mortality" style="width:${Math.min(100, mortalityCategory.completionVsTarget)}%;"></div></div>
          <div class="stat-sub">${mortalityCategory.completed} selesai daripada ${mortalityCategory.target} sasaran (${mortalityCategory.registered} berdaftar)</div>
        </div>

        <div class="stat-card morbidity">
          <div class="stat-label">Penyelesaian Kes Hidup (Morbidity)</div>
          <div class="stat-value">${morbidityCategory.completionVsTarget}%</div>
          <div class="progress-track" style="margin:6px 0;"><div class="progress-fill morbidity" style="width:${Math.min(100, morbidityCategory.completionVsTarget)}%;"></div></div>
          <div class="stat-sub">${morbidityCategory.completed} selesai daripada ${morbidityCategory.target} sasaran (${morbidityCategory.registered} berdaftar)</div>
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:16px;">
        <div class="stat-card"><div class="stat-label">Belum Mula</div><div class="stat-value">${statusCounts['Belum Mula']}</div></div>
        <div class="stat-card"><div class="stat-label">Sedang Diaudit</div><div class="stat-value">${statusCounts['Sedang Diaudit']}</div></div>
        <div class="stat-card"><div class="stat-label">Dalam Semakan</div><div class="stat-value">${statusCounts['Semakan']}</div></div>
        <div class="stat-card"><div class="stat-label">Selesai Diaudit</div><div class="stat-value" style="color:var(--success);">${statusCounts['Selesai']}</div></div>
      </div>

      <section class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h3>Tahap Penyelesaian Mengikut Jabatan Terlibat</h3>
          <button type="button" class="btn ${config.locked ? 'btn-secondary' : 'btn-teal'} btn-sm" id="btn-toggle-lock">
            ${config.locked ? '🔓 Buka Kunci Audit' : '🔒 Sahkan & Kunci Sesi Audit'}
          </button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Jabatan Klinikal</th>
                <th class="center">Kes Mati (Selesai/Sasaran)</th>
                <th class="center">Kes Hidup (Selesai/Sasaran)</th>
                <th class="num">Berdaftar / Sasaran</th>
                <th class="num">Selesai / Sasaran</th>
                <th>Kemajuan (%)</th>
                <th class="center">Status Kuota</th>
              </tr>
            </thead>
            <tbody>${deptRows}</tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h3>Senarai Kes Belum Selesai (${pendingCases.length} kes)</h3>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID / RN</th>
                <th>Jabatan</th>
                <th>Kategori</th>
                <th>Diagnosis Utama Doktor</th>
                <th>Status</th>
                <th>Tindakan</th>
              </tr>
            </thead>
            <tbody>${pendingRows}</tbody>
          </table>
        </div>
      </section>
    `;
  }

  /* =========================================================
     TAHAP 5: JUMLAH MARKAH BERLAPIS → MARKAH UTAMA
     ========================================================= */
  function renderStage5() {
    const { config } = state;
    const { enrichedRecords, departmentSummaries, mortalityCategory, morbidityCategory, finalResult, sampling } = analytics;
    const countedCases = enrichedRecords.filter((e) => e.counted);

    const caseRows = countedCases.length
      ? countedCases
          .map(
            ({ record, computed }) => `
        <tr>
          <td><strong>${esc(record.id)}</strong> <small>(${esc(record.rn)})</small></td>
          <td>${esc(getDeptName(record.departmentId))}</td>
          <td>${record.caseType === 'mortality' ? '<span class="badge badge-mortality">Kes Mati</span>' : '<span class="badge badge-morbidity">Kes Hidup</span>'}</td>
          <td class="num">${formatScore(computed.primaryScore)}</td>
          <td class="num">${formatScore(computed.secondaryScore)}</td>
          <td class="num"><strong>${formatScore(computed.compositeScore)}</strong></td>
          <td class="center"><span class="badge ${computed.grade.badgeClass}">${computed.grade.grade}</span></td>
        </tr>
      `
          )
          .join('')
      : `<tr><td colspan="7" class="center" style="padding:18px;color:var(--text-light);">Belum ada kes yang layak dikira. Lengkapkan pemarkahan di Tahap 3.</td></tr>`;

    const deptLayerRows = departmentSummaries
      .map(
        (ds) => `
      <tr>
        <td><strong>${esc(ds.dept.name)}</strong></td>
        <td class="num">${ds.mortality.count}</td>
        <td class="num">${formatScore(ds.mortality.avgPrimary)}</td>
        <td class="num">${formatScore(ds.mortality.avgSecondary)}</td>
        <td class="num" style="color:var(--mortality);font-weight:700;">${formatScore(ds.mortality.avgComposite)}</td>
        <td class="num">${ds.morbidity.count}</td>
        <td class="num">${formatScore(ds.morbidity.avgPrimary)}</td>
        <td class="num">${formatScore(ds.morbidity.avgSecondary)}</td>
        <td class="num" style="color:var(--morbidity);font-weight:700;">${formatScore(ds.morbidity.avgComposite)}</td>
        <td class="num"><strong>${formatScore(ds.overall.avgComposite)}</strong></td>
      </tr>
    `
      )
      .join('');

    const kpiBadge =
      finalResult.kpiDelta === null
        ? 'Belum dinilai'
        : finalResult.kpiDelta >= 0
          ? `Melepasi KPI (+${finalResult.kpiDelta.toFixed(1)}%)`
          : `Di Bawah KPI (${finalResult.kpiDelta.toFixed(1)}%)`;

    const rollupFormulaDetail =
      config.rollupMethod === 'sample_weighted'
        ? `Kaedah Purata Berwajaran Kes: (${mortalityCategory.count} Kes Mati × ${formatScore(mortalityCategory.avgComposite)} + ${morbidityCategory.count} Kes Hidup × ${formatScore(morbidityCategory.avgComposite)}) ÷ ${sampling.countedTotal} kes = ${formatScore(finalResult.mainScore)}`
        : `Kaedah Pemberat Kategori: (${formatScore(mortalityCategory.avgComposite)} × ${finalResult.usedWeights.mortality}%) + (${formatScore(morbidityCategory.avgComposite)} × ${finalResult.usedWeights.morbidity}%) = ${formatScore(finalResult.mainScore)}`;

    return `
      <div class="stage-header">
        <div>
          <span class="stage-eyebrow">Tahap 5 daripada 6 • Pengiraan Berlapis (Lapis 1 → Lapis 4)</span>
          <h2>Pengiraan Jumlah Markah Satu Lapis ke Satu Lapis → Markah Utama</h2>
          <p>Telusuri bagaimana setiap markah rekod individu digabungkan di peringkat Jabatan, kemudian Kategori Kes Mati &amp; Kes Hidup, sehingga terhasil <strong>Markah Utama Audit Casemix Hospital</strong>.</p>
        </div>
        ${renderStageNavButtons(5)}
      </div>

      <div class="layer-stack">
        <!-- LAPISAN 1 -->
        <section class="layer-card">
          <span class="layer-tag">Lapisan 1 • Markah Rekod Pesakit Individu (${countedCases.length} kes dikira)</span>
          <p class="help-text" style="margin-bottom:10px;">
            Setiap rekod pesakit dikira menggunakan formula: <strong>(Ketepatan Diagnosis Utama × ${config.primaryWeight}%) + (Kesempurnaan Diagnosis Lain × ${config.secondaryWeight}%)</strong>.
          </p>
          <div class="table-wrap" style="max-height:280px;overflow-y:auto;">
            <table>
              <thead>
                <tr>
                  <th>ID / No. RN</th>
                  <th>Jabatan</th>
                  <th>Kategori</th>
                  <th class="num">Ketepatan Utama (${config.primaryWeight}%)</th>
                  <th class="num">Kesempurnaan Lain (${config.secondaryWeight}%)</th>
                  <th class="num">Markah Kes</th>
                  <th class="center">Gred</th>
                </tr>
              </thead>
              <tbody>${caseRows}</tbody>
            </table>
          </div>
        </section>

        <div class="layer-connector">↓ Digabungkan mengikut Jabatan &amp; Kategori Kes ↓</div>

        <!-- LAPISAN 2 -->
        <section class="layer-card">
          <span class="layer-tag">Lapisan 2 • Purata Markah Peringkat Jabatan × Kategori</span>
          <p class="help-text" style="margin-bottom:10px;">
            Memaparkan purata Ketepatan Diagnosis Utama dan Kesempurnaan Diagnosis Lain bagi setiap jabatan secara berasingan untuk Kes Mati (Mortality) dan Kes Hidup (Morbidity).
          </p>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th rowspan="2">Jabatan Terlibat</th>
                  <th colspan="4" class="center" style="background:var(--mortality-bg);color:var(--mortality);">Audit Kes Mati (Mortality)</th>
                  <th colspan="4" class="center" style="background:var(--morbidity-bg);color:var(--morbidity);">Audit Kes Hidup (Morbidity)</th>
                  <th rowspan="2" class="num">Purata Jabatan</th>
                </tr>
                <tr>
                  <th class="num">Bil.</th>
                  <th class="num">Utama</th>
                  <th class="num">Lain</th>
                  <th class="num">Markah</th>
                  <th class="num">Bil.</th>
                  <th class="num">Utama</th>
                  <th class="num">Lain</th>
                  <th class="num">Markah</th>
                </tr>
              </thead>
              <tbody>${deptLayerRows}</tbody>
            </table>
          </div>
        </section>

        <div class="layer-connector">↓ Digabungkan mengikut Kategori Audit Hospital ↓</div>

        <!-- LAPISAN 3 -->
        <section class="layer-card">
          <span class="layer-tag">Lapisan 3 • Jumlah Markah Kategori Audit (Kes Mati vs Kes Hidup)</span>
          <div class="grid-2">
            <div class="stat-card mortality">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="stat-label" style="color:var(--mortality);">Audit Kes Mati (Mortality)</span>
                <span class="badge ${mortalityCategory.grade.badgeClass}">Gred ${mortalityCategory.grade.grade}</span>
              </div>
              <div class="stat-value" style="color:var(--mortality);">${formatScore(mortalityCategory.avgComposite)}</div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid var(--mortality-border);font-size:0.82rem;">
                <div>Ketepatan Diagnosis Utama: <strong>${formatScore(mortalityCategory.avgPrimary)}</strong></div>
                <div>Kesempurnaan Diagnosis Lain: <strong>${formatScore(mortalityCategory.avgSecondary)}</strong></div>
                <div>Bil. Kes Dinilai: <strong>${mortalityCategory.count} / ${mortalityCategory.target}</strong></div>
                <div>Sumbangan Pemberat: <strong>${finalResult.usedWeights.mortality}%</strong></div>
              </div>
            </div>

            <div class="stat-card morbidity">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="stat-label" style="color:var(--morbidity);">Audit Kes Hidup (Morbidity)</span>
                <span class="badge ${morbidityCategory.grade.badgeClass}">Gred ${morbidityCategory.grade.grade}</span>
              </div>
              <div class="stat-value" style="color:var(--morbidity);">${formatScore(morbidityCategory.avgComposite)}</div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid var(--morbidity-border);font-size:0.82rem;">
                <div>Ketepatan Diagnosis Utama: <strong>${formatScore(morbidityCategory.avgPrimary)}</strong></div>
                <div>Kesempurnaan Diagnosis Lain: <strong>${formatScore(morbidityCategory.avgSecondary)}</strong></div>
                <div>Bil. Kes Dinilai: <strong>${morbidityCategory.count} / ${morbidityCategory.target}</strong></div>
                <div>Sumbangan Pemberat: <strong>${finalResult.usedWeights.morbidity}%</strong></div>
              </div>
            </div>
          </div>
        </section>

        <div class="layer-connector">↓ Pengiraan Muktamad ↓</div>

        <!-- LAPISAN 4: MARKAH UTAMA -->
        <section class="final-banner">
          <div>
            <span class="badge" style="background:var(--primary-soft);color:var(--primary-dark);border:1px solid #bae6fd;margin-bottom:10px;">LAPISAN 4 • KEPUTUSAN MUKTAMAD HOSPITAL</span>
            <h3 style="font-size:1.45rem;margin-bottom:8px;color:#0c4a6e;">Markah Utama Audit Hospital Baling</h3>
            <p style="color:var(--text-muted);font-size:0.88rem;max-width:650px;">
              Purata Keseluruhan Ketepatan Diagnosis Utama: <strong style="color:#0f172a;">${formatScore(finalResult.mainPrimaryAvg)}</strong> &nbsp;|&nbsp;
              Purata Keseluruhan Kesempurnaan Diagnosis Lain: <strong style="color:#0f172a;">${formatScore(finalResult.mainSecondaryAvg)}</strong>
            </p>
            <div class="formula-box" style="margin-top:14px;">
              ${esc(rollupFormulaDetail)}
            </div>
          </div>
          <div class="final-score-big">
            <div style="font-size:0.76rem;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:var(--primary-dark);">Markah Utama</div>
            <div class="score-digits">${formatScore(finalResult.mainScore)}</div>
            <div style="margin-top:8px;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
              <span class="badge ${finalResult.grade.badgeClass}">Gred ${finalResult.grade.grade} — ${finalResult.grade.label}</span>
              <span class="badge badge-todo">${kpiBadge}</span>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  /* =========================================================
     TAHAP 6: ANALISIS MARKAH & LAPORAN EKSEKUTIF
     ========================================================= */
  function renderStage6() {
    const { config } = state;
    const {
      departmentSummaries,
      mortalityCategory,
      morbidityCategory,
      finalResult,
      gradeDistribution,
      issueBreakdown,
      insights,
      sampling,
    } = analytics;

    const rankedDepts = [...departmentSummaries]
      .filter((d) => d.overall.avgComposite !== null)
      .sort((a, b) => b.overall.avgComposite - a.overall.avgComposite);

    const rankingRows = rankedDepts.length
      ? rankedDepts
          .map((ds, idx) => {
            const gap = round1(ds.overall.avgComposite - finalResult.kpiTarget);
            const actionText =
              ds.overall.avgComposite >= 85
                ? 'Kekalkan amalan terbaik & jadikan penanda aras.'
                : ds.overall.avgComposite >= finalResult.kpiTarget
                  ? 'Perkemas pengisian diagnosis sekunder (CC/MCC).'
                  : 'Perlu CME dokumentasi Casemix & semakan berkala pakar.';
            return `
          <tr>
            <td class="center"><strong>#${idx + 1}</strong></td>
            <td><strong>${esc(ds.dept.name)}</strong></td>
            <td class="num">${formatScore(ds.mortality.avgComposite)}</td>
            <td class="num">${formatScore(ds.morbidity.avgComposite)}</td>
            <td class="num"><strong>${formatScore(ds.overall.avgComposite)}</strong></td>
            <td class="num" style="color:${gap >= 0 ? 'var(--success)' : 'var(--danger)'};font-weight:700;">${gap >= 0 ? '+' : ''}${gap.toFixed(1)}%</td>
            <td><span class="badge ${ds.overall.grade.badgeClass}">${ds.overall.grade.grade} (${ds.overall.grade.label})</span></td>
            <td>${esc(actionText)}</td>
          </tr>
        `;
          })
          .join('')
      : `<tr><td colspan="8" class="center" style="padding:18px;">Tiada data jabatan dinilai.</td></tr>`;

    const issueRows = issueBreakdown.length
      ? issueBreakdown
          .map(
            (item) => `
        <div style="margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;font-size:0.83rem;margin-bottom:4px;">
            <span>${esc(item.issue)}</span>
            <strong>${item.count} kes</strong>
          </div>
          <div class="progress-track">
            <div class="progress-fill warn" style="width:${Math.min(100, (item.count / Math.max(1, sampling.registeredTotal)) * 100)}%;"></div>
          </div>
        </div>
      `
          )
          .join('')
      : '<p class="help-text">Tiada isu dokumentasi direkodkan setakat ini.</p>';

    const insightsHtml = insights
      .map(
        (ins) => `
      <div class="insight-item ${ins.type}">
        <strong style="display:block;font-size:0.86rem;margin-bottom:2px;">${esc(ins.title)}</strong>
        <span style="font-size:0.82rem;color:var(--text-muted);">${esc(ins.text)}</span>
      </div>
    `
      )
      .join('');

    return `
      <!-- Official Print Header -->
      <div class="print-only" style="margin-bottom:18px;border-bottom:2px solid #0369a1;padding-bottom:10px;">
        <h1 style="font-size:1.3rem;">SISTEM AUDIT HOSPITAL BALING — LAPORAN RASMI AUDIT CASEMIX</h1>
        <p>${esc(config.hospitalName)} • ${esc(config.auditTitle)}</p>
        <p>Tempoh: ${esc(config.periodStart)} hingga ${esc(config.periodEnd)} • Ketua Auditor: ${esc(config.leadAuditor)}</p>
      </div>

      <div class="stage-header">
        <div>
          <span class="stage-eyebrow">Tahap 6 daripada 6 • Analisis &amp; Laporan Eksekutif</span>
          <h2>Analisis Markah, Jurang Dokumentasi &amp; Pelan Penambahbaikan</h2>
          <p>Penilaian perbandingan prestasi jabatan, analisis jurang Ketepatan Diagnosis Utama berbanding Kesempurnaan Diagnosis Lain, kekerapan ralat klinikal serta laporan boleh cetak.</p>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm no-print" id="btn-stage6-csv">Eksport CSV</button>
          <button type="button" class="btn btn-primary btn-sm no-print" id="btn-stage6-print">Cetak Laporan Rasmi</button>
          ${renderStageNavButtons(6)}
        </div>
      </div>

      <!-- Summary KPI Strip -->
      <div class="grid-4" style="margin-bottom:16px;">
        <div class="stat-card main-score">
          <div class="stat-label">Markah Utama Casemix</div>
          <div class="stat-value">${formatScore(finalResult.mainScore)}</div>
          <div class="stat-sub">Gred ${finalResult.grade.grade} (${finalResult.grade.label}) • KPI ${finalResult.kpiTarget}%</div>
        </div>
        <div class="stat-card mortality">
          <div class="stat-label">Audit Kes Mati (Mortality)</div>
          <div class="stat-value">${formatScore(mortalityCategory.avgComposite)}</div>
          <div class="stat-sub">Utama: ${formatScore(mortalityCategory.avgPrimary)} | Lain: ${formatScore(mortalityCategory.avgSecondary)}</div>
        </div>
        <div class="stat-card morbidity">
          <div class="stat-label">Audit Kes Hidup (Morbidity)</div>
          <div class="stat-value">${formatScore(morbidityCategory.avgComposite)}</div>
          <div class="stat-sub">Utama: ${formatScore(morbidityCategory.avgPrimary)} | Lain: ${formatScore(morbidityCategory.avgSecondary)}</div>
        </div>
        <div class="stat-card">
          <div class="stat-label">Sampel &amp; Penyelesaian</div>
          <div class="stat-value">${sampling.completedTotal} / ${sampling.targetTotal}</div>
          <div class="stat-sub">Penyelesaian: ${sampling.overallCompletionVsTarget}%</div>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:16px;">
        <section class="card">
          <div class="card-header">
            <h3>Perbandingan Markah Jabatan (Kes Mati vs Kes Hidup)</h3>
          </div>
          ${renderDeptBarChart(departmentSummaries, config.kpiTarget)}
        </section>

        <section class="card">
          <div class="card-header">
            <h3>Analisis Jurang: Ketepatan Utama vs Kesempurnaan Lain</h3>
          </div>
          ${renderComponentComparisonChart(analytics)}
          <div class="alert alert-info" style="margin-top:8px;">
            <strong>Tafsiran Casemix:</strong> Diagnosis Utama yang tepat memastikan kumpulan DRG asas betul, manakala Diagnosis Lain yang sempurna (CC/MCC) memastikan tahap keterukan penyakit dan pembiayaan/kos rawatan hospital tidak terkurang nilai.
          </div>
        </section>
      </div>

      <div class="grid-2" style="margin-bottom:16px;">
        <section class="card">
          <div class="card-header">
            <h3>Taburan Gred Pencapaian Kes</h3>
          </div>
          ${renderGradeDonut(gradeDistribution)}
        </section>

        <section class="card">
          <div class="card-header">
            <h3>Kekerapan Isu &amp; Kelemahan Dokumentasi Doktor</h3>
          </div>
          ${issueRows}
        </section>
      </div>

      <section class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <h3>Kedudukan Prestasi Jabatan &amp; Cadangan Tindakan</h3>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th class="center">Kedudukan</th>
                <th>Jabatan</th>
                <th class="num">Kes Mati</th>
                <th class="num">Kes Hidup</th>
                <th class="num">Markah Jabatan</th>
                <th class="num">Jurang vs KPI</th>
                <th>Gred</th>
                <th>Tindakan Disyorkan</th>
              </tr>
            </thead>
            <tbody>${rankingRows}</tbody>
          </table>
        </div>
      </section>

      <section class="card">
        <div class="card-header">
          <h3>Rumusan Analisis Automatik &amp; Penemuan Utama</h3>
        </div>
        <div class="insight-list">${insightsHtml}</div>
      </section>

      <!-- Print Sign-off -->
      <div class="print-only" style="margin-top:28px;display:grid;grid-template-columns:1fr 1fr;gap:40px;">
        <div>
          <p>Disediakan oleh:</p>
          <br /><br />
          <p>____________________________________</p>
          <p><strong>${esc(config.leadAuditor)}</strong><br />Ketua Unit Casemix Hospital</p>
        </div>
        <div>
          <p>Disahkan oleh:</p>
          <br /><br />
          <p>____________________________________</p>
          <p><strong>Pengarah Hospital / Timbalan Pengarah (Perubatan)</strong><br />${esc(config.hospitalName)}</p>
        </div>
      </div>
    `;
  }

  /* =========================================================
     HELPERS: FILTER & MODALS
     ========================================================= */
  function filterRecords(enrichedRecords) {
    const { filterCaseType, filterDept, filterStatus, searchQuery } = state.ui;
    const q = (searchQuery || '').trim().toLowerCase();

    return enrichedRecords.filter(({ record }) => {
      if (filterCaseType !== 'all' && record.caseType !== filterCaseType) return false;
      if (filterDept !== 'all' && record.departmentId !== filterDept) return false;
      if (filterStatus !== 'all' && record.status !== filterStatus) return false;
      if (q) {
        const haystack = [
          record.id,
          record.rn,
          record.patientInitial,
          record.doctorName,
          record.doctorPrimaryDx,
          record.doctorSecondaryDx,
          getDeptName(record.departmentId),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  function openRecordModal(existingId = null) {
    const existing = existingId ? state.records.find((r) => r.id === existingId) : null;
    const isEdit = Boolean(existing);

    const rec = existing || {
      id: generateNextId(state.records, 'morbidity'),
      rn: '',
      patientInitial: '',
      departmentId: state.departments[0]?.id || 'MED',
      caseType: 'morbidity',
      admissionDate: '',
      dischargeDate: '',
      doctorName: '',
      doctorPrimaryDx: '',
      doctorSecondaryDx: '',
      expectedSecondaryCount: 0,
      recordedSecondaryCount: 0,
    };

    const modalTitle = document.getElementById('modal-title');
    const modalBody = document.getElementById('modal-body');
    modalTitle.textContent = isEdit ? `Kemaskini Maklumat Rekod (${rec.id})` : 'Tambah Rekod Pesakit Baharu (Sampel Audit)';

    modalBody.innerHTML = `
      <form id="form-record-modal" class="form-grid">
        <div class="field">
          <label for="m-casetype">Kategori Audit Kes</label>
          <select id="m-casetype" ${isEdit ? 'disabled' : ''}>
            <option value="mortality" ${rec.caseType === 'mortality' ? 'selected' : ''}>Audit Kes Mati (Mortality)</option>
            <option value="morbidity" ${rec.caseType === 'morbidity' ? 'selected' : ''}>Audit Kes Hidup (Morbidity)</option>
          </select>
        </div>
        <div class="field">
          <label for="m-dept">Jabatan Klinikal</label>
          <select id="m-dept">
            ${state.departments.map((d) => `<option value="${esc(d.id)}" ${rec.departmentId === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="m-rn">No. Pendaftaran Pesakit (RN)</label>
          <input id="m-rn" type="text" required placeholder="cth: RN-26-12004" value="${esc(rec.rn)}" />
        </div>
        <div class="field">
          <label for="m-initial">Inisial / Umur / Jantina Pesakit</label>
          <input id="m-initial" type="text" required placeholder="cth: A.H. (57/L)" value="${esc(rec.patientInitial)}" />
        </div>
        <div class="field">
          <label for="m-adm">Tarikh Masuk Wad</label>
          <input id="m-adm" type="date" value="${esc(rec.admissionDate)}" />
        </div>
        <div class="field">
          <label for="m-dis">Tarikh Discaj / Meninggal</label>
          <input id="m-dis" type="date" value="${esc(rec.dischargeDate)}" />
        </div>
        <div class="field full">
          <label for="m-doc">Nama Doktor Merawat / Menulis Diagnosis</label>
          <input id="m-doc" type="text" placeholder="cth: Dr. Amirul" value="${esc(rec.doctorName)}" />
        </div>
        <div class="field full">
          <label for="m-dx1">Diagnosis Utama Ditulis oleh Doktor (beserta kod ICD-10 jika ada)</label>
          <textarea id="m-dx1" rows="2" required placeholder="cth: Acute Exacerbation of COPD (J44.1)">${esc(rec.doctorPrimaryDx)}</textarea>
        </div>
        <div class="field full">
          <label for="m-dx2">Diagnosis Lain / Sekunder Ditulis oleh Doktor</label>
          <textarea id="m-dx2" rows="2" placeholder="cth: Essential Hypertension (I10), Type 2 DM (E11.9)">${esc(rec.doctorSecondaryDx)}</textarea>
        </div>
        <div class="field full" style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
          <button type="button" class="btn btn-secondary" id="m-cancel">Batal</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Simpan Perubahan' : 'Daftar Rekod &amp; Audit'}</button>
        </div>
      </form>
    `;

    document.getElementById('modal-backdrop').classList.remove('hidden');

    document.getElementById('m-cancel').onclick = closeModal;
    document.getElementById('form-record-modal').onsubmit = (e) => {
      e.preventDefault();
      const caseType = document.getElementById('m-casetype').value;
      const payload = {
        departmentId: document.getElementById('m-dept').value,
        rn: document.getElementById('m-rn').value.trim(),
        patientInitial: document.getElementById('m-initial').value.trim(),
        admissionDate: document.getElementById('m-adm').value,
        dischargeDate: document.getElementById('m-dis').value,
        doctorName: document.getElementById('m-doc').value.trim(),
        doctorPrimaryDx: document.getElementById('m-dx1').value.trim(),
        doctorSecondaryDx: document.getElementById('m-dx2').value.trim(),
      };

      if (isEdit) {
        Object.assign(existing, payload);
        showToast(`Rekod ${existing.id} dikemaskini.`);
      } else {
        const newId = generateNextId(state.records, caseType);
        state.records.push({
          id: newId,
          caseType,
          ...payload,
          expectedPrimaryDx: '',
          expectedSecondaryDx: '',
          expectedSecondaryCount: 0,
          recordedSecondaryCount: payload.doctorSecondaryDx ? payload.doctorSecondaryDx.split(',').length : 0,
          scoringMode: 'rubric',
          primaryRubric: { selection: 0, specificity: 0, concordance: 0 },
          secondaryRubric: { comorbidity: 0, complication: 0, clarity: 0 },
          primaryScore: null,
          secondaryScore: null,
          issues: [],
          notes: '',
          status: 'Belum Mula',
          auditorName: state.config.leadAuditor,
          updatedAt: '',
        });
        state.ui.selectedRecordId = newId;
        showToast(`Rekod ${newId} berjaya didaftarkan.`);
      }

      closeModal();
      persistAndRefresh();
    };
  }

  function closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
  }

  /* =========================================================
     EVENT BINDING PER STAGE
     ========================================================= */
  function bindStageEvents(stage) {
    // Stage next/prev buttons
    document.querySelectorAll('[data-goto-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setStage(Number(btn.getAttribute('data-goto-stage')));
      });
    });

    if (stage === 1) bindStage1Events();
    else if (stage === 2) bindStage2Events();
    else if (stage === 3) bindStage3Events();
    else if (stage === 4) bindStage4Events();
    else if (stage === 6) bindStage6Events();
  }

  function bindStage1Events() {
    document.querySelectorAll('[data-s1-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.stage1Tab = btn.getAttribute('data-s1-tab');
        saveState(state);
        renderCurrentStage();
      });
    });

    const cfg = state.config;
    const bindInput = (id, key, isNum = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => {
        cfg[key] = isNum ? Math.max(0, Number(el.value) || 0) : el.value;
        persistAndRefresh();
      });
    };

    bindInput('cfg-hospital', 'hospitalName');
    bindInput('cfg-title', 'auditTitle');
    bindInput('cfg-start', 'periodStart');
    bindInput('cfg-end', 'periodEnd');
    bindInput('cfg-lead', 'leadAuditor');
    bindInput('cfg-discharges', 'totalDischarges', true);
    bindInput('cfg-kpi', 'kpiTarget', true);

    const wP = document.getElementById('cfg-w-primary');
    const wS = document.getElementById('cfg-w-secondary');
    if (wP && wS) {
      wP.addEventListener('change', () => {
        const val = clamp(Number(wP.value) || 0, 0, 100);
        cfg.primaryWeight = val;
        cfg.secondaryWeight = 100 - val;
        persistAndRefresh();
      });
      wS.addEventListener('change', () => {
        const val = clamp(Number(wS.value) || 0, 0, 100);
        cfg.secondaryWeight = val;
        cfg.primaryWeight = 100 - val;
        persistAndRefresh();
      });
    }

    const rollupSel = document.getElementById('cfg-rollup');
    if (rollupSel) {
      rollupSel.addEventListener('change', () => {
        cfg.rollupMethod = rollupSel.value;
        persistAndRefresh();
      });
    }

    const wMort = document.getElementById('cfg-w-mort');
    const wMorb = document.getElementById('cfg-w-morb');
    if (wMort && wMorb) {
      wMort.addEventListener('change', () => {
        const val = clamp(Number(wMort.value) || 0, 0, 100);
        cfg.mortalityWeight = val;
        cfg.morbidityWeight = 100 - val;
        persistAndRefresh();
      });
      wMorb.addEventListener('change', () => {
        const val = clamp(Number(wMorb.value) || 0, 0, 100);
        cfg.morbidityWeight = val;
        cfg.mortalityWeight = 100 - val;
        persistAndRefresh();
      });
    }

    const onlyComp = document.getElementById('cfg-only-completed');
    if (onlyComp) {
      onlyComp.addEventListener('change', () => {
        cfg.includeOnlyCompleted = onlyComp.checked;
        persistAndRefresh();
      });
    }

    document.querySelectorAll('.dept-input').forEach((inp) => {
      inp.addEventListener('change', () => {
        const idx = Number(inp.getAttribute('data-idx'));
        const field = inp.getAttribute('data-field');
        const dept = state.departments[idx];
        if (!dept) return;
        dept[field] = field === 'name' ? inp.value.trim() || dept.name : Math.max(0, Number(inp.value) || 0);
        persistAndRefresh();
      });
    });

    document.querySelectorAll('.btn-del-dept').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-idx'));
        const dept = state.departments[idx];
        if (!dept) return;
        const used = state.records.some((r) => r.departmentId === dept.id);
        if (used) {
          showToast(`Jabatan ${dept.name} masih mempunyai rekod pesakit. Padam rekod dahulu sebelum memadam jabatan.`);
          return;
        }
        state.departments.splice(idx, 1);
        persistAndRefresh();
        showToast(`Jabatan ${dept.name} dipadam.`);
      });
    });

    const addDeptForm = document.getElementById('form-add-dept');
    if (addDeptForm) {
      addDeptForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const id = document.getElementById('new-dept-id').value.trim().toUpperCase();
        const name = document.getElementById('new-dept-name').value.trim();
        const targetMortality = Math.max(0, Number(document.getElementById('new-dept-mort').value) || 0);
        const targetMorbidity = Math.max(0, Number(document.getElementById('new-dept-morb').value) || 0);
        if (!id || !name) return;
        if (state.departments.some((d) => d.id === id)) {
          showToast(`Kod jabatan ${id} sudah wujud.`);
          return;
        }
        state.departments.push({ id, name, targetMortality, targetMorbidity });
        persistAndRefresh();
        showToast(`Jabatan ${name} ditambah.`);
      });
    }
  }

  function bindStage2Events() {
    document.querySelectorAll('[data-s2-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.stage2Tab = btn.getAttribute('data-s2-tab');
        saveState(state);
        renderCurrentStage();
      });
    });

    document.querySelectorAll('[data-pill-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.filterCaseType = btn.getAttribute('data-pill-type');
        saveState(state);
        renderCurrentStage();
      });
    });

    document.querySelectorAll('.btn-filter-dept').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.filterDept = btn.getAttribute('data-dept');
        state.ui.stage2Tab = 'records';
        saveState(state);
        renderCurrentStage();
      });
    });

    const btnAdd = document.getElementById('btn-open-add-record');
    if (btnAdd) btnAdd.addEventListener('click', () => openRecordModal(null));

    const bindFilter = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const evt = el.tagName === 'INPUT' ? 'input' : 'change';
      el.addEventListener(evt, () => {
        state.ui[key] = el.value;
        saveState(state);
        if (el.tagName === 'INPUT') {
          const pos = el.selectionStart;
          renderCurrentStage();
          const newEl = document.getElementById(id);
          if (newEl) {
            newEl.focus();
            newEl.setSelectionRange(pos, pos);
          }
        } else {
          renderCurrentStage();
        }
      });
    };

    bindFilter('f-search', 'searchQuery');
    bindFilter('f-casetype', 'filterCaseType');
    bindFilter('f-dept', 'filterDept');
    bindFilter('f-status', 'filterStatus');

    const btnClear = document.getElementById('btn-clear-filters');
    if (btnClear) {
      btnClear.addEventListener('click', () => {
        state.ui.searchQuery = '';
        state.ui.filterCaseType = 'all';
        state.ui.filterDept = 'all';
        state.ui.filterStatus = 'all';
        persistAndRefresh();
      });
    }

    document.querySelectorAll('.btn-go-audit').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.selectedRecordId = btn.getAttribute('data-id');
        state.ui.scoringTab = 'detail';
        setStage(3);
      });
    });

    document.querySelectorAll('.btn-edit-rec').forEach((btn) => {
      btn.addEventListener('click', () => openRecordModal(btn.getAttribute('data-id')));
    });

    document.querySelectorAll('.btn-del-rec').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        state.records = state.records.filter((r) => r.id !== id);
        if (state.ui.selectedRecordId === id) {
          state.ui.selectedRecordId = state.records[0]?.id || null;
        }
        persistAndRefresh();
        showToast(`Rekod ${id} dipadam.`);
      });
    });
  }

  function bindStage3Events() {
    document.querySelectorAll('[data-scoring-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.scoringTab = btn.getAttribute('data-scoring-tab');
        saveState(state);
        renderCurrentStage();
      });
    });

    if (state.ui.scoringTab === 'batch') {
      bindStage3BatchEvents();
      return;
    }

    // Queue filters & selection
    const qSearch = document.getElementById('q-search');
    if (qSearch) {
      qSearch.addEventListener('input', () => {
        state.ui.searchQuery = qSearch.value;
        saveState(state);
        const pos = qSearch.selectionStart;
        renderCurrentStage();
        const newEl = document.getElementById('q-search');
        if (newEl) {
          newEl.focus();
          newEl.setSelectionRange(pos, pos);
        }
      });
    }
    const qType = document.getElementById('q-casetype');
    const qDept = document.getElementById('q-dept');
    if (qType) {
      qType.addEventListener('change', () => {
        state.ui.filterCaseType = qType.value;
        persistAndRefresh();
      });
    }
    if (qDept) {
      qDept.addEventListener('change', () => {
        state.ui.filterDept = qDept.value;
        persistAndRefresh();
      });
    }

    document.querySelectorAll('[data-select-rec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.selectedRecordId = btn.getAttribute('data-select-rec');
        saveState(state);
        renderCurrentStage();
      });
    });

    const record = state.records.find((r) => r.id === state.ui.selectedRecordId);
    if (!record) return;

    const refreshLivePreviews = () => {
      const computed = computeRecordScores(record, state.config);
      const lp = document.getElementById('live-primary');
      const ls = document.getElementById('live-secondary');
      const lc = document.getElementById('live-composite');
      const lg = document.getElementById('live-grade');
      if (lp) lp.textContent = formatScore(computed.primaryScore);
      if (ls) ls.textContent = formatScore(computed.secondaryScore);
      if (lc) lc.textContent = formatScore(computed.compositeScore);
      if (lg) {
        lg.className = `badge ${computed.grade.badgeClass}`;
        lg.textContent = `${computed.grade.grade} (${computed.grade.label})`;
      }
      persistAndRefresh(true);
    };

    const touchRecord = () => {
      record.updatedAt = new Date().toISOString().slice(0, 10);
      if (record.status === 'Belum Mula') {
        record.status = 'Sedang Diaudit';
        const stEl = document.getElementById('aud-status');
        if (stEl) stEl.value = 'Sedang Diaudit';
      }
    };

    // Text fields
    const bindField = (elId, key, isNum = false) => {
      const el = document.getElementById(elId);
      if (!el) return;
      el.addEventListener('input', () => {
        record[key] = isNum ? Math.max(0, Number(el.value) || 0) : el.value;
        record.updatedAt = new Date().toISOString().slice(0, 10);
        persistAndRefresh(true);
      });
    };

    bindField('aud-doc-primary', 'doctorPrimaryDx');
    bindField('aud-exp-primary', 'expectedPrimaryDx');
    bindField('aud-doc-secondary', 'doctorSecondaryDx');
    bindField('aud-exp-secondary', 'expectedSecondaryDx');
    bindField('aud-rec-sec-cnt', 'recordedSecondaryCount', true);
    bindField('aud-exp-sec-cnt', 'expectedSecondaryCount', true);
    bindField('aud-notes', 'notes');
    bindField('aud-auditor', 'auditorName');

    const modeSel = document.getElementById('aud-scoring-mode');
    if (modeSel) {
      modeSel.addEventListener('change', () => {
        record.scoringMode = modeSel.value;
        if (record.scoringMode === 'direct') {
          const c = computeRecordScores(record, state.config);
          record.primaryScore = c.primaryScore ?? 0;
          record.secondaryScore = c.secondaryScore ?? 0;
        }
        persistAndRefresh();
      });
    }

    // Rubric sliders & number inputs
    const syncRubricInput = (group, key, value, sourceEl) => {
      const rubList = group === 'primary' ? PRIMARY_RUBRIC : SECONDARY_RUBRIC;
      const spec = rubList.find((x) => x.key === key);
      const max = spec ? spec.max : 100;
      const v = clamp(Number(value) || 0, 0, max);

      if (group === 'primary') {
        record.primaryRubric = record.primaryRubric || { selection: 0, specificity: 0, concordance: 0 };
        record.primaryRubric[key] = v;
      } else {
        record.secondaryRubric = record.secondaryRubric || { comorbidity: 0, complication: 0, clarity: 0 };
        record.secondaryRubric[key] = v;
      }

      document.querySelectorAll(`[data-group="${group}"][data-key="${key}"]`).forEach((peer) => {
        if (peer !== sourceEl) peer.value = v;
      });

      touchRecord();
      refreshLivePreviews();
    };

    document.querySelectorAll('.rubric-slider, .rubric-num').forEach((inp) => {
      inp.addEventListener('input', () => {
        syncRubricInput(inp.getAttribute('data-group'), inp.getAttribute('data-key'), inp.value, inp);
      });
    });

    // Direct mode inputs
    const bindDirectPair = (rangeId, numId, field) => {
      const rEl = document.getElementById(rangeId);
      const nEl = document.getElementById(numId);
      if (!rEl || !nEl) return;
      rEl.addEventListener('input', () => {
        const v = clamp(Number(rEl.value) || 0, 0, 100);
        nEl.value = v;
        record[field] = v;
        touchRecord();
        refreshLivePreviews();
      });
      nEl.addEventListener('input', () => {
        const raw = nEl.value.trim();
        if (raw === '') {
          record[field] = null;
        } else {
          const v = clamp(Number(raw) || 0, 0, 100);
          rEl.value = v;
          record[field] = v;
          touchRecord();
        }
        refreshLivePreviews();
      });
    };

    bindDirectPair('direct-primary-range', 'direct-primary', 'primaryScore');
    bindDirectPair('direct-secondary-range', 'direct-secondary', 'secondaryScore');

    // Issue checkboxes
    document.querySelectorAll('.issue-chk').forEach((chk) => {
      chk.addEventListener('change', () => {
        const selected = [];
        document.querySelectorAll('.issue-chk:checked').forEach((c) => selected.push(c.value));
        record.issues = selected;
        record.updatedAt = new Date().toISOString().slice(0, 10);
        persistAndRefresh(true);
      });
    });

    const stSel = document.getElementById('aud-status');
    if (stSel) {
      stSel.addEventListener('change', () => {
        record.status = stSel.value;
        record.updatedAt = new Date().toISOString().slice(0, 10);
        persistAndRefresh();
      });
    }

    const btnSave = document.getElementById('btn-save-case');
    if (btnSave) {
      btnSave.addEventListener('click', () => {
        record.updatedAt = new Date().toISOString().slice(0, 10);
        persistAndRefresh();
        showToast(`Markah bagi rekod ${record.id} disimpan.`);
      });
    }

    const btnDoneNext = document.getElementById('btn-mark-done-next');
    if (btnDoneNext) {
      btnDoneNext.addEventListener('click', () => {
        const comp = computeRecordScores(record, state.config);
        if (comp.primaryScore === null || comp.secondaryScore === null) {
          showToast('Sila masukkan markah Ketepatan Diagnosis Utama & Kesempurnaan Diagnosis Lain dahulu.');
          return;
        }
        record.primaryScore = comp.primaryScore;
        record.secondaryScore = comp.secondaryScore;
        record.status = 'Selesai';
        record.updatedAt = new Date().toISOString().slice(0, 10);

        // Move to next unfinished record in filtered queue
        const list = filterRecords(analytics.enrichedRecords);
        const curIdx = list.findIndex((x) => x.record.id === record.id);
        const nextPending =
          list.slice(curIdx + 1).find((x) => x.record.status !== 'Selesai') ||
          list.find((x) => x.record.status !== 'Selesai' && x.record.id !== record.id) ||
          list[curIdx + 1];

        if (nextPending) {
          state.ui.selectedRecordId = nextPending.record.id;
        }
        persistAndRefresh();
        showToast(`Rekod ${record.id} ditandakan Selesai.`);
      });
    }
  }

  function bindStage3BatchEvents() {
    const bType = document.getElementById('b-casetype');
    const bDept = document.getElementById('b-dept');
    if (bType) {
      bType.addEventListener('change', () => {
        state.ui.filterCaseType = bType.value;
        persistAndRefresh();
      });
    }
    if (bDept) {
      bDept.addEventListener('change', () => {
        state.ui.filterDept = bDept.value;
        persistAndRefresh();
      });
    }

    const handleBatchScore = (id) => {
      const rec = state.records.find((r) => r.id === id);
      if (!rec) return;
      const pInp = document.querySelector(`.batch-p-input[data-id="${id}"]`);
      const sInp = document.querySelector(`.batch-s-input[data-id="${id}"]`);
      const compEl = document.querySelector(`.batch-comp[data-id="${id}"]`);
      const stEl = document.querySelector(`.batch-status[data-id="${id}"]`);

      rec.scoringMode = 'direct';
      rec.primaryScore = pInp.value.trim() === '' ? null : clamp(Number(pInp.value) || 0, 0, 100);
      rec.secondaryScore = sInp.value.trim() === '' ? null : clamp(Number(sInp.value) || 0, 0, 100);
      rec.updatedAt = new Date().toISOString().slice(0, 10);

      if (rec.status === 'Belum Mula' && (rec.primaryScore !== null || rec.secondaryScore !== null)) {
        rec.status = 'Sedang Diaudit';
        if (stEl) stEl.value = 'Sedang Diaudit';
      }

      const comp = computeRecordScores(rec, state.config);
      if (compEl) compEl.textContent = formatScore(comp.compositeScore);
      persistAndRefresh(true);
    };

    document.querySelectorAll('.batch-p-input, .batch-s-input').forEach((inp) => {
      inp.addEventListener('input', () => handleBatchScore(inp.getAttribute('data-id')));
    });

    document.querySelectorAll('.batch-status').forEach((sel) => {
      sel.addEventListener('change', () => {
        const rec = state.records.find((r) => r.id === sel.getAttribute('data-id'));
        if (!rec) return;
        rec.status = sel.value;
        rec.updatedAt = new Date().toISOString().slice(0, 10);
        persistAndRefresh();
      });
    });

    document.querySelectorAll('.btn-open-detail').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.selectedRecordId = btn.getAttribute('data-id');
        state.ui.scoringTab = 'detail';
        saveState(state);
        renderCurrentStage();
      });
    });
  }

  function bindStage4Events() {
    document.querySelectorAll('.btn-go-audit').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ui.selectedRecordId = btn.getAttribute('data-id');
        state.ui.scoringTab = 'detail';
        setStage(3);
      });
    });

    const lockBtn = document.getElementById('btn-toggle-lock');
    if (lockBtn) {
      lockBtn.addEventListener('click', () => {
        state.config.locked = !state.config.locked;
        state.config.lockedAt = state.config.locked ? new Date().toLocaleString('ms-MY') : null;
        persistAndRefresh();
        showToast(state.config.locked ? 'Sesi audit telah disahkan dan dikunci.' : 'Kunci sesi audit dibuka semula.');
      });
    }
  }

  function bindStage6Events() {
    const csvBtn = document.getElementById('btn-stage6-csv');
    if (csvBtn) csvBtn.addEventListener('click', downloadCsvReport);
    const prtBtn = document.getElementById('btn-stage6-print');
    if (prtBtn) prtBtn.addEventListener('click', () => window.print());
  }

  function downloadCsvReport() {
    const csv = exportToCsv(state, analytics);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Audit_Casemix_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Fail CSV laporan audit telah dimuat turun.');
  }

  function setupGlobalSearch() {
    const input = document.getElementById('global-search-input');
    const panel = document.getElementById('global-search-results');
    if (!input || !panel) return;

    const STAGE_INDEX = [
      { stage: 1, title: 'Tahap 1: Konfigurasi, Populasi & Pemberat', keywords: 'konfigurasi populasi sampel pemberat jabatan kuota kpi' },
      { stage: 2, title: 'Tahap 2: Jabatan & Daftar Rekod Pesakit', keywords: 'jabatan rekod pesakit daftar bmr kes mati kes hidup' },
      { stage: 3, title: 'Tahap 3: Ruang Masukkan Markah Audit', keywords: 'markah rubrik ketepatan diagnosis utama kesempurnaan lain' },
      { stage: 4, title: 'Tahap 4: Tahap Penyelesaian & Pengesahan', keywords: 'penyelesaian kuota status selesai kunci audit' },
      { stage: 5, title: 'Tahap 5: Pengiraan Markah Berlapis → Markah Utama', keywords: 'markah berlapis markah utama lapisan formula gred' },
      { stage: 6, title: 'Tahap 6: Analisis Markah, Graf & Laporan', keywords: 'analisis graf carta jurang ralat cadangan cetak laporan' },
    ];

    const renderResults = (query) => {
      const q = query.trim().toLowerCase();
      if (!q) {
        panel.classList.add('hidden');
        panel.innerHTML = '';
        return;
      }

      const matchedStages = STAGE_INDEX.filter(
        (s) => s.title.toLowerCase().includes(q) || s.keywords.includes(q)
      ).slice(0, 3);

      const matchedDepts = state.departments
        .filter((d) => d.name.toLowerCase().includes(q) || d.id.toLowerCase().includes(q))
        .slice(0, 4);

      const matchedRecords = analytics.enrichedRecords
        .filter(({ record }) => {
          const hay = [
            record.id,
            record.rn,
            record.patientInitial,
            record.doctorName,
            record.doctorPrimaryDx,
            record.doctorSecondaryDx,
            getDeptName(record.departmentId),
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(q);
        })
        .slice(0, 6);

      let html = '';

      if (matchedRecords.length) {
        html += `<div class="search-result-group">Rekod Pesakit (${matchedRecords.length})</div>`;
        html += matchedRecords
          .map(
            ({ record }) => `
          <button type="button" class="search-result-item" data-gs-rec="${esc(record.id)}">
            <div>
              <strong style="font-size:0.83rem;">${esc(record.id)} • ${esc(record.rn)} (${esc(record.patientInitial)})</strong>
              <div style="font-size:0.74rem;color:var(--text-light);">${esc(getDeptName(record.departmentId))} — ${esc(record.doctorPrimaryDx || 'Tiada diagnosis')}</div>
            </div>
            <span class="badge ${record.caseType === 'mortality' ? 'badge-mortality' : 'badge-morbidity'}">${record.caseType === 'mortality' ? 'Mati' : 'Hidup'}</span>
          </button>
        `
          )
          .join('');
      }

      if (matchedDepts.length) {
        html += `<div class="search-result-group">Jabatan Terlibat</div>`;
        html += matchedDepts
          .map(
            (d) => `
          <button type="button" class="search-result-item" data-gs-dept="${esc(d.id)}">
            <span><strong>${esc(d.name)}</strong> (${esc(d.id)})</span>
            <span class="badge badge-todo">Buka Rekod</span>
          </button>
        `
          )
          .join('');
      }

      if (matchedStages.length) {
        html += `<div class="search-result-group">Tahap Proses Audit</div>`;
        html += matchedStages
          .map(
            (s) => `
          <button type="button" class="search-result-item" data-gs-stage="${s.stage}">
            <span>${esc(s.title)}</span>
            <span class="badge badge-review">Pergi</span>
          </button>
        `
          )
          .join('');
      }

      if (!html) {
        html = `<div style="padding:14px;text-align:center;color:var(--text-light);font-size:0.83rem;">Tiada bahan sepadan untuk "${esc(query)}".</div>`;
      }

      panel.innerHTML = html;
      panel.classList.remove('hidden');

      panel.querySelectorAll('[data-gs-rec]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.ui.selectedRecordId = btn.getAttribute('data-gs-rec');
          state.ui.scoringTab = 'detail';
          state.ui.searchQuery = '';
          state.ui.filterCaseType = 'all';
          state.ui.filterDept = 'all';
          panel.classList.add('hidden');
          input.value = '';
          setStage(3);
        });
      });

      panel.querySelectorAll('[data-gs-dept]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.ui.filterDept = btn.getAttribute('data-gs-dept');
          state.ui.stage2Tab = 'records';
          panel.classList.add('hidden');
          input.value = '';
          setStage(2);
        });
      });

      panel.querySelectorAll('[data-gs-stage]').forEach((btn) => {
        btn.addEventListener('click', () => {
          panel.classList.add('hidden');
          input.value = '';
          setStage(Number(btn.getAttribute('data-gs-stage')));
        });
      });
    };

    input.addEventListener('input', () => renderResults(input.value));
    input.addEventListener('focus', () => {
      if (input.value.trim()) renderResults(input.value);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        panel.classList.add('hidden');
        input.blur();
      }
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.global-search-wrap')) {
        panel.classList.add('hidden');
      }
    });
  }

  /* =========================================================
     INIT APP & GLOBAL HEADER ACTIONS
     ========================================================= */
  function init() {
    setupGlobalSearch();
    document.querySelectorAll('.stage-step').forEach((btn) => {
      btn.addEventListener('click', () => setStage(Number(btn.getAttribute('data-stage'))));
    });

    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });

    document.getElementById('btn-load-demo').addEventListener('click', () => {
      state = createDemoState();
      persistAndRefresh();
      showToast('Data contoh hospital dimuatkan.');
    });

    document.getElementById('btn-reset-empty').addEventListener('click', () => {
      state = createEmptyState();
      persistAndRefresh();
      showToast('Sesi audit baharu yang kosong dimulakan.');
    });

    document.getElementById('btn-export-csv').addEventListener('click', downloadCsvReport);
    document.getElementById('btn-print-report').addEventListener('click', () => {
      if (state.ui.activeStage !== 6) {
        setStage(6);
        setTimeout(() => window.print(), 150);
      } else {
        window.print();
      }
    });

    updateHeader();
    renderCurrentStage();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
