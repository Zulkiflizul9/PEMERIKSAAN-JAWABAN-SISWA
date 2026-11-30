/**
 * Camera capture helper using MediaDevices getUserMedia with rear-camera preference.
 */
(function (global) {
  const ns = (global.PeriksaLJK = global.PeriksaLJK || {});
  let activeStream = null;

  function isCameraSupported() {
    return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  function stopCamera() {
    if (activeStream) {
      activeStream.getTracks().forEach((track) => track.stop());
      activeStream = null;
    }
  }

  async function startCamera(videoEl) {
    stopCamera();
    if (!isCameraSupported()) {
      throw new Error('Browser ini tidak mendukung akses kamera langsung. Gunakan tombol unggah file atau pilih kamera perangkat.');
    }

    const constraints = {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      },
      audio: false
    };

    try {
      activeStream = await navigator.mediaDevices.getUserMedia(constraints);
      videoEl.srcObject = activeStream;
      await videoEl.play();
    } catch (err) {
      stopCamera();
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        throw new Error('Izin kamera ditolak. Izinkan akses kamera di pengaturan browser Anda.');
      }
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        throw new Error('Tidak ada perangkat kamera yang ditemukan.');
      }
      throw new Error(`Gagal membuka kamera: ${err.message}`);
    }
  }

  function captureVideoFrame(videoEl) {
    const w = videoEl.videoWidth;
    const h = videoEl.videoHeight;
    if (!w || !h) {
      throw new Error('Video kamera belum siap. Tunggu sebentar lalu coba jepret lagi.');
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoEl, 0, 0, w, h);

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) reject(new Error('Gagal mengambil gambar dari kamera.'));
          else resolve(blob);
        },
        'image/jpeg',
        0.92
      );
    });
  }

  ns.camera = {
    isCameraSupported,
    startCamera,
    captureVideoFrame,
    stopCamera
  };
})(window);
