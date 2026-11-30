/**
 * Synthetic photographed answer sheet generator for quick testing/demo.
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  function createSampleSheetCanvas(exam, options = {}) {
    const {
      A4_WIDTH_MM,
      A4_HEIGHT_MM,
      CANONICAL_WIDTH,
      CANONICAL_HEIGHT,
      PX_PER_MM,
      MARKER_CENTERS_MM,
      MARKER_SPEC_MM,
      computeSheetLayout
    } = ns.layout;

    const {
      studentName = 'Budi Santoso',
      studentClass = 'IX-A',
      accuracyRate = 0.8,
      includeEmptyAndDouble = true,
      tiltPerspective = true,
      blurPx = 0,
      cropCorner = false,
      seed = 1
    } = options;

    const flat = document.createElement('canvas');
    flat.width = CANONICAL_WIDTH;
    flat.height = CANONICAL_HEIGHT;
    const ctx = flat.getContext('2d');

    ctx.fillStyle = '#FCFBF7';
    ctx.fillRect(0, 0, flat.width, flat.height);

    const grad = ctx.createLinearGradient(0, 0, flat.width, flat.height);
    grad.addColorStop(0, 'rgba(255,255,255,0.2)');
    grad.addColorStop(1, 'rgba(215,212,202,0.25)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, flat.width, flat.height);

    Object.entries(MARKER_CENTERS_MM).forEach(([key, { x, y }]) => {
      if (cropCorner && key === 'br') return;
      const cx = x * PX_PER_MM;
      const cy = y * PX_PER_MM;
      const o = MARKER_SPEC_MM.outerSize * PX_PER_MM;
      const m = MARKER_SPEC_MM.middleSize * PX_PER_MM;
      const inn = MARKER_SPEC_MM.innerSize * PX_PER_MM;

      ctx.fillStyle = '#0B0F19';
      ctx.fillRect(cx - o / 2, cy - o / 2, o, o);
      ctx.fillStyle = '#FCFBF7';
      ctx.fillRect(cx - m / 2, cy - m / 2, m, m);
      ctx.fillStyle = '#0B0F19';
      ctx.fillRect(cx - inn / 2, cy - inn / 2, inn, inn);
    });

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('LEMBAR JAWABAN KOMPUTER (LJK)', flat.width / 2, 15 * PX_PER_MM);

    ctx.font = 'bold 25px sans-serif';
    ctx.fillText(`${exam.examName} - ${exam.subject}`, flat.width / 2, 22 * PX_PER_MM);

    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.strokeRect(24 * PX_PER_MM, 30 * PX_PER_MM, 162 * PX_PER_MM, 18 * PX_PER_MM);
    ctx.textAlign = 'left';
    ctx.font = '20px sans-serif';
    ctx.fillStyle = '#1E293B';
    ctx.fillText(`Nama: ${studentName}`, 28 * PX_PER_MM, 37 * PX_PER_MM);
    ctx.fillText(`Kelas: ${studentClass}`, 132 * PX_PER_MM, 37 * PX_PER_MM);

    ctx.strokeStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.moveTo(14 * PX_PER_MM, 52 * PX_PER_MM);
    ctx.lineTo(196 * PX_PER_MM, 52 * PX_PER_MM);
    ctx.stroke();

    const layout = computeSheetLayout(exam.questionCount, exam.optionCount);

    for (const col of layout.columnMeta) {
      ctx.fillStyle = '#F1F5F9';
      ctx.fillRect(
        col.xMm * PX_PER_MM,
        col.yMm * PX_PER_MM,
        col.widthMm * PX_PER_MM,
        col.headerHeightMm * PX_PER_MM
      );
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        col.xMm * PX_PER_MM,
        col.yMm * PX_PER_MM,
        col.widthMm * PX_PER_MM,
        (col.headerHeightMm + col.rowCount * col.rowHeightMm) * PX_PER_MM
      );

      ctx.fillStyle = '#334155';
      ctx.font = `bold ${layout.cols === 4 ? 18 : 21}px sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText('No', (col.xMm + 2.5) * PX_PER_MM, (col.yMm + 5.5) * PX_PER_MM);
      ctx.textAlign = 'center';
      for (const oh of col.optionHeaders) {
        ctx.fillText(oh.label, oh.xMm * PX_PER_MM, (col.yMm + 5.5) * PX_PER_MM);
      }
    }

    let rngState = seed * 9301 + 49297;
    const rand = () => {
      rngState = (rngState * 9301 + 49297) % 233280;
      return rngState / 233280;
    };

    const expectedAnswers = [];

    for (let i = 0; i < layout.questions.length; i++) {
      const q = layout.questions[i];
      const key = exam.answerKey[i] || layout.optionLabels[0];

      let shadedLabels = [];
      if (includeEmptyAndDouble && i === layout.questions.length - 2) {
        shadedLabels = [];
      } else if (includeEmptyAndDouble && i === layout.questions.length - 1) {
        shadedLabels = [layout.optionLabels[0], layout.optionLabels[1]];
      } else if (rand() <= accuracyRate) {
        shadedLabels = [key];
      } else {
        const others = layout.optionLabels.filter((l) => l !== key);
        shadedLabels = [others[Math.floor(rand() * others.length)]];
      }

      expectedAnswers.push({
        questionNumber: q.number,
        shadedLabels
      });

      ctx.fillStyle = '#1E293B';
      ctx.textAlign = 'left';
      ctx.font = `bold ${layout.cols === 4 ? 19 : 22}px sans-serif`;
      ctx.fillText(
        String(q.number).padStart(2, '0') + '.',
        q.numberXMm * PX_PER_MM,
        (q.centerYMm + 1.2) * PX_PER_MM
      );

      for (const opt of q.options) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(opt.xPx, opt.yPx, opt.rPx, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#B0BAC7';
        ctx.font = `${layout.cols === 4 ? 14 : 17}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(opt.label, opt.xPx, opt.yPx + 1);

        if (shadedLabels.includes(opt.label)) {
          ctx.beginPath();
          ctx.arc(opt.xPx, opt.yPx, opt.rPx * 0.92, 0, Math.PI * 2);
          ctx.fillStyle = '#1E232D';
          ctx.fill();
        }
        ctx.restore();
      }
    }

    if (!tiltPerspective && blurPx <= 0) {
      return { canvas: flat, expectedAnswers };
    }

    const photo = document.createElement('canvas');
    photo.width = 1400;
    photo.height = 1920;
    const pCtx = photo.getContext('2d');

    pCtx.fillStyle = '#B8A99A';
    pCtx.fillRect(0, 0, photo.width, photo.height);

    pCtx.save();
    if (blurPx > 0) {
      pCtx.filter = `blur(${blurPx}px)`;
    }

    pCtx.translate(photo.width / 2, photo.height / 2);
    if (tiltPerspective) {
      pCtx.rotate(0.035);
      pCtx.transform(1, 0.015, -0.02, 0.96, 0, 0);
    }
    const drawW = 1180;
    const drawH = Math.round(drawW * (A4_HEIGHT_MM / A4_WIDTH_MM));
    pCtx.shadowColor = 'rgba(0,0,0,0.28)';
    pCtx.shadowBlur = 24;
    pCtx.drawImage(flat, -drawW / 2, -drawH / 2, drawW, drawH);
    pCtx.restore();

    return { canvas: photo, expectedAnswers };
  }

  function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.9) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    });
  }

  ns.demo = {
    createSampleSheetCanvas,
    canvasToBlob
  };
})(window);
