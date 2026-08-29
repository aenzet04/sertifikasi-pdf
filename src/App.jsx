import { useState, useEffect, useRef } from "react";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import * as pdfjsLib from "pdfjs-dist";
import "./App.css";

// Setup worker pdfjs
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

export default function App() {
  const [activeMenu, setActiveMenu] = useState("cert");
  const [status, setStatus] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsedTime, setElapsedTime] = useState(0);

  // State: Bubble Toast Notification
  const [toast, setToast] = useState({ show: false, message: "", type: "success" });

  const timerRef = useRef(null);

  // Helper Stopwatch
  const startTimer = () => {
    setElapsedTime(0);
    setProgress(0);
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setElapsedTime((prev) => +(prev + 0.1).toFixed(1));
    }, 100);
  };

  const stopTimer = () => {
    clearInterval(timerRef.current);
  };

  // Efek Suara Fanfare/Level Up Panjang (Durasi ~1.2 detik)
  const playSuccessSound = () => {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

      // Daftar nada bertingkat: C5 -> E5 -> G5 -> C6 (Fanfare Arpeggio)
      const notes = [
        { freq: 523.25, time: 0.0,  dur: 0.25 }, // C5
        { freq: 659.25, time: 0.15, dur: 0.25 }, // E5
        { freq: 783.99, time: 0.30, dur: 0.30 }, // G5
        { freq: 1046.50, time: 0.48, dur: 0.85 } // C6 (Nada penutup panjang & bergema)
      ];

      notes.forEach(({ freq, time, dur }) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        // Menggunakan paduan gelombang triangle agar suaranya lembut & mewah seperti lonceng kristal
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime + time);

        // Pengaturan volume naik & fading out lembut
        gain.gain.setValueAtTime(0.01, audioCtx.currentTime + time);
        gain.gain.linearRampToValueAtTime(0.2, audioCtx.currentTime + time + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + time + dur);

        osc.connect(gain);
        gain.connect(audioCtx.destination);

        osc.start(audioCtx.currentTime + time);
        osc.stop(audioCtx.currentTime + time + dur);
      });
    } catch (e) {
      console.warn("Audio Context tidak didukung:", e);
    }
  };

  // Menampilkan Bubble Notifikasi
  const showToast = (message, type = "success") => {
    setToast({ show: true, message, type });
    playSuccessSound();
    setTimeout(() => {
      setToast({ show: false, message: "", type: "success" });
    }, 4500);
  };

  useEffect(() => {
    return () => clearInterval(timerRef.current);
  }, []);

  // ==========================================
  // STATE: 1. SERTIFIKAT + AUTO RENAME
  // ==========================================
  const [certFile, setCertFile] = useState(null);
  const [backFile, setBackFile] = useState(null);
  const [certCount, setCertCount] = useState(0);
  const [rawNameList, setRawNameList] = useState("");
  const [parsedNames, setParsedNames] = useState([]);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  useEffect(() => {
    const lines = rawNameList
      .split("\n")
      .map((n) => n.trim())
      .filter((n) => n.length > 0);
    setParsedNames(lines);
  }, [rawNameList]);

  const handleCertFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const doc = await PDFDocument.load(await file.arrayBuffer());
    setCertFile(file);
    setCertCount(doc.getPageCount());
  };

  const handleExecuteCertificateExport = async () => {
    setShowPreviewModal(false);
    setIsProcessing(true);
    startTimer();
    setStatus("Memulai proses sertifikat...");

    try {
      const mainDoc = await PDFDocument.load(await certFile.arrayBuffer());
      const backDoc = await PDFDocument.load(await backFile.arrayBuffer());
      const totalCerts = mainDoc.getPageCount();
      const zip = new JSZip();

      for (let i = 0; i < totalCerts; i++) {
        const percent = Math.round(((i + 1) / totalCerts) * 90);
        setProgress(percent);
        setStatus(`Menyusun sertifikat ${i + 1} dari ${totalCerts}...`);

        const newPdf = await PDFDocument.create();
        const [certPage] = await newPdf.copyPages(mainDoc, [i]);
        newPdf.addPage(certPage);

        const [backPage] = await newPdf.copyPages(backDoc, [0]);
        newPdf.addPage(backPage);

        const pdfBytes = await newPdf.save();
        const cleanName = parsedNames[i]
          ? parsedNames[i].replace(/[/\\?%*:|"<>]/g, "-")
          : `Sertifikat_${String(i + 1).padStart(2, "0")}`;

        zip.file(`${cleanName}.pdf`, pdfBytes);
      }

      setStatus("Mengompresi ke ZIP...");
      setProgress(95);
      const zipContent = await zip.generateAsync({ type: "blob" });
      downloadBlob(zipContent, `Sertifikat_Lengkap_${Date.now()}.zip`);
      setProgress(100);
      setStatus(`Selesai! ${totalCerts} file berhasil diekspor.`);
      showToast(`Berhasil mengekspor ${totalCerts} file sertifikat dalam format ZIP!`);
    } catch (err) {
      console.error(err);
      setStatus("Gagal: " + err.message);
    } finally {
      stopTimer();
      setIsProcessing(false);
    }
  };

  // ==========================================
  // STATE: 2. VISUAL MANAGER (BONGKAR & SUSUN)
  // ==========================================
  const [visualFile, setVisualFile] = useState(null);
  const [pagesList, setPagesList] = useState([]);
  const [draggedItemIndex, setDraggedItemIndex] = useState(null);

  const handleVisualFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setVisualFile(file);
    setPagesList([]);
    setIsProcessing(true);
    startTimer();
    setStatus("Membaca struktur PDF...");

    try {
      const arrayBuffer = await file.arrayBuffer();
      const loadingTask = pdfjsLib.getDocument({
        data: arrayBuffer,
        disableFontFace: true,
      });

      const pdf = await loadingTask.promise;
      const totalPages = pdf.numPages;
      const loadedPages = [];
      const batchSize = 6;

      for (let i = 1; i <= totalPages; i += batchSize) {
        const batchPromises = [];
        for (let j = i; j < i + batchSize && j <= totalPages; j++) {
          const pageNum = j;
          batchPromises.push(
            (async () => {
              const page = await pdf.getPage(pageNum);
              const viewport = page.getViewport({ scale: 0.16 });
              const canvas = document.createElement("canvas");
              const context = canvas.getContext("2d", { alpha: false });
              canvas.height = viewport.height;
              canvas.width = viewport.width;

              await page.render({
                canvasContext: context,
                viewport: viewport,
                intent: "print",
              }).promise;

              return {
                id: `page-${pageNum}-${Date.now()}`,
                originalIndex: pageNum - 1,
                thumbnail: canvas.toDataURL("image/jpeg", 0.55),
              };
            })()
          );
        }

        const batchResults = await Promise.all(batchPromises);
        loadedPages.push(...batchResults);

        const currentLoaded = Math.min(i + batchSize - 1, totalPages);
        const percent = Math.round((currentLoaded / totalPages) * 100);
        setProgress(percent);
        setStatus(`Merender thumbnail: ${currentLoaded} dari ${totalPages} halaman...`);
      }

      setPagesList(loadedPages);
      setStatus(`Berhasil membongkar ${totalPages} halaman!`);
      showToast(`${totalPages} halaman berhasil dibongkar dan siap disusun.`);
    } catch (err) {
      console.error(err);
      setStatus("Gagal membaca thumbnail.");
    } finally {
      stopTimer();
      setIsProcessing(false);
    }
  };

  const handleDragStart = (index) => setDraggedItemIndex(index);

  const handleDragOver = (e, index) => {
    e.preventDefault();
    if (draggedItemIndex === null || draggedItemIndex === index) return;
    const updated = [...pagesList];
    const draggedItem = updated[draggedItemIndex];
    updated.splice(draggedItemIndex, 1);
    updated.splice(index, 0, draggedItem);
    setDraggedItemIndex(index);
    setPagesList(updated);
  };

  const handleDeletePage = (index) => {
    setPagesList(pagesList.filter((_, i) => i !== index));
  };

  const handleExportReorderedPdf = async () => {
    if (!visualFile || pagesList.length === 0) return;
    setIsProcessing(true);
    startTimer();
    setStatus("Menyusun PDF baru...");

    try {
      const srcDoc = await PDFDocument.load(await visualFile.arrayBuffer());
      const newPdf = await PDFDocument.create();

      const indicesToCopy = pagesList.map((p) => p.originalIndex);
      const copiedPages = await newPdf.copyPages(srcDoc, indicesToCopy);
      copiedPages.forEach((page) => newPdf.addPage(page));

      const pdfBytes = await newPdf.save();
      downloadBlob(new Blob([pdfBytes], { type: "application/pdf" }), `Disusun_${visualFile.name}`);
      setProgress(100);
      setStatus("PDF baru berhasil disimpan!");
      showToast(`PDF berhasil disusun (${pagesList.length} Halaman) dan diunduh!`);
    } catch (err) {
      console.error(err);
      setStatus("Gagal menyusun PDF.");
    } finally {
      stopTimer();
      setIsProcessing(false);
    }
  };

  // ==========================================
  // STATE: 3. BATCH SPLIT PER N HALAMAN
  // ==========================================
  const [splitFile, setSplitFile] = useState(null);
  const [splitTotal, setSplitTotal] = useState(0);
  const [perN, setPerN] = useState(2);

  const handleProcessBatchSplit = async () => {
    if (!splitFile || perN < 1) return;
    setIsProcessing(true);
    startTimer();
    setStatus("Memecah PDF...");

    try {
      const srcDoc = await PDFDocument.load(await splitFile.arrayBuffer());
      const totalPages = srcDoc.getPageCount();
      const zip = new JSZip();

      let fileIndex = 1;
      for (let i = 0; i < totalPages; i += Number(perN)) {
        const percent = Math.round(((i + 1) / totalPages) * 90);
        setProgress(percent);
        setStatus(`Memecah bagian ${fileIndex}...`);

        const newPdf = await PDFDocument.create();
        const pageIndices = [];
        for (let j = i; j < i + Number(perN) && j < totalPages; j++) {
          pageIndices.push(j);
        }

        const copiedPages = await newPdf.copyPages(srcDoc, pageIndices);
        copiedPages.forEach((p) => newPdf.addPage(p));

        const pdfBytes = await newPdf.save();
        const startPage = i + 1;
        const endPage = Math.min(i + Number(perN), totalPages);
        zip.file(`Bagian_${fileIndex}_(Hal_${startPage}-${endPage}).pdf`, pdfBytes);
        fileIndex++;
      }

      setStatus("Mengemas ke ZIP...");
      const zipContent = await zip.generateAsync({ type: "blob" });
      downloadBlob(zipContent, `Split_Per_${perN}_Halaman.zip`);
      setProgress(100);
      setStatus(`Selesai! ${fileIndex - 1} file berhasil diunduh.`);
      showToast(`Dokumen berhasil dipecah menjadi ${fileIndex - 1} file!`);
    } catch (err) {
      console.error(err);
      setStatus("Gagal memecah PDF.");
    } finally {
      stopTimer();
      setIsProcessing(false);
    }
  };

  // ==========================================
  // STATE: 4. MERGE DOKUMEN & GAMBAR
  // ==========================================
  const [mergeFiles, setMergeFiles] = useState([]);

  const handleProcessMerge = async () => {
    if (mergeFiles.length === 0) return;
    setIsProcessing(true);
    startTimer();
    setStatus("Menggabungkan file...");

    try {
      const mergedPdf = await PDFDocument.create();

      for (let idx = 0; idx < mergeFiles.length; idx++) {
        const file = mergeFiles[idx];
        setProgress(Math.round(((idx + 1) / mergeFiles.length) * 90));
        setStatus(`Memproses file ${idx + 1}/${mergeFiles.length}: ${file.name}`);

        const fileBuffer = await file.arrayBuffer();
        if (file.type === "application/pdf") {
          const doc = await PDFDocument.load(fileBuffer);
          const pages = await mergedPdf.copyPages(doc, doc.getPageIndices());
          pages.forEach((p) => mergedPdf.addPage(p));
        } else if (file.type === "image/png") {
          const pngImage = await mergedPdf.embedPng(fileBuffer);
          const page = mergedPdf.addPage([pngImage.width, pngImage.height]);
          page.drawImage(pngImage, { x: 0, y: 0, width: pngImage.width, height: pngImage.height });
        } else if (file.type === "image/jpeg" || file.type === "image/jpg") {
          const jpgImage = await mergedPdf.embedJpg(fileBuffer);
          const page = mergedPdf.addPage([jpgImage.width, jpgImage.height]);
          page.drawImage(jpgImage, { x: 0, y: 0, width: jpgImage.width, height: jpgImage.height });
        }
      }

      const pdfBytes = await mergedPdf.save();
      downloadBlob(new Blob([pdfBytes], { type: "application/pdf" }), `Gabungan_Dokumen_${Date.now()}.pdf`);
      setProgress(100);
      setStatus("File PDF & Gambar berhasil digabungkan!");
      showToast(`${mergeFiles.length} file berhasil disatukan ke dalam 1 dokumen PDF!`);
    } catch (err) {
      console.error(err);
      setStatus("Gagal menggabungkan file.");
    } finally {
      stopTimer();
      setIsProcessing(false);
    }
  };

  // ==========================================
  // STATE: 5. SPLIT MANUAL
  // ==========================================
  const [manualFile, setManualFile] = useState(null);
  const [manualTotal, setManualTotal] = useState(0);
  const [manualRange, setManualRange] = useState("");

  const handleManualSplit = async () => {
    if (!manualFile || !manualRange) return;
    setIsProcessing(true);
    startTimer();
    setStatus("Mengekstrak halaman...");

    try {
      const srcDoc = await PDFDocument.load(await manualFile.arrayBuffer());
      const newPdf = await PDFDocument.create();

      const pages = new Set();
      manualRange.split(",").forEach((part) => {
        const trimmed = part.trim();
        if (trimmed.includes("-")) {
          const [start, end] = trimmed.split("-").map(Number);
          if (start && end && start <= end) {
            for (let i = start; i <= end; i++) {
              if (i >= 1 && i <= manualTotal) pages.add(i);
            }
          }
        } else {
          const num = Number(trimmed);
          if (num >= 1 && num <= manualTotal) pages.add(num);
        }
      });

      const pagesToExtract = Array.from(pages).sort((a, b) => a - b);
      if (pagesToExtract.length === 0) {
        setStatus("Rentang halaman tidak valid!");
        setIsProcessing(false);
        stopTimer();
        return;
      }

      const copiedPages = await newPdf.copyPages(
        srcDoc,
        pagesToExtract.map((p) => p - 1)
      );
      copiedPages.forEach((page) => newPdf.addPage(page));

      const pdfBytes = await newPdf.save();
      downloadBlob(new Blob([pdfBytes], { type: "application/pdf" }), `Extracted_${manualFile.name}`);
      setProgress(100);
      setStatus("Halaman berhasil diekstrak!");
      showToast(`Halaman (${manualRange}) berhasil diekstrak dan disimpan!`);
    } catch (err) {
      console.error(err);
      setStatus("Gagal mengekstrak.");
    } finally {
      stopTimer();
      setIsProcessing(false);
    }
  };

  const downloadBlob = (blob, fileName) => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = fileName;
    link.click();
  };

  return (
    <div className="layout">
      {/* TOAST BUBBLE NOTIFIKASI SUKSES */}
      {toast.show && (
        <div className="toast-bubble">
          <div className="toast-icon">✨</div>
          <div className="toast-body">
            <span className="toast-title">Berhasil Tersimpan!</span>
            <span className="toast-desc">{toast.message}</span>
          </div>
        </div>
      )}

      {/* SIDEBAR */}
      <aside className="sidebar">
        <div className="brand">
          <span className="logo-icon">⚡</span>
          <h2>PDF PRO V2</h2>
        </div>
        <nav className="nav-menu">
          <button
            className={activeMenu === "cert" ? "nav-btn active" : "nav-btn"}
            onClick={() => setActiveMenu("cert")}
          >
            🎖️ Sertifikat & Smart Renamer
          </button>
          <button
            className={activeMenu === "visual" ? "nav-btn active" : "nav-btn"}
            onClick={() => setActiveMenu("visual")}
          >
            🧩 Visual Page Manager
          </button>
          <button
            className={activeMenu === "batch" ? "nav-btn active" : "nav-btn"}
            onClick={() => setActiveMenu("batch")}
          >
            ✂️ Split Tiap N Halaman
          </button>
          <button
            className={activeMenu === "merge" ? "nav-btn active" : "nav-btn"}
            onClick={() => setActiveMenu("merge")}
          >
            📑 Gabung File (PDF/JPG/PNG)
          </button>
          <button
            className={activeMenu === "manual" ? "nav-btn active" : "nav-btn"}
            onClick={() => setActiveMenu("manual")}
          >
            🎯 Split Manual (Range)
          </button>
        </nav>
      </aside>

      {/* KONTEN */}
      <main className="content">
        {/* 1. SERTIFIKAT */}
        {activeMenu === "cert" && (
          <div className="tool-section">
            <h2>🎖️ Sisip Halaman Belakang + Smart Rename</h2>
            <p>Pecah sertifikat, sisipkan template belakang, dan beri nama otomatis per peserta.</p>

            <div className="card-box">
              <div className="form-group">
                <label>1. File PDF Sertifikat (Misal 60 Halaman):</label>
                <input type="file" accept="application/pdf" onChange={handleCertFileChange} />
                {certCount > 0 && <span className="badge-ok">Terbaca: {certCount} Halaman Sertifikat</span>}
              </div>

              <div className="form-group">
                <label>2. File Template Belakang (1 Halaman):</label>
                <input type="file" accept="application/pdf" onChange={(e) => setBackFile(e.target.files[0])} />
              </div>

              <div className="form-group">
                <label>3. Tempel Daftar Nama Peserta (1 baris per nama):</label>
                <textarea
                  className="textarea-input"
                  rows="6"
                  placeholder="Budi Santoso&#10;Siti Aminah&#10;Ahmad Fauzi&#10;..."
                  value={rawNameList}
                  onChange={(e) => setRawNameList(e.target.value)}
                />
                <small style={{ color: "#a8a8b3" }}>
                  Terdeteksi: {parsedNames.length} nama dari {certCount} sertifikat.
                </small>
              </div>

              <button
                className="btn-primary"
                onClick={() => {
                  if (!certFile || !backFile) {
                    alert("Harap pilih file sertifikat dan template belakang!");
                    return;
                  }
                  setShowPreviewModal(true);
                }}
                disabled={isProcessing}
              >
                🔍 Preview Hasil & Nama File
              </button>
            </div>
          </div>
        )}

        {/* 2. VISUAL MANAGER */}
        {activeMenu === "visual" && (
          <div className="tool-section">
            <h2>🧩 Visual Page Manager (Bongkar, Urutkan & Hapus)</h2>
            <p>Geser kartu halaman untuk mengubah urutan. Klik silang (✖) untuk menghapus.</p>

            <div className="card-box" style={{ maxWidth: "100%" }}>
              <input type="file" accept="application/pdf" onChange={handleVisualFileChange} />

              {pagesList.length > 0 && (
                <div style={{ marginTop: "20px" }}>
                  <button className="btn-primary" onClick={handleExportReorderedPdf} disabled={isProcessing}>
                    💾 Simpan Urutan PDF Baru ({pagesList.length} Halaman)
                  </button>

                  <div className="grid-pages">
                    {pagesList.map((item, index) => (
                      <div
                        key={item.id}
                        className="page-card"
                        draggable
                        onDragStart={() => handleDragStart(index)}
                        onDragOver={(e) => handleDragOver(e, index)}
                      >
                        <div className="page-header">
                          <span>Hal {index + 1}</span>
                          <button className="btn-del" onClick={() => handleDeletePage(index)}>
                            ✖
                          </button>
                        </div>
                        <img src={item.thumbnail} alt={`Hal ${index + 1}`} className="page-thumb" />
                        <small style={{ color: "#777" }}>Asli: Hal {item.originalIndex + 1}</small>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. BATCH SPLIT */}
        {activeMenu === "batch" && (
          <div className="tool-section">
            <h2>✂️ Split Otomatis Tiap N Halaman</h2>
            <p>Pecah otomatis per kelipatan halaman ke dalam format ZIP.</p>

            <div className="card-box">
              <input
                type="file"
                accept="application/pdf"
                onChange={async (e) => {
                  const f = e.target.files[0];
                  if (f) {
                    const d = await PDFDocument.load(await f.arrayBuffer());
                    setSplitFile(f);
                    setSplitTotal(d.getPageCount());
                  }
                }}
              />
              {splitTotal > 0 && <p className="badge-ok" style={{ marginTop: "8px" }}>Total: {splitTotal} Halaman</p>}

              <div style={{ marginTop: "16px" }}>
                <label>Pecah setiap berapa halaman:</label>
                <input
                  type="number"
                  className="input-text"
                  min="1"
                  value={perN}
                  onChange={(e) => setPerN(e.target.value)}
                  style={{ width: "80px", marginLeft: "10px" }}
                />
              </div>

              <button
                className="btn-primary"
                onClick={handleProcessBatchSplit}
                disabled={isProcessing}
                style={{ marginTop: "16px" }}
              >
                {isProcessing ? "Memproses..." : "Pecah Menjadi ZIP"}
              </button>
            </div>
          </div>
        )}

        {/* 4. MERGE */}
        {activeMenu === "merge" && (
          <div className="tool-section">
            <h2>📑 Gabung File (PDF, JPG, PNG)</h2>
            <p>Pilih beberapa file sekaligus untuk disatukan menjadi 1 dokumen PDF utuh.</p>

            <div className="card-box">
              <input
                type="file"
                multiple
                accept="application/pdf, image/png, image/jpeg, image/jpg"
                onChange={(e) => setMergeFiles(Array.from(e.target.files))}
              />

              {mergeFiles.length > 0 && (
                <div style={{ marginTop: "16px" }}>
                  <p>File yang dipilih ({mergeFiles.length}):</p>
                  <ul style={{ paddingLeft: "20px", color: "#a8a8b3", margin: "10px 0" }}>
                    {mergeFiles.map((f, idx) => (
                      <li key={idx}>{f.name}</li>
                    ))}
                  </ul>
                  <button className="btn-primary" onClick={handleProcessMerge} disabled={isProcessing}>
                    {isProcessing ? "Menggabungkan..." : "Gabungkan Menjadi 1 PDF"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 5. SPLIT MANUAL */}
        {activeMenu === "manual" && (
          <div className="tool-section">
            <h2>🎯 Split Manual (Pilih Rentang Halaman)</h2>
            <p>Pilih file PDF dan tentukan nomor halaman yang ingin diambil.</p>

            <div className="card-box">
              <input
                type="file"
                accept="application/pdf"
                onChange={async (e) => {
                  const f = e.target.files[0];
                  if (f) {
                    const d = await PDFDocument.load(await f.arrayBuffer());
                    setManualFile(f);
                    setManualTotal(d.getPageCount());
                  }
                }}
              />

              {manualTotal > 0 && (
                <div style={{ marginTop: "16px" }}>
                  <p className="badge-ok">Total Halaman: {manualTotal}</p>
                  <input
                    type="text"
                    className="input-text"
                    placeholder="Contoh: 1-3, 5, 8-10"
                    value={manualRange}
                    onChange={(e) => setManualRange(e.target.value)}
                    style={{ marginTop: "10px", width: "100%" }}
                  />
                  <br />
                  <button
                    className="btn-primary"
                    onClick={handleManualSplit}
                    disabled={isProcessing}
                    style={{ marginTop: "12px" }}
                  >
                    Ekstrak Halaman
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STATUS BAR REALTIME */}
        {(isProcessing || status) && (
          <div className="status-badge">
            <div className="status-header">
              <span>{status}</span>
              <span className="timer-tag">⏱️ {elapsedTime}s</span>
            </div>

            {isProcessing && (
              <div className="progress-bar-container">
                <div className="progress-bar-fill" style={{ width: `${progress}%` }}></div>
              </div>
            )}
          </div>
        )}

        {/* MODAL PREVIEW RENAME */}
        {showPreviewModal && (
          <div className="modal-backdrop">
            <div className="modal-content">
              <h3>📋 Preview Pasangan Sertifikat & Nama File</h3>
              <p style={{ fontSize: "0.85rem", color: "#a8a8b3", marginBottom: "16px" }}>
                Pastikan urutan baris nama sudah sesuai dengan halaman sertifikat.
              </p>

              <div className="preview-table-container">
                <table className="preview-table">
                  <thead>
                    <tr>
                      <th>Hal.</th>
                      <th>Output Nama File PDF</th>
                      <th>Isi Dokumen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: certCount }).map((_, idx) => (
                      <tr key={idx}>
                        <td>{idx + 1}</td>
                        <td style={{ color: parsedNames[idx] ? "#10b981" : "#f59e0b" }}>
                          {parsedNames[idx] ? `${parsedNames[idx]}.pdf` : `Sertifikat_${String(idx + 1).padStart(2, "0")}.pdf (Default)`}
                        </td>
                        <td>Hal Depan {idx + 1} + Template Belakang</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="modal-actions">
                <button className="btn-secondary" onClick={() => setShowPreviewModal(false)}>
                  Batal / Edit
                </button>
                <button className="btn-primary" onClick={handleExecuteCertificateExport}>
                  ✅ Cocok, Proses & Simpan (ZIP)
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}