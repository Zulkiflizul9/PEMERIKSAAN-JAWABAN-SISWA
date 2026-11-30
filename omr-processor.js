/**
 * OpenCV.js OMR Pipeline: Blur check -> Corner marker detection -> Perspective warp -> Bubble detection.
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

  function findNestedMarkerCandidates(cv, binMat, imgW, imgH) {
    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    const candidates = [];

    try {
      cv.findContours(binMat, contours, hierarchy, cv.RETR_TREE, cv.CHAIN_APPROX_SIMPLE);
      const imgArea = imgW * imgH;
      const minArea = imgArea * 0.00025;
      const maxArea = imgArea * 0.04;

      for (let i = 0; i < contours.size(); i++) {
        const child1 = hierarchy.intPtr(0, i)[2];
        if (child1 < 0) continue;
        const child2 = hierarchy.intPtr(0, child1)[2];
        if (child2 < 0) continue;

        const cntOuter = contours.get(i);
        const cntInner = contours.get(child2);

        const areaOuter = cv.contourArea(cntOuter);
        if (areaOuter < minArea || areaOuter > maxArea) {
          cntOuter.delete();
          cntInner.delete();
          continue;
        }

        const rect = cv.boundingRect(cntOuter);
        const aspect = rect.width / Math.max(1, rect.height);
        const extent = areaOuter / Math.max(1, rect.width * rect.height);
        if (aspect < 0.52 || aspect > 1.92 || extent < 0.50) {
          cntOuter.delete();
          cntInner.delete();
          continue;
        }

        const areaInner = cv.contourArea(cntInner);
        const areaRatio = areaInner / Math.max(1, areaOuter);
        if (areaRatio < 0.03 || areaRatio > 0.38) {
          cntOuter.delete();
          cntInner.delete();
          continue;
        }

        const mOuter = cv.moments(cntOuter);
        const mInner = cv.moments(cntInner);
        if (mOuter.m00 === 0 || mInner.m00 === 0) {
          cntOuter.delete();
          cntInner.delete();
          continue;
        }

        const cx = mOuter.m10 / mOuter.m00;
        const cy = mOuter.m01 / mOuter.m00;
        const ix = mInner.m10 / mInner.m00;
        const iy = mInner.m01 / mInner.m00;
        const centerDist = Math.hypot(cx - ix, cy - iy);
        const maxDim = Math.max(rect.width, rect.height);

        if (centerDist > maxDim * 0.25) {
          cntOuter.delete();
          cntInner.delete();
          continue;
        }

        const aspectScore = 1 - Math.min(1, Math.abs(1 - aspect));
        const ratioScore = 1 - Math.min(1, Math.abs(0.111 - areaRatio) / 0.15);
        const centerScore = 1 - Math.min(1, centerDist / (maxDim * 0.25));
        const score = 0.4 * aspectScore + 0.35 * ratioScore + 0.25 * centerScore;

        candidates.push({
          x: (cx + ix) / 2,
          y: (cy + iy) / 2,
          area: areaOuter,
          score
        });

        cntOuter.delete();
        cntInner.delete();
      }
    } finally {
      contours.delete();
      hierarchy.delete();
    }

    return candidates;
  }

  function findFallbackCornerSquares(cv, binMat, imgW, imgH) {
    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    const candidates = [];

    try {
      cv.findContours(binMat, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      const imgArea = imgW * imgH;
      const minArea = imgArea * 0.00035;
      const maxArea = imgArea * 0.035;

      for (let i = 0; i < contours.size(); i++) {
        const cnt = contours.get(i);
        const area = cv.contourArea(cnt);
        if (area < minArea || area > maxArea) {
          cnt.delete();
          continue;
        }

        const rect = cv.boundingRect(cnt);
        const aspect = rect.width / Math.max(1, rect.height);
        const extent = area / Math.max(1, rect.width * rect.height);
        if (aspect < 0.6 || aspect > 1.65 || extent < 0.62) {
          cnt.delete();
          continue;
        }

        const cx = rect.x + rect.width / 2;
        const cy = rect.y + rect.height / 2;
        const inCornerBand =
          (cx < imgW * 0.33 || cx > imgW * 0.67) &&
          (cy < imgH * 0.33 || cy > imgH * 0.67);

        if (!inCornerBand) {
          cnt.delete();
          continue;
        }

        const peri = cv.arcLength(cnt, true);
        const approx = new cv.Mat();
        cv.approxPolyDP(cnt, approx, 0.05 * peri, true);
        const vertices = approx.rows;
        approx.delete();

        if (vertices >= 4 && vertices <= 6) {
          candidates.push({
            x: cx,
            y: cy,
            area,
            score: 0.55 * extent
          });
        }
        cnt.delete();
      }
    } finally {
      contours.delete();
      hierarchy.delete();
    }

    return candidates;
  }

  function selectFourCorners(candidates, imgW, imgH) {
    if (candidates.length < 4) return null;

    const deduped = [];
    for (const c of candidates.sort((a, b) => b.score - a.score)) {
      const close = deduped.some((d) => Math.hypot(d.x - c.x, d.y - c.y) < Math.min(imgW, imgH) * 0.05);
      if (!close) deduped.push(c);
    }
    if (deduped.length < 4) return null;

    const corners = [
      { key: 'tl', targetX: 0, targetY: 0 },
      { key: 'tr', targetX: imgW, targetY: 0 },
      { key: 'br', targetX: imgW, targetY: imgH },
      { key: 'bl', targetX: 0, targetY: imgH }
    ];

    const diag = Math.hypot(imgW, imgH);
    const chosen = {};
    const usedIndices = new Set();

    for (const corner of corners) {
      let bestIdx = -1;
      let bestRank = -Infinity;

      for (let i = 0; i < deduped.length; i++) {
        if (usedIndices.has(i)) continue;
        const cand = deduped[i];
        const distNorm = Math.hypot(cand.x - corner.targetX, cand.y - corner.targetY) / diag;
        const rank = cand.score * 0.65 + (1 - distNorm) * 0.85;
        if (rank > bestRank) {
          bestRank = rank;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        chosen[corner.key] = deduped[bestIdx];
        usedIndices.add(bestIdx);
      }
    }

    if (!chosen.tl || !chosen.tr || !chosen.br || !chosen.bl) {
      return null;
    }

    const pts = [chosen.tl, chosen.tr, chosen.br, chosen.bl];
    const bySum = [...pts].sort((a, b) => (a.x + a.y) - (b.x + b.y));
    const tl = bySum[0];
    const br = bySum[3];
    const mid = [bySum[1], bySum[2]].sort((a, b) => (b.x - b.y) - (a.x - a.y));
    const tr = mid[0];
    const bl = mid[1];

    const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
    const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
    const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
    const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);

    if (Math.min(topW, botW) < imgW * 0.25 || Math.min(leftH, rightH) < imgH * 0.25) {
      return null;
    }

    const quad = [tl, tr, br, bl];
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const p0 = quad[i];
      const p1 = quad[(i + 1) % 4];
      const p2 = quad[(i + 2) % 4];
      const cross = (p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x);
      if (Math.abs(cross) < 1e-3) return null;
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      else if (s !== sign) return null;
    }

    const areas = quad.map((p) => p.area).sort((a, b) => a - b);
    if (areas[3] / Math.max(1, areas[0]) > 4.5) {
      return null;
    }

    return { tl, tr, br, bl };
  }

  function detectCornerMarkers(cv, grayMat) {
    const w = grayMat.cols;
    const h = grayMat.rows;
    const blurred = new cv.Mat();
    const binAdapt = new cv.Mat();
    const binOtsu = new cv.Mat();

    try {
      cv.GaussianBlur(grayMat, blurred, new cv.Size(3, 3), 0);

      let blockSize = Math.max(21, Math.round(w * 0.045));
      if (blockSize % 2 === 0) blockSize += 1;
      cv.adaptiveThreshold(
        blurred,
        binAdapt,
        255,
        cv.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv.THRESH_BINARY_INV,
        blockSize,
        10
      );

      const candAdapt = findNestedMarkerCandidates(cv, binAdapt, w, h);
      let quad = selectFourCorners(candAdapt, w, h);
      if (quad) return quad;

      cv.threshold(blurred, binOtsu, 0, 255, cv.THRESH_BINARY_INV + cv.THRESH_OTSU);
      const candOtsu = findNestedMarkerCandidates(cv, binOtsu, w, h);
      quad = selectFourCorners(candOtsu, w, h);
      if (quad) return quad;

      const combined = [...candAdapt, ...candOtsu];
      quad = selectFourCorners(combined, w, h);
      if (quad) return quad;

      const fallback = [
        ...combined,
        ...findFallbackCornerSquares(cv, binOtsu, w, h),
        ...findFallbackCornerSquares(cv, binAdapt, w, h)
      ];
      quad = selectFourCorners(fallback, w, h);
      if (quad) return quad;

      const hasCorner = {
        'Kiri Atas': combined.some((c) => c.x < w * 0.45 && c.y < h * 0.45),
        'Kanan Atas': combined.some((c) => c.x > w * 0.55 && c.y < h * 0.45),
        'Kanan Bawah': combined.some((c) => c.x > w * 0.55 && c.y > h * 0.55),
        'Kiri Bawah': combined.some((c) => c.x < w * 0.45 && c.y > h * 0.55)
      };
      const missing = Object.entries(hasCorner)
        .filter(([, ok]) => !ok)
        .map(([name]) => name);

      const detail =
        missing.length > 0 && missing.length < 4
          ? `Sudut yang tidak terbaca: ${missing.join(', ')}.`
          : 'Keempat penanda kotak hitam di sudut lembar tidak terdeteksi.';

      throw new Error(
        `Penanda sudut lembar jawaban tidak terdeteksi lengkap. ${detail} Pastikan lembar rata, tidak terpotong, dan pencahayaan cukup.`
      );
    } finally {
      blurred.delete();
      binAdapt.delete();
      binOtsu.delete();
    }
  }

  function measureBubbleFill(grayData, width, height, cx, cy, r) {
    const innerR = r * 0.68;
    const innerR2 = innerR * innerR;
    const ringMinR = r * 1.25;
    const ringMaxR = r * 1.75;
    const ringMinR2 = ringMinR * ringMinR;
    const ringMaxR2 = ringMaxR * ringMaxR;

    const x0 = Math.max(0, Math.floor(cx - ringMaxR));
    const x1 = Math.min(width - 1, Math.ceil(cx + ringMaxR));
    const y0 = Math.max(0, Math.floor(cy - ringMaxR));
    const y1 = Math.min(height - 1, Math.ceil(cy + ringMaxR));

    const ringPixels = [];
    const innerPixels = [];

    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const rowOffset = y * width;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        const val = grayData[rowOffset + x];
        if (d2 <= innerR2) {
          innerPixels.push(val);
        } else if (d2 >= ringMinR2 && d2 <= ringMaxR2) {
          ringPixels.push(val);
        }
      }
    }

    if (innerPixels.length === 0) return 0;

    let localBg = 235;
    if (ringPixels.length > 0) {
      ringPixels.sort((a, b) => a - b);
      localBg = ringPixels[Math.floor(ringPixels.length * 0.75)];
    }
    localBg = Math.max(120, localBg);

    const darkThreshold = localBg - Math.max(34, localBg * 0.25);
    let darkCount = 0;
    let sumInner = 0;

    for (let i = 0; i < innerPixels.length; i++) {
      const p = innerPixels[i];
      sumInner += p;
      if (p < darkThreshold) {
        darkCount++;
      }
    }

    const darkRatio = darkCount / innerPixels.length;
    const meanInner = sumInner / innerPixels.length;
    const darknessDelta = Math.max(0, (localBg - meanInner) / localBg);

    return 0.65 * darkRatio + 0.35 * Math.min(1, darknessDelta * 1.55);
  }

  function detectAnswersOnWarped(cv, warpedGray, exam) {
    const { computeSheetLayout } = ns.layout;
    const smoothed = new cv.Mat();
    try {
      cv.GaussianBlur(warpedGray, smoothed, new cv.Size(3, 3), 0);
      const grayData = smoothed.data;
      const width = smoothed.cols;
      const height = smoothed.rows;

      const layout = computeSheetLayout(exam.questionCount, exam.optionCount);
      const FILLED_THRESHOLD = 0.33;
      const BORDERLINE_THRESHOLD = 0.21;

      const results = [];

      for (const q of layout.questions) {
        const fillScores = {};
        const ranked = [];

        for (const opt of q.options) {
          const score = measureBubbleFill(grayData, width, height, opt.xPx, opt.yPx, opt.rPx);
          const rounded = Math.round(score * 1000) / 1000;
          fillScores[opt.label] = rounded;
          ranked.push({ label: opt.label, score: rounded });
        }

        ranked.sort((a, b) => b.score - a.score);
        const filled = ranked.filter((r) => r.score >= FILLED_THRESHOLD);
        const top = ranked[0];
        const second = ranked[1] || { label: '', score: 0 };

        let detectedChoice = '';
        let detectedStatus = 'empty';

        if (filled.length === 1) {
          detectedChoice = filled[0].label;
          if (second.score >= BORDERLINE_THRESHOLD && top.score - second.score < 0.13) {
            detectedStatus = 'ambiguous';
          } else {
            detectedStatus = 'answered';
          }
        } else if (filled.length > 1) {
          detectedChoice = '';
          detectedStatus = 'multiple';
        } else if (top.score >= BORDERLINE_THRESHOLD && top.score - second.score >= 0.08) {
          detectedChoice = top.label;
          detectedStatus = 'ambiguous';
        } else {
          detectedChoice = '';
          detectedStatus = 'empty';
        }

        results.push({
          questionNumber: q.number,
          detectedChoice,
          detectedStatus,
          manualChoice: null,
          fillScores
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
      CANONICAL_HEIGHT,
      PX_PER_MM,
      MARKER_CENTERS_MM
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

      const corners = detectCornerMarkers(cv, gray);

      srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        corners.tl.x, corners.tl.y,
        corners.tr.x, corners.tr.y,
        corners.br.x, corners.br.y,
        corners.bl.x, corners.bl.y
      ]);

      dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        MARKER_CENTERS_MM.tl.x * PX_PER_MM, MARKER_CENTERS_MM.tl.y * PX_PER_MM,
        MARKER_CENTERS_MM.tr.x * PX_PER_MM, MARKER_CENTERS_MM.tr.y * PX_PER_MM,
        MARKER_CENTERS_MM.br.x * PX_PER_MM, MARKER_CENTERS_MM.br.y * PX_PER_MM,
        MARKER_CENTERS_MM.bl.x * PX_PER_MM, MARKER_CENTERS_MM.bl.y * PX_PER_MM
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

      const answers = detectAnswersOnWarped(cv, warpedGray, exam);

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
