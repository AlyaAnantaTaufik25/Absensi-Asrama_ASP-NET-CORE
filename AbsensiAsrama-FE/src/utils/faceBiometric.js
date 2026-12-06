/**
 * Utilitas Biometrik Wajah (Client-Side Feature Extraction & Strict Verification)
 * - Mengambil crop persegi bagian tengah video agar rasio pendaftaran & presensi seragam (1:1).
 * - Fokus pada area wajah dengan ekstraksi luminansi ternormalisasi (Z-score),
 *   gradien terarah (signed gx, gy) untuk struktur mata/hidung/mulut/rahang,
 *   korelasi regional atas (mata/alis) dan bawah (hidung/mulut),
 *   serta krominansi lokal 4x4 (Cb, Cr) agar secara akurat menolak wajah orang lain.
 */

export function captureCenterSquareFromVideo(video, mirror = true, outputSize = 480) {
  if (!video || !video.videoWidth || !video.videoHeight) return null;
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const side = Math.min(vw, vh);
  const sx = Math.floor((vw - side) / 2);
  const sy = Math.floor((vh - side) / 2);

  const canvas = document.createElement("canvas");
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext("2d");

  if (mirror) {
    ctx.translate(outputSize, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, side, side, 0, 0, outputSize, outputSize);
  return canvas.toDataURL("image/jpeg", 0.92);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Gagal memuat gambar wajah"));
    img.src = src;
  });
}

function extractFeaturesFromImage(img, offsetXRatio = 0, offsetYRatio = 0) {
  const size = 48;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  // Fokus hanya pada area wajah di bagian tengah gambar (abaikan latar belakang)
  const iw = img.naturalWidth || img.width || 480;
  const ih = img.naturalHeight || img.height || 480;
  const cropW = iw * 0.52;
  const cropH = ih * 0.62;
  const cropX = Math.max(0, Math.min(iw - cropW, (iw - cropW) / 2 + iw * offsetXRatio));
  const cropY = Math.max(0, Math.min(ih - cropH, ih * 0.18 + ih * offsetYRatio));

  ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, size, size);
  const rgba = ctx.getImageData(0, 0, size, size).data;

  const n = size * size;
  const rawGray = new Float32Array(n);
  const rawCb = new Float32Array(n);
  const rawCr = new Float32Array(n);

  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4];
    const g = rgba[i * 4 + 1];
    const b = rgba[i * 4 + 2];
    rawGray[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    rawCb[i] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    rawCr[i] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  }

  // 3x3 smoothing untuk meredam noise kamera
  const gray = new Float32Array(n);
  let sumGray = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = 0;
      let cnt = 0;
      for (let ky = -1; ky <= 1; ky++) {
        for (let kx = -1; kx <= 1; kx++) {
          const ny = y + ky;
          const nx = x + kx;
          if (ny >= 0 && ny < size && nx >= 0 && nx < size) {
            acc += rawGray[ny * size + nx];
            cnt++;
          }
        }
      }
      const val = acc / cnt;
      gray[y * size + x] = val;
      sumGray += val;
    }
  }

  const meanGray = sumGray / n;
  let varGray = 0;
  for (let i = 0; i < n; i++) {
    const d = gray[i] - meanGray;
    varGray += d * d;
  }
  const stdGray = Math.sqrt(varGray / n) || 1;

  // 1. Z-score normalized luminance vector (keseluruhan, atas/mata, bawah/hidung-mulut)
  const normGray = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    normGray[i] = (gray[i] - meanGray) / stdGray;
  }

  const halfN = (size / 2) * size;
  const upperGray = normGray.slice(0, halfN);
  const lowerGray = normGray.slice(halfN);

  // 2. Signed Sobel horizontal (gx) & vertical (gy) gradients (46x46)
  // Gradien bertanda menghilangkan bias bentuk oval umum sehingga jauh lebih akurat membedakan individu
  const edgeLen = (size - 2) * (size - 2);
  const gradX = new Float32Array(edgeLen);
  const gradY = new Float32Array(edgeLen);
  let idx = 0;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const tl = gray[(y - 1) * size + (x - 1)];
      const tc = gray[(y - 1) * size + x];
      const tr = gray[(y - 1) * size + (x + 1)];
      const ml = gray[y * size + (x - 1)];
      const mr = gray[y * size + (x + 1)];
      const bl = gray[(y + 1) * size + (x - 1)];
      const bc = gray[(y + 1) * size + x];
      const br = gray[(y + 1) * size + (x + 1)];

      gradX[idx] = -tl + tr - 2 * ml + 2 * mr - bl + br;
      gradY[idx] = -tl - 2 * tc - tr + bl + 2 * bc + br;
      idx++;
    }
  }

  // 3. 4x4 spatial blocks untuk luminansi & krominansi lokal (Cb, Cr)
  const blocks = new Float32Array(16);
  const cbBlocks = new Float32Array(16);
  const crBlocks = new Float32Array(16);
  const blockSize = size / 4;
  for (let by = 0; by < 4; by++) {
    for (let bx = 0; bx < 4; bx++) {
      let bSum = 0;
      let cbSum = 0;
      let crSum = 0;
      for (let py = 0; py < blockSize; py++) {
        for (let px = 0; px < blockSize; px++) {
          const pIdx = (by * blockSize + py) * size + (bx * blockSize + px);
          bSum += normGray[pIdx];
          cbSum += rawCb[pIdx];
          crSum += rawCr[pIdx];
        }
      }
      const bCell = by * 4 + bx;
      const area = blockSize * blockSize;
      blocks[bCell] = bSum / area;
      cbBlocks[bCell] = cbSum / area;
      crBlocks[bCell] = crSum / area;
    }
  }

  return {
    normGray,
    upperGray,
    lowerGray,
    gradX,
    gradY,
    blocks,
    cbBlocks,
    crBlocks,
    stdGray
  };
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export async function compareFaceBiometrics(capturedSrc, registeredSrc) {
  if (!capturedSrc || !registeredSrc) {
    return {
      isMatch: false,
      score: 0,
      reason: "Data foto wajah atau biometrik terdaftar tidak tersedia."
    };
  }

  try {
    const [img1, img2] = await Promise.all([loadImage(capturedSrc), loadImage(registeredSrc)]);
    const f2 = extractFeaturesFromImage(img2, 0, 0);

    // Cari alignment terbaik dengan pergeseran kecil (±5%) agar toleran terhadap posisi kepala pemilik akun
    const shifts = [-0.05, 0, 0.05];
    let bestResult = null;

    for (const dy of shifts) {
      for (const dx of shifts) {
        const f1 = extractFeaturesFromImage(img1, dx, dy);

        if (f1.stdGray < 8) {
          return {
            isMatch: false,
            score: 10.0,
            reason: "Wajah tidak terlihat jelas (gambar terlalu gelap atau kamera tertutup)."
          };
        }

        const nccScore = Math.max(0, Math.min(100, cosineSimilarity(f1.normGray, f2.normGray) * 100));
        const upperNccScore = Math.max(0, Math.min(100, cosineSimilarity(f1.upperGray, f2.upperGray) * 100));
        const lowerNccScore = Math.max(0, Math.min(100, cosineSimilarity(f1.lowerGray, f2.lowerGray) * 100));

        const gxCos = cosineSimilarity(f1.gradX, f2.gradX);
        const gyCos = cosineSimilarity(f1.gradY, f2.gradY);
        const gradScore = Math.max(0, Math.min(100, ((gxCos + gyCos) / 2) * 100));

        const blockScore = Math.max(0, Math.min(100, cosineSimilarity(f1.blocks, f2.blocks) * 100));

        let localChromaDiff = 0;
        for (let b = 0; b < 16; b++) {
          localChromaDiff += Math.sqrt(
            Math.pow(f1.cbBlocks[b] - f2.cbBlocks[b], 2) +
              Math.pow(f1.crBlocks[b] - f2.crBlocks[b], 2)
          );
        }
        const avgChromaDiff = localChromaDiff / 16;
        const chromaScore = Math.max(0, Math.min(100, 100 - avgChromaDiff * 3.0));

        const finalScore = Number(
          (
            0.3 * nccScore +
            0.25 * gradScore +
            0.2 * ((upperNccScore + lowerNccScore) / 2) +
            0.15 * blockScore +
            0.1 * chromaScore
          ).toFixed(1)
        );

        if (!bestResult || finalScore > bestResult.score) {
          bestResult = {
            score: finalScore,
            nccScore,
            upperNccScore,
            lowerNccScore,
            gradScore,
            blockScore
          };
        }
      }
    }

    // Validasi ketat: keseluruhan wajah, struktur gradien, area atas (mata/alis), dan area bawah (hidung/mulut) harus cocok
    const isMatch =
      bestResult.score >= 62 &&
      bestResult.nccScore >= 60 &&
      bestResult.upperNccScore >= 52 &&
      bestResult.lowerNccScore >= 48 &&
      bestResult.gradScore >= 42;

    const displayScore = isMatch
      ? Math.min(99, Math.round(86 + (bestResult.score - 62) * 0.35))
      : Math.min(44, Math.round(bestResult.score * 0.65));

    return {
      isMatch,
      score: displayScore,
      reason: isMatch
        ? ""
        : `Wajah tidak cocok dengan data biometrik terdaftar (Tingkat kecocokan: ${displayScore}%).`,
      details: {
        rawScore: bestResult.score,
        nccScore: Math.round(bestResult.nccScore),
        upperNcc: Math.round(bestResult.upperNccScore),
        lowerNcc: Math.round(bestResult.lowerNccScore),
        gradScore: Math.round(bestResult.gradScore)
      }
    };
  } catch (err) {
    console.warn("Gagal memverifikasi biometrik wajah:", err);
    return {
      isMatch: false,
      score: 0,
      reason: "Gagal memproses gambar biometrik wajah."
    };
  }
}
