import { useState } from "react";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import "./App.css";

export default function App() {
  const [activeMenu, setActiveMenu] = useState("cert"); // default ke menu sertifikat
  const [status, setStatus] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  // State: Fitur Sertifikat
  const [certFile, setCertFile] = useState(null);
  const [backFile, setBackFile] = useState(null);
  const [certCount, setCertCount] = useState(0);

  // State: Fitur Split N Halaman
  const [splitFile, setSplitFile] = useState(null);
  const [splitTotal, setSplitTotal] = useState(0);
  const [perN, setPerN] = useState(2);

  // State: Fitur Merge Gambar & PDF
  const [mergeFiles, setMergeFiles] = useState([]);

  // ==========================================
  // 1. LOGIKA INJECTOR SERTIFIKAT (60 HALAMAN + 1 TEMPLATE)
  // ==========================================
  const handleCertFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const doc = await PDFDocument.load(await file.arrayBuffer());
    setCertFile(file);
    setCertCount(doc.getPageCount());
  };

  const handleProcessCertificates = async () => {
    if (!certFile || !backFile) {
      alert("Harap pilih file sertifikat utama dan file halaman belakang!");
      return;
    }

    setIsProcessing(true);
    setStatus("Membaca dokumen...");

    try {
      const mainDoc = await PDFDocument.load(await certFile.arrayBuffer());
      const backDoc = await PDFDocument.load(await backFile.arrayBuffer());
      const totalCerts = mainDoc.getPageCount();

      const zip = new JSZip();

      for (let i = 0; i < totalCerts; i++) {
        setStatus(`Memproses sertifikat ${i + 1} dari ${totalCerts}...`);
        const newPdf = await PDFDocument.create();

        // Salin 1 halaman sertifikat
        const [certPage] = await newPdf.copyPages(mainDoc, [i]);
        newPdf.addPage(certPage);

        // Sisipkan halaman template belakang
        const [backPage] = await newPdf.copyPages(backDoc, [0]);
        newPdf.addPage(backPage);

        const pdfBytes = await newPdf.save();
        const paddedIndex = String(i + 1).padStart(2, "0");
        zip.file(`Sertifikat_${paddedIndex}.pdf`, pdfBytes);
      }

      setStatus("Mengompresi ke file ZIP...");
      const zipContent = await zip.generateAsync({ type: "blob" });

      const link = document.createElement("a");
      link.href = URL.createObjectURL(zipContent);
      link.download = `Hasil_Sertifikat_Gabungan.zip`;
      link.click();

      setStatus(`Selesai! ${totalCerts} file sertifikat (2 halaman) berhasil disimpan dalam format ZIP.`);
    } catch (err) {
      console.error(err);
      setStatus("Gagal memproses sertifikat: " + err.message);
    } finally {
      setIsProcessing(false);
    }
  };

  // ==========================================
  // 2. LOGIKA BATCH SPLIT PER N HALAMAN (Contoh: Tiap 2 Halaman)
  // ==========================================
  const handleProcessBatchSplit = async () => {
    if (!splitFile || perN < 1) return;
    setIsProcessing(true);
    setStatus("Memecah PDF...");

    try {
      const srcDoc = await PDFDocument.load(await splitFile.arrayBuffer());
      const totalPages = srcDoc.getPageCount();
      const zip = new JSZip();

      let fileIndex = 1;
      for (let i = 0; i < totalPages; i += Number(perN)) {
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
        zip.file(`Bagian_${fileIndex}_(Halaman_${startPage}-${endPage}).pdf`, pdfBytes);
        fileIndex++;
      }

      const zipContent = await zip.generateAsync({ type: "blob" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(zipContent);
      link.download = `Hasil_Split_Per_${perN}_Halaman.zip`;
      link.click();

      setStatus(`Selesai! Berhasil dipecah menjadi ${fileIndex - 1} file.`);
    } catch (err) {
      console.error(err);
      setStatus("Gagal memecah PDF.");
    } finally {
      setIsProcessing(false);
    }
  };

  // ==========================================
  // 3. LOGIKA MERGE BERBAGAI FORMAT (PDF, JPG, PNG)
  // ==========================================
  const handleProcessMerge = async () => {
    if (mergeFiles.length === 0) return;
    setIsProcessing(true);
    setStatus("Menggabungkan file...");

    try {
      const mergedPdf = await PDFDocument.create();

      for (const file of mergeFiles) {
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
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `Gabungan_Dokumen.pdf`;
      link.click();

      setStatus("File PDF & Gambar berhasil digabungkan!");
    } catch (err) {
      console.error(err);
      setStatus("Gagal menggabungkan file.");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="layout">
      {/* SIDEBAR */}
      <aside className="sidebar">
        <div className="brand">
          <span className="logo-icon">⚡</span>
          <h2>PDF Studio</h2>
        </div>
        <nav className="nav-menu">
          <button
            className={activeMenu === "cert" ? "nav-btn active" : "nav-btn"}
            onClick={() => setActiveMenu("cert")}
          >
            🎖️ Sisip Sertifikat 2 Hal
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
        </nav>
      </aside>

      {/* KONTEN */}
      <main className="content">
        {/* FITUR 1: SERTIFIKAT */}
        {activeMenu === "cert" && (
          <div className="tool-section">
            <h2>🎖️ Pembuat Sertifikat Bolak-Balik (2 Halaman)</h2>
            <p>Pecah PDF sertifikat massal dan sisipkan 1 file template yang sama ke halaman kedua setiap orang.</p>

            <div className="card-box">
              <label>1. File PDF Sertifikat (Misal isi 60 halaman):</label>
              <input type="file" accept="application/pdf" onChange={handleCertFileChange} />
              {certCount > 0 && <p className="file-info">Terdeteksi: {certCount} sertifikat</p>}

              <hr style={{ margin: "20px 0", borderColor: "#29292e" }} />

              <label>2. File Template Belakang (1 halaman standar):</label>
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) => setBackFile(e.target.files[0])}
              />

              <div style={{ marginTop: "24px" }}>
                <button
                  className="btn-primary"
                  onClick={handleProcessCertificates}
                  disabled={isProcessing}
                >
                  {isProcessing ? "Memproses..." : "Proses & Download (ZIP)"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* FITUR 2: BATCH SPLIT TIAP N HALAMAN */}
        {activeMenu === "batch" && (
          <div className="tool-section">
            <h2>✂️ Split Otomatis Tiap N Halaman</h2>
            <p>Pecah dokumen besar secara otomatis per 2 halaman, 3 halaman, dst.</p>

            <div className="card-box">
              <label>Pilih File PDF:</label>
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
              {splitTotal > 0 && <p className="file-info">Total: {splitTotal} Halaman</p>}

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

        {/* FITUR 3: GABUNG GAMBAR & PDF */}
        {activeMenu === "merge" && (
          <div className="tool-section">
            <h2>📑 Gabung Banyak File (PDF, JPG, PNG)</h2>
            <p>Pilih beberapa file sekaligus untuk disatukan menjadi 1 dokumen PDF utuh.</p>

            <div className="card-box">
              <input
                type="file"
                multiple
                accept="application/pdf, image/png, image/jpeg, image/jpg"
                onChange={(e) => setMergeFiles(Array.from(e.target.files))}
              />

              {mergeFiles.length > 0 && (
                <div style={{ marginTop: "15px" }}>
                  <p>File yang dipilih ({mergeFiles.length}):</p>
                  <ul style={{ paddingLeft: "20px", color: "#a8a8b3", margin: "10px 0" }}>
                    {mergeFiles.map((f, idx) => (
                      <li key={idx}>{f.name}</li>
                    ))}
                  </ul>
                  <button
                    className="btn-primary"
                    onClick={handleProcessMerge}
                    disabled={isProcessing}
                  >
                    {isProcessing ? "Menggabungkan..." : "Gabungkan Menjadi 1 PDF"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STATUS NOTIFIKASI */}
        {status && <div className="status-badge">{status}</div>}
      </main>
    </div>
  );
}