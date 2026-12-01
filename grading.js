/**
 * Grading, scoring (0-100), class statistics, and item analysis helpers.
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  function createDefaultExam() {
    const questionCount = 30;
    const optionCount = 5;
    return {
      teacherName: 'Pak Zul',
      examName: 'Penilaian Sumatif Akhir Semester',
      className: 'X-A',
      subject: 'Matematika',
      questionCount,
      optionCount,
      weightMode: 'equal',
      weights: Array(questionCount).fill(1),
      answerKey: Array(questionCount).fill('A').map((_, i) => ['A', 'B', 'C', 'D', 'E'][i % 5])
    };
  }

  function normalizeExamConfig(exam) {
    const qCount = Math.max(10, Math.min(100, Number(exam.questionCount) || 30));
    const oCount = Number(exam.optionCount) === 5 ? 5 : 4;
    const validOpts = oCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];

    const answerKey = Array.from({ length: qCount }, (_, i) => {
      const val = (exam.answerKey && exam.answerKey[i]) || '';
      return validOpts.includes(val) ? val : '';
    });

    const weights = Array.from({ length: qCount }, (_, i) => {
      const w = exam.weights && exam.weights[i] !== undefined ? Number(exam.weights[i]) : 1;
      return Number.isFinite(w) && w >= 0 ? w : 1;
    });

    return {
      teacherName: (exam.teacherName || '').trim(),
      examName: (exam.examName || '').trim() || 'Ujian Pilihan Ganda',
      className: (exam.className || '').trim(),
      subject: (exam.subject || '').trim() || 'Umum',
      questionCount: qCount,
      optionCount: oCount,
      weightMode: exam.weightMode === 'custom' ? 'custom' : 'equal',
      weights,
      answerKey
    };
  }

  function resolveAnswerState(item) {
    const hasManual = item.manualChoice !== null && item.manualChoice !== undefined;
    if (hasManual) {
      return {
        choice: item.manualChoice,
        status: item.manualChoice ? 'answered' : 'empty',
        needsCheck: false,
        isManual: true
      };
    }
    const needsCheck =
      item.detectedStatus === 'empty' ||
      item.detectedStatus === 'multiple' ||
      item.detectedStatus === 'ambiguous';
    return {
      choice: item.detectedChoice || '',
      status: item.detectedStatus || 'empty',
      needsCheck,
      isManual: false
    };
  }

  function gradeStudent(student, exam) {
    const qCount = exam.questionCount;
    const isCustom = exam.weightMode === 'custom';

    let correctCount = 0;
    let wrongCount = 0;
    let emptyCount = 0;
    let multipleCount = 0;
    let needsCheckCount = 0;
    let totalWeight = 0;
    let earnedWeight = 0;

    const perQuestion = [];

    for (let i = 0; i < qCount; i++) {
      const raw = (student.answers && student.answers[i]) || {
        questionNumber: i + 1,
        detectedChoice: '',
        detectedStatus: 'empty',
        manualChoice: null,
        fillScores: {}
      };

      const resolved = resolveAnswerState(raw);
      const key = exam.answerKey[i] || '';
      const weight = isCustom ? (Number(exam.weights[i]) || 0) : 1;
      totalWeight += weight;

      let outcome = 'empty';
      if (resolved.needsCheck) {
        needsCheckCount++;
      }

      if (resolved.status === 'multiple') {
        multipleCount++;
        outcome = 'multiple';
      } else if (!resolved.choice) {
        emptyCount++;
        outcome = 'empty';
      } else if (!key) {
        outcome = 'no-key';
      } else if (resolved.choice === key) {
        correctCount++;
        earnedWeight += weight;
        outcome = 'correct';
      } else {
        wrongCount++;
        outcome = 'wrong';
      }

      perQuestion.push({
        questionNumber: i + 1,
        choice: resolved.choice,
        key,
        status: resolved.status,
        needsCheck: resolved.needsCheck,
        isManual: resolved.isManual,
        outcome,
        weight
      });
    }

    const rawScore = totalWeight > 0 ? (earnedWeight / totalWeight) * 100 : 0;
    const score = Math.round(rawScore * 10) / 10;

    return {
      score,
      correctCount,
      wrongCount,
      emptyCount,
      multipleCount,
      needsCheckCount,
      earnedWeight: Math.round(earnedWeight * 100) / 100,
      totalWeight: Math.round(totalWeight * 100) / 100,
      perQuestion
    };
  }

  function computeClassSummary(students, exam) {
    const graded = students
      .filter((s) => s.status === 'ready')
      .map((s) => ({
        student: s,
        grade: gradeStudent(s, exam)
      }));

    if (graded.length === 0) {
      return {
        totalStudents: 0,
        averageScore: 0,
        highestScore: 0,
        lowestScore: 0,
        highestStudent: '-',
        lowestStudent: '-',
        needsCheckStudents: 0,
        graded: []
      };
    }

    let sum = 0;
    let highest = graded[0];
    let lowest = graded[0];
    let needsCheckStudents = 0;

    for (const item of graded) {
      sum += item.grade.score;
      if (item.grade.score > highest.grade.score) highest = item;
      if (item.grade.score < lowest.grade.score) lowest = item;
      if (item.grade.needsCheckCount > 0) needsCheckStudents++;
    }

    return {
      totalStudents: graded.length,
      averageScore: Math.round((sum / graded.length) * 10) / 10,
      highestScore: highest.grade.score,
      lowestScore: lowest.grade.score,
      highestStudent: highest.student.name,
      lowestStudent: lowest.student.name,
      needsCheckStudents,
      graded
    };
  }

  function computeItemAnalysis(students, exam) {
    const readyStudents = students.filter((s) => s.status === 'ready');
    const total = readyStudents.length;
    const validOpts = exam.optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];

    const items = [];
    for (let i = 0; i < exam.questionCount; i++) {
      const key = exam.answerKey[i] || '';
      const dist = {};
      for (const o of validOpts) dist[o] = 0;
      dist.empty = 0;
      dist.multiple = 0;

      let correctCount = 0;

      for (const st of readyStudents) {
        const raw = (st.answers && st.answers[i]) || {
          detectedChoice: '',
          detectedStatus: 'empty',
          manualChoice: null
        };
        const resolved = resolveAnswerState(raw);
        if (resolved.status === 'multiple') {
          dist.multiple++;
        } else if (!resolved.choice) {
          dist.empty++;
        } else {
          if (dist[resolved.choice] !== undefined) {
            dist[resolved.choice]++;
          }
          if (key && resolved.choice === key) {
            correctCount++;
          }
        }
      }

      const correctPct = total > 0 ? Math.round((correctCount / total) * 1000) / 10 : 0;
      let difficulty = 'Belum Ada Data';
      if (total > 0) {
        if (correctPct > 70) difficulty = 'Mudah';
        else if (correctPct >= 30) difficulty = 'Sedang';
        else difficulty = 'Sukar';
      }

      items.push({
        questionNumber: i + 1,
        key,
        totalStudents: total,
        correctCount,
        correctPct,
        difficulty,
        distribution: dist
      });
    }

    return items;
  }

  ns.grading = {
    createDefaultExam,
    normalizeExamConfig,
    resolveAnswerState,
    gradeStudent,
    computeClassSummary,
    computeItemAnalysis
  };
})(window);
