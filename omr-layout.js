/**
 * Single Source of Truth for OMR Answer Sheet Layout (A4 in millimeters & canonical pixels).
 * Official School Sheet ("LEMBAR JAWABAN PILIHAN GANDA FIX.pdf" - up to 30 questions, A-E, 3x10 grid).
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  const A4_WIDTH_MM = 210;
  const A4_HEIGHT_MM = 297;

  /** Canonical warped canvas resolution: 6 px per mm -> 1260 x 1782 px */
  const PX_PER_MM = 6;
  const CANONICAL_WIDTH = A4_WIDTH_MM * PX_PER_MM;   // 1260
  const CANONICAL_HEIGHT = A4_HEIGHT_MM * PX_PER_MM; // 1782

  /**
   * Exact canonical pixel geometry extracted from "LEMBAR JAWABAN PILIHAN GANDA FIX.pdf"
   * (595.2 x 841.92 pt scaled to 1260 x 1782 px).
   */
  const FIXED_SCHOOL_SPEC = {
    optionLabels: ['A', 'B', 'C', 'D', 'E'],
    colXs: [
      [192.6, 246.4, 299.9, 353.8, 407.5],  // Col 1: Q1..10
      [566.7, 618.9, 670.4, 723.3, 774.9],  // Col 2: Q11..20
      [929.6, 978.7, 1028.2, 1078.0, 1127.1] // Col 3: Q21..30
    ],
    numberXs: [137.0, 511.8, 877.3],
    rowYs: [738.9, 810.5, 882.7, 954.8, 1026.5, 1098.6, 1170.8, 1242.4, 1314.6, 1386.7],
    dividerY: 253.6,
    optionRadiusPx: 19
  };

  function computeFixedSchoolLayout(questionCount = 30, optionCount = 5) {
    const qCount = Math.max(1, Math.min(30, Number(questionCount) || 30));
    const oCount = optionCount === 4 ? 4 : 5;
    const optionLabels = FIXED_SCHOOL_SPEC.optionLabels.slice(0, oCount);
    const questions = [];

    for (let q = 1; q <= qCount; q++) {
      const colIdx = Math.floor((q - 1) / 10);
      const rowIdx = (q - 1) % 10;
      const yPx = FIXED_SCHOOL_SPEC.rowYs[rowIdx];
      const xs = FIXED_SCHOOL_SPEC.colXs[colIdx];

      const options = optionLabels.map((label, oi) => ({
        label,
        index: oi,
        xPx: xs[oi],
        yPx,
        rPx: FIXED_SCHOOL_SPEC.optionRadiusPx,
        xMm: xs[oi] / PX_PER_MM,
        yMm: yPx / PX_PER_MM,
        rMm: FIXED_SCHOOL_SPEC.optionRadiusPx / PX_PER_MM
      }));

      questions.push({
        number: q,
        col: colIdx,
        row: rowIdx,
        centerYMm: yPx / PX_PER_MM,
        options
      });
    }

    return {
      sheetType: 'fixedSchool',
      questionCount: qCount,
      optionCount: oCount,
      optionLabels,
      rowHeightMm: 12.0,
      questions
    };
  }

  ns.layout = {
    A4_WIDTH_MM,
    A4_HEIGHT_MM,
    PX_PER_MM,
    CANONICAL_WIDTH,
    CANONICAL_HEIGHT,
    FIXED_SCHOOL_SPEC,
    computeFixedSchoolLayout
  };
})(window);
