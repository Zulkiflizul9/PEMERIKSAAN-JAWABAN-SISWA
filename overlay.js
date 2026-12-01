/**
 * Dynamic canvas overlay renderer for student answer sheets (green correct, red wrong, amber needs-check).
 * Supports both LEMBAR JAWABAN PILIHAN GANDA FIX (fixedSchool) and 4-corner LJK (auto4corner).
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  function renderAnnotatedSheet(canvas, student, exam) {
    const {
      CANONICAL_WIDTH,
      CANONICAL_HEIGHT,
      computeSheetLayout,
      computeFixedSchoolLayout
    } = ns.layout;
    const { resolveAnswerState } = ns.grading;

    return new Promise((resolve, reject) => {
      if (!student || !student.warpedImageDataUrl) {
        reject(new Error('Gambar lembar jawaban tidak tersedia.'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        canvas.width = img.naturalWidth || 756;
        canvas.height = img.naturalHeight || Math.round(756 * (CANONICAL_HEIGHT / CANONICAL_WIDTH));

        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const scaleX = canvas.width / CANONICAL_WIDTH;
        const scaleY = canvas.height / CANONICAL_HEIGHT;
        const layout =
          student.sheetType === 'fixedSchool'
            ? computeFixedSchoolLayout(exam.questionCount, exam.optionCount)
            : computeSheetLayout(exam.questionCount, exam.optionCount);

        for (let i = 0; i < layout.questions.length; i++) {
          const q = layout.questions[i];
          const raw = (student.answers && student.answers[i]) || {
            detectedChoice: '',
            detectedStatus: 'empty',
            manualChoice: null
          };
          const resolved = resolveAnswerState(raw);
          const key = exam.answerKey[i] || '';

          const firstOpt = q.options[0];
          const lastOpt = q.options[q.options.length - 1];
          const rowPadX = q.options[0].rPx * 1.35 * scaleX;
          const rowLeft = (firstOpt.xPx * scaleX) - rowPadX;
          const rowRight = (lastOpt.xPx * scaleX) + rowPadX;
          const rowCenterY = q.centerYMm * 6 * scaleY;
          const rowHalfH = (layout.rowHeightMm * 6 * 0.36) * scaleY;

          if (resolved.needsCheck) {
            ctx.save();
            ctx.fillStyle = 'rgba(245, 158, 11, 0.20)';
            ctx.strokeStyle = 'rgba(217, 119, 6, 0.85)';
            ctx.lineWidth = 1.6;
            ctx.fillRect(rowLeft, rowCenterY - rowHalfH, rowRight - rowLeft, rowHalfH * 2);
            ctx.strokeRect(rowLeft, rowCenterY - rowHalfH, rowRight - rowLeft, rowHalfH * 2);
            ctx.restore();
          }

          for (const opt of q.options) {
            const cx = opt.xPx * scaleX;
            const cy = opt.yPx * scaleY;
            const r = opt.rPx * scaleX;

            const isSelected = resolved.choice === opt.label;
            const isKey = key === opt.label;

            if (isSelected && isKey) {
              ctx.save();
              ctx.fillStyle = 'rgba(22, 163, 74, 0.25)';
              ctx.strokeStyle = '#16A34A';
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            } else if (isSelected && key && !isKey) {
              ctx.save();
              ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
              ctx.strokeStyle = '#DC2626';
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            } else if (!isSelected && isKey && (resolved.choice || resolved.needsCheck)) {
              ctx.save();
              ctx.setLineDash([3, 2]);
              ctx.strokeStyle = '#16A34A';
              ctx.lineWidth = 2.0;
              ctx.beginPath();
              ctx.arc(cx, cy, r * 1.12, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }
          }

          const badgeX = rowRight + 4;
          ctx.save();
          ctx.font = `bold ${Math.max(10, Math.round(11 * scaleX))}px sans-serif`;
          ctx.textBaseline = 'middle';
          if (resolved.needsCheck) {
            ctx.fillStyle = '#D97706';
            ctx.fillText('!', badgeX, rowCenterY);
          } else if (resolved.choice && key && resolved.choice === key) {
            ctx.fillStyle = '#16A34A';
            ctx.fillText('✓', badgeX, rowCenterY);
          } else if (resolved.choice && key && resolved.choice !== key) {
            ctx.fillStyle = '#DC2626';
            ctx.fillText('✗', badgeX, rowCenterY);
          }
          ctx.restore();
        }

        resolve();
      };
      img.onerror = () => reject(new Error('Gagal memuat gambar pratinjau lembar siswa.'));
      img.src = student.warpedImageDataUrl;
    });
  }

  ns.overlay = {
    renderAnnotatedSheet
  };
})(window);
