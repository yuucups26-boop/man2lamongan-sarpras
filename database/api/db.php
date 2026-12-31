<?php
header("Content-Type: application/json; charset=utf-8");

ini_set("display_errors", "0");
error_reporting(E_ALL);

set_exception_handler(function (Throwable $e) {
    error_log("[db/exception] " . $e->getMessage() . " in " . $e->getFile() . ":" . $e->getLine());
    if (!headers_sent()) {
        http_response_code(500);
        header("Content-Type: application/json; charset=utf-8");
    }
    echo json_encode([
        "ok" => false,
        "message" => "Kesalahan server: " . $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
    exit;
});

set_error_handler(function ($severity, $message, $file, $line) {
    if (!(error_reporting() & $severity)) {
        return false;
    }
    throw new ErrorException($message, 0, $severity, $file, $line);
});

$host = "localhost";
$db   = "man2lamongan_fasilitas";
$user = "root";
$pass = "";
$port = 3306;

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

try {
    $mysqli = new mysqli($host, $user, $pass, $db, $port);
    $mysqli->set_charset("utf8mb4");
} catch (Throwable $e) {
    error_log("[db/connect] " . $e->getMessage());
    if (!headers_sent()) {
        http_response_code(500);
        header("Content-Type: application/json; charset=utf-8");
    }
    echo json_encode([
        "ok" => false,
        "message" => "Koneksi database gagal: " . $e->getMessage()
    ], JSON_UNESCAPED_UNICODE);
    exit;
}
