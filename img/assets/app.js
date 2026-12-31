const API_PENGAJUAN = "api/pengajuan.php";
const API_LOGIN = "api/login.php";
const SESSION_KEY = "man2_lamongan_admin_session";
const LOGIN_MSG_KEY = "man2_lamongan_login_msg";

let cachedPengajuan = [];
let chartStatusInstance = null;
let chartJenisInstance = null;
let modalKelolaInstance = null;
let isSubmittingForm = false;
let isSubmittingKelola = false;

async function parseApiResponse(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    const cleanText = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    throw new Error(cleanText || `Respons server tidak valid (HTTP ${res.status})`);
  }
}

function getAdminSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function isAdminLoggedIn() {
  return Boolean(getAdminSession());
}

function setAdminSession(adminObj) {
  try {
    if (adminObj) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(adminObj));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Abaikan jika sessionStorage diblokir browser
  }
}

function escapeHTML(str) {
  return String(str ?? "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function formatTanggalID(isoStr) {
  if (!isoStr) return "-";
  const d = new Date(String(isoStr).replace(" ", "T"));
  if (isNaN(d.getTime())) return isoStr;
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }) + " WIB";
}

function getStatusBadge(status) {
  const map = {
    Menunggu: '<span class="badge bg-warning text-dark px-3 py-2 rounded-pill">Menunggu</span>',
    Diproses: '<span class="badge bg-info text-dark px-3 py-2 rounded-pill">Diproses</span>',
    Selesai: '<span class="badge bg-success px-3 py-2 rounded-pill">Selesai</span>',
    Ditolak: '<span class="badge bg-danger px-3 py-2 rounded-pill">Ditolak</span>'
  };
  return map[status] || `<span class="badge bg-secondary px-3 py-2 rounded-pill">${escapeHTML(status)}</span>`;
}

// --- NAVIGASI HALAMAN PUBLIK (index.html) ---
function navigateTo(page) {
  const safePage = page || "beranda";
  const pages = document.querySelectorAll(".page-view");

  pages.forEach((el) => {
    el.classList.add("d-none");
  });

  const target = document.getElementById(`page-${safePage}`) || document.getElementById("page-beranda");
  if (target) {
    target.classList.remove("d-none");
  }

  document.querySelectorAll("#publicNavItems .nav-link").forEach((link) => {
    link.classList.toggle("active", link.dataset.page === safePage);
  });

  const navCollapseEl = document.getElementById("navbarNav");
  if (navCollapseEl && navCollapseEl.classList.contains("show") && typeof bootstrap !== "undefined") {
    const bsCollapse =
      bootstrap.Collapse.getInstance(navCollapseEl) ||
      new bootstrap.Collapse(navCollapseEl, { toggle: false });
    bsCollapse.hide();
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

// --- KOMPRESI FOTO OTOMATIS ---
function compressImageFile(file, maxWidth = 1024, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Gagal membaca file"));
    reader.onload = (e) => {
      const originalResult = e.target?.result;
      if (typeof originalResult !== "string") {
        reject(new Error("Hasil pembacaan file tidak valid"));
        return;
      }

      const img = new Image();
      img.onerror = () => resolve(originalResult);
      img.onload = () => {
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(originalResult);

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        try {
          const compressed = canvas.toDataURL("image/jpeg", quality);
          resolve(compressed.length < originalResult.length ? compressed : originalResult);
        } catch {
          resolve(originalResult);
        }
      };
      img.src = originalResult;
    };
    reader.readAsDataURL(file);
  });
}

// --- FORM PENGAJUAN (index.html) ---
function initFormPengajuan() {
  const form = document.getElementById("formPengajuan");
  const fotoInput = document.getElementById("fotoFasilitas");
  if (!form || !fotoInput) return;

  const nisInput = document.getElementById("nisSiswa");
  if (nisInput) {
    nisInput.addEventListener("input", () => nisInput.setCustomValidity(""));
  }

  fotoInput.addEventListener("change", async () => {
    const file = fotoInput.files?.[0];
    const wrapper = document.getElementById("fotoPreviewWrapper");
    const img = document.getElementById("fotoPreviewImg");

    if (!file) {
      if (wrapper) wrapper.classList.add("d-none");
      return;
    }

    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
      alert("Jenis file tidak didukung. Gunakan JPG, PNG, atau WEBP.");
      fotoInput.value = "";
      if (wrapper) wrapper.classList.add("d-none");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert("Ukuran file melebihi batas maksimal 5 MB.");
      fotoInput.value = "";
      if (wrapper) wrapper.classList.add("d-none");
      return;
    }

    try {
      const previewUrl = await compressImageFile(file);
      if (img) img.src = previewUrl;
      if (wrapper) wrapper.classList.remove("d-none");
    } catch {
      if (wrapper) wrapper.classList.add("d-none");
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmittingForm) return;

    const nisVal = nisInput ? nisInput.value.trim() : "";
    const nisValid = /^[0-9]{4,20}$/.test(nisVal);
    if (nisInput) nisInput.setCustomValidity(nisValid ? "" : "NIS harus angka 4-20 digit");

    form.classList.add("was-validated");
    if (!form.checkValidity()) {
      showPengajuanAlert("danger", "Mohon lengkapi seluruh kolom wajib dengan benar sebelum mengirim.");
      return;
    }

    isSubmittingForm = true;
    const btn = document.getElementById("btnKirimPengajuan");
    const originalBtnHtml = btn ? btn.innerHTML : "";
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Mengirim...';
    }

    try {
      let fotoDataUrl = "";
      const file = fotoInput.files?.[0];
      if (file) {
        fotoDataUrl = await compressImageFile(file);
      }

      const rand = Math.floor(10000 + Math.random() * 90000);
      const kodeUnik = `M2L-${new Date().getFullYear()}-${rand}`;

      const payload = {
        kode: kodeUnik,
        nama: document.getElementById("namaLengkap")?.value.trim() || "",
        kelas: document.getElementById("kelasSiswa")?.value.trim() || "",
        nis: nisVal,
        jenis: document.getElementById("jenisPengajuan")?.value || "Lainnya",
        fasilitas: document.getElementById("namaFasilitas")?.value.trim() || "",
        lokasi: document.getElementById("lokasiFasilitas")?.value.trim() || "",
        deskripsi: document.getElementById("deskripsiMasalah")?.value.trim() || "",
        foto: fotoDataUrl
      };

      const res = await fetch(API_PENGAJUAN, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const json = await parseApiResponse(res);
      if (!res.ok || !json.ok) {
        throw new Error(json.message || "Gagal menyimpan pengajuan.");
      }

      const alertBox = document.getElementById("pengajuanAlertBox");
      if (alertBox) alertBox.innerHTML = "";
      document.getElementById("formPengajuanCard")?.classList.add("d-none");

      const successBox = document.getElementById("pengajuanSuccessBox");
      if (successBox) {
        const safeKode = escapeHTML(json.kode || kodeUnik);
        successBox.classList.remove("d-none");
        successBox.innerHTML = `
          <div class="card card-modern border-top border-success border-5 p-4 p-md-5 text-center">
            <div class="text-success mb-2"><i class="bi bi-check-circle-fill display-4"></i></div>
            <h3 class="fw-bold text-success mb-2">Pengajuan Berhasil Dikirim!</h3>
            <p class="text-muted mb-4">Simpan kode pengajuan unik berikut untuk mengecek status pengajuan Anda.</p>
            <div class="bg-light border border-2 border-success rounded-4 p-4 mx-auto mb-4" style="max-width: 400px;">
              <small class="text-muted fw-bold d-block mb-1">KODE PENGAJUAN</small>
              <h2 class="fw-bold text-dark mb-3">${safeKode}</h2>
              <button type="button" class="btn btn-outline-success btn-sm rounded-pill px-3" onclick="copyKode('${safeKode}')">
                <i class="bi bi-clipboard me-1"></i>Salin Kode
              </button>
            </div>
            <div class="d-flex flex-wrap justify-content-center gap-2">
              <button type="button" class="btn btn-green rounded-pill px-4" onclick="cekKodeLangsung('${safeKode}')">
                <i class="bi bi-search me-1"></i>Cek Status Sekarang
              </button>
              <button type="button" class="btn btn-outline-secondary rounded-pill px-4" onclick="resetFormPengajuan()">
                Ajukan Fasilitas Lain
              </button>
            </div>
          </div>
        `;
      }
    } catch (err) {
      showPengajuanAlert("danger", err.message || "Terjadi kesalahan saat menghubungi server.");
    } finally {
      isSubmittingForm = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalBtnHtml;
      }
    }
  });
}

function showPengajuanAlert(type, message) {
  const box = document.getElementById("pengajuanAlertBox");
  if (box) box.innerHTML = `<div class="alert alert-${type} rounded-3">${escapeHTML(message)}</div>`;
}

function resetFormPengajuan() {
  const form = document.getElementById("formPengajuan");
  if (!form) return;
  form.reset();
  form.classList.remove("was-validated");
  document.getElementById("nisSiswa")?.setCustomValidity("");
  document.getElementById("fotoPreviewWrapper")?.classList.add("d-none");
  document.getElementById("pengajuanSuccessBox")?.classList.add("d-none");
  document.getElementById("formPengajuanCard")?.classList.remove("d-none");
}

function copyKode(kode) {
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(kode)
      .then(() => alert(`Kode ${kode} berhasil disalin.`))
      .catch(() => fallbackCopyText(kode));
  } else {
    fallbackCopyText(kode);
  }
}

function fallbackCopyText(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "absolute";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
    alert(`Kode ${text} berhasil disalin.`);
  } catch {
    alert(`Salin kode secara manual: ${text}`);
  } finally {
    document.body.removeChild(textarea);
  }
}

// --- CEK STATUS (index.html) ---
function initCekStatus() {
  const form = document.getElementById("formCekStatus");
  if (!form) return;

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const kode = (document.getElementById("inputKodeCek")?.value || "").trim().toUpperCase();
    renderHasilCekStatus(kode);
  });
}

function cekKodeLangsung(kode) {
  const cleanKode = String(kode || "").trim().toUpperCase();
  navigateTo("cek-status");
  const input = document.getElementById("inputKodeCek");
  if (input) input.value = cleanKode;
  renderHasilCekStatus(cleanKode);
}

async function renderHasilCekStatus(kode) {
  const container = document.getElementById("hasilCekStatus");
  if (!container) return;

  container.innerHTML = `<div class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm me-2"></span>Mencari data...</div>`;

  try {
    const res = await fetch(`${API_PENGAJUAN}?kode=${encodeURIComponent(kode)}`);
    const json = await parseApiResponse(res);
    if (!res.ok || !json.ok) {
      throw new Error(json.message || "Gagal mengambil data status pengajuan.");
    }
    const item = json.data;

    if (!item) {
      container.innerHTML = `
        <div class="alert alert-warning rounded-4 p-4 text-center">
          <h5 class="fw-bold mb-1">Kode Pengajuan Tidak Ditemukan</h5>
          <p class="mb-0 small text-muted">Kode <strong>${escapeHTML(kode)}</strong> tidak terdaftar di sistem.</p>
        </div>
      `;
      return;
    }

    const alasanBlock = item.status === "Ditolak"
      ? `<div class="alert alert-danger rounded-3 mt-3 mb-0">
           <div class="fw-bold mb-1"><i class="bi bi-x-circle-fill me-1"></i>Alasan Penolakan dari Admin:</div>
           <div>${escapeHTML(item.alasanPenolakan || "Tidak ada alasan penolakan yang dicantumkan.")}</div>
         </div>`
      : "";

    const fotoBlock = item.foto
      ? `<div class="mt-3">
           <small class="text-muted fw-semibold d-block mb-1">Foto Fasilitas:</small>
           <img src="${escapeHTML(item.foto)}" alt="Foto Fasilitas" class="img-thumbnail" style="max-height: 240px;" onerror="this.closest('div').style.display='none';" />
         </div>`
      : "";

    const riwayatHtml = (Array.isArray(item.riwayat) ? item.riwayat : []).slice().reverse().map((r) => `
      <div class="riwayat-item">
        <div class="d-flex justify-content-between small">
          <span class="fw-bold text-success">${escapeHTML(r.status)}</span>
          <span class="text-muted">${formatTanggalID(r.waktu)}</span>
        </div>
        <div class="small text-muted">${escapeHTML(r.catatan)}</div>
      </div>
    `).join("");

    container.innerHTML = `
      <div class="card card-modern p-4 p-md-5">
        <div class="d-flex flex-wrap justify-content-between align-items-center border-bottom pb-3 mb-4 gap-2">
          <div>
            <small class="text-muted d-block">Kode Pengajuan</small>
            <h3 class="fw-bold text-success mb-0">${escapeHTML(item.kode)}</h3>
          </div>
          ${getStatusBadge(item.status)}
        </div>

        <div class="row g-3">
          <div class="col-md-6"><small class="text-muted d-block">Nama Pengaju</small><strong>${escapeHTML(item.nama)}</strong></div>
          <div class="col-md-6"><small class="text-muted d-block">Kelas (NIS)</small><strong>${escapeHTML(item.kelas)} (${escapeHTML(item.nis)})</strong></div>
          <div class="col-md-6"><small class="text-muted d-block">Jenis Pengajuan</small><strong>${escapeHTML(item.jenis)}</strong></div>
          <div class="col-md-6"><small class="text-muted d-block">Tanggal Pengajuan</small><strong>${formatTanggalID(item.tanggal)}</strong></div>
          <div class="col-md-6"><small class="text-muted d-block">Fasilitas yang Diajukan</small><strong>${escapeHTML(item.fasilitas)}</strong></div>
          <div class="col-md-6"><small class="text-muted d-block">Lokasi Fasilitas</small><strong>${escapeHTML(item.lokasi)}</strong></div>
          <div class="col-12">
            <small class="text-muted d-block mb-1">Deskripsi Masalah / Alasan</small>
            <div class="p-3 rounded-3 bg-light">${escapeHTML(item.deskripsi)}</div>
          </div>
          <div class="col-12">
            <small class="text-muted d-block mb-1">Keterangan dari Admin</small>
            <div class="p-3 rounded-3 bg-success-subtle text-dark">${escapeHTML(item.keterangan || "-")}</div>
            ${alasanBlock}
            ${fotoBlock}
          </div>
        </div>

        <hr class="my-4" />
        <h6 class="fw-bold text-success mb-3">Riwayat Status</h6>
        <div class="riwayat-list">${riwayatHtml}</div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="alert alert-danger rounded-4 p-4 text-center">${escapeHTML(err.message || "Gagal menghubungi server. Pastikan Apache/MySQL sudah aktif.")}</div>`;
  }
}

// --- LOGIN ADMIN (login.html) ---
function initLoginAdmin() {
  const form = document.getElementById("formLoginAdmin");
  if (!form) return;

  if (isAdminLoggedIn()) {
    window.location.href = "admin.html";
    return;
  }

  try {
    const pendingMsg = sessionStorage.getItem(LOGIN_MSG_KEY);
    if (pendingMsg) {
      showLoginAlert("warning", pendingMsg);
      sessionStorage.removeItem(LOGIN_MSG_KEY);
    }
  } catch {}

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const username = document.getElementById("loginUsername")?.value.trim() || "";
    const password = document.getElementById("loginPassword")?.value || "";

    try {
      const res = await fetch(API_LOGIN, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password })
      });
      const json = await parseApiResponse(res);
      if (res.ok && json.ok && json.admin) {
        setAdminSession(json.admin);
        window.location.href = "admin.html";
      } else {
        showLoginAlert("danger", json.message || "Username atau password admin tidak sesuai.");
      }
    } catch (err) {
      showLoginAlert("danger", err.message || "Gagal terhubung ke server login.");
    }
  });
}

function showLoginAlert(type, msg) {
  const box = document.getElementById("loginAlertBox");
  if (box) box.innerHTML = `<div class="alert alert-${type} small py-2 rounded-3">${escapeHTML(msg)}</div>`;
}

function logoutAdmin() {
  setAdminSession(null);
  window.location.href = "login.html";
}

// --- DASHBOARD ADMIN (admin.html) ---
function initAdminPage() {
  const statsContainer = document.getElementById("adminStatsCards");
  if (!statsContainer) return;

  const session = getAdminSession();
  if (!session) {
    try {
      sessionStorage.setItem(LOGIN_MSG_KEY, "Silakan login terlebih dahulu untuk mengakses Dashboard Admin.");
    } catch {}
    window.location.href = "login.html";
    return;
  }

  const nameEl = document.getElementById("adminSessionName");
  if (nameEl) nameEl.textContent = session.nama || "Administrator";

  initModalKelola();
  renderAdminDashboard();
}

async function renderAdminDashboard() {
  try {
    const res = await fetch(API_PENGAJUAN);
    const json = await parseApiResponse(res);
    if (!res.ok || !json.ok) {
      throw new Error(json.message || "Gagal memuat data pengajuan.");
    }
    cachedPengajuan = Array.isArray(json.data) ? json.data : [];
  } catch (err) {
    cachedPengajuan = [];
    const tbody = document.getElementById("adminTableBody");
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center text-danger py-4">${escapeHTML(err.message || "Gagal memuat data pengajuan.")}</td></tr>`;
    }
  }

  const list = cachedPengajuan;
  const counts = {
    total: list.length,
    Menunggu: list.filter((x) => x.status === "Menunggu").length,
    Diproses: list.filter((x) => x.status === "Diproses").length,
    Selesai: list.filter((x) => x.status === "Selesai").length,
    Ditolak: list.filter((x) => x.status === "Ditolak").length
  };

  const statsContainer = document.getElementById("adminStatsCards");
  if (statsContainer) {
    statsContainer.innerHTML = `
      <div class="col-6 col-xl"><div class="card card-modern p-3 border-start border-4 border-primary"><small class="text-muted fw-semibold">Total Pengajuan</small><h2 class="fw-bold mb-0 mt-1">${counts.total}</h2></div></div>
      <div class="col-6 col-xl"><div class="card card-modern p-3 border-start border-4 border-warning"><small class="text-muted fw-semibold">Pengajuan Menunggu</small><h2 class="fw-bold text-warning mb-0 mt-1">${counts.Menunggu}</h2></div></div>
      <div class="col-6 col-xl"><div class="card card-modern p-3 border-start border-4 border-info"><small class="text-muted fw-semibold">Pengajuan Diproses</small><h2 class="fw-bold text-info mb-0 mt-1">${counts.Diproses}</h2></div></div>
      <div class="col-6 col-xl"><div class="card card-modern p-3 border-start border-4 border-success"><small class="text-muted fw-semibold">Pengajuan Selesai</small><h2 class="fw-bold text-success mb-0 mt-1">${counts.Selesai}</h2></div></div>
      <div class="col-12 col-xl"><div class="card card-modern p-3 border-start border-4 border-danger"><small class="text-muted fw-semibold">Pengajuan Ditolak</small><h2 class="fw-bold text-danger mb-0 mt-1">${counts.Ditolak}</h2></div></div>
    `;
  }

  populateKelasFilter(list);
  renderAdminCharts(counts, list);
  renderAdminTable();
}

function populateKelasFilter(list) {
  const select = document.getElementById("filterKelas");
  if (!select) return;
  const current = select.value;
  const uniqueKelas = [...new Set(list.map((item) => item.kelas).filter(Boolean))].sort();
  select.innerHTML = '<option value="">Semua Kelas</option>' + uniqueKelas.map((k) => `<option value="${escapeHTML(k)}">${escapeHTML(k)}</option>`).join("");
  select.value = current;
}

function renderAdminCharts(counts, list) {
  const ctxStatus = document.getElementById("chartStatus");
  const ctxJenis = document.getElementById("chartJenis");
  if (!ctxStatus || !ctxJenis || typeof Chart === "undefined") return;

  if (chartStatusInstance) chartStatusInstance.destroy();
  if (chartJenisInstance) chartJenisInstance.destroy();

  chartStatusInstance = new Chart(ctxStatus, {
    type: "bar",
    data: {
      labels: ["Menunggu", "Diproses", "Selesai", "Ditolak"],
      datasets: [{
        label: "Jumlah Pengajuan",
        data: [counts.Menunggu, counts.Diproses, counts.Selesai, counts.Ditolak],
        backgroundColor: ["#facc15", "#38bdf8", "#0b6e3b", "#ef4444"],
        borderRadius: 8
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } }
    }
  });

  const jenisLabels = ["Perbaikan fasilitas", "Pengadaan fasilitas baru", "Penggantian fasilitas", "Lainnya"];
  const jenisCounts = jenisLabels.map((lbl) => list.filter((x) => x.jenis === lbl).length);

  chartJenisInstance = new Chart(ctxJenis, {
    type: "doughnut",
    data: {
      labels: jenisLabels,
      datasets: [{
        data: jenisCounts,
        backgroundColor: ["#0b6e3b", "#facc15", "#0284c7", "#64748b"]
      }]
    },
    options: { responsive: true, maintainAspectRatio: false }
  });
}

function renderAdminTable() {
  const tbody = document.getElementById("adminTableBody");
  if (!tbody) return;

  const cari = (document.getElementById("filterCari")?.value || "").trim().toLowerCase();
  const kelas = document.getElementById("filterKelas")?.value || "";
  const status = document.getElementById("filterStatus")?.value || "";
  const tanggal = document.getElementById("filterTanggal")?.value || "";

  const filtered = cachedPengajuan.filter((item) => {
    const matchCari = !cari ||
      String(item.nama || "").toLowerCase().includes(cari) ||
      String(item.kode || "").toLowerCase().includes(cari);
    const matchKelas = !kelas || item.kelas === kelas;
    const matchStatus = !status || item.status === status;
    const matchTanggal = !tanggal || (item.tanggal && String(item.tanggal).slice(0, 10) === tanggal);
    return matchCari && matchKelas && matchStatus && matchTanggal;
  });

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">Tidak ada data pengajuan yang sesuai filter.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((item) => `
    <tr>
      <td class="fw-bold text-success"><span class="hp-label">Kode</span>${escapeHTML(item.kode)}</td>
      <td>
        <span class="hp-label">Nama &amp; Kelas</span>
        <div class="fw-bold">${escapeHTML(item.nama)}</div>
        <small class="text-muted">${escapeHTML(item.kelas)} • NIS: ${escapeHTML(item.nis)}</small>
      </td>
      <td>
        <span class="hp-label">Jenis &amp; Fasilitas</span>
        <span class="badge bg-light text-dark border mb-1">${escapeHTML(item.jenis)}</span>
        <div class="fw-semibold">${escapeHTML(item.fasilitas)}</div>
        <small class="text-muted">${escapeHTML(item.lokasi)}</small>
      </td>
      <td class="small"><span class="hp-label">Tanggal</span>${formatTanggalID(item.tanggal)}</td>
      <td><span class="hp-label">Status</span>${getStatusBadge(item.status)}</td>
      <td class="text-center">
        <span class="hp-label">Aksi</span>
        <div class="btn-group btn-group-sm">
          <button type="button" class="btn btn-outline-success" title="Detail & Kelola" onclick="openKelolaModal(${item.id})">
            <i class="bi bi-pencil-square"></i> Kelola
          </button>
          <button type="button" class="btn btn-outline-danger" title="Hapus" onclick="hapusPengajuan(${item.id})">
            <i class="bi bi-trash"></i>
          </button>
        </div>
      </td>
    </tr>
  `).join("");
}

function resetAdminFilters() {
  ["filterCari", "filterKelas", "filterStatus", "filterTanggal"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  renderAdminTable();
}

function openKelolaModal(id) {
  const item = cachedPengajuan.find((d) => Number(d.id) === Number(id));
  if (!item) return;

  document.getElementById("modalKelolaTitle").textContent = `Kelola Pengajuan — ${item.kode}`;
  const setVal = (elId, val) => {
    const el = document.getElementById(elId);
    if (el) el.value = val ?? "";
  };

  setVal("editId", item.id);
  setVal("editStatus", item.status);
  setVal("editTanggalDisplay", formatTanggalID(item.tanggal));
  setVal("editKeterangan", item.keterangan || "");
  setVal("editAlasanPenolakan", item.alasanPenolakan || "");
  setVal("editNama", item.nama);
  setVal("editKelas", item.kelas);
  setVal("editNis", item.nis);
  setVal("editJenis", item.jenis);
  setVal("editFasilitas", item.fasilitas);
  setVal("editLokasi", item.lokasi);
  setVal("editDeskripsi", item.deskripsi);

  const fotoBox = document.getElementById("modalFotoBox");
  const fotoImg = document.getElementById("modalFotoImg");
  if (item.foto && fotoBox && fotoImg) {
    fotoImg.onerror = () => fotoBox.classList.add("d-none");
    fotoImg.src = item.foto;
    fotoBox.classList.remove("d-none");
  } else if (fotoBox) {
    fotoBox.classList.add("d-none");
  }

  toggleAlasanPenolakan();
  if (modalKelolaInstance) modalKelolaInstance.show();
}

function toggleAlasanPenolakan() {
  const st = document.getElementById("editStatus")?.value;
  document.getElementById("boxAlasanPenolakan")?.classList.toggle("d-none", st !== "Ditolak");
}

function initModalKelola() {
  const modalEl = document.getElementById("modalKelolaPengajuan");
  if (!modalEl || typeof bootstrap === "undefined") return;

  modalKelolaInstance = new bootstrap.Modal(modalEl);
  const formKelola = document.getElementById("formKelolaAdmin");
  if (!formKelola) return;

  formKelola.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (isSubmittingKelola) return;

    const session = getAdminSession();
    const statusBaru = document.getElementById("editStatus")?.value || "Menunggu";
    const alasanPenolakan = document.getElementById("editAlasanPenolakan")?.value.trim() || "";

    if (statusBaru === "Ditolak" && !alasanPenolakan) {
      alert("Alasan penolakan wajib diisi jika status diubah menjadi Ditolak.");
      return;
    }

    const payload = {
      id: Number(document.getElementById("editId")?.value),
      admin_id: session?.id || null,
      status: statusBaru,
      keterangan: document.getElementById("editKeterangan")?.value.trim() || "",
      alasanPenolakan,
      nama: document.getElementById("editNama")?.value.trim() || "",
      kelas: document.getElementById("editKelas")?.value.trim() || "",
      nis: document.getElementById("editNis")?.value.trim() || "",
      jenis: document.getElementById("editJenis")?.value || "Lainnya",
      fasilitas: document.getElementById("editFasilitas")?.value.trim() || "",
      lokasi: document.getElementById("editLokasi")?.value.trim() || "",
      deskripsi: document.getElementById("editDeskripsi")?.value.trim() || ""
    };

    isSubmittingKelola = true;
    const submitBtn = formKelola.querySelector('button[type="submit"]');
    const originalHtml = submitBtn ? submitBtn.innerHTML : "";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Menyimpan...';
    }

    try {
      const res = await fetch(API_PENGAJUAN, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const json = await parseApiResponse(res);
      if (!res.ok || !json.ok) {
        alert(json.message || "Gagal menyimpan perubahan.");
        return;
      }
      modalKelolaInstance?.hide();
      renderAdminDashboard();
    } catch (err) {
      alert(err.message || "Gagal menghubungi server saat menyimpan perubahan.");
    } finally {
      isSubmittingKelola = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHtml;
      }
    }
  });
}

async function hapusPengajuan(id) {
  if (!confirm("Apakah Anda yakin ingin menghapus data pengajuan ini?")) return;
  try {
    const res = await fetch(`${API_PENGAJUAN}?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    const json = await parseApiResponse(res);
    if (!res.ok || !json.ok) {
      alert(json.message || "Gagal menghapus data pengajuan.");
      return;
    }
    renderAdminDashboard();
  } catch (err) {
    alert(err.message || "Gagal menghubungi server saat menghapus data.");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  initFormPengajuan();
  initCekStatus();
  initLoginAdmin();
  initAdminPage();
});
