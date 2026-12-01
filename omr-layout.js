/**
 * Single Source of Truth for OMR Answer Sheet Layouts (A4 in millimeters & canonical pixels).
 * Supports both:
 *  1. Official School Sheet ("LEMBAR JAWABAN PILIHAN GANDA FIX.pdf" - 30 questions, A-E, 3x10 grid)
 *  2. Auto 4-Corner OMR Sheet (10-100 questions, A-D / A-E)
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  const A4_WIDTH_MM = 210;
  const A4_HEIGHT_MM = 297;

  /** Canonical warped canvas resolution: 6 px per mm -> 1260 x 1782 px */
  const PX_PER_MM = 6;
  const CANONICAL_WIDTH = A4_WIDTH_MM * PX_PER_MM;   // 1260
  const CANONICAL_HEIGHT = A4_HEIGHT_MM * PX_PER_MM; // 1782

  /** Four concentric-square fiducial marker centers in mm (Auto 4-corner template) */
  const MARKER_CENTERS_MM = {
    tl: { x: 14, y: 14 },
    tr: { x: 196, y: 14 },
    br: { x: 196, y: 283 },
    bl: { x: 14, y: 283 }
  };

  /** Concentric marker dimensions in mm */
  const MARKER_SPEC_MM = {
    outerSize: 12,
    middleSize: 8,
    innerSize: 4
  };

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

  function computeSheetLayout(questionCount, optionCount) {
    const qCount = Math.max(10, Math.min(100, Number(questionCount) || 30));
    const oCount = optionCount === 5 ? 5 : 4;
    const optionLabels = oCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];

    let cols = 1;
    if (qCount > 50) {
      cols = 4;
    } else if (qCount > 25) {
      cols = 2;
    }

    const rowsPerCol = Math.ceil(qCount / cols);
    const gridTopMm = 56;
    const colHeaderHeightMm = 8;
    const maxGridBodyHeightMm = 202;
    const rowHeightMm = Math.min(
      cols === 1 ? 9.8 : cols === 2 ? 8.6 : 8.0,
      maxGridBodyHeightMm / rowsPerCol
    );

    let startXMm;
    let colWidthMm;
    let colGapMm;
    let bubbleRadiusMm;
    let numberColWidthMm;
    let optionPitchMm;

    if (cols === 1) {
      colWidthMm = 112;
      colGapMm = 0;
      startXMm = (A4_WIDTH_MM - colWidthMm) / 2;
      bubbleRadiusMm = 2.7;
      numberColWidthMm = 16;
      optionPitchMm = oCount === 5 ? 16 : 19;
    } else if (cols === 2) {
      colGapMm = 12;
      colWidthMm = 82;
      const totalW = cols * colWidthMm + (cols - 1) * colGapMm;
      startXMm = (A4_WIDTH_MM - totalW) / 2;
      bubbleRadiusMm = 2.4;
      numberColWidthMm = 13;
      optionPitchMm = oCount === 5 ? 12.2 : 14.5;
    } else {
      colGapMm = 4.5;
      colWidthMm = 42.125;
      const totalW = cols * colWidthMm + (cols - 1) * colGapMm;
      startXMm = (A4_WIDTH_MM - totalW) / 2;
      bubbleRadiusMm = 2.1;
      numberColWidthMm = 9.0;
      optionPitchMm = oCount === 5 ? 6.4 : 7.8;
    }

    const questions = [];
    const columnMeta = [];

    for (let c = 0; c < cols; c++) {
      const colX = startXMm + c * (colWidthMm + colGapMm);
      const firstOptionCenterX = colX + numberColWidthMm + bubbleRadiusMm + 2.0;

      const startQ = c * rowsPerCol + 1;
      if (startQ <= qCount) {
        const endQ = Math.min(qCount, (c + 1) * rowsPerCol);
        columnMeta.push({
          colIndex: c,
          xMm: colX,
          yMm: gridTopMm,
          widthMm: colWidthMm,
          headerHeightMm: colHeaderHeightMm,
          rowCount: endQ - startQ + 1,
          rowHeightMm,
          optionHeaders: optionLabels.map((label, oi) => ({
            label,
            xMm: firstOptionCenterX + oi * optionPitchMm
          }))
        });
      }

      for (let r = 0; r < rowsPerCol; r++) {
        const qNum = c * rowsPerCol + r + 1;
        if (qNum > qCount) break;

        const centerY = gridTopMm + colHeaderHeightMm + (r + 0.5) * rowHeightMm;
        const options = optionLabels.map((label, oi) => {
          const centerX = firstOptionCenterX + oi * optionPitchMm;
          return {
            label,
            index: oi,
            xMm: centerX,
            yMm: centerY,
            rMm: bubbleRadiusMm,
            xPx: centerX * PX_PER_MM,
            yPx: centerY * PX_PER_MM,
            rPx: bubbleRadiusMm * PX_PER_MM
          };
        });

        questions.push({
          number: qNum,
          col: c,
          row: r,
          numberXMm: colX + 2.0,
          centerYMm: centerY,
          options
        });
      }
    }

    questions.sort((a, b) => a.number - b.number);

    return {
      sheetType: 'auto4corner',
      questionCount: qCount,
      optionCount: oCount,
      optionLabels,
      cols,
      rowsPerCol,
      gridTopMm,
      colHeaderHeightMm,
      rowHeightMm,
      bubbleRadiusMm,
      columnMeta,
      questions
    };
  }

  ns.layout = {
    A4_WIDTH_MM,
    A4_HEIGHT_MM,
    PX_PER_MM,
    CANONICAL_WIDTH,
    CANONICAL_HEIGHT,
    MARKER_CENTERS_MM,
    MARKER_SPEC_MM,
    FIXED_SCHOOL_SPEC,
    computeFixedSchoolLayout,
    computeSheetLayout
  };
})(window);
