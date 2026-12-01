/**
 * Synthetic photographed answer sheet generator for quick testing/demo.
 * Supports both LEMBAR JAWABAN PILIHAN GANDA FIX (school sheet) and 4-corner OMR sheet.
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  function createFixedSchoolSampleCanvas(exam, options = {}) {
    const {
      A4_WIDTH_MM,
      A4_HEIGHT_MM,
      CANONICAL_WIDTH,
      CANONICAL_HEIGHT,
      FIXED_SCHOOL_SPEC,
      computeFixedSchoolLayout
    } = ns.layout;

    const {
      studentName = 'Andi Pratama',
      studentClass = 'X-A',
      accuracyRate = 0.85,
      includeEmptyAndDouble = true,
      markStyle = 'mixed', // 'cross' | 'circle' | 'shade' | 'mixed'
      tiltPerspective = true,
      blurPx = 0,
      seed = 11
    } = options;

    const flat = document.createElement('canvas');
    flat.width = CANONICAL_WIDTH;
    flat.height = CANONICAL_HEIGHT;
    const ctx = flat.getContext('2d');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, flat.width, flat.height);

    // Subtle desk lighting gradient across paper
    const grad = ctx.createLinearGradient(0, 0, flat.width, flat.height);
    grad.addColorStop(0, 'rgba(255,255,255,0.1)');
    grad.addColorStop(1, 'rgba(225,228,226,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, flat.width, flat.height);

    // School letterhead (matching LEMBAR JAWABAN PILIHAN GANDA FIX.pdf)
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.font = '26px serif';
    ctx.fillText('PEMERINTAH PROVINSI SULAWESI TENGAH', flat.width / 2, 118);
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('SMAN 1 DAMPAL SELATAN', flat.width / 2, 160);
    ctx.font = '18px serif';
    ctx.fillText('Jalan. Raja Alam No. 35 Bangkir, Tolitoli, Sulawesi Tengah 94554', flat.width / 2, 195);

    // Logo placeholders on left & right
    ctx.fillStyle = '#1E3A8A';
    ctx.fillRect(120, 92, 125, 138);
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(136, 108, 93, 106);

    ctx.beginPath();
    ctx.arc(1058, 162, 68, 0, Math.PI * 2);
    ctx.fillStyle = '#047857';
    ctx.fill();

    // Double horizontal divider bar (exact y ~ 254 px)
    ctx.fillStyle = '#000000';
    ctx.fillRect(79, 249, 1102, 3);
    ctx.fillRect(79, 256, 1102, 5);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 26px serif';
    ctx.fillText('LEMBAR JAWABAN', flat.width / 2, 368);
    ctx.font = 'bold 24px serif';
    ctx.fillText((exam.examName || 'PENILAIAN SUMATIF AKHIR SEMESTER').toUpperCase().slice(0, 44), flat.width / 2, 405);

    ctx.textAlign = 'left';
    ctx.font = '22px serif';
    ctx.fillText(`Nama  : ${studentName}`, 180, 505);
    ctx.fillText(`Kelas : ${studentClass}`, 180, 545);
    ctx.fillText(`Mapel : ${exam.subject || 'Matematika'}`, 655, 505);

    ctx.textAlign = 'center';
    ctx.font = 'bold 24px serif';
    ctx.fillText('JAWABAN', flat.width / 2, 648);

    const layout = computeFixedSchoolLayout(Math.min(30, exam.questionCount), exam.optionCount);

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

      // Draw question number
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'left';
      ctx.font = 'bold 24px serif';
      const numX = FIXED_SCHOOL_SPEC.numberXs[q.col] - 12;
      ctx.fillText(`${q.number}.`, numX, q.options[0].yPx + 8);

      // Draw printed options A B C D E and student marks
      for (const opt of q.options) {
        ctx.fillStyle = '#000000';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 25px serif';
        ctx.fillText(opt.label, opt.xPx, opt.yPx);

        if (shadedLabels.includes(opt.label)) {
          const styleChoice =
            markStyle === 'mixed'
              ? ['cross', 'circle', 'shade'][i % 3]
              : markStyle;

          ctx.save();
          ctx.strokeStyle = '#111827';
          ctx.fillStyle = 'rgba(17, 24, 39, 0.86)';
          if (styleChoice === 'cross') {
            ctx.lineWidth = 4.2;
            ctx.beginPath();
            ctx.moveTo(opt.xPx - 14, opt.yPx - 14);
            ctx.lineTo(opt.xPx + 14, opt.yPx + 14);
            ctx.moveTo(opt.xPx + 14, opt.yPx - 14);
            ctx.lineTo(opt.xPx - 14, opt.yPx + 14);
            ctx.stroke();
          } else if (styleChoice === 'circle') {
            ctx.lineWidth = 3.8;
            ctx.beginPath();
            ctx.arc(opt.xPx, opt.yPx, 15.5, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(opt.xPx, opt.yPx, 15, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      }
    }

    if (!tiltPerspective && blurPx <= 0) {
      return { canvas: flat, expectedAnswers };
    }

    const photo = document.createElement('canvas');
    photo.width = 1400;
    photo.height = 1920;
    const pCtx = photo.getContext('2d');

    // Contrasting desk background
    pCtx.fillStyle = '#6B5B4B';
    pCtx.fillRect(0, 0, photo.width, photo.height);

    pCtx.save();
    if (blurPx > 0) {
      pCtx.filter = `blur(${blurPx}px)`;
    }
    pCtx.translate(photo.width / 2, photo.height / 2);
    if (tiltPerspective) {
      pCtx.rotate(0.03);
      pCtx.transform(1, 0.012, -0.018, 0.97, 0, 0);
    }
    const drawW = 1140;
    const drawH = Math.round(drawW * (A4_HEIGHT_MM / A4_WIDTH_MM));
    pCtx.shadowColor = 'rgba(0,0,0,0.35)';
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
    createFixedSchoolSampleCanvas,
    canvasToBlob
  };
})(window);
