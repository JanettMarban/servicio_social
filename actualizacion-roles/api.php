<?php
require __DIR__ . '/config.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function out($d, $c = 200) { http_response_code($c); echo json_encode($d, JSON_UNESCAPED_UNICODE); exit; }
function bad($m, $c = 400) { out(['error' => $m], $c); }
function clean($v, $max) { return mb_substr(trim((string)$v), 0, $max); }
function q($sql, $p = []) { global $pdo; $s = $pdo->prepare($sql); $s->execute($p); return $s; }
function me() {
  if (empty($_SESSION['uid'])) return null;
  $u = q('SELECT id, usuario, nombre, rol FROM ss_usuarios WHERE id = ?', [$_SESSION['uid']])->fetch();
  return $u ?: null;
}
function need(...$roles) {
  $u = me();
  if (!$u) bad('Inicia sesión', 401);
  if ($roles && !in_array($u['rol'], $roles, true)) bad('No tienes permiso para esto', 403);
  return $u;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') bad('Método no permitido', 405);
if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'fetch') bad('Petición no válida', 403);

$a = $_GET['action'] ?? '';

// Sesión: dura mientras el navegador esté abierto y se cierra tras 30 min sin actividad
ini_set('session.use_strict_mode', '1');
session_name('ss_sesion');
session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
session_start();
if (isset($_SESSION['t']) && time() - $_SESSION['t'] > 1800) { $_SESSION = []; }
if ($a !== 'data') $_SESSION['t'] = time(); // la actualización automática no cuenta como actividad

try {
  $pdo = new PDO('mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4', DB_USER, DB_PASS,
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]);
} catch (Exception $e) { bad('No se pudo conectar a MySQL', 500); }

$okT = fn($t) => is_string($t) && preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $t);
$okD = fn($d) => is_string($d) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $d) && checkdate((int)substr($d, 5, 2), (int)substr($d, 8, 2), (int)substr($d, 0, 4));

try {
  // Tablas (se crean solas la primera vez)
  $pdo->exec("CREATE TABLE IF NOT EXISTS ss_usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY, usuario VARCHAR(80) NOT NULL UNIQUE, nombre VARCHAR(150) NOT NULL,
    pass_hash VARCHAR(255) NOT NULL, rol ENUM('alumno','jefe','admin') NOT NULL, activo TINYINT NOT NULL DEFAULT 1, creado TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS ss_alumnos (
    usuario_id INT PRIMARY KEY, nombre VARCHAR(150) NOT NULL, matricula VARCHAR(30) NOT NULL, carrera VARCHAR(120) NOT NULL,
    periodo_inicio DATE NOT NULL, periodo_fin DATE NOT NULL, jefe_id INT NULL, meta INT NOT NULL DEFAULT 480
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS ss_registros (
    id INT AUTO_INCREMENT PRIMARY KEY, alumno_id INT NOT NULL, fecha DATE NOT NULL, entrada TIME NOT NULL, salida TIME NULL,
    estado ENUM('pendiente','aprobado','rechazado') NOT NULL DEFAULT 'pendiente',
    revisado_por INT NULL, revisado_en DATETIME NULL, comentario VARCHAR(255) NULL,
    INDEX idx_alumno (alumno_id), INDEX idx_estado (estado)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

  // Actualiza la tabla de usuarios si venía de la versión anterior
  if (!$pdo->query("SHOW COLUMNS FROM ss_usuarios LIKE 'activo'")->fetch())
    $pdo->exec("ALTER TABLE ss_usuarios ADD COLUMN activo TINYINT NOT NULL DEFAULT 1");

  // Primer administrador (solo si aún no hay usuarios)
  if (!(int)$pdo->query('SELECT COUNT(*) FROM ss_usuarios')->fetchColumn()) {
    if (!defined('ADMIN_PASSWORD')) bad('Falta ADMIN_PASSWORD en config.php', 500);
    $au = defined('ADMIN_USUARIO') ? ADMIN_USUARIO : 'admin';
    q("INSERT INTO ss_usuarios (usuario, nombre, pass_hash, rol) VALUES (?, 'Administrador', ?, 'admin')",
      [$au, password_hash(ADMIN_PASSWORD, PASSWORD_DEFAULT)]);
  }

  $in = json_decode(file_get_contents('php://input'), true) ?: [];

  switch ($a) {

    case 'login':
      $u = q('SELECT * FROM ss_usuarios WHERE usuario = ?', [trim($in['usuario'] ?? '')])->fetch();
      if (!$u || !password_verify((string)($in['password'] ?? ''), $u['pass_hash'])) { usleep(700000); bad('Usuario o contraseña incorrectos', 401); }
      if ($u['rol'] === 'jefe' && !(int)$u['activo']) bad('Tu cuenta de jefe aún no ha sido autorizada por el administrador.', 403);
      session_regenerate_id(true);
      $_SESSION['uid'] = (int)$u['id'];
      out(['ok' => 1]);

    case 'register':
      $us = clean($in['usuario'] ?? '', 80); $pw = (string)($in['password'] ?? '');
      $ro = ($in['rol'] ?? 'alumno') === 'jefe' ? 'jefe' : 'alumno';
      $no = $ro === 'jefe' ? clean($in['nombre'] ?? '', 150) : $us;
      if (mb_strlen($us) < 3) bad('El usuario debe tener al menos 3 caracteres');
      if ($ro === 'jefe' && mb_strlen($no) < 5) bad('Escribe tu nombre completo');
      if (strlen($pw) < 8) bad('La contraseña debe tener al menos 8 caracteres');
      if (q('SELECT 1 FROM ss_usuarios WHERE usuario = ?', [$us])->fetch()) bad('Ese usuario ya existe');
      q('INSERT INTO ss_usuarios (usuario, nombre, pass_hash, rol, activo) VALUES (?, ?, ?, ?, ?)',
        [$us, $no, password_hash($pw, PASSWORD_DEFAULT), $ro, $ro === 'jefe' ? 0 : 1]);
      if ($ro === 'jefe') out(['ok' => 1, 'pendiente' => 1]); // el administrador debe autorizar a los jefes
      session_regenerate_id(true);
      $_SESSION['uid'] = (int)$pdo->lastInsertId();
      out(['ok' => 1]);

    case 'logout':
      $_SESSION = [];
      out(['ok' => 1]);

    case 'me':
      $u = me();
      if (!$u) out(['user' => null]);
      $p = null;
      if ($u['rol'] === 'alumno') {
        $p = q("SELECT nombre, matricula, carrera, DATE_FORMAT(periodo_inicio,'%Y-%m-%d') AS inicio, DATE_FORMAT(periodo_fin,'%Y-%m-%d') AS fin, jefe_id, meta FROM ss_alumnos WHERE usuario_id = ?", [$u['id']])->fetch() ?: null;
      }
      out(['user' => $u, 'perfil' => $p]);

    case 'jefes':
      need('alumno', 'admin');
      out(['jefes' => q("SELECT id, nombre FROM ss_usuarios WHERE rol = 'jefe' AND activo = 1 ORDER BY nombre")->fetchAll()]);

    case 'perfil_save':
      $u = need('alumno');
      $no = clean($in['nombre'] ?? '', 150); $ma = clean($in['matricula'] ?? '', 30); $ca = clean($in['carrera'] ?? '', 120);
      $pi = $in['inicio'] ?? ''; $pf = $in['fin'] ?? ''; $jf = (int)($in['jefe_id'] ?? 0); $me = (int)($in['meta'] ?? 480);
      if ($no === '' || $ma === '' || $ca === '') bad('Completa nombre, matrícula y carrera');
      if (!$okD($pi) || !$okD($pf) || $pf < $pi) bad('Revisa las fechas del periodo');
      if (!q("SELECT 1 FROM ss_usuarios WHERE id = ? AND rol = 'jefe' AND activo = 1", [$jf])->fetch()) bad('Elige a tu jefe inmediato');
      if ($me < 1 || $me > 5000) bad('Las horas requeridas no son válidas');
      q("INSERT INTO ss_alumnos (usuario_id, nombre, matricula, carrera, periodo_inicio, periodo_fin, jefe_id, meta) VALUES (?,?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE nombre=VALUES(nombre), matricula=VALUES(matricula), carrera=VALUES(carrera),
         periodo_inicio=VALUES(periodo_inicio), periodo_fin=VALUES(periodo_fin), jefe_id=VALUES(jefe_id), meta=VALUES(meta)",
        [$u['id'], $no, $ma, $ca, $pi, $pf, $jf, $me]);
      q('UPDATE ss_usuarios SET nombre = ? WHERE id = ?', [$no, $u['id']]);
      out(['ok' => 1]);

    case 'data':
      $u = need();
      $SUM = "SELECT a.usuario_id AS id, a.nombre, a.matricula, a.carrera,
        DATE_FORMAT(a.periodo_inicio,'%Y-%m-%d') AS inicio, DATE_FORMAT(a.periodo_fin,'%Y-%m-%d') AS fin, a.meta, a.jefe_id, j.nombre AS jefe,
        IFNULL(SUM(CASE WHEN r.estado = 'aprobado' AND r.salida IS NOT NULL THEN TIME_TO_SEC(TIMEDIFF(r.salida, r.entrada)) END), 0) DIV 60 AS aprobados,
        IFNULL(SUM(CASE WHEN r.estado = 'pendiente' AND r.salida IS NOT NULL THEN TIME_TO_SEC(TIMEDIFF(r.salida, r.entrada)) END), 0) DIV 60 AS pendientes
        FROM ss_alumnos a LEFT JOIN ss_usuarios j ON j.id = a.jefe_id LEFT JOIN ss_registros r ON r.alumno_id = a.usuario_id";
      $GRP = " GROUP BY a.usuario_id, j.nombre ORDER BY a.nombre";
      $REG = "SELECT r.id, r.alumno_id, a.nombre AS alumno, DATE_FORMAT(r.fecha,'%Y-%m-%d') AS fecha,
        TIME_FORMAT(r.entrada,'%H:%i') AS entrada, TIME_FORMAT(r.salida,'%H:%i') AS salida, r.estado, r.comentario
        FROM ss_registros r JOIN ss_alumnos a ON a.usuario_id = r.alumno_id";
      $ORD = " ORDER BY r.fecha DESC, r.entrada DESC";
      if ($u['rol'] === 'alumno') {
        out(['alumnos' => q($SUM . " WHERE a.usuario_id = ?" . $GRP, [$u['id']])->fetchAll(),
             'registros' => q($REG . " WHERE r.alumno_id = ?" . $ORD, [$u['id']])->fetchAll()]);
      }
      if ($u['rol'] === 'jefe') {
        out(['alumnos' => q($SUM . " WHERE a.jefe_id = ?" . $GRP, [$u['id']])->fetchAll(),
             'registros' => q($REG . " WHERE a.jefe_id = ?" . $ORD, [$u['id']])->fetchAll()]);
      }
      out(['alumnos' => q($SUM . $GRP)->fetchAll(),
           'registros' => q($REG . $ORD)->fetchAll(),
           'usuarios' => q("SELECT id, usuario, nombre, rol, activo FROM ss_usuarios ORDER BY FIELD(rol,'admin','jefe','alumno'), nombre")->fetchAll(),
           'jefes' => q("SELECT id, nombre FROM ss_usuarios WHERE rol = 'jefe' AND activo = 1 ORDER BY nombre")->fetchAll()]);

    case 'reg_save':
      $u = need('alumno');
      if (!q('SELECT 1 FROM ss_alumnos WHERE usuario_id = ?', [$u['id']])->fetch()) bad('Completa tus datos primero');
      $f = $in['fecha'] ?? ''; $e = $in['entrada'] ?? ''; $s = ($in['salida'] ?? '') ?: null;
      if (!$okD($f)) bad('Fecha no válida');
      if (!$okT($e)) bad('Hora de entrada no válida');
      if ($s !== null && !$okT($s)) bad('Hora de salida no válida');
      if ($s !== null && $s <= $e) bad('La salida debe ser después de la entrada');
      $id = (int)($in['id'] ?? 0);
      if ($id) {
        $r = q('SELECT estado FROM ss_registros WHERE id = ? AND alumno_id = ?', [$id, $u['id']])->fetch();
        if (!$r) bad('Registro no encontrado', 404);
        if ($r['estado'] === 'aprobado') bad('Un registro aprobado ya no se puede cambiar');
        q("UPDATE ss_registros SET fecha=?, entrada=?, salida=?, estado='pendiente', revisado_por=NULL, revisado_en=NULL, comentario=NULL WHERE id=?", [$f, $e, $s, $id]);
      } else {
        if ($s === null && q('SELECT 1 FROM ss_registros WHERE alumno_id = ? AND salida IS NULL', [$u['id']])->fetch())
          bad('Ya tienes una entrada abierta. Marca su salida primero.');
        q('INSERT INTO ss_registros (alumno_id, fecha, entrada, salida) VALUES (?,?,?,?)', [$u['id'], $f, $e, $s]);
      }
      out(['ok' => 1]);

    case 'reg_delete':
      $u = need('alumno', 'admin');
      $id = (int)($in['id'] ?? 0);
      if ($u['rol'] === 'admin') {
        q('DELETE FROM ss_registros WHERE id = ?', [$id]);
      } else {
        $d = q("DELETE FROM ss_registros WHERE id = ? AND alumno_id = ? AND estado <> 'aprobado'", [$id, $u['id']]);
        if (!$d->rowCount()) bad('No se puede eliminar un registro aprobado');
      }
      out(['ok' => 1]);

    case 'reg_review':
      $u = need('jefe', 'admin');
      $id = (int)($in['id'] ?? 0); $dec = $in['decision'] ?? ''; $com = clean($in['comentario'] ?? '', 255);
      if (!in_array($dec, ['aprobado', 'rechazado'], true)) bad('Decisión no válida');
      if ($dec === 'rechazado' && $com === '') bad('Escribe el motivo del rechazo');
      $r = q('SELECT r.id, r.salida, a.jefe_id FROM ss_registros r JOIN ss_alumnos a ON a.usuario_id = r.alumno_id WHERE r.id = ?', [$id])->fetch();
      if (!$r) bad('Registro no encontrado', 404);
      if ($u['rol'] === 'jefe' && (int)$r['jefe_id'] !== (int)$u['id']) bad('Ese alumno no es tuyo', 403);
      if ($r['salida'] === null) bad('El registro aún no tiene hora de salida');
      q('UPDATE ss_registros SET estado = ?, revisado_por = ?, revisado_en = NOW(), comentario = ? WHERE id = ?', [$dec, $u['id'], $com ?: null, $id]);
      out(['ok' => 1]);

    case 'user_create':
      need('admin');
      $us = clean($in['usuario'] ?? '', 80); $no = clean($in['nombre'] ?? '', 150); $pw = (string)($in['password'] ?? ''); $ro = $in['rol'] ?? '';
      if (!in_array($ro, ['jefe', 'admin'], true)) bad('Rol no válido');
      if (mb_strlen($us) < 3 || $no === '') bad('Escribe un usuario (mínimo 3 caracteres) y el nombre');
      if (strlen($pw) < 8) bad('La contraseña debe tener al menos 8 caracteres');
      if (q('SELECT 1 FROM ss_usuarios WHERE usuario = ?', [$us])->fetch()) bad('Ese usuario ya existe');
      q('INSERT INTO ss_usuarios (usuario, nombre, pass_hash, rol) VALUES (?,?,?,?)', [$us, $no, password_hash($pw, PASSWORD_DEFAULT), $ro]);
      out(['ok' => 1]);

    case 'user_reset':
      need('admin');
      $pw = (string)($in['password'] ?? '');
      if (strlen($pw) < 8) bad('La contraseña debe tener al menos 8 caracteres');
      q('UPDATE ss_usuarios SET pass_hash = ? WHERE id = ?', [password_hash($pw, PASSWORD_DEFAULT), (int)($in['id'] ?? 0)]);
      out(['ok' => 1]);

    case 'user_activar':
      need('admin');
      q("UPDATE ss_usuarios SET activo = 1 WHERE id = ? AND rol = 'jefe'", [(int)($in['id'] ?? 0)]);
      out(['ok' => 1]);

    case 'alumno_jefe':
      need('admin');
      $jf = (int)($in['jefe_id'] ?? 0);
      if (!q("SELECT 1 FROM ss_usuarios WHERE id = ? AND rol = 'jefe' AND activo = 1", [$jf])->fetch()) bad('Jefe no válido');
      q('UPDATE ss_alumnos SET jefe_id = ? WHERE usuario_id = ?', [$jf, (int)($in['alumno_id'] ?? 0)]);
      out(['ok' => 1]);

    default:
      bad('Acción desconocida');
  }
} catch (PDOException $e) {
  error_log('servicio-social: ' . $e->getMessage());
  bad('Error en la base de datos', 500);
}