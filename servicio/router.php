<?php
// Sirve la página sin caché para que los cambios se vean al recargar
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';
if ($path === '/') $path = '/index.html';   // la dirección principal también va sin caché

$file  = realpath(__DIR__ . $path);
$ext   = $file ? strtolower(pathinfo($file, PATHINFO_EXTENSION)) : '';
$types = [
  'html' => 'text/html; charset=utf-8',
  'css'  => 'text/css; charset=utf-8',
  'js'   => 'application/javascript; charset=utf-8',
  'png'  => 'image/png',
  'jpg'  => 'image/jpeg',
  'svg'  => 'image/svg+xml',
  'ico'  => 'image/x-icon',
];

if ($file && strpos($file, __DIR__ . DIRECTORY_SEPARATOR) === 0 && isset($types[$ext])) {
  header('Content-Type: ' . $types[$ext]);
  header('Cache-Control: no-store');
  readfile($file);
  return true;
}
return false; // api.php y lo demás los atiende PHP normalmente