/**
 * Excel (.xlsx) and PDF report exporter using SheetJS and jsPDF.
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  function sanitizeFileName(name) {
    return (name || 'ujian')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
  }

  function exportToExcel(students, exam) {
    if (!global.XLSX) {
      throw new Error('Library SheetJS (XLSX) belum siap.');
    }

    const { computeClassSummary, computeItemAnalysis } = ns.grading;
    const summary = computeClassSummary(students, exam);
    if (summary.totalStudents === 0) {
      throw new Error('Belum ada hasil pemeriksaan siswa yang siap diekspor.');
    }

    const itemAnalysis = computeItemAnalysis(students, exam);
    const validOpts = exam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    const wb = global.XLSX.utils.book_new();

    const recapRows = [
      ['REKAP HASIL PEMERIKSAAN LEMBAR JAWABAN'],
      ['Nama Guru Mapel', exam.teacherName || '-'],
      ['Nama Ujian', exam.examName],
      ['Kelas', exam.className || '-'],
      ['Mata Pelajaran', exam.subject],
      ['Jumlah Soal', exam.questionCount],
      ['Opsi Jawaban', `${validOpts[0]} - ${validOpts[validOpts.length - 1]}`],
      ['Tanggal Ekspor', new Date().toLocaleString('id-ID')],
      [],
      ['No', 'Nama Siswa', 'Benar', 'Salah', 'Kosong', 'Ganda', 'Perlu Dicek', 'Nilai Akhir (0-100)', 'Status']
    ];

    summary.graded.forEach(({ student, grade }, idx) => {
      recapRows.push([
        idx + 1,
        student.name,
        grade.correctCount,
        grade.wrongCount,
        grade.emptyCount,
        grade.multipleCount,
        grade.needsCheckCount,
        grade.score,
        grade.needsCheckCount > 0 ? 'Perlu Dicek' : 'Selesai'
      ]);
    });

    recapRows.push([]);
    recapRows.push(['Ringkasan Kelas']);
    recapRows.push(['Jumlah Siswa', summary.totalStudents]);
    recapRows.push(['Rata-rata Nilai', summary.averageScore]);
    recapRows.push(['Nilai Tertinggi', summary.highestScore, summary.highestStudent]);
    recapRows.push(['Nilai Terendah', summary.lowestScore, summary.lowestStudent]);

    const wsRecap = global.XLSX.utils.aoa_to_sheet(recapRows);
    wsRecap['!cols'] = [
      { wch: 6 },
      { wch: 28 },
      { wch: 9 },
      { wch: 9 },
      { wch: 9 },
      { wch: 9 },
      { wch: 13 },
      { wch: 18 },
      { wch: 14 }
    ];
    global.XLSX.utils.book_append_sheet(wb, wsRecap, 'Rekap Nilai');

    const itemRows = [
      ['ANALISIS BUTIR SOAL'],
      ['Nama Ujian', exam.examName],
      ['Mata Pelajaran', exam.subject],
      [],
      [
        'No Soal',
        'Kunci',
        'Bobot',
        'Jml Benar',
        'Persentase Benar (%)',
        'Tingkat Kesukaran',
        ...validOpts.map((o) => `Pilih ${o}`),
        'Kosong',
        'Ganda'
      ]
    ];

    itemAnalysis.forEach((item, idx) => {
      const w = exam.weightMode === 'custom' ? exam.weights[idx] : 1;
      itemRows.push([
        item.questionNumber,
        item.key || '-',
        w,
        item.correctCount,
        item.correctPct,
        item.difficulty,
        ...validOpts.map((o) => item.distribution[o] || 0),
        item.distribution.empty,
        item.distribution.multiple
      ]);
    });

    const wsItems = global.XLSX.utils.aoa_to_sheet(itemRows);
    global.XLSX.utils.book_append_sheet(wb, wsItems, 'Analisis Butir Soal');

    const matrixHeader = [
      'No',
      'Nama Siswa',
      ...Array.from({ length: exam.questionCount }, (_, i) => `No.${i + 1}`),
      'Nilai Akhir'
    ];
    const keyRow = [
      '',
      'KUNCI JAWABAN',
      ...exam.answerKey.map((k) => k || '-'),
      100
    ];
    const matrixRows = [matrixHeader, keyRow];
    summary.graded.forEach(({ student, grade }, idx) => {
      matrixRows.push([
        idx + 1,
        student.name,
        ...grade.perQuestion.map((pq) => {
          if (pq.status === 'multiple') return 'GANDA';
          if (!pq.choice) return '-';
          return pq.choice;
        }),
        grade.score
      ]);
    });

    const wsMatrix = global.XLSX.utils.aoa_to_sheet(matrixRows);
    global.XLSX.utils.book_append_sheet(wb, wsMatrix, 'Detail Jawaban');

    const filename = `Rekap_${sanitizeFileName(exam.examName)}_${sanitizeFileName(exam.subject)}.xlsx`;
    global.XLSX.writeFile(wb, filename);
  }

  function exportToPdf(students, exam) {
    if (!global.jspdf || !global.jspdf.jsPDF) {
      throw new Error('Library jsPDF belum siap.');
    }

    const { computeClassSummary, computeItemAnalysis } = ns.grading;
    const summary = computeClassSummary(students, exam);
    if (summary.totalStudents === 0) {
      throw new Error('Belum ada hasil pemeriksaan siswa yang siap diekspor.');
    }

    const itemAnalysis = computeItemAnalysis(students, exam);
    const { jsPDF } = global.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(15, 23, 42);
    doc.text('LAPORAN HASIL PEMERIKSAAN LEMBAR JAWABAN', 14, 18);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    const line1 = [
      exam.teacherName ? `Guru Mapel: ${exam.teacherName}` : null,
      `Ujian: ${exam.examName}`,
      exam.className ? `Kelas: ${exam.className}` : null,
      `Mapel: ${exam.subject}`
    ].filter(Boolean).join('  |  ');
    doc.text(line1, 14, 25);
    doc.text(
      `Jumlah Soal: ${exam.questionCount}  |  Jumlah Siswa: ${summary.totalStudents}  |  Tanggal: ${new Date().toLocaleDateString('id-ID')}`,
      14,
      30.5
    );

    doc.setFillColor(241, 245, 249);
    doc.roundedRect(14, 34, 182, 14, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 41, 59);
    doc.text(`Rata-rata: ${summary.averageScore}`, 20, 42.5);
    doc.text(`Tertinggi: ${summary.highestScore} (${summary.highestStudent.slice(0, 18)})`, 65, 42.5);
    doc.text(`Terendah: ${summary.lowestScore} (${summary.lowestStudent.slice(0, 18)})`, 132, 42.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('1. Rekap Nilai Siswa', 14, 56);

    const studentBody = summary.graded.map(({ student, grade }, idx) => [
      idx + 1,
      student.name,
      grade.correctCount,
      grade.wrongCount,
      grade.emptyCount + grade.multipleCount,
      grade.score,
      grade.needsCheckCount > 0 ? `Perlu Dicek (${grade.needsCheckCount})` : 'Selesai'
    ]);

    doc.autoTable({
      startY: 59,
      head: [['No', 'Nama Siswa', 'Benar', 'Salah', 'Kosong/Ganda', 'Nilai', 'Status']],
      body: studentBody,
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fillColor: [6, 95, 70], textColor: 255 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 11 },
        2: { halign: 'center', cellWidth: 16 },
        3: { halign: 'center', cellWidth: 16 },
        4: { halign: 'center', cellWidth: 26 },
        5: { halign: 'center', cellWidth: 18, fontStyle: 'bold' },
        6: { halign: 'center', cellWidth: 28 }
      }
    });

    const nextY = (doc.lastAutoTable ? doc.lastAutoTable.finalY : 120) + 10;
    if (nextY > 255) doc.addPage();
    const itemStartY = nextY > 255 ? 18 : nextY;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('2. Analisis Butir Soal', 14, itemStartY);

    const validOpts = exam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    const itemBody = itemAnalysis.map((it) => [
      it.questionNumber,
      it.key || '-',
      it.correctCount,
      `${it.correctPct}%`,
      it.difficulty,
      validOpts.map((o) => `${o}:${it.distribution[o]}`).join(' ')
    ]);

    doc.autoTable({
      startY: itemStartY + 3,
      head: [['No', 'Kunci', 'Jml Benar', '% Benar', 'Kesukaran', 'Distribusi Jawaban']],
      body: itemBody,
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [15, 118, 110], textColor: 255 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 12 },
        1: { halign: 'center', cellWidth: 14 },
        2: { halign: 'center', cellWidth: 20 },
        3: { halign: 'center', cellWidth: 18 },
        4: { halign: 'center', cellWidth: 24 }
      }
    });

    const filename = `Laporan_${sanitizeFileName(exam.examName)}_${sanitizeFileName(exam.subject)}.pdf`;
    doc.save(filename);
  }

  ns.exporter = {
    exportToExcel,
    exportToPdf
  };
})(window);
