/**
 * Multi-page PDF importer using PDF.js.
 * Renders every page of an uploaded PDF sequentially to high-resolution canvases
 * so OpenCV.js can check an entire batch of student answer sheets from a single PDF.
 * Works on http://, https://, and file:// (uses global pdfjsWorker with disableWorker).
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});

  function ensurePdfJs() {
    if (!global.pdfjsLib || typeof global.pdfjsLib.getDocument !== 'function') {
      throw new Error('Library PDF.js belum siap. Muat ulang halaman lalu coba lagi.');
    }
    return global.pdfjsLib;
  }

  function isPdfFile(file) {
    if (!file) return false;
    const name = file.name || '';
    return file.type === 'application/pdf' || /\.pdf$/i.test(name);
  }

  async function renderPdfPagesStream(pdfFile, options = {}) {
    const pdfjsLib = ensurePdfJs();
    const { maxDim = 1800, onDocumentOpen, onPage } = options;

    const arrayBuffer = await pdfFile.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer),
      disableWorker: true,
      useSystemFonts: true
    });

    const pdf = await loadingTask.promise;
    try {
      const totalPages = pdf.numPages || 0;
      if (totalPages === 0) {
        throw new Error('File PDF kosong (0 halaman).');
      }

      if (typeof onDocumentOpen === 'function') {
        await onDocumentOpen(totalPages);
      }

      for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const canvas = document.createElement('canvas');
        try {
          const vp1 = page.getViewport({ scale: 1 });
          const maxSide = Math.max(1, vp1.width, vp1.height);
          const scale = Math.min(3.2, Math.max(1.6, maxDim / maxSide));
          const viewport = page.getViewport({ scale });

          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));

          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await page.render({
            canvasContext: ctx,
            viewport
          }).promise;

          if (typeof onPage === 'function') {
            await onPage({ canvas, pageNum, totalPages });
          }
        } finally {
          canvas.width = 0;
          canvas.height = 0;
          if (typeof page.cleanup === 'function') {
            page.cleanup();
          }
        }
      }

      return totalPages;
    } finally {
      if (typeof pdf.destroy === 'function') {
        await pdf.destroy();
      }
    }
  }

  ns.pdfImporter = {
    ensurePdfJs,
    isPdfFile,
    renderPdfPagesStream
  };
})(window);
