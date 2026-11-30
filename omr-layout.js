/**
 * Single Source of Truth for OMR Answer Sheet Layout (A4 in millimeters & canonical pixels).
 * Used identically by the PDF template generator, the OpenCV.js detector, and the visual overlay renderer.
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  const A4_WIDTH_MM = 210;
  const A4_HEIGHT_MM = 297;

  /** Canonical warped canvas resolution: 6 px per mm -> 1260 x 1782 px */
  const PX_PER_MM = 6;
  const CANONICAL_WIDTH = A4_WIDTH_MM * PX_PER_MM;   // 1260
  const CANONICAL_HEIGHT = A4_HEIGHT_MM * PX_PER_MM; // 1782

  /** Four concentric-square fiducial marker centers in mm */
  const MARKER_CENTERS_MM = {
    tl: { x: 14, y: 14 },
    tr: { x: 196, y: 14 },
    br: { x: 196, y: 283 },
    bl: { x: 14, y: 283 }
  };

  /** Concentric marker dimensions in mm (outer black, middle white, inner black) */
  const MARKER_SPEC_MM = {
    outerSize: 12,
    middleSize: 8,
    innerSize: 4
  };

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
    computeSheetLayout
  };
})(window);
