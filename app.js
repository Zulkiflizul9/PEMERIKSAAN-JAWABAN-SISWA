/**
 * Main application controller for PEMERIKSAAN LEMBAR JAWABAN SISWA DENGAN PAK ZUL.
 * Runs cleanly over both http:// and file:// without a backend.
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  const gradingMod = ns.grading || {};
  const {
    createDefaultExam,
    normalizeExamConfig,
    gradeStudent,
    computeClassSummary,
    computeItemAnalysis,
    resolveAnswerState
  } = gradingMod;
  const processorMod = ns.processor || {};
  const waitForOpenCV = processorMod.waitForOpenCV || (() => Promise.reject(new Error('Modul OpenCV belum dimuat.')));
  const processAnswerSheet = processorMod.processAnswerSheet || (() => Promise.reject(new Error('Modul OpenCV belum dimuat.')));
  const pdfImporterMod = ns.pdfImporter || {};
  const isPdfFile = pdfImporterMod.isPdfFile || ((f) => Boolean(f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''))));
  const renderPdfPagesStream = pdfImporterMod.renderPdfPagesStream || (() => Promise.reject(new Error('Modul pembaca PDF (pdf-importer.js) belum dimuat.')));
  const overlayMod = ns.overlay || {};
  const renderAnnotatedSheet = overlayMod.renderAnnotatedSheet || (() => Promise.reject(new Error('Modul overlay belum dimuat.')));
  const cameraMod = ns.camera || {};
  const startCamera = cameraMod.startCamera || (() => Promise.reject(new Error('Modul kamera belum dimuat.')));
  const captureVideoFrame = cameraMod.captureVideoFrame || (() => Promise.reject(new Error('Modul kamera belum dimuat.')));
  const stopCamera = cameraMod.stopCamera || (() => {});
  const exporterMod = ns.exporter || {};
  const exportToExcel = exporterMod.exportToExcel || (() => { throw new Error('Modul ekspor Excel belum dimuat.'); });
  const exportToPdf = exporterMod.exportToPdf || (() => { throw new Error('Modul ekspor PDF belum dimuat.'); });
  const exportAnnotatedSheetsPdf = exporterMod.exportAnnotatedSheetsPdf || (() => Promise.reject(new Error('Modul ekspor PDF lembar belum dimuat.')));
  const demoMod = ns.demo || {};
  const createFixedSchoolSampleCanvas = demoMod.createFixedSchoolSampleCanvas || (() => { throw new Error('Modul demo belum dimuat.'); });
  const canvasToBlob = demoMod.canvasToBlob || ((c, t, q) => new Promise((res) => c.toBlob(res, t, q)));

  const STORAGE_KEY = 'periksaljk_state_v1';
  const THEME_KEY = 'periksaljk_theme';

  const state = {
    currentStep: 1,
    activeResultTab: 'recap',
    detailFilter: 'all',
    detailStudentId: null,
    clearConfirmTimer: null,
    clearArmed: false,
    exam: createDefaultExam(),
    students: []
  };

  const el = {
    cvStatusBadge: document.getElementById('cvStatusBadge'),
    cvStatusText: document.getElementById('cvStatusText'),
    btnThemeToggle: document.getElementById('btnThemeToggle'),
    btnDownloadTemplateTop: document.getElementById('btnDownloadTemplateTop'),
    btnDownloadTemplateStep1: document.getElementById('btnDownloadTemplateStep1'),
    toastContainer: document.getElementById('toastContainer'),

    stepBtns: Array.from(document.querySelectorAll('.step-btn')),
    stepPanels: [1, 2, 3].map((n) => document.getElementById(`step${n}`)),
    btnToStep2: document.getElementById('btnToStep2'),
    btnBackToStep1: document.getElementById('btnBackToStep1'),
    btnToStep3: document.getElementById('btnToStep3'),
    btnBackToStep2: document.getElementById('btnBackToStep2'),

    inputTeacherName: document.getElementById('inputTeacherName'),
    inputExamName: document.getElementById('inputExamName'),
    inputClassName: document.getElementById('inputClassName'),
    inputSubject: document.getElementById('inputSubject'),
    inputQuestionCount: document.getElementById('inputQuestionCount'),
    selectOptionCount: document.getElementById('selectOptionCount'),
    weightEqual: document.getElementById('weightEqual'),
    weightCustom: document.getElementById('weightCustom'),
    keyFilledCount: document.getElementById('keyFilledCount'),
    keyTotalCount: document.getElementById('keyTotalCount'),
    inputQuickKey: document.getElementById('inputQuickKey'),
    btnApplyQuickKey: document.getElementById('btnApplyQuickKey'),
    answerKeyGrid: document.getElementById('answerKeyGrid'),

    dropZone: document.getElementById('dropZone'),
    fileInputMultiple: document.getElementById('fileInputMultiple'),
    fileInputCamera: document.getElementById('fileInputCamera'),
    btnOpenCamera: document.getElementById('btnOpenCamera'),
    btnGenerateDemo: document.getElementById('btnGenerateDemo'),
    processingStatusBar: document.getElementById('processingStatusBar'),
    processingStatusText: document.getElementById('processingStatusText'),
    uploadedCount: document.getElementById('uploadedCount'),
    studentUploadList: document.getElementById('studentUploadList'),
    btnClearAllStudents: document.getElementById('btnClearAllStudents'),

    resultsExamInfo: document.getElementById('resultsExamInfo'),
    statTotalStudents: document.getElementById('statTotalStudents'),
    statAvgScore: document.getElementById('statAvgScore'),
    statHighScore: document.getElementById('statHighScore'),
    statHighStudent: document.getElementById('statHighStudent'),
    statLowScore: document.getElementById('statLowScore'),
    statLowStudent: document.getElementById('statLowStudent'),
    statNeedsCheck: document.getElementById('statNeedsCheck'),
    tabBtns: Array.from(document.querySelectorAll('.tab-btn')),
    tabRecap: document.getElementById('tabRecap'),
    tabAnalysis: document.getElementById('tabAnalysis'),
    recapTableBody: document.getElementById('recapTableBody'),
    analysisTableBody: document.getElementById('analysisTableBody'),
    btnExportAnnotatedPdf: document.getElementById('btnExportAnnotatedPdf'),
    btnExportExcel: document.getElementById('btnExportExcel'),
    btnExportPdf: document.getElementById('btnExportPdf'),

    cameraModal: document.getElementById('cameraModal'),
    cameraVideo: document.getElementById('cameraVideo'),
    cameraStudentName: document.getElementById('cameraStudentName'),
    cameraErrorMsg: document.getElementById('cameraErrorMsg'),
    cameraFallbackBtn: document.getElementById('cameraFallbackBtn'),
    btnCapturePhoto: document.getElementById('btnCapturePhoto'),

    detailModal: document.getElementById('detailModal'),
    detailModalTitle: document.getElementById('detailModalTitle'),
    detailModalSubtitle: document.getElementById('detailModalSubtitle'),
    detailOverlayCanvas: document.getElementById('detailOverlayCanvas'),
    detailStudentNameInput: document.getElementById('detailStudentNameInput'),
    detailMiniStats: document.getElementById('detailMiniStats'),
    filterPills: Array.from(document.querySelectorAll('.filter-pill')),
    manualCorrectionList: document.getElementById('manualCorrectionList'),
    btnDownloadDetailPdf: document.getElementById('btnDownloadDetailPdf'),

    templateModal: document.getElementById('templateModal')
  };

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 4200);
  }

  function generateId() {
    return `st_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function extractNameFromFilename(filename) {
    if (!filename) return `Siswa ${state.students.length + 1}`;
    const base = filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    return base || `Siswa ${state.students.length + 1}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function saveState() {
    try {
      const payload = {
        currentStep: state.currentStep,
        exam: state.exam,
        students: state.students
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      if (err && err.name === 'QuotaExceededError') {
        showToast(
          'Penyimpanan browser (localStorage) penuh. Hapus sebagian lembar lama atau ekspor hasil terlebih dahulu.',
          'warning'
        );
      }
    }
  }

  function loadState() {
    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme === 'dark' || savedTheme === 'light') {
        applyTheme(savedTheme);
      }

      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.exam) {
        state.exam = normalizeExamConfig(parsed.exam);
      }
      if (Array.isArray(parsed.students)) {
        state.students = parsed.students;
      }
      if ([1, 2, 3].includes(parsed.currentStep)) {
        state.currentStep = parsed.currentStep;
      }
    } catch {
      // Ignore corrupted storage
    }
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
    el.btnThemeToggle.textContent = theme === 'dark' ? '☀️ Mode Terang' : '🌙 Mode Gelap';
  }

  function goToStep(stepNum) {
    state.currentStep = stepNum;
    el.stepBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.step) === stepNum);
    });
    el.stepPanels.forEach((panel, idx) => {
      panel.classList.toggle('active', idx + 1 === stepNum);
    });
    if (stepNum === 2) renderUploadList();
    if (stepNum === 3) renderResults();
    saveState();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderStep1() {
    const exam = state.exam;
    el.inputTeacherName.value = exam.teacherName || '';
    el.inputExamName.value = exam.examName;
    el.inputClassName.value = exam.className || '';
    el.inputSubject.value = exam.subject;
    el.inputQuestionCount.value = exam.questionCount;
    el.selectOptionCount.value = String(exam.optionCount);
    el.weightEqual.checked = exam.weightMode === 'equal';
    el.weightCustom.checked = exam.weightMode === 'custom';

    renderAnswerKeyGrid();
  }

  function renderAnswerKeyGrid() {
    const exam = state.exam;
    const opts = exam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    const filled = exam.answerKey.filter((k) => opts.includes(k)).length;
    el.keyFilledCount.textContent = String(filled);
    el.keyTotalCount.textContent = String(exam.questionCount);

    const frag = document.createDocumentFragment();
    for (let i = 0; i < exam.questionCount; i++) {
      const row = document.createElement('div');
      row.className = 'key-row';

      const num = document.createElement('span');
      num.className = 'key-num';
      num.textContent = `${i + 1}.`;
      row.appendChild(num);

      const optWrap = document.createElement('div');
      optWrap.className = 'key-options';
      opts.forEach((letter) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `opt-pill${exam.answerKey[i] === letter ? ' selected' : ''}`;
        btn.textContent = letter;
        btn.addEventListener('click', () => {
          state.exam.answerKey[i] = state.exam.answerKey[i] === letter ? '' : letter;
          saveState();
          renderAnswerKeyGrid();
        });
        optWrap.appendChild(btn);
      });
      row.appendChild(optWrap);

      if (exam.weightMode === 'custom') {
        const wInput = document.createElement('input');
        wInput.type = 'number';
        wInput.min = '0';
        wInput.step = '0.5';
        wInput.className = 'key-weight-input';
        wInput.title = `Bobot soal nomor ${i + 1}`;
        wInput.value = String(exam.weights[i] ?? 1);
        wInput.addEventListener('change', () => {
          const val = parseFloat(wInput.value);
          state.exam.weights[i] = Number.isFinite(val) && val >= 0 ? val : 1;
          saveState();
        });
        row.appendChild(wInput);
      }

      frag.appendChild(row);
    }

    el.answerKeyGrid.innerHTML = '';
    el.answerKeyGrid.appendChild(frag);
  }

  function handleExamSettingChange() {
    const qVal = Math.max(10, Math.min(30, parseInt(el.inputQuestionCount.value, 10) || 30));
    state.exam = normalizeExamConfig({
      teacherName: el.inputTeacherName.value,
      examName: el.inputExamName.value,
      className: el.inputClassName.value,
      subject: el.inputSubject.value,
      questionCount: qVal,
      optionCount: parseInt(el.selectOptionCount.value, 10),
      weightMode: el.weightCustom.checked ? 'custom' : 'equal',
      weights: state.exam.weights,
      answerKey: state.exam.answerKey
    });
    saveState();
    renderAnswerKeyGrid();
  }

  function handleApplyQuickKey() {
    const raw = (el.inputQuickKey.value || '').toUpperCase().replace(/[^A-E]/g, '');
    if (!raw) {
      showToast('Masukkan huruf kunci jawaban terlebih dahulu, misalnya ABCDABCD.', 'warning');
      return;
    }
    const validOpts = state.exam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    let applied = 0;
    for (let i = 0; i < state.exam.questionCount && i < raw.length; i++) {
      if (validOpts.includes(raw[i])) {
        state.exam.answerKey[i] = raw[i];
        applied++;
      }
    }
    saveState();
    renderAnswerKeyGrid();
    showToast(`Berhasil menerapkan ${applied} kunci jawaban.`, 'success');
  }

  async function scanSingleSource(source, studentName, replaceId = null, insertIndex = 0) {
    await new Promise((r) => setTimeout(r, 20));

    let record;
    let ok = false;
    try {
      const result = await processAnswerSheet(source, state.exam);
      record = {
        id: replaceId || generateId(),
        name: studentName,
        status: 'ready',
        sheetType: result.sheetType || 'fixedSchool',
        errorMessage: null,
        answers: result.answers,
        warpedImageDataUrl: result.warpedImageDataUrl,
        metrics: result.metrics,
        createdAt: Date.now()
      };
      ok = true;
    } catch (err) {
      record = {
        id: replaceId || generateId(),
        name: studentName,
        status: 'error',
        errorMessage: err.message || 'Gagal memproses gambar lembar jawaban.',
        answers: [],
        warpedImageDataUrl: null,
        createdAt: Date.now()
      };
    }

    if (replaceId) {
      const existingIdx = state.students.findIndex((s) => s.id === replaceId);
      if (existingIdx >= 0) {
        state.students[existingIdx] = record;
      } else {
        state.students.splice(insertIndex, 0, record);
      }
    } else {
      state.students.splice(Math.min(insertIndex, state.students.length), 0, record);
    }

    renderUploadList();
    return ok;
  }

  function finishBatchProcessing(successCount, errorCount) {
    el.processingStatusBar.classList.add('hidden');
    saveState();
    if (state.currentStep === 3) renderResults();

    if (successCount > 0 && errorCount === 0) {
      showToast(`${successCount} lembar jawaban berhasil diperiksa.`, 'success');
    } else if (successCount > 0 && errorCount > 0) {
      showToast(`${successCount} berhasil diperiksa, ${errorCount} gagal terbaca. Periksa pesan error di daftar.`, 'warning');
    } else if (errorCount > 0) {
      showToast(`${errorCount} lembar gagal diproses. Lihat pesan error untuk panduan perbaikan.`, 'error');
    }
  }

  async function processImageFiles(items) {
    if (!items || items.length === 0) return;

    el.processingStatusBar.classList.remove('hidden');
    let successCount = 0;
    let errorCount = 0;
    let insertPos = 0;

    for (let idx = 0; idx < items.length; idx++) {
      const { source, studentName, replaceId } = items[idx];
      el.processingStatusText.textContent = `Memproses lembar ${idx + 1} dari ${items.length}: ${studentName}...`;
      const ok = await scanSingleSource(source, studentName, replaceId || null, insertPos);
      if (!replaceId) insertPos++;
      if (ok) successCount++;
      else errorCount++;
    }

    finishBatchProcessing(successCount, errorCount);
  }

  async function processUploadedFiles(files, replaceId = null, fixedName = null) {
    if (!files || files.length === 0) return;

    el.processingStatusBar.classList.remove('hidden');
    let successCount = 0;
    let errorCount = 0;
    let insertPos = 0;

    for (let fIdx = 0; fIdx < files.length; fIdx++) {
      const file = files[fIdx];
      const baseName = fixedName || extractNameFromFilename(file.name);

      if (isPdfFile(file)) {
        try {
          el.processingStatusText.textContent = `Membuka file PDF "${file.name}"...`;
          await renderPdfPagesStream(file, {
            maxDim: 1800,
            onDocumentOpen: (totalPages) => {
              el.processingStatusText.textContent = `Ditemukan ${totalPages} halaman dalam PDF "${file.name}". Memulai pemeriksaan...`;
            },
            onPage: async ({ canvas, pageNum, totalPages }) => {
              el.processingStatusText.textContent = `Memeriksa PDF "${file.name}" • Halaman ${pageNum} dari ${totalPages}...`;
              const pageStudentName = totalPages === 1 ? baseName : `${baseName} - Hal ${pageNum}`;
              const pageReplaceId = totalPages === 1 ? replaceId : null;
              const ok = await scanSingleSource(canvas, pageStudentName, pageReplaceId, insertPos);
              if (!pageReplaceId) insertPos++;
              if (ok) successCount++;
              else errorCount++;
            }
          });
        } catch (err) {
          state.students.splice(insertPos, 0, {
            id: replaceId || generateId(),
            name: baseName,
            status: 'error',
            errorMessage: err.message || `Gagal membaca file PDF "${file.name}".`,
            answers: [],
            warpedImageDataUrl: null,
            createdAt: Date.now()
          });
          if (!replaceId) insertPos++;
          errorCount++;
          renderUploadList();
        }
      } else {
        el.processingStatusText.textContent = `Memproses file ${fIdx + 1} dari ${files.length}: ${baseName}...`;
        const ok = await scanSingleSource(file, baseName, replaceId, insertPos);
        if (!replaceId) insertPos++;
        if (ok) successCount++;
        else errorCount++;
      }
    }

    finishBatchProcessing(successCount, errorCount);
  }

  function handleFileList(fileList) {
    const files = Array.from(fileList || []).filter(
      (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|pdf)$/i.test(f.name) || f.type === 'application/pdf'
    );
    if (files.length === 0) {
      showToast('Pilih file PDF atau gambar berformat JPG / PNG.', 'warning');
      return;
    }
    processUploadedFiles(files);
  }

  async function handleGenerateDemoSheets() {
    const samples = [
      { name: 'Andi Pratama', cls: state.exam.className || 'X-A', accuracyRate: 0.9, includeEmptyAndDouble: true, seed: 11 },
      { name: 'Siti Rahma', cls: state.exam.className || 'X-A', accuracyRate: 0.78, includeEmptyAndDouble: false, seed: 23 },
      { name: 'Budi Hartono', cls: state.exam.className || 'X-A', accuracyRate: 0.62, includeEmptyAndDouble: false, seed: 37 }
    ];

    const items = [];
    for (const s of samples) {
      const { canvas } = createFixedSchoolSampleCanvas(state.exam, {
        studentName: s.name,
        studentClass: s.cls,
        accuracyRate: s.accuracyRate,
        includeEmptyAndDouble: s.includeEmptyAndDouble,
        tiltPerspective: true,
        seed: s.seed
      });
      const blob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
      items.push({ source: blob, studentName: s.name });
    }
    await processImageFiles(items);
  }

  async function handleDownloadAnnotatedPdf(singleStudentId = null) {
    try {
      const res = await exportAnnotatedSheetsPdf(state.students, state.exam, { singleStudentId });
      showToast(
        singleStudentId
          ? `PDF hasil lembar siswa berhasil diunduh (${res.filename}).`
          : `PDF hasil lembar siswa (${res.pageCount} halaman) berhasil diunduh.`,
        'success'
      );
    } catch (err) {
      showToast(err.message || 'Gagal membuat PDF hasil lembar siswa.', 'warning');
    }
  }

  function renderUploadList() {
    el.uploadedCount.textContent = String(state.students.length);
    if (state.students.length === 0) {
      el.studentUploadList.innerHTML = `
        <div class="empty-state">
          <p>Belum ada lembar jawaban diunggah. Silakan pilih file PDF/foto, gunakan kamera, atau coba contoh lembar simulasi.</p>
        </div>
      `;
      return;
    }

    const frag = document.createDocumentFragment();
    state.students.forEach((student) => {
      const item = document.createElement('div');
      item.className = `student-item${student.status === 'error' ? ' is-error' : ''}`;

      const left = document.createElement('div');
      left.className = 'student-item-left';

      if (student.warpedImageDataUrl) {
        const img = document.createElement('img');
        img.className = 'student-thumb';
        img.src = student.warpedImageDataUrl;
        img.alt = `Pratinjau ${student.name}`;
        left.appendChild(img);
      }

      const info = document.createElement('div');
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'student-name-input';
      nameInput.value = student.name;
      nameInput.ariaLabel = 'Nama siswa';
      nameInput.addEventListener('change', () => {
        student.name = nameInput.value.trim() || 'Tanpa Nama';
        saveState();
        if (state.currentStep === 3) renderResults();
      });
      info.appendChild(nameInput);

      if (student.status === 'ready') {
        const grade = gradeStudent(student, state.exam);
        const meta = document.createElement('div');
        meta.className = 'student-meta';
        meta.innerHTML = `Nilai: <strong>${grade.score}</strong> • Benar: ${grade.correctCount} • Salah: ${grade.wrongCount}` +
          (grade.needsCheckCount > 0
            ? ` • <span class="badge badge-warning">Perlu Dicek: ${grade.needsCheckCount}</span>`
            : ` • <span class="badge badge-success">Lengkap</span>`);
        info.appendChild(meta);
      } else {
        const errDiv = document.createElement('div');
        errDiv.className = 'student-error-msg';
        errDiv.textContent = `⚠️ ${student.errorMessage}`;
        info.appendChild(errDiv);
      }

      left.appendChild(info);
      item.appendChild(left);

      const actions = document.createElement('div');
      actions.className = 'student-item-actions';

      if (student.status === 'ready') {
        const btnDetail = document.createElement('button');
        btnDetail.type = 'button';
        btnDetail.className = 'btn btn-outline btn-sm';
        btnDetail.textContent = '🔍 Lihat / Koreksi';
        btnDetail.addEventListener('click', () => openDetailModal(student.id));
        actions.appendChild(btnDetail);

        const btnPdfSingle = document.createElement('button');
        btnPdfSingle.type = 'button';
        btnPdfSingle.className = 'btn btn-secondary btn-sm';
        btnPdfSingle.textContent = '📄 PDF Hasil';
        btnPdfSingle.addEventListener('click', () => handleDownloadAnnotatedPdf(student.id));
        actions.appendChild(btnPdfSingle);
      } else {
        const retryLabel = document.createElement('label');
        retryLabel.className = 'btn btn-secondary btn-sm';
        retryLabel.textContent = '🔄 Unggah Ulang';
        const retryInput = document.createElement('input');
        retryInput.type = 'file';
        retryInput.accept = 'image/jpeg,image/png,image/webp,application/pdf,.pdf';
        retryInput.hidden = true;
        retryInput.addEventListener('change', (e) => {
          const f = e.target.files && e.target.files[0];
          if (f) {
            processUploadedFiles([f], student.id, student.name);
          }
        });
        retryLabel.appendChild(retryInput);
        actions.appendChild(retryLabel);
      }

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn btn-danger-outline btn-sm';
      btnDel.textContent = 'Hapus';
      btnDel.addEventListener('click', () => {
        state.students = state.students.filter((s) => s.id !== student.id);
        saveState();
        renderUploadList();
        if (state.currentStep === 3) renderResults();
      });
      actions.appendChild(btnDel);

      item.appendChild(actions);
      frag.appendChild(item);
    });

    el.studentUploadList.innerHTML = '';
    el.studentUploadList.appendChild(frag);
  }

  function renderResults() {
    const exam = state.exam;
    const summary = computeClassSummary(state.students, exam);
    const items = computeItemAnalysis(state.students, exam);

    const infoParts = [
      exam.teacherName ? `Guru: ${exam.teacherName}` : null,
      exam.examName,
      exam.className ? `Kelas ${exam.className}` : null,
      exam.subject,
      `${exam.questionCount} Soal`
    ].filter(Boolean);
    el.resultsExamInfo.textContent = infoParts.join(' • ');
    el.statTotalStudents.textContent = String(summary.totalStudents);
    el.statAvgScore.textContent = String(summary.averageScore);
    el.statHighScore.textContent = String(summary.highestScore);
    el.statHighStudent.textContent = summary.highestStudent;
    el.statLowScore.textContent = String(summary.lowestScore);
    el.statLowStudent.textContent = summary.lowestStudent;
    el.statNeedsCheck.textContent = String(summary.needsCheckStudents);

    if (summary.graded.length === 0) {
      el.recapTableBody.innerHTML = `
        <tr><td colspan="9" class="text-center muted" style="padding:28px;">Belum ada lembar jawaban yang berhasil diperiksa. Silakan unggah lembar pada Langkah 2.</td></tr>
      `;
    } else {
      el.recapTableBody.innerHTML = summary.graded
        .map(({ student, grade }, idx) => {
          const statusBadge =
            grade.needsCheckCount > 0
              ? `<span class="badge badge-warning">Perlu Dicek (${grade.needsCheckCount})</span>`
              : `<span class="badge badge-success">Selesai</span>`;

          return `
            <tr>
              <td>${idx + 1}</td>
              <td><strong>${escapeHtml(student.name)}</strong></td>
              <td class="text-center text-success"><strong>${grade.correctCount}</strong></td>
              <td class="text-center text-danger">${grade.wrongCount}</td>
              <td class="text-center">${grade.emptyCount}</td>
              <td class="text-center">${grade.multipleCount}</td>
              <td class="text-center"><strong>${grade.score}</strong></td>
              <td class="text-center">${statusBadge}</td>
              <td class="text-right">
                <div class="table-actions">
                  <button class="btn btn-outline btn-sm btn-open-detail" data-id="${student.id}" type="button">
                    ✏️ Koreksi / Detail
                  </button>
                  <button class="btn btn-secondary btn-sm btn-download-student-pdf" data-id="${student.id}" type="button">
                    📄 PDF Hasil
                  </button>
                </div>
              </td>
            </tr>
          `;
        })
        .join('');

      el.recapTableBody.querySelectorAll('.btn-open-detail').forEach((btn) => {
        btn.addEventListener('click', () => openDetailModal(btn.dataset.id));
      });
      el.recapTableBody.querySelectorAll('.btn-download-student-pdf').forEach((btn) => {
        btn.addEventListener('click', () => handleDownloadAnnotatedPdf(btn.dataset.id));
      });
    }

    const validOpts = exam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
    if (summary.totalStudents === 0) {
      el.analysisTableBody.innerHTML = `
        <tr><td colspan="6" class="text-center muted" style="padding:28px;">Belum ada data siswa untuk analisis butir soal.</td></tr>
      `;
    } else {
      el.analysisTableBody.innerHTML = items
        .map((it) => {
          let diffClass = 'badge-neutral';
          if (it.difficulty === 'Mudah') diffClass = 'badge-success';
          else if (it.difficulty === 'Sedang') diffClass = 'badge-warning';
          else if (it.difficulty === 'Sukar') diffClass = 'badge-danger';

          const chips = validOpts
            .map(
              (o) =>
                `<span class="dist-chip${it.key === o ? ' is-key' : ''}">${o}: ${it.distribution[o]}</span>`
            )
            .join('');
          const extra =
            (it.distribution.empty > 0 ? `<span class="dist-chip">Kosong: ${it.distribution.empty}</span>` : '') +
            (it.distribution.multiple > 0 ? `<span class="dist-chip">Ganda: ${it.distribution.multiple}</span>` : '');

          return `
            <tr>
              <td><strong>No. ${it.questionNumber}</strong></td>
              <td class="text-center"><span class="badge badge-neutral">${it.key || '-'}</span></td>
              <td class="text-center">${it.correctCount} / ${it.totalStudents}</td>
              <td>
                <div class="progress-bar-wrap">
                  <div class="progress-track">
                    <div class="progress-fill" style="width:${it.correctPct}%"></div>
                  </div>
                  <strong>${it.correctPct}%</strong>
                </div>
              </td>
              <td class="text-center"><span class="badge ${diffClass}">${it.difficulty}</span></td>
              <td><div class="dist-chips">${chips}${extra}</div></td>
            </tr>
          `;
        })
        .join('');
    }
  }

  function openDetailModal(studentId) {
    const student = state.students.find((s) => s.id === studentId);
    if (!student || student.status !== 'ready') return;

    state.detailStudentId = studentId;
    state.detailFilter = 'all';
    el.filterPills.forEach((p) => p.classList.toggle('active', p.dataset.filter === 'all'));

    el.detailStudentNameInput.value = student.name;
    el.detailModal.classList.remove('hidden');
    refreshDetailModal();
  }

  function closeDetailModal() {
    state.detailStudentId = null;
    el.detailModal.classList.add('hidden');
  }

  function refreshDetailModal() {
    const student = state.students.find((s) => s.id === state.detailStudentId);
    if (!student) return;

    const exam = state.exam;
    const grade = gradeStudent(student, exam);
    const opts = exam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];

    el.detailModalTitle.textContent = `Lembar Jawaban: ${student.name}`;
    el.detailModalSubtitle.textContent = `${exam.examName} (${exam.subject})`;

    el.detailMiniStats.innerHTML = `
      <div class="mini-stat"><small>Nilai</small><strong class="text-primary">${grade.score}</strong></div>
      <div class="mini-stat"><small>Benar</small><strong class="text-success">${grade.correctCount}</strong></div>
      <div class="mini-stat"><small>Salah</small><strong class="text-danger">${grade.wrongCount}</strong></div>
      <div class="mini-stat"><small>Perlu Dicek</small><strong class="text-warning">${grade.needsCheckCount}</strong></div>
    `;

    renderAnnotatedSheet(el.detailOverlayCanvas, student, exam).catch((err) => {
      showToast(err.message, 'error');
    });

    const frag = document.createDocumentFragment();
    let visibleCount = 0;

    for (let i = 0; i < exam.questionCount; i++) {
      const raw = student.answers[i] || {
        questionNumber: i + 1,
        detectedChoice: '',
        detectedStatus: 'empty',
        manualChoice: null
      };
      const resolved = resolveAnswerState(raw);
      const pq = grade.perQuestion[i];

      if (state.detailFilter === 'check' && !resolved.needsCheck) continue;
      if (state.detailFilter === 'wrong' && pq.outcome !== 'wrong') continue;
      visibleCount++;

      const row = document.createElement('div');
      row.className = `corr-row${resolved.needsCheck ? ' is-check' : pq.outcome === 'wrong' ? ' is-wrong' : ''}`;

      const info = document.createElement('div');
      info.className = 'corr-info';
      let statusTag = '';
      if (resolved.needsCheck) {
        const reason =
          raw.detectedStatus === 'multiple'
            ? 'Ganda'
            : raw.detectedStatus === 'ambiguous'
              ? 'Meragukan'
              : 'Kosong';
        statusTag = `<span class="badge badge-warning">${reason}</span>`;
      } else if (pq.outcome === 'correct') {
        statusTag = `<span class="badge badge-success">Benar</span>`;
      } else if (pq.outcome === 'wrong') {
        statusTag = `<span class="badge badge-danger">Salah (Kunci: ${pq.key})</span>`;
      } else {
        statusTag = `<span class="badge badge-neutral">Kosong</span>`;
      }

      info.innerHTML = `<strong>No. ${i + 1}</strong> ${statusTag}${resolved.isManual ? '<small>(Manual)</small>' : ''}`;
      row.appendChild(info);

      const btns = document.createElement('div');
      btns.className = 'corr-buttons';
      opts.forEach((letter) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `opt-pill${resolved.choice === letter ? ' selected' : ''}`;
        b.textContent = letter;
        b.addEventListener('click', () => {
          if (!student.answers[i]) {
            student.answers[i] = {
              questionNumber: i + 1,
              detectedChoice: '',
              detectedStatus: 'empty',
              manualChoice: letter
            };
          } else {
            student.answers[i].manualChoice = letter;
          }
          saveState();
          refreshDetailModal();
          if (state.currentStep === 3) renderResults();
          else renderUploadList();
        });
        btns.appendChild(b);
      });

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = `opt-pill clear-btn${!resolved.choice && resolved.isManual ? ' selected' : ''}`;
      clearBtn.textContent = 'Kosong';
      clearBtn.title = 'Tandai soal ini kosong';
      clearBtn.addEventListener('click', () => {
        if (!student.answers[i]) {
          student.answers[i] = {
            questionNumber: i + 1,
            detectedChoice: '',
            detectedStatus: 'empty',
            manualChoice: ''
          };
        } else {
          student.answers[i].manualChoice = '';
        }
        saveState();
        refreshDetailModal();
        if (state.currentStep === 3) renderResults();
        else renderUploadList();
      });
      btns.appendChild(clearBtn);

      row.appendChild(btns);
      frag.appendChild(row);
    }

    el.manualCorrectionList.innerHTML = '';
    if (visibleCount === 0) {
      el.manualCorrectionList.innerHTML = `<div class="empty-state"><p>Tidak ada nomor pada filter ini.</p></div>`;
    } else {
      el.manualCorrectionList.appendChild(frag);
    }
  }

  async function openCameraModal() {
    el.cameraErrorMsg.classList.add('hidden');
    if (el.cameraFallbackBtn) el.cameraFallbackBtn.classList.add('hidden');
    el.cameraStudentName.value = '';
    el.cameraModal.classList.remove('hidden');
    try {
      await startCamera(el.cameraVideo);
    } catch (err) {
      el.cameraErrorMsg.textContent = err.message;
      el.cameraErrorMsg.classList.remove('hidden');
      if (el.cameraFallbackBtn) el.cameraFallbackBtn.classList.remove('hidden');
    }
  }

  function closeCameraModal() {
    stopCamera();
    el.cameraModal.classList.add('hidden');
  }

  async function handleCapturePhoto() {
    try {
      const blob = await captureVideoFrame(el.cameraVideo);
      const customName = el.cameraStudentName.value.trim();
      const studentName = customName || `Siswa Kamera ${state.students.length + 1}`;
      closeCameraModal();
      await processImageFiles([{ source: blob, studentName }]);
    } catch (err) {
      el.cameraErrorMsg.textContent = err.message;
      el.cameraErrorMsg.classList.remove('hidden');
    }
  }

  function resetClearButton() {
    state.clearArmed = false;
    clearTimeout(state.clearConfirmTimer);
    el.btnClearAllStudents.textContent = '🗑️ Hapus Semua Lembar';
  }

  function bindEvents() {
    el.btnThemeToggle.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    el.stepBtns.forEach((btn) => {
      btn.addEventListener('click', () => goToStep(Number(btn.dataset.step)));
    });
    el.btnToStep2.addEventListener('click', () => goToStep(2));
    el.btnBackToStep1.addEventListener('click', () => goToStep(1));
    el.btnToStep3.addEventListener('click', () => goToStep(3));
    el.btnBackToStep2.addEventListener('click', () => goToStep(2));

    const openTemplateModal = () => {
      el.templateModal.classList.remove('hidden');
    };
    const closeTemplateModal = () => {
      el.templateModal.classList.add('hidden');
    };
    el.btnDownloadTemplateTop.addEventListener('click', openTemplateModal);
    el.btnDownloadTemplateStep1.addEventListener('click', openTemplateModal);
    document.querySelectorAll('[data-close-template]').forEach((node) => {
      node.addEventListener('click', closeTemplateModal);
    });

    [el.inputTeacherName, el.inputExamName, el.inputClassName, el.inputSubject].forEach((input) => {
      input.addEventListener('change', handleExamSettingChange);
      input.addEventListener('input', handleExamSettingChange);
    });
    el.inputQuestionCount.addEventListener('change', handleExamSettingChange);
    el.inputQuestionCount.addEventListener('input', () => {
      const val = parseInt(el.inputQuestionCount.value, 10);
      if (val >= 10 && val <= 30) handleExamSettingChange();
    });
    el.selectOptionCount.addEventListener('change', handleExamSettingChange);
    [el.weightEqual, el.weightCustom].forEach((radio) => {
      radio.addEventListener('change', handleExamSettingChange);
    });
    el.btnApplyQuickKey.addEventListener('click', handleApplyQuickKey);
    el.inputQuickKey.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleApplyQuickKey();
      }
    });

    el.fileInputMultiple.addEventListener('change', (e) => {
      handleFileList(e.target.files);
      e.target.value = '';
    });
    el.fileInputCamera.addEventListener('change', (e) => {
      if (!el.cameraModal.classList.contains('hidden')) {
        closeCameraModal();
      }
      handleFileList(e.target.files);
      e.target.value = '';
    });

    if (el.cvStatusBadge) {
      el.cvStatusBadge.style.cursor = 'pointer';
      el.cvStatusBadge.addEventListener('click', () => {
        const txt = el.cvStatusText ? el.cvStatusText.textContent : '';
        if (txt === 'OpenCV Siap') {
          showToast('Mesin pemindai OpenCV.js dan PDF aktif dan siap digunakan.', 'success');
        } else {
          showToast('Mesin OpenCV.js sedang dimuat. Menu pengaturan & unggah tetap dapat digunakan.', 'info');
        }
      });
    }

    el.dropZone.addEventListener('click', (e) => {
      if (e.target && e.target.closest('button, label, a, input')) return;
      if (el.fileInputMultiple) el.fileInputMultiple.click();
    });

    el.dropZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.fileInputMultiple.click();
      }
    });

    ['dragenter', 'dragover'].forEach((evt) => {
      el.dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.dropZone.classList.add('drag-over');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      el.dropZone.addEventListener(evt, (e) => {
        e.preventDefault();
        el.dropZone.classList.remove('drag-over');
      });
    });
    el.dropZone.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files) {
        handleFileList(e.dataTransfer.files);
      }
    });

    el.btnOpenCamera.addEventListener('click', openCameraModal);
    el.btnCapturePhoto.addEventListener('click', handleCapturePhoto);
    document.querySelectorAll('[data-close-camera]').forEach((node) => {
      node.addEventListener('click', closeCameraModal);
    });

    el.btnGenerateDemo.addEventListener('click', handleGenerateDemoSheets);

    el.btnClearAllStudents.addEventListener('click', () => {
      if (state.students.length === 0) {
        showToast('Belum ada lembar jawaban untuk dihapus.', 'info');
        return;
      }
      if (!state.clearArmed) {
        state.clearArmed = true;
        el.btnClearAllStudents.textContent = '⚠️ Klik Lagi untuk Konfirmasi Hapus';
        state.clearConfirmTimer = setTimeout(resetClearButton, 4000);
        return;
      }
      resetClearButton();
      state.students = [];
      saveState();
      renderUploadList();
      if (state.currentStep === 3) renderResults();
      showToast('Semua lembar jawaban dihapus.', 'info');
    });

    el.tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeResultTab = btn.dataset.tab;
        el.tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
        el.tabRecap.classList.toggle('active', state.activeResultTab === 'recap');
        el.tabAnalysis.classList.toggle('active', state.activeResultTab === 'analysis');
      });
    });

    el.btnExportAnnotatedPdf.addEventListener('click', () => {
      handleDownloadAnnotatedPdf(null);
    });

    el.btnExportExcel.addEventListener('click', () => {
      try {
        exportToExcel(state.students, state.exam);
        showToast('File Excel (.xlsx) berhasil diunduh.', 'success');
      } catch (err) {
        showToast(err.message, 'warning');
      }
    });

    el.btnExportPdf.addEventListener('click', () => {
      try {
        exportToPdf(state.students, state.exam);
        showToast('Laporan PDF berhasil diunduh.', 'success');
      } catch (err) {
        showToast(err.message, 'warning');
      }
    });

    el.btnDownloadDetailPdf.addEventListener('click', () => {
      if (state.detailStudentId) {
        handleDownloadAnnotatedPdf(state.detailStudentId);
      }
    });

    document.querySelectorAll('[data-close-detail]').forEach((node) => {
      node.addEventListener('click', closeDetailModal);
    });
    el.detailStudentNameInput.addEventListener('change', () => {
      const st = state.students.find((s) => s.id === state.detailStudentId);
      if (!st) return;
      st.name = el.detailStudentNameInput.value.trim() || 'Tanpa Nama';
      saveState();
      el.detailModalTitle.textContent = `Lembar Jawaban: ${st.name}`;
      if (state.currentStep === 3) renderResults();
      renderUploadList();
    });
    el.filterPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        state.detailFilter = pill.dataset.filter;
        el.filterPills.forEach((p) => p.classList.toggle('active', p === pill));
        refreshDetailModal();
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!el.cameraModal.classList.contains('hidden')) closeCameraModal();
        if (!el.detailModal.classList.contains('hidden')) closeDetailModal();
        if (!el.templateModal.classList.contains('hidden')) closeTemplateModal();
      }
    });
  }

  async function init() {
    loadState();
    bindEvents();
    renderStep1();
    goToStep(state.currentStep);

    try {
      await waitForOpenCV();
      el.cvStatusBadge.classList.remove('status-loading');
      el.cvStatusBadge.classList.add('status-ready');
      el.cvStatusText.textContent = 'OpenCV Siap';
    } catch (err) {
      el.cvStatusBadge.classList.remove('status-loading');
      el.cvStatusBadge.classList.add('status-error');
      el.cvStatusText.textContent = 'OpenCV Gagal';
      showToast(err.message || 'Gagal memuat OpenCV.js.', 'error');
    }
  }

  init();
})(window);
