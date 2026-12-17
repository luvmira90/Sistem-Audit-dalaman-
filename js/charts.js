(function (global) {
  'use strict';

  function escHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderDeptBarChart(departmentSummaries, kpiTarget) {
    if (!departmentSummaries.length) {
      return '<p class="help-text">Tiada jabatan untuk dipaparkan.</p>';
    }

    const width = 760;
    const height = 290;
    const pad = { top: 24, right: 20, bottom: 64, left: 42 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const n = departmentSummaries.length;
    const groupW = plotW / n;
    const barW = Math.min(20, Math.max(10, (groupW - 18) / 3));

    const yFor = (val) => pad.top + plotH - (Math.min(100, Math.max(0, val)) / 100) * plotH;

    let gridLines = '';
    [0, 25, 50, 75, 100].forEach((tick) => {
      const y = yFor(tick);
      gridLines += `
        <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#e2e8f0" stroke-width="1" />
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${tick}%</text>
      `;
    });

    const kpiY = yFor(kpiTarget);
    const kpiLine = `
      <line x1="${pad.left}" y1="${kpiY}" x2="${width - pad.right}" y2="${kpiY}" stroke="#0d9488" stroke-width="1.8" stroke-dasharray="5,4" />
      <text x="${width - pad.right - 2}" y="${kpiY - 5}" text-anchor="end" font-size="10.5" font-weight="700" fill="#0d9488">Sasaran KPI ${kpiTarget}%</text>
    `;

    let bars = '';
    departmentSummaries.forEach((ds, idx) => {
      const cx = pad.left + idx * groupW + groupW / 2;
      const mort = ds.mortality.avgComposite;
      const morb = ds.morbidity.avgComposite;
      const ov = ds.overall.avgComposite;

      const items = [
        { val: mort, color: '#9f1239', label: 'Kes Mati' },
        { val: morb, color: '#0369a1', label: 'Kes Hidup' },
        { val: ov, color: '#0f172a', label: 'Gabungan' },
      ];

      items.forEach((item, bIdx) => {
        const x = cx - (3 * barW + 6) / 2 + bIdx * (barW + 3);
        if (item.val !== null) {
          const y = yFor(item.val);
          const h = pad.top + plotH - y;
          bars += `
            <rect x="${x}" y="${y}" width="${barW}" height="${Math.max(2, h)}" rx="3" fill="${item.color}">
              <title>${escHtml(ds.dept.name)} (${item.label}): ${item.val.toFixed(1)}%</title>
            </rect>
            <text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${item.color}">${Math.round(item.val)}</text>
          `;
        } else {
          bars += `
            <rect x="${x}" y="${pad.top + plotH - 4}" width="${barW}" height="4" rx="2" fill="#e2e8f0">
              <title>${escHtml(ds.dept.name)} (${item.label}): Tiada data</title>
            </rect>
          `;
        }
      });

      const shortName = ds.dept.id || ds.dept.name.slice(0, 8);
      bars += `
        <text x="${cx}" y="${pad.top + plotH + 18}" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">${escHtml(shortName)}</text>
        <text x="${cx}" y="${pad.top + plotH + 33}" text-anchor="middle" font-size="9.5" fill="#64748b">${ds.completedTotal}/${ds.targetTotal} kes</text>
      `;
    });

    return `
      <div class="chart-wrap">
        <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-height:300px;" role="img" aria-label="Perbandingan markah mengikut jabatan">
          ${gridLines}
          ${bars}
          ${kpiLine}
          <g transform="translate(${pad.left}, ${height - 14})">
            <rect x="0" y="-9" width="10" height="10" rx="2" fill="#9f1239" />
            <text x="15" y="0" font-size="11" fill="#334155">Kes Mati (Mortality)</text>
            <rect x="145" y="-9" width="10" height="10" rx="2" fill="#0369a1" />
            <text x="160" y="0" font-size="11" fill="#334155">Kes Hidup (Morbidity)</text>
            <rect x="300" y="-9" width="10" height="10" rx="2" fill="#0f172a" />
            <text x="315" y="0" font-size="11" fill="#334155">Purata Jabatan</text>
          </g>
        </svg>
      </div>
    `;
  }

  function renderComponentComparisonChart(analytics) {
    const groups = [
      {
        label: 'Audit Kes Mati (Mortality)',
        primary: analytics.mortalityCategory.avgPrimary,
        secondary: analytics.mortalityCategory.avgSecondary,
      },
      {
        label: 'Audit Kes Hidup (Morbidity)',
        primary: analytics.morbidityCategory.avgPrimary,
        secondary: analytics.morbidityCategory.avgSecondary,
      },
      {
        label: 'Keseluruhan Hospital',
        primary: analytics.finalResult.mainPrimaryAvg,
        secondary: analytics.finalResult.mainSecondaryAvg,
      },
    ];

    const rowsHtml = groups
      .map((g) => {
        const pVal = g.primary !== null ? g.primary : 0;
        const sVal = g.secondary !== null ? g.secondary : 0;
        return `
          <div style="margin-bottom:14px;">
            <div style="display:flex;justify-content:space-between;font-weight:700;font-size:0.84rem;margin-bottom:6px;">
              <span>${escHtml(g.label)}</span>
              <span style="color:#475569;">Utama: ${g.primary !== null ? g.primary.toFixed(1) + '%' : '—'} | Lain: ${g.secondary !== null ? g.secondary.toFixed(1) + '%' : '—'}</span>
            </div>
            <div style="display:grid;gap:5px;">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="width:130px;font-size:0.75rem;color:#0f4c81;font-weight:600;">Ketepatan Utama</span>
                <div class="progress-track" style="height:10px;flex:1;">
                  <div class="progress-fill" style="width:${pVal}%;background:#0f4c81;"></div>
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="width:130px;font-size:0.75rem;color:#0d9488;font-weight:600;">Kesempurnaan Lain</span>
                <div class="progress-track" style="height:10px;flex:1;">
                  <div class="progress-fill" style="width:${sVal}%;background:#0d9488;"></div>
                </div>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    return rowsHtml;
  }

  function renderGradeDonut(gradeDist) {
    const entries = [
      { key: 'A', label: 'Gred A (≥85%)', count: gradeDist.A || 0, color: '#15803d' },
      { key: 'B', label: 'Gred B (70–84.9%)', count: gradeDist.B || 0, color: '#1d4ed8' },
      { key: 'C', label: 'Gred C (50–69.9%)', count: gradeDist.C || 0, color: '#d97706' },
      { key: 'D', label: 'Gred D (<50%)', count: gradeDist.D || 0, color: '#b91c1c' },
    ];
    const total = entries.reduce((acc, e) => acc + e.count, 0);
    if (total === 0) {
      return '<p class="help-text">Belum ada kes selesai untuk menjana taburan gred.</p>';
    }

    const r = 52;
    const c = 2 * Math.PI * r;
    let offset = 0;
    let circles = '';

    entries.forEach((e) => {
      if (e.count === 0) return;
      const frac = e.count / total;
      const dash = frac * c;
      circles += `
        <circle cx="70" cy="70" r="${r}" fill="transparent" stroke="${e.color}" stroke-width="22"
          stroke-dasharray="${dash} ${c - dash}" stroke-dashoffset="${-offset}" transform="rotate(-90 70 70)">
          <title>${e.label}: ${e.count} kes (${Math.round(frac * 100)}%)</title>
        </circle>
      `;
      offset += dash;
    });

    const legend = entries
      .map(
        (e) => `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:0.82rem;padding:4px 0;">
        <span style="display:flex;align-items:center;gap:7px;">
          <span style="width:10px;height:10px;border-radius:3px;background:${e.color};display:inline-block;"></span>
          ${e.label}
        </span>
        <strong>${e.count} kes (${Math.round((e.count / total) * 100)}%)</strong>
      </div>
    `
      )
      .join('');

    return `
      <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;">
        <svg viewBox="0 0 140 140" width="140" height="140" aria-label="Taburan Gred Kes">
          ${circles}
          <text x="70" y="67" text-anchor="middle" font-size="18" font-weight="800" fill="#0f172a">${total}</text>
          <text x="70" y="83" text-anchor="middle" font-size="10" fill="#64748b">Kes Dinilai</text>
        </svg>
        <div style="flex:1;min-width:190px;">${legend}</div>
      </div>
    `;
  }

  global.CasemixCharts = {
    renderDeptBarChart,
    renderComponentComparisonChart,
    renderGradeDonut,
  };
})(window);
