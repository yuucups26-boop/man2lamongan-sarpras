<?php
header("Content-Type: text/plain; charset=utf-8");

$host = "localhost";
$user = "root";
$pass = "";

$mysqli = new mysqli($host, $user, $pass);
if ($mysqli->connect_errno) {
    http_response_code(500);
    die("Koneksi MySQL gagal: " . $mysqli->connect_error);
}
$mysqli->set_charset("utf8mb4");

$candidates = [
    __DIR__ . "/../database/man2lamongan_fasilitas.sql",
    __DIR__ . "/man2lamongan_fasilitas.sql",
];

$sqlPath = null;
foreach ($candidates as $path) {
    if (is_file($path)) {
        $sqlPath = $path;
        break;
    }
}

if ($sqlPath === null) {
    http_response_code(404);
    die("File man2lamongan_fasilitas.sql tidak ditemukan.");
}

$sql = file_get_contents($sqlPath);
if ($sql === false) {
    http_response_code(500);
    die("Gagal membaca file SQL: " . $sqlPath);
}

if ($mysqli->multi_query($sql)) {
    do {
        if ($res = $mysqli->store_result()) {
            $res->free();
        }
    } while ($mysqli->more_results() && $mysqli->next_result());

    if ($mysqli->errno) {
        http_response_code(500);
        die("Gagal menjalankan SQL: " . $mysqli->error);
    }

    echo "Berhasil membuat database man2lamongan_fasilitas beserta tabelnya!";
} else {
    http_response_code(500);
    die("Gagal menjalankan SQL: " . $mysqli->error);
}
