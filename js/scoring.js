(function (global) {
  'use strict';

  function round1(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return null;
    return Math.round(val * 10) / 10;
  }

  function formatScore(val, suffix = '%') {
    if (val === null || val === undefined || Number.isNaN(val)) return '—';
    return val.toFixed(1) + suffix;
  }

  function clamp(num, min, max) {
    return Math.min(max, Math.max(min, num));
  }

  function getGradeInfo(score) {
    if (score === null || score === undefined || Number.isNaN(score)) {
      return { grade: '—', label: 'Belum Dinilai', badgeClass: 'badge-todo', color: '#64748b' };
    }
    if (score >= 85) {
      return { grade: 'A', label: 'Cemerlang', badgeClass: 'badge-grade-a', color: '#15803d' };
    }
    if (score >= 70) {
      return { grade: 'B', label: 'Baik', badgeClass: 'badge-grade-b', color: '#1d4ed8' };
    }
    if (score >= 50) {
      return { grade: 'C', label: 'Memuaskan', badgeClass: 'badge-grade-c', color: '#b45309' };
    }
    return { grade: 'D', label: 'Kritikal / Perlu Intervensi', badgeClass: 'badge-grade-d', color: '#b91c1c' };
  }

  function computeRecordScores(record, config) {
    let primary = record.primaryScore;
    let secondary = record.secondaryScore;

    if (record.scoringMode === 'rubric' && record.primaryRubric && record.secondaryRubric) {
      const pSum =
        (Number(record.primaryRubric.selection) || 0) +
        (Number(record.primaryRubric.specificity) || 0) +
        (Number(record.primaryRubric.concordance) || 0);
      const sSum =
        (Number(record.secondaryRubric.comorbidity) || 0) +
        (Number(record.secondaryRubric.complication) || 0) +
        (Number(record.secondaryRubric.clarity) || 0);

      // Only treat rubric sum as valid if record isn't "Belum Mula" with all zeros unless explicitly scored
      if (record.status !== 'Belum Mula' || pSum > 0 || primary !== null) {
        primary = clamp(pSum, 0, 100);
      }
      if (record.status !== 'Belum Mula' || sSum > 0 || secondary !== null) {
        secondary = clamp(sSum, 0, 100);
      }
    }

    const hasValidPrimary = typeof primary === 'number' && !Number.isNaN(primary);
    const hasValidSecondary = typeof secondary === 'number' && !Number.isNaN(secondary);

    if (!hasValidPrimary || !hasValidSecondary) {
      return {
        primaryScore: hasValidPrimary ? clamp(primary, 0, 100) : null,
        secondaryScore: hasValidSecondary ? clamp(secondary, 0, 100) : null,
        compositeScore: null,
        grade: getGradeInfo(null),
      };
    }

    const wP = Number(config.primaryWeight) || 60;
    const wS = Number(config.secondaryWeight) || 40;
    const totalW = wP + wS || 100;

    const pClamped = clamp(primary, 0, 100);
    const sClamped = clamp(secondary, 0, 100);
    const composite = (pClamped * wP + sClamped * wS) / totalW;

    return {
      primaryScore: round1(pClamped),
      secondaryScore: round1(sClamped),
      compositeScore: round1(composite),
      grade: getGradeInfo(composite),
    };
  }

  function isRecordCounted(record, computed, config) {
    if (computed.compositeScore === null) return false;
    if (config.includeOnlyCompleted) {
      return record.status === 'Selesai';
    }
    return record.status !== 'Belum Mula';
  }

  function aggregateGroup(items) {
    if (!items.length) {
      return {
        count: 0,
        avgPrimary: null,
        avgSecondary: null,
        avgComposite: null,
        grade: getGradeInfo(null),
      };
    }
    let sumP = 0;
    let sumS = 0;
    let sumC = 0;
    items.forEach((item) => {
      sumP += item.computed.primaryScore;
      sumS += item.computed.secondaryScore;
      sumC += item.computed.compositeScore;
    });
    const n = items.length;
    const avgP = round1(sumP / n);
    const avgS = round1(sumS / n);
    const avgC = round1(sumC / n);
    return {
      count: n,
      avgPrimary: avgP,
      avgSecondary: avgS,
      avgComposite: avgC,
      grade: getGradeInfo(avgC),
    };
  }

  function computeAuditAnalytics(state) {
    const { config, departments, records } = state;

    // Layer 1: Enrich each record
    const enrichedRecords = records.map((rec) => {
      const computed = computeRecordScores(rec, config);
      const counted = isRecordCounted(rec, computed, config);
      return {
        record: rec,
        computed,
        counted,
      };
    });

    // Status counts across all records
    const statusCounts = {
      'Belum Mula': 0,
      'Sedang Diaudit': 0,
      'Semakan': 0,
      'Selesai': 0,
    };
    enrichedRecords.forEach((e) => {
      if (statusCounts[e.record.status] !== undefined) {
        statusCounts[e.record.status] += 1;
      }
    });

    // Sample targets from departments
    let targetMortality = 0;
    let targetMorbidity = 0;
    departments.forEach((d) => {
      targetMortality += Number(d.targetMortality) || 0;
      targetMorbidity += Number(d.targetMorbidity) || 0;
    });
    const targetTotal = targetMortality + targetMorbidity;

    // Layer 2: Department x Category rollup
    const departmentSummaries = departments.map((dept) => {
      const deptItems = enrichedRecords.filter((e) => e.record.departmentId === dept.id);
      const mortItems = deptItems.filter((e) => e.record.caseType === 'mortality');
      const morbItems = deptItems.filter((e) => e.record.caseType === 'morbidity');

      const mortCompleted = mortItems.filter((e) => e.record.status === 'Selesai').length;
      const morbCompleted = morbItems.filter((e) => e.record.status === 'Selesai').length;
      const totalCompleted = mortCompleted + morbCompleted;

      const deptTargetMort = Number(dept.targetMortality) || 0;
      const deptTargetMorb = Number(dept.targetMorbidity) || 0;
      const deptTargetTotal = deptTargetMort + deptTargetMorb;

      const mortCounted = mortItems.filter((e) => e.counted);
      const morbCounted = morbItems.filter((e) => e.counted);
      const allCounted = deptItems.filter((e) => e.counted);

      const mortAgg = aggregateGroup(mortCounted);
      const morbAgg = aggregateGroup(morbCounted);
      const overallAgg = aggregateGroup(allCounted);

      const effectiveMort = deptTargetMort > 0 ? Math.min(mortCompleted, deptTargetMort) : mortCompleted;
      const effectiveMorb = deptTargetMorb > 0 ? Math.min(morbCompleted, deptTargetMorb) : morbCompleted;
      const quotaMet =
        (deptTargetMort === 0 || mortCompleted >= deptTargetMort) &&
        (deptTargetMorb === 0 || morbCompleted >= deptTargetMorb) &&
        deptTargetTotal > 0;

      const completionVsTarget =
        deptTargetTotal > 0
          ? round1(((effectiveMort + effectiveMorb) / deptTargetTotal) * 100)
          : deptItems.length > 0
            ? round1((totalCompleted / deptItems.length) * 100)
            : 0;

      const completionVsRegistered =
        deptItems.length > 0 ? round1((totalCompleted / deptItems.length) * 100) : 0;

      return {
        dept,
        targetMortality: deptTargetMort,
        targetMorbidity: deptTargetMorb,
        targetTotal: deptTargetTotal,
        registeredMortality: mortItems.length,
        registeredMorbidity: morbItems.length,
        registeredTotal: deptItems.length,
        completedMortality: mortCompleted,
        completedMorbidity: morbCompleted,
        completedTotal: totalCompleted,
        quotaMet,
        completionVsTarget,
        completionVsRegistered,
        mortality: mortAgg,
        morbidity: morbAgg,
        overall: overallAgg,
      };
    });

    // Layer 3: Category Level (Mortality vs Morbidity)
    const allMortality = enrichedRecords.filter((e) => e.record.caseType === 'mortality');
    const allMorbidity = enrichedRecords.filter((e) => e.record.caseType === 'morbidity');

    const countedMortality = allMortality.filter((e) => e.counted);
    const countedMorbidity = allMorbidity.filter((e) => e.counted);
    const allCounted = enrichedRecords.filter((e) => e.counted);

    const mortalityAgg = aggregateGroup(countedMortality);
    const morbidityAgg = aggregateGroup(countedMorbidity);

    const completedMortalityCount = allMortality.filter((e) => e.record.status === 'Selesai').length;
    const completedMorbidityCount = allMorbidity.filter((e) => e.record.status === 'Selesai').length;
    const completedTotalCount = completedMortalityCount + completedMorbidityCount;

    const mortalityCategory = {
      ...mortalityAgg,
      target: targetMortality,
      registered: allMortality.length,
      completed: completedMortalityCount,
      completionVsTarget:
        targetMortality > 0
          ? round1((completedMortalityCount / targetMortality) * 100)
          : allMortality.length > 0
            ? round1((completedMortalityCount / allMortality.length) * 100)
            : 0,
    };

    const morbidityCategory = {
      ...morbidityAgg,
      target: targetMorbidity,
      registered: allMorbidity.length,
      completed: completedMorbidityCount,
      completionVsTarget:
        targetMorbidity > 0
          ? round1((completedMorbidityCount / targetMorbidity) * 100)
          : allMorbidity.length > 0
            ? round1((completedMorbidityCount / allMorbidity.length) * 100)
            : 0,
    };

    // Layer 4: Final Main Hospital Casemix Score (Markah Utama)
    let mainScore = null;
    let mainPrimaryAvg = null;
    let mainSecondaryAvg = null;
    let partialCategoryOnly = false;
    let usedWeights = { mortality: 0, morbidity: 0 };

    const hasMort = mortalityCategory.avgComposite !== null;
    const hasMorb = morbidityCategory.avgComposite !== null;

    if (config.rollupMethod === 'sample_weighted') {
      const overallAll = aggregateGroup(allCounted);
      mainScore = overallAll.avgComposite;
      mainPrimaryAvg = overallAll.avgPrimary;
      mainSecondaryAvg = overallAll.avgSecondary;
      const totalN = countedMortality.length + countedMorbidity.length;
      if (totalN > 0) {
        usedWeights = {
          mortality: round1((countedMortality.length / totalN) * 100),
          morbidity: round1((countedMorbidity.length / totalN) * 100),
        };
      }
    } else {
      // Fixed category weights (e.g., 50% Mortality + 50% Morbidity)
      const wMort = Number(config.mortalityWeight) || 50;
      const wMorb = Number(config.morbidityWeight) || 50;
      if (hasMort && hasMorb) {
        const wSum = wMort + wMorb || 100;
        mainScore = round1(
          (mortalityCategory.avgComposite * wMort + morbidityCategory.avgComposite * wMorb) / wSum
        );
        mainPrimaryAvg = round1(
          (mortalityCategory.avgPrimary * wMort + morbidityCategory.avgPrimary * wMorb) / wSum
        );
        mainSecondaryAvg = round1(
          (mortalityCategory.avgSecondary * wMort + morbidityCategory.avgSecondary * wMorb) / wSum
        );
        usedWeights = {
          mortality: round1((wMort / wSum) * 100),
          morbidity: round1((wMorb / wSum) * 100),
        };
      } else if (hasMort) {
        mainScore = mortalityCategory.avgComposite;
        mainPrimaryAvg = mortalityCategory.avgPrimary;
        mainSecondaryAvg = mortalityCategory.avgSecondary;
        partialCategoryOnly = true;
        usedWeights = { mortality: 100, morbidity: 0 };
      } else if (hasMorb) {
        mainScore = morbidityCategory.avgComposite;
        mainPrimaryAvg = morbidityCategory.avgPrimary;
        mainSecondaryAvg = morbidityCategory.avgSecondary;
        partialCategoryOnly = true;
        usedWeights = { mortality: 0, morbidity: 100 };
      }
    }

    const effectiveHospitalCompleted = departmentSummaries.reduce((acc, ds) => {
      const m1 = ds.targetMortality > 0 ? Math.min(ds.completedMortality, ds.targetMortality) : ds.completedMortality;
      const m2 = ds.targetMorbidity > 0 ? Math.min(ds.completedMorbidity, ds.targetMorbidity) : ds.completedMorbidity;
      return acc + m1 + m2;
    }, 0);

    const overallCompletionVsTarget =
      targetTotal > 0
        ? round1((effectiveHospitalCompleted / targetTotal) * 100)
        : records.length > 0
          ? round1((completedTotalCount / records.length) * 100)
          : 0;

    const overallCompletionVsRegistered =
      records.length > 0 ? round1((completedTotalCount / records.length) * 100) : 0;

    const samplingRatePct =
      Number(config.totalDischarges) > 0
        ? round1((records.length / Number(config.totalDischarges)) * 100)
        : null;

    // Grade Distribution across counted cases
    const gradeDistribution = { A: 0, B: 0, C: 0, D: 0 };
    allCounted.forEach((item) => {
      const g = item.computed.grade.grade;
      if (gradeDistribution[g] !== undefined) gradeDistribution[g] += 1;
    });

    // Issue Frequency across all audited records with issues
    const issueMap = {};
    enrichedRecords.forEach((item) => {
      (item.record.issues || []).forEach((tag) => {
        issueMap[tag] = (issueMap[tag] || 0) + 1;
      });
    });
    const issueBreakdown = Object.entries(issueMap)
      .map(([issue, count]) => ({ issue, count }))
      .sort((a, b) => b.count - a.count);

    // Automated Clinical Insights for Stage 6
    const insights = buildInsights({
      config,
      mainScore,
      mainPrimaryAvg,
      mainSecondaryAvg,
      mortalityCategory,
      morbidityCategory,
      departmentSummaries,
      issueBreakdown,
      overallCompletionVsTarget,
    });

    return {
      enrichedRecords,
      statusCounts,
      sampling: {
        totalDischarges: Number(config.totalDischarges) || 0,
        targetMortality,
        targetMorbidity,
        targetTotal,
        registeredMortality: allMortality.length,
        registeredMorbidity: allMorbidity.length,
        registeredTotal: records.length,
        completedMortality: completedMortalityCount,
        completedMorbidity: completedMorbidityCount,
        completedTotal: completedTotalCount,
        countedTotal: allCounted.length,
        samplingRatePct,
        overallCompletionVsTarget,
        overallCompletionVsRegistered,
      },
      departmentSummaries,
      mortalityCategory,
      morbidityCategory,
      finalResult: {
        mainScore,
        mainPrimaryAvg,
        mainSecondaryAvg,
        grade: getGradeInfo(mainScore),
        kpiTarget: Number(config.kpiTarget) || 80,
        kpiDelta: mainScore !== null ? round1(mainScore - (Number(config.kpiTarget) || 80)) : null,
        partialCategoryOnly,
        usedWeights,
      },
      gradeDistribution,
      issueBreakdown,
      insights,
    };
  }

  function buildInsights(ctx) {
    const list = [];
    const {
      config,
      mainScore,
      mainPrimaryAvg,
      mainSecondaryAvg,
      mortalityCategory,
      morbidityCategory,
      departmentSummaries,
      issueBreakdown,
      overallCompletionVsTarget,
    } = ctx;

    if (overallCompletionVsTarget < 100) {
      list.push({
        type: 'warn',
        title: 'Tahap Penyelesaian Belum Mencapai 100% Kuota Sampel',
        text: `Hanya ${overallCompletionVsTarget}% daripada sasaran sampel telah diselesaikan. Lengkapkan baki kes untuk mendapatkan markah muktamad yang lebih menyeluruh.`,
      });
    } else {
      list.push({
        type: 'good',
        title: 'Kuota Sampel Audit Dicapai Sepenuhnya',
        text: 'Semua sasaran sampel Kes Mati dan Kes Hidup telah diselesaikan dan sedia untuk pengesahan rasmi hospital.',
      });
    }

    if (mainScore !== null) {
      const kpi = Number(config.kpiTarget) || 80;
      if (mainScore >= kpi) {
        list.push({
          type: 'good',
          title: `Markah Utama Melepasi Sasaran KPI (${kpi}%)`,
          text: `Hospital mencatat Markah Utama ${mainScore.toFixed(1)}% (+${(mainScore - kpi).toFixed(1)}% melebihi sasaran).`,
        });
      } else {
        list.push({
          type: 'danger',
          title: `Markah Utama di Bawah Sasaran KPI (${kpi}%)`,
          text: `Markah semasa ialah ${mainScore.toFixed(1)}% (jurang ${(kpi - mainScore).toFixed(1)}%). Pelan tindakan pembetulan klinikal diperlukan.`,
        });
      }
    }

    if (mainPrimaryAvg !== null && mainSecondaryAvg !== null) {
      const diff = round1(mainPrimaryAvg - mainSecondaryAvg);
      if (diff >= 5) {
        list.push({
          type: 'warn',
          title: 'Jurang Utama Pada Kesempurnaan Diagnosis Lain (Sekunder)',
          text: `Purata Ketepatan Diagnosis Utama (${mainPrimaryAvg.toFixed(1)}%) jauh lebih tinggi daripada Kesempurnaan Diagnosis Lain (${mainSecondaryAvg.toFixed(1)}%). Doktor cenderung menulis diagnosis utama tetapi tertinggal komorbiditi/komplikasi (CC/MCC) yang memberi kesan kepada pemberat DRG.`,
        });
      } else if (diff <= -5) {
        list.push({
          type: 'warn',
          title: 'Ketepatan Diagnosis Utama Perlu Diperkukuh',
          text: `Purata Ketepatan Diagnosis Utama (${mainPrimaryAvg.toFixed(1)}%) lebih rendah daripada Diagnosis Lain (${mainSecondaryAvg.toFixed(1)}%). Perlu latihan semula definisi kondisi utama WHO/Casemix.`,
        });
      }
    }

    if (mortalityCategory.avgComposite !== null && morbidityCategory.avgComposite !== null) {
      const catDiff = round1(mortalityCategory.avgComposite - morbidityCategory.avgComposite);
      if (Math.abs(catDiff) >= 5) {
        const weaker = catDiff < 0 ? 'Audit Kes Mati (Mortality)' : 'Audit Kes Hidup (Morbidity)';
        list.push({
          type: 'info',
          title: `Perbezaan Prestasi: ${weaker} Lebih Rendah`,
          text: `Kes Mati mencatat ${mortalityCategory.avgComposite.toFixed(1)}% berbanding Kes Hidup ${morbidityCategory.avgComposite.toFixed(1)}%. Fokuskan semakan silang bersama rekod klinikal pada kategori yang lebih rendah.`,
        });
      }
    }

    const lowDepts = departmentSummaries
      .filter((d) => d.overall.avgComposite !== null && d.overall.avgComposite < (Number(config.kpiTarget) || 80))
      .sort((a, b) => a.overall.avgComposite - b.overall.avgComposite);

    if (lowDepts.length > 0) {
      const names = lowDepts.map((d) => `${d.dept.name} (${d.overall.avgComposite.toFixed(1)}%)`).join(', ');
      list.push({
        type: 'danger',
        title: 'Jabatan Memerlukan Latihan Dokumentasi Casemix',
        text: `Jabatan di bawah KPI ${config.kpiTarget}%: ${names}.`,
      });
    }

    if (issueBreakdown.length > 0) {
      const top = issueBreakdown[0];
      list.push({
        type: 'info',
        title: `Isu Dokumentasi Paling Kerap: ${top.issue}`,
        text: `Dikesan dalam ${top.count} rekod pesakit. Disyorkan sesi taklimat berkala bersama Pegawai Perubatan dan Pakar.`,
      });
    }

    return list;
  }

  function exportToCsv(state, analytics) {
    const deptMap = {};
    state.departments.forEach((d) => {
      deptMap[d.id] = d.name;
    });

    const headers = [
      'ID Audit',
      'No. RN',
      'Pesakit',
      'Jabatan',
      'Kategori Kes',
      'Tarikh Masuk',
      'Tarikh Discaj',
      'Doktor Merawat',
      'Diagnosis Utama (Doktor)',
      'Diagnosis Utama (Sepatutnya)',
      'Diagnosis Lain (Doktor)',
      'Diagnosis Lain (Sepatutnya)',
      'Markah Ketepatan Utama (%)',
      'Markah Kesempurnaan Lain (%)',
      'Markah Gabungan Kes (%)',
      'Gred Kes',
      'Status Penyelesaian',
      'Isu Dikesan',
      'Catatan Auditor',
    ];

    const esc = (v) => {
      const s = String(v === null || v === undefined ? '' : v);
      return '"' + s.replace(/"/g, '""') + '"';
    };

    const rows = analytics.enrichedRecords.map(({ record, computed }) => [
      record.id,
      record.rn,
      record.patientInitial,
      deptMap[record.departmentId] || record.departmentId,
      record.caseType === 'mortality' ? 'Kes Mati (Mortality)' : 'Kes Hidup (Morbidity)',
      record.admissionDate,
      record.dischargeDate,
      record.doctorName,
      record.doctorPrimaryDx,
      record.expectedPrimaryDx,
      record.doctorSecondaryDx,
      record.expectedSecondaryDx,
      computed.primaryScore !== null ? computed.primaryScore.toFixed(1) : '',
      computed.secondaryScore !== null ? computed.secondaryScore.toFixed(1) : '',
      computed.compositeScore !== null ? computed.compositeScore.toFixed(1) : '',
      computed.grade.grade,
      record.status,
      (record.issues || []).join('; '),
      record.notes,
    ]);

    const summaryRows = [
      [],
      ['RINGKASAN MARKAH BERLAPIS'],
      ['Hospital', state.config.hospitalName],
      ['Sesi Audit', state.config.auditTitle],
      ['Jumlah Sampel Sasaran', analytics.sampling.targetTotal],
      ['Jumlah Sampel Berdaftar', analytics.sampling.registeredTotal],
      ['Sampel Selesai Diaudit', analytics.sampling.completedTotal],
      ['Tahap Penyelesaian (%)', analytics.sampling.overallCompletionVsTarget],
      ['Markah Audit Kes Mati (Mortality) (%)', analytics.mortalityCategory.avgComposite ?? ''],
      ['Markah Audit Kes Hidup (Morbidity) (%)', analytics.morbidityCategory.avgComposite ?? ''],
      ['Purata Ketepatan Diagnosis Utama (%)', analytics.finalResult.mainPrimaryAvg ?? ''],
      ['Purata Kesempurnaan Diagnosis Lain (%)', analytics.finalResult.mainSecondaryAvg ?? ''],
      ['MARKAH UTAMA AUDIT CASEMIX (%)', analytics.finalResult.mainScore ?? ''],
      ['Gred Keseluruhan', analytics.finalResult.grade.grade + ' - ' + analytics.finalResult.grade.label],
    ];

    const csvLines = [
      headers.map(esc).join(','),
      ...rows.map((r) => r.map(esc).join(',')),
      ...summaryRows.map((r) => r.map(esc).join(',')),
    ];

    return '\uFEFF' + csvLines.join('\r\n');
  }

  global.CasemixScoring = {
    round1,
    formatScore,
    clamp,
    getGradeInfo,
    computeRecordScores,
    computeAuditAnalytics,
    exportToCsv,
  };
})(window);
