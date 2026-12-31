<?php
require_once __DIR__ . "/db.php";

$method = $_SERVER["REQUEST_METHOD"] ?? "GET";

if ($method === "GET") {
    $kodeFilter = trim($_GET["kode"] ?? "");

    if ($kodeFilter !== "") {
        $stmt = $mysqli->prepare("SELECT * FROM pengajuan WHERE UPPER(kode_pengajuan) = UPPER(?) LIMIT 1");
        $stmt->bind_param("s", $kodeFilter);
        $stmt->execute();
        $row = $stmt->get_result()->fetch_assoc();

        if (!$row) {
            echo json_encode(["ok" => true, "data" => null], JSON_UNESCAPED_UNICODE);
            exit;
        }

        echo json_encode(["ok" => true, "data" => formatRow($mysqli, $row)], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $res = $mysqli->query("SELECT * FROM pengajuan ORDER BY tanggal_pengajuan DESC, id DESC");
    $rows = [];
    while ($r = $res->fetch_assoc()) {
        $rows[] = formatRow($mysqli, $r);
    }

    echo json_encode(["ok" => true, "data" => $rows], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === "POST") {
    $rawBody = file_get_contents("php://input");
    $input = json_decode($rawBody, true);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($input)) {
        http_response_code(400);
        echo json_encode(["ok" => false, "message" => "Format data JSON tidak valid"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $kode = strtoupper(trim($input["kode"] ?? ""));
    $nama = potongString(trim($input["nama"] ?? ""), 100);
    $kelas = potongString(trim($input["kelas"] ?? ""), 30);
    $nis = potongString(trim($input["nis"] ?? ""), 30);
    $jenis = validasiJenis($input["jenis"] ?? "Lainnya");
    $fasilitas = potongString(trim($input["fasilitas"] ?? ""), 150);
    $lokasi = potongString(trim($input["lokasi"] ?? ""), 150);
    $deskripsi = trim($input["deskripsi"] ?? "");
    $foto = trim($input["foto"] ?? "");

    if ($nama === "" || $kelas === "" || $nis === "" || $fasilitas === "" || $lokasi === "" || $deskripsi === "") {
        http_response_code(422);
        echo json_encode(["ok" => false, "message" => "Mohon lengkapi seluruh kolom wajib"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($kode === "" || !preg_match('/^[A-Z0-9\-]{5,25}$/', $kode)) {
        $kode = generateKodeUnik($mysqli);
    } else {
        $kode = generateKodeUnik($mysqli, $kode);
    }

    $fotoPath = null;
    if ($foto !== "" && strpos($foto, "data:image/") === 0) {
        $fotoPath = simpanFotoBase64($foto, $kode);
    } elseif ($foto !== "") {
        $fotoPath = potongString($foto, 255);
    }

    $mysqli->begin_transaction();
    try {
        $keteranganAwal = "Pengajuan telah diterima dan menunggu peninjauan admin sarpras.";
        $stmt = $mysqli->prepare(
            "INSERT INTO pengajuan (
                kode_pengajuan, nama_siswa, kelas, nis, jenis_pengajuan,
                nama_fasilitas, lokasi_fasilitas, deskripsi, foto,
                status, keterangan_admin
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Menunggu', ?)"
        );
        $stmt->bind_param("ssssssssss", $kode, $nama, $kelas, $nis, $jenis, $fasilitas, $lokasi, $deskripsi, $fotoPath, $keteranganAwal);
        $stmt->execute();

        $pengajuanId = (int) $stmt->insert_id;
        $catatan = "Pengajuan dikirim oleh siswa.";
        $logStmt = $mysqli->prepare("INSERT INTO riwayat_status (pengajuan_id, status_baru, catatan) VALUES (?, 'Menunggu', ?)");
        $logStmt->bind_param("is", $pengajuanId, $catatan);
        $logStmt->execute();

        $mysqli->commit();
    } catch (Throwable $e) {
        $mysqli->rollback();
        throw $e;
    }

    echo json_encode([
        "ok" => true,
        "id" => $pengajuanId,
        "kode" => $kode,
        "foto" => $fotoPath ?? ""
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === "PUT") {
    $rawBody = file_get_contents("php://input");
    $input = json_decode($rawBody, true);
    if (json_last_error() !== JSON_ERROR_NONE || !is_array($input)) {
        http_response_code(400);
        echo json_encode(["ok" => false, "message" => "Format data JSON tidak valid"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $id = (int) ($input["id"] ?? 0);
    if ($id <= 0) {
        http_response_code(400);
        echo json_encode(["ok" => false, "message" => "ID pengajuan tidak valid"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $cekStmt = $mysqli->prepare("SELECT id, keterangan_admin FROM pengajuan WHERE id = ? LIMIT 1");
    $cekStmt->bind_param("i", $id);
    $cekStmt->execute();
    $existing = $cekStmt->get_result()->fetch_assoc();
    if (!$existing) {
        http_response_code(404);
        echo json_encode(["ok" => false, "message" => "Data pengajuan tidak ditemukan"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $status = validasiStatus($input["status"] ?? "Menunggu");
    $keterangan = array_key_exists("keterangan", $input)
        ? trim((string) $input["keterangan"])
        : (string) ($existing["keterangan_admin"] ?? "");
    $alasanPenolakan = $status === "Ditolak" ? trim($input["alasanPenolakan"] ?? "") : "";
    $nama = potongString(trim($input["nama"] ?? ""), 100);
    $kelas = potongString(trim($input["kelas"] ?? ""), 30);
    $nis = potongString(trim($input["nis"] ?? ""), 30);
    $jenis = validasiJenis($input["jenis"] ?? "Lainnya");
    $fasilitas = potongString(trim($input["fasilitas"] ?? ""), 150);
    $lokasi = potongString(trim($input["lokasi"] ?? ""), 150);
    $deskripsi = trim($input["deskripsi"] ?? "");
    $adminId = !empty($input["admin_id"]) ? (int) $input["admin_id"] : null;

    if ($nama === "" || $kelas === "" || $nis === "" || $fasilitas === "" || $lokasi === "" || $deskripsi === "") {
        http_response_code(422);
        echo json_encode(["ok" => false, "message" => "Data siswa dan fasilitas wajib diisi."], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($status === "Ditolak" && $alasanPenolakan === "") {
        http_response_code(422);
        echo json_encode(["ok" => false, "message" => "Alasan penolakan wajib diisi jika status Ditolak."], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($adminId !== null) {
        $admStmt = $mysqli->prepare("SELECT id FROM admins WHERE id = ? LIMIT 1");
        $admStmt->bind_param("i", $adminId);
        $admStmt->execute();
        if (!$admStmt->get_result()->fetch_assoc()) {
            $adminId = null;
        }
    }

    $mysqli->begin_transaction();
    try {
        $stmt = $mysqli->prepare(
            "UPDATE pengajuan
             SET status = ?, keterangan_admin = ?, alasan_penolakan = ?,
                 nama_siswa = ?, kelas = ?, nis = ?, jenis_pengajuan = ?,
                 nama_fasilitas = ?, lokasi_fasilitas = ?, deskripsi = ?
             WHERE id = ?"
        );
        $stmt->bind_param("ssssssssssi", $status, $keterangan, $alasanPenolakan, $nama, $kelas, $nis, $jenis, $fasilitas, $lokasi, $deskripsi, $id);
        $stmt->execute();

        $catatan = $status === "Ditolak"
            ? "Ditolak: " . $alasanPenolakan
            : ($keterangan !== "" ? $keterangan : "Status diperbarui menjadi " . $status . ".");

        $logStmt = $mysqli->prepare("INSERT INTO riwayat_status (pengajuan_id, admin_id, status_baru, catatan) VALUES (?, ?, ?, ?)");
        $logStmt->bind_param("iiss", $id, $adminId, $status, $catatan);
        $logStmt->execute();

        $mysqli->commit();
    } catch (Throwable $e) {
        $mysqli->rollback();
        throw $e;
    }

    echo json_encode(["ok" => true, "id" => $id], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === "DELETE") {
    $id = (int) ($_GET["id"] ?? 0);
    if ($id <= 0) {
        http_response_code(400);
        echo json_encode(["ok" => false, "message" => "ID pengajuan tidak valid"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $fotoStmt = $mysqli->prepare("SELECT foto FROM pengajuan WHERE id = ? LIMIT 1");
    $fotoStmt->bind_param("i", $id);
    $fotoStmt->execute();
    $rowFoto = $fotoStmt->get_result()->fetch_assoc();

    $stmt = $mysqli->prepare("DELETE FROM pengajuan WHERE id = ?");
    $stmt->bind_param("i", $id);
    $stmt->execute();

    if ($stmt->affected_rows === 0) {
        http_response_code(404);
        echo json_encode(["ok" => false, "message" => "Data pengajuan tidak ditemukan"], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if (!empty($rowFoto["foto"]) && strpos($rowFoto["foto"], "uploads/") === 0) {
        $fullPath = realpath(__DIR__ . "/../" . $rowFoto["foto"]);
        $uploadRoot = realpath(__DIR__ . "/../uploads");
        if ($fullPath && $uploadRoot && strpos($fullPath, $uploadRoot) === 0 && is_file($fullPath)) {
            @unlink($fullPath);
        }
    }

    echo json_encode(["ok" => true], JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(405);
echo json_encode(["ok" => false, "message" => "Metode HTTP tidak diizinkan"], JSON_UNESCAPED_UNICODE);

function generateKodeUnik(mysqli $mysqli, ?string $preferred = null): string {
    $year = date("Y");
    $stmt = $mysqli->prepare("SELECT id FROM pengajuan WHERE kode_pengajuan = ? LIMIT 1");

    if ($preferred !== null && $preferred !== "") {
        $stmt->bind_param("s", $preferred);
        $stmt->execute();
        if (!$stmt->get_result()->fetch_assoc()) {
            return $preferred;
        }
    }

    for ($i = 0; $i < 20; $i++) {
        $candidate = "M2L-{$year}-" . random_int(10000, 99999);
        $stmt->bind_param("s", $candidate);
        $stmt->execute();
        if (!$stmt->get_result()->fetch_assoc()) {
            return $candidate;
        }
    }

    return "M2L-{$year}-" . substr((string) microtime(true), -5);
}

function potongString(string $str, int $maxLen): string {
    return function_exists("mb_substr") ? mb_substr($str, 0, $maxLen) : substr($str, 0, $maxLen);
}

function validasiJenis(string $jenis): string {
    $allowed = ["Perbaikan fasilitas", "Pengadaan fasilitas baru", "Penggantian fasilitas", "Lainnya"];
    return in_array($jenis, $allowed, true) ? $jenis : "Lainnya";
}

function validasiStatus(string $status): string {
    $allowed = ["Menunggu", "Diproses", "Selesai", "Ditolak"];
    return in_array($status, $allowed, true) ? $status : "Menunggu";
}

function formatRow(mysqli $mysqli, array $row): array {
    return [
        "id" => (int) $row["id"],
        "kode" => $row["kode_pengajuan"],
        "nama" => $row["nama_siswa"],
        "kelas" => $row["kelas"],
        "nis" => $row["nis"],
        "jenis" => $row["jenis_pengajuan"],
        "fasilitas" => $row["nama_fasilitas"],
        "lokasi" => $row["lokasi_fasilitas"],
        "deskripsi" => $row["deskripsi"],
        "foto" => $row["foto"] ?? "",
        "tanggal" => $row["tanggal_pengajuan"],
        "status" => $row["status"],
        "keterangan" => $row["keterangan_admin"] ?? "",
        "alasanPenolakan" => $row["alasan_penolakan"] ?? "",
        "riwayat" => getRiwayatByPengajuanId($mysqli, (int) $row["id"])
    ];
}

function getRiwayatByPengajuanId(mysqli $mysqli, int $pengajuanId): array {
    $stmt = $mysqli->prepare(
        "SELECT waktu_perubahan AS waktu, status_baru AS status, catatan
         FROM riwayat_status
         WHERE pengajuan_id = ?
         ORDER BY waktu_perubahan ASC, id ASC"
    );
    $stmt->bind_param("i", $pengajuanId);
    $stmt->execute();
    $res = $stmt->get_result();

    $list = [];
    while ($r = $res->fetch_assoc()) {
        $list[] = $r;
    }
    return $list;
}

function simpanFotoBase64(string $dataUrl, string $kode): ?string {
    if (!preg_match('/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/is', $dataUrl, $matches)) {
        return null;
    }

    $ext = strtolower($matches[1]);
    if ($ext === "jpeg") $ext = "jpg";

    $base64Clean = preg_replace('/\s+/', '', $matches[2]);
    $binary = base64_decode($base64Clean, true);
    if ($binary === false || strlen($binary) > 5 * 1024 * 1024) {
        return null;
    }

    $uploadDir = __DIR__ . "/../uploads";
    if (!is_dir($uploadDir) && !mkdir($uploadDir, 0775, true)) {
        return null;
    }

    $safeKode = preg_replace('/[^A-Za-z0-9\-_]/', '', $kode);
    $filename = "fasilitas_" . $safeKode . "_" . time() . "_" . random_int(100, 999) . "." . $ext;
    if (file_put_contents($uploadDir . "/" . $filename, $binary) === false) {
        return null;
    }

    return "uploads/" . $filename;
}
