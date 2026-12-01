/**
 * OpenCV.js OMR Pipeline for Official School Sheet
 * ("LEMBAR JAWABAN PILIHAN GANDA FIX.pdf" - 30q A-E, X/O/shading marks).
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});
  let cvReadyPromise = null;

  function waitForOpenCV() {
    if (cvReadyPromise) return cvReadyPromise;

    cvReadyPromise = new Promise((resolve, reject) => {
      const startTime = Date.now();
      const timeoutMs = 45000;
      let hookInstalled = false;

      function finishReady() {
        if (global.cv && typeof global.cv.then === 'function') {
          try {
            delete global.cv.then;
          } catch {
            global.cv.then = undefined;
          }
        }
        resolve(global.cv);
      }

      function check() {
        if (global.cv) {
          if (typeof global.cv.Mat === 'function') {
            finishReady();
            return;
          }
          if (!hookInstalled) {
            hookInstalled = true;
            const prev = global.cv.onRuntimeInitialized;
            global.cv.onRuntimeInitialized = () => {
              if (typeof prev === 'function') prev();
              finishReady();
            };
          }
        }

        if (Date.now() - startTime > timeoutMs) {
          reject(new Error('Waktu tunggu pemuatan OpenCV.js habis.'));
          return;
        }
        setTimeout(check, 100);
      }

      check();
    });

    return cvReadyPromise;
  }

  function loadToCanvas(source, maxDim = 1800) {
    return new Promise((resolve, reject) => {
      const drawElement = (el, w, h) => {
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(el, 0, 0, cw, ch);
        resolve(canvas);
      };

      if (source instanceof HTMLCanvasElement) {
        drawElement(source, source.width, source.height);
        return;
      }

      if (source instanceof HTMLImageElement) {
        if (source.complete && source.naturalWidth > 0) {
          drawElement(source, source.naturalWidth, source.naturalHeight);
        } else {
          source.onload = () => drawElement(source, source.naturalWidth, source.naturalHeight);
          source.onerror = () => reject(new Error('Gagal membaca gambar.'));
        }
        return;
      }

      let objectUrl = null;
      const img = new Image();
      img.onload = () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        drawElement(img, img.naturalWidth, img.naturalHeight);
      };
      img.onerror = () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        reject(new Error('Format gambar tidak valid atau file rusak.'));
      };

      if (source instanceof Blob) {
        objectUrl = URL.createObjectURL(source);
        img.src = objectUrl;
      } else if (typeof source === 'string') {
        img.src = source;
      } else {
        reject(new Error('Sumber gambar tidak dikenali.'));
      }
    });
  }

  function measureSharpness(cv, grayMat) {
    const targetW = 1000;
    const scale = targetW / grayMat.cols;
    const targetH = Math.max(1, Math.round(grayMat.rows * scale));
    const resized = new cv.Mat();
    const lap = new cv.Mat();
    const mean = new cv.Mat();
    const std = new cv.Mat();

    try {
      cv.resize(grayMat, resized, new cv.Size(targetW, targetH), 0, 0, cv.INTER_AREA);
      cv.Laplacian(resized, lap, cv.CV_64F);
      cv.meanStdDev(lap, mean, std);
      const stdVal = std.doubleAt(0, 0);
      return stdVal * stdVal;
    } finally {
      resized.delete();
      lap.delete();
      mean.delete();
      std.delete();
    }
  }

  function orderQuadPoints(pts) {
    const bySum = [...pts].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    const tl = bySum[0];
    const br = bySum[3];
    const mid = [bySum[1], bySum[2]].sort((a, b) => (b.x - b.y) - (a.x - a.y));
    const tr = mid[0];
    const bl = mid[1];
    return { tl, tr, br, bl };
  }

  function isConvexQuad(quad) {
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const p0 = quad[i];
      const p1 = quad[(i + 1) % 4];
      const p2 = quad[(i + 2) % 4];
      const cross = (p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x);
      if (Math.abs(cross) < 1e-3) return false;
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
    return true;
  }

  // ==================== FIXED SCHOOL SHEET ("LEMBAR JAWABAN PILIHAN GANDA FIX") ====================
  function extractQuadFromContours(cv, binMat, imgW, imgH) {
    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    const imgArea = imgW * imgH;

    try {
      cv.findContours(binMat, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      let bestQuad = null;
      let bestArea = 0;

      for (let i = 0; i < contours.size(); i++) {
        const cnt = contours.get(i);
        const area = cv.contourArea(cnt);
        if (area < imgArea * 0.22 || area > imgArea * 0.985 || area <= bestArea) {
          cnt.delete();
          continue;
        }

        const peri = cv.arcLength(cnt, true);
        let pts = null;

        for (const eps of [0.02, 0.03, 0.045]) {
          const approx = new cv.Mat();
          cv.approxPolyDP(cnt, approx, eps * peri, true);
          if (approx.rows === 4) {
            pts = [];
            for (let k = 0; k < 4; k++) {
              pts.push({
                x: approx.intPtr(k, 0)[0],
                y: approx.intPtr(k, 0)[1]
              });
            }
            approx.delete();
            break;
          }
          approx.delete();
        }

        if (!pts) {
          // Extreme corner fallback from contour points
          let minSum = Infinity, maxSum = -Infinity, minDiff = Infinity, maxDiff = -Infinity;
          let pTL = null, pBR = null, pTR = null, pBL = null;
          const totalPts = cnt.rows;
          for (let k = 0; k < totalPts; k++) {
            const px = cnt.intPtr(k, 0)[0];
            const py = cnt.intPtr(k, 0)[1];
            const s = px + py;
            const d = px - py;
            if (s < minSum) { minSum = s; pTL = { x: px, y: py }; }
            if (s > maxSum) { maxSum = s; pBR = { x: px, y: py }; }
            if (d > maxDiff) { maxDiff = d; pTR = { x: px, y: py }; }
            if (d < minDiff) { minDiff = d; pBL = { x: px, y: py }; }
          }
          if (pTL && pTR && pBR && pBL) {
            pts = [pTL, pTR, pBR, pBL];
          }
        }

        cnt.delete();
        if (!pts || pts.length !== 4) continue;

        const ordered = orderQuadPoints(pts);
        const { tl, tr, br, bl } = ordered;
        if (!isConvexQuad([tl, tr, br, bl])) continue;

        const avgW = (Math.hypot(tr.x - tl.x, tr.y - tl.y) + Math.hypot(br.x - bl.x, br.y - bl.y)) / 2;
        const avgH = (Math.hypot(bl.x - tl.x, bl.y - tl.y) + Math.hypot(br.x - tr.x, br.y - tr.y)) / 2;
        const ratio = avgW / Math.max(1, avgH);

        if (avgW >= imgW * 0.30 && avgH >= imgH * 0.35 && ratio >= 0.45 && ratio <= 0.96) {
          bestArea = area;
          bestQuad = ordered;
        }
      }

      return bestQuad;
    } finally {
      contours.delete();
      hierarchy.delete();
    }
  }

  function detectPaperQuad(cv, grayMat) {
    const w = grayMat.cols;
    const h = grayMat.rows;
    const blurred = new cv.Mat();
    const mask = new cv.Mat();
    const closed = new cv.Mat();
    const edges = new cv.Mat();
    const dilEdges = new cv.Mat();
    const kClose = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(13, 13));
    const kDil = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));

    try {
      cv.GaussianBlur(grayMat, blurred, new cv.Size(5, 5), 0);

      // Pass 1: Bright paper threshold vs desk
      cv.threshold(blurred, mask, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
      cv.morphologyEx(mask, closed, cv.MORPH_CLOSE, kClose);
      let quad = extractQuadFromContours(cv, closed, w, h);
      if (quad) return quad;

      // Pass 2: Canny edge contour
      cv.Canny(blurred, edges, 40, 125);
      cv.dilate(edges, dilEdges, kDil);
      quad = extractQuadFromContours(cv, dilEdges, w, h);
      if (quad) return quad;

      // Pass 3: Tight full-frame A4 scan/photo fallback
      const ratio = w / Math.max(1, h);
      if (ratio >= 0.56 && ratio <= 0.88) {
        return {
          tl: { x: 0, y: 0 },
          tr: { x: w - 1, y: 0 },
          br: { x: w - 1, y: h - 1 },
          bl: { x: 0, y: h - 1 }
        };
      }

      return null;
    } finally {
      blurred.delete();
      mask.delete();
      closed.delete();
      edges.delete();
      dilEdges.delete();
      kClose.delete();
      kDil.delete();
    }
  }

  /**
   * Verify presence of the school sheet's letterhead divider & 3x10 grid,
   * and apply sub-2px (dx, dy) fine alignment via 1D comb cross-correlation.
   */
  function validateAndRefineFixedSheet(cv, warpedRgba, warpedGray) {
    const { FIXED_SCHOOL_SPEC, CANONICAL_WIDTH, CANONICAL_HEIGHT } = ns.layout;
    const blurred = new cv.Mat();
    const bin = new cv.Mat();

    try {
      cv.GaussianBlur(warpedGray, blurred, new cv.Size(3, 3), 0);
      cv.adaptiveThreshold(blurred, bin, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 31, 14);

      const data = bin.data;
      const w = bin.cols;
      const h = bin.rows;

      // 1. Check horizontal letterhead divider bar (y ~ 254)
      let maxDividerRatio = 0;
      const divX0 = 150;
      const divX1 = 1110;
      const divSpan = divX1 - divX0;
      for (let y = 140; y <= 360; y++) {
        let dark = 0;
        const rowOff = y * w;
        for (let x = divX0; x < divX1; x++) {
          if (data[rowOff + x] > 0) dark++;
        }
        const ratio = dark / divSpan;
        if (ratio > maxDividerRatio) maxDividerRatio = ratio;
      }

      // 2. 1D row ink density profile for 10 answer rows (y ~ 739..1387)
      const gridX0 = 110;
      const gridX1 = 1150;
      const gridXSpan = gridX1 - gridX0;
      const rowDens = new Float32Array(h);
      for (let y = 640; y < 1490; y++) {
        let dark = 0;
        const rowOff = y * w;
        for (let x = gridX0; x < gridX1; x++) {
          if (data[rowOff + x] > 0) dark++;
        }
        rowDens[y] = dark / gridXSpan;
      }

      // Subtract local vertical average (±22 px) to isolate sharp row peaks
      const rowExcess = new Float32Array(h);
      for (let y = 665; y < 1465; y++) {
        let sum = 0;
        for (let t = -22; t <= 22; t++) sum += rowDens[y + t];
        rowExcess[y] = rowDens[y] - sum / 45;
      }

      let bestDy = 0;
      let bestRowScore = -Infinity;
      for (let dy = -38; dy <= 38; dy++) {
        let score = 0;
        for (const ry of FIXED_SCHOOL_SPEC.rowYs) {
          const cy = Math.round(ry + dy);
          for (let t = -7; t <= 7; t++) {
            score += rowExcess[cy + t] || 0;
          }
        }
        if (score > bestRowScore) {
          bestRowScore = score;
          bestDy = dy;
        }
      }

      const combContrast = bestRowScore / 150; // normalized per sampled pixel
      if (combContrast < 0.016 || (maxDividerRatio < 0.25 && combContrast < 0.028)) {
        throw new Error(
          'Lembar jawaban tidak terbaca. Pastikan foto menampilkan LEMBAR JAWABAN PILIHAN GANDA FIX secara utuh, rata, dan pencahayaan cukup.'
        );
      }

      // 3. 1D column ink density profile for 18 expected X anchors (numbers + A..E)
      const colDens = new Float32Array(w);
      const yTop = Math.max(660, Math.round(FIXED_SCHOOL_SPEC.rowYs[0] + bestDy - 18));
      const yBot = Math.min(1460, Math.round(FIXED_SCHOOL_SPEC.rowYs[9] + bestDy + 18));
      const ySpan = Math.max(1, yBot - yTop);

      for (let x = 80; x < 1180; x++) {
        let dark = 0;
        for (let y = yTop; y < yBot; y++) {
          if (data[y * w + x] > 0) dark++;
        }
        colDens[x] = dark / ySpan;
      }

      const colExcess = new Float32Array(w);
      for (let x = 100; x < 1160; x++) {
        let sum = 0;
        for (let t = -16; t <= 16; t++) sum += colDens[x + t];
        colExcess[x] = colDens[x] - sum / 33;
      }

      const xAnchors = [
        ...FIXED_SCHOOL_SPEC.numberXs,
        ...FIXED_SCHOOL_SPEC.colXs[0],
        ...FIXED_SCHOOL_SPEC.colXs[1],
        ...FIXED_SCHOOL_SPEC.colXs[2]
      ];

      let bestDx = 0;
      let bestColScore = -Infinity;
      for (let dx = -34; dx <= 34; dx++) {
        let score = 0;
        for (const ax of xAnchors) {
          const cx = Math.round(ax + dx);
          for (let t = -6; t <= 6; t++) {
            score += colExcess[cx + t] || 0;
          }
        }
        if (score > bestColScore) {
          bestColScore = score;
          bestDx = dx;
        }
      }

      // Shift warped Mats by (-bestDx, -bestDy) so sheet aligns with exact canonical layout
      if (bestDx !== 0 || bestDy !== 0) {
        const M = cv.matFromArray(2, 3, cv.CV_64FC1, [1, 0, -bestDx, 0, 1, -bestDy]);
        const tmpRgba = new cv.Mat();
        const tmpGray = new cv.Mat();
        try {
          cv.warpAffine(
            warpedRgba,
            tmpRgba,
            M,
            new cv.Size(CANONICAL_WIDTH, CANONICAL_HEIGHT),
            cv.INTER_LINEAR,
            cv.BORDER_CONSTANT,
            new cv.Scalar(255, 255, 255, 255)
          );
          cv.warpAffine(
            warpedGray,
            tmpGray,
            M,
            new cv.Size(CANONICAL_WIDTH, CANONICAL_HEIGHT),
            cv.INTER_LINEAR,
            cv.BORDER_CONSTANT,
            new cv.Scalar(255)
          );
          tmpRgba.copyTo(warpedRgba);
          tmpGray.copyTo(warpedGray);
        } finally {
          M.delete();
          tmpRgba.delete();
          tmpGray.delete();
        }
      }
    } finally {
      blurred.delete();
      bin.delete();
    }
  }

  /**
   * Measure X-cross, O-circle, or shading mark around a printed option letter (A-E).
   */
  function measureLetterMarkStats(grayData, width, height, cx, cy) {
    const bgPixels = [];
    const xBg0 = Math.max(0, Math.floor(cx - 20));
    const xBg1 = Math.min(width - 1, Math.ceil(cx + 20));

    // Sample clean inter-row blank paper strips above & below option letter
    for (const yOff of [-32, -29, -26, 26, 29, 32]) {
      const y = Math.round(cy + yOff);
      if (y < 0 || y >= height) continue;
      const rowOff = y * width;
      for (let x = xBg0; x <= xBg1; x += 2) {
        bgPixels.push(grayData[rowOff + x]);
      }
    }

    let localBg = 240;
    if (bgPixels.length > 0) {
      bgPixels.sort((a, b) => a - b);
      localBg = bgPixels[Math.floor(bgPixels.length * 0.75)];
    }
    localBg = Math.max(120, localBg);
    const darkThreshold = localBg - Math.max(26, localBg * 0.21);

    const halfW = 20;
    const halfH = 19;
    const x0 = Math.max(0, Math.floor(cx - halfW));
    const x1 = Math.min(width - 1, Math.ceil(cx + halfW));
    const y0 = Math.max(0, Math.floor(cy - halfH));
    const y1 = Math.min(height - 1, Math.ceil(cy + halfH));

    let totalPixels = 0;
    let totalDark = 0;
    let haloPixels = 0;
    let haloDark = 0;

    for (let y = y0; y <= y1; y++) {
      const dy = Math.abs(y - cy);
      const rowOff = y * width;
      for (let x = x0; x <= x1; x++) {
        const dx = Math.abs(x - cx);
        const isDark = grayData[rowOff + x] < darkThreshold;
        totalPixels++;
        if (isDark) totalDark++;

        if (dx > 10 || dy > 13) {
          haloPixels++;
          if (isDark) haloDark++;
        }
      }
    }

    return {
      totalRatio: totalPixels > 0 ? totalDark / totalPixels : 0,
      haloRatio: haloPixels > 0 ? haloDark / haloPixels : 0
    };
  }

  function detectFixedSchoolAnswers(cv, warpedGray, exam) {
    const { computeFixedSchoolLayout } = ns.layout;
    const smoothed = new cv.Mat();

    try {
      cv.GaussianBlur(warpedGray, smoothed, new cv.Size(3, 3), 0);
      const grayData = smoothed.data;
      const width = smoothed.cols;
      const height = smoothed.rows;

      const layout = computeFixedSchoolLayout(exam.questionCount, exam.optionCount);
      const allTotals = [];
      const allHalos = [];
      const rawStats = [];

      for (const q of layout.questions) {
        const rowOpts = [];
        for (const opt of q.options) {
          const st = measureLetterMarkStats(grayData, width, height, opt.xPx, opt.yPx);
          allTotals.push(st.totalRatio);
          allHalos.push(st.haloRatio);
          rowOpts.push({ label: opt.label, ...st });
        }
        rawStats.push({ qNum: q.number, rowOpts });
      }

      // Sheet-level unmarked letter baseline (25th percentile across all cells)
      const sortedTotals = [...allTotals].sort((a, b) => a - b);
      const sortedHalos = [...allHalos].sort((a, b) => a - b);
      const baseTotal = sortedTotals[Math.floor(sortedTotals.length * 0.25)] || 0;
      const baseHalo = sortedHalos[Math.floor(sortedHalos.length * 0.25)] || 0;

      const MARKED_THRESHOLD = 0.085;
      const BORDERLINE_THRESHOLD = 0.048;
      const results = [];

      for (const row of rawStats) {
        const fillScores = {};
        const ranked = [];

        for (const o of row.rowOpts) {
          const rawScore =
            0.50 * Math.max(0, o.totalRatio - baseTotal) +
            0.90 * Math.max(0, o.haloRatio - baseHalo);
          const rounded = Math.round(rawScore * 1000) / 1000;
          fillScores[o.label] = rounded;
          ranked.push({ label: o.label, score: rounded });
        }

        const scoresSortedAsc = ranked.map((r) => r.score).sort((a, b) => a - b);
        const rowMedian = scoresSortedAsc[Math.floor((scoresSortedAsc.length - 1) / 2)] || 0;

        ranked.sort((a, b) => b.score - a.score);
        const filled = ranked.filter(
          (r) => r.score >= MARKED_THRESHOLD && r.score - rowMedian >= 0.055
        );
        const top = ranked[0];
        const second = ranked[1] || { label: '', score: 0 };

        let detectedChoice = '';
        let detectedStatus = 'empty';

        if (filled.length === 1) {
          detectedChoice = filled[0].label;
          if (second.score >= BORDERLINE_THRESHOLD && top.score - second.score < 0.045) {
            detectedStatus = 'ambiguous';
          } else {
            detectedStatus = 'answered';
          }
        } else if (filled.length > 1) {
          detectedChoice = '';
          detectedStatus = 'multiple';
        } else if (top.score >= BORDERLINE_THRESHOLD && top.score - second.score >= 0.03) {
          detectedChoice = top.label;
          detectedStatus = 'ambiguous';
        } else {
          detectedChoice = '';
          detectedStatus = 'empty';
        }

        results.push({
          questionNumber: row.qNum,
          detectedChoice,
          detectedStatus,
          manualChoice: null,
          fillScores
        });
      }

      // If exam has >30 questions configured, pad remaining as empty for check
      for (let q = layout.questionCount + 1; q <= exam.questionCount; q++) {
        results.push({
          questionNumber: q,
          detectedChoice: '',
          detectedStatus: 'empty',
          manualChoice: null,
          fillScores: {}
        });
      }

      return results;
    } finally {
      smoothed.delete();
    }
  }

  async function processAnswerSheet(imageSource, exam) {
    const {
      CANONICAL_WIDTH,
      CANONICAL_HEIGHT
    } = ns.layout;

    const cv = await waitForOpenCV();
    const inputCanvas = await loadToCanvas(imageSource, 1800);

    const src = cv.imread(inputCanvas);
    const gray = new cv.Mat();
    const warpedRgba = new cv.Mat();
    const warpedGray = new cv.Mat();
    let srcTri = null;
    let dstTri = null;
    let M = null;

    try {
      cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

      const sharpness = measureSharpness(cv, gray);
      if (sharpness < 20) {
        throw new Error(
          `Gambar terlalu buram (ketajaman ${sharpness.toFixed(1)}). Pastikan fokus kamera jelas dan tangan tidak goyang saat memotret.`
        );
      }

      // Acuan utama: "LEMBAR JAWABAN PILIHAN GANDA FIX.pdf"
      const paperQuad = detectPaperQuad(cv, gray);
      if (!paperQuad) {
        throw new Error(
          'Tepi lembar kertas tidak terdeteksi lengkap. Pastikan seluruh lembar LEMBAR JAWABAN PILIHAN GANDA FIX terlihat utuh, rata, dengan pencahayaan cukup.'
        );
      }

      const sheetType = 'fixedSchool';
      srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        paperQuad.tl.x, paperQuad.tl.y,
        paperQuad.tr.x, paperQuad.tr.y,
        paperQuad.br.x, paperQuad.br.y,
        paperQuad.bl.x, paperQuad.bl.y
      ]);

      dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        0, 0,
        CANONICAL_WIDTH - 1, 0,
        CANONICAL_WIDTH - 1, CANONICAL_HEIGHT - 1,
        0, CANONICAL_HEIGHT - 1
      ]);

      M = cv.getPerspectiveTransform(srcTri, dstTri);
      cv.warpPerspective(
        src,
        warpedRgba,
        M,
        new cv.Size(CANONICAL_WIDTH, CANONICAL_HEIGHT),
        cv.INTER_LINEAR,
        cv.BORDER_CONSTANT,
        new cv.Scalar(255, 255, 255, 255)
      );
      cv.cvtColor(warpedRgba, warpedGray, cv.COLOR_RGBA2GRAY);

      validateAndRefineFixedSheet(cv, warpedRgba, warpedGray);
      const answers = detectFixedSchoolAnswers(cv, warpedGray, exam);

      const fullCanvas = document.createElement('canvas');
      cv.imshow(fullCanvas, warpedRgba);

      const previewW = 756;
      const previewH = Math.round(previewW * (CANONICAL_HEIGHT / CANONICAL_WIDTH));
      const previewCanvas = document.createElement('canvas');
      previewCanvas.width = previewW;
      previewCanvas.height = previewH;
      const pCtx = previewCanvas.getContext('2d');
      pCtx.drawImage(fullCanvas, 0, 0, previewW, previewH);
      const warpedImageDataUrl = previewCanvas.toDataURL('image/jpeg', 0.74);

      return {
        sheetType,
        answers,
        warpedImageDataUrl,
        metrics: {
          sharpness: Math.round(sharpness * 10) / 10
        }
      };
    } finally {
      src.delete();
      gray.delete();
      warpedRgba.delete();
      warpedGray.delete();
      if (srcTri) srcTri.delete();
      if (dstTri) dstTri.delete();
      if (M) M.delete();
    }
  }

  ns.processor = {
    waitForOpenCV,
    processAnswerSheet
  };
})(window);
