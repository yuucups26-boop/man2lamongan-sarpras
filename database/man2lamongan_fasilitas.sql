CREATE DATABASE IF NOT EXISTS `man2lamongan_fasilitas`
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE `man2lamongan_fasilitas`;

CREATE TABLE IF NOT EXISTS `admins` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nama_lengkap` VARCHAR(100) NOT NULL,
  `username` VARCHAR(50) NOT NULL UNIQUE,
  `password` VARCHAR(255) NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `admins` (`nama_lengkap`, `username`, `password`) VALUES
('Administrator Sarpras MAN 2 Lamongan', 'admin', '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi');

CREATE TABLE IF NOT EXISTS `pengajuan` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `kode_pengajuan` VARCHAR(25) NOT NULL UNIQUE,
  `nama_siswa` VARCHAR(100) NOT NULL,
  `kelas` VARCHAR(30) NOT NULL,
  `nis` VARCHAR(30) NOT NULL,
  `jenis_pengajuan` ENUM('Perbaikan fasilitas','Pengadaan fasilitas baru','Penggantian fasilitas','Lainnya') NOT NULL,
  `nama_fasilitas` VARCHAR(150) NOT NULL,
  `lokasi_fasilitas` VARCHAR(150) NOT NULL,
  `deskripsi` TEXT NOT NULL,
  `foto` VARCHAR(255) DEFAULT NULL,
  `status` ENUM('Menunggu','Diproses','Selesai','Ditolak') NOT NULL DEFAULT 'Menunggu',
  `keterangan_admin` TEXT DEFAULT NULL,
  `alasan_penolakan` TEXT DEFAULT NULL,
  `tanggal_pengajuan` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `riwayat_status` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `pengajuan_id` INT NOT NULL,
  `admin_id` INT DEFAULT NULL,
  `status_baru` ENUM('Menunggu','Diproses','Selesai','Ditolak') NOT NULL,
  `catatan` TEXT DEFAULT NULL,
  `waktu_perubahan` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_riwayat_pengajuan`
    FOREIGN KEY (`pengajuan_id`) REFERENCES `pengajuan` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_riwayat_admin`
    FOREIGN KEY (`admin_id`) REFERENCES `admins` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
