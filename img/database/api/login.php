<?php
require_once __DIR__ . "/db.php";

$method = $_SERVER["REQUEST_METHOD"] ?? "GET";
if ($method !== "POST") {
    http_response_code(405);
    echo json_encode(["ok" => false, "message" => "Metode HTTP tidak diizinkan"]);
    exit;
}

$input = json_decode(file_get_contents("php://input"), true);
$username = trim($input["username"] ?? "");
$password = (string) ($input["password"] ?? "");

if ($username === "" || $password === "") {
    http_response_code(422);
    echo json_encode(["ok" => false, "message" => "Username dan password wajib diisi."]);
    exit;
}

$stmt = $mysqli->prepare("SELECT id, nama_lengkap, username, password FROM admins WHERE username = ? LIMIT 1");
$stmt->bind_param("s", $username);
$stmt->execute();
$admin = $stmt->get_result()->fetch_assoc();

if (!$admin || !password_verify($password, $admin["password"])) {
    http_response_code(401);
    echo json_encode(["ok" => false, "message" => "Username atau password admin tidak sesuai."]);
    exit;
}

echo json_encode([
    "ok" => true,
    "admin" => [
        "id" => (int) $admin["id"],
        "nama" => $admin["nama_lengkap"],
        "username" => $admin["username"]
    ]
]);