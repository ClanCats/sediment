<?php

declare(strict_types=1);

// Logs from PHP the way an app would, for scripts/monolog-check.sh:
//   php monolog-check.php tcp  <intake host:port> <token> <run> <count> [pause-file go-file]
//   php monolog-check.php http <url> <token> <run> <count> [spool]
// tcp: Monolog's stock LogEntriesHandler (persistent socket) with sediment's SedimentFormatter. It only ever
// connects to port 80 or 443, so the test points its connection string at the intake's port;
// nothing else of it is changed. With a pause file it writes half, says so, waits for the go
// file (the server restarts meanwhile), then writes the rest on the same handler.
// http: clancats/sediment-monolog's SedimentHandler.

require __DIR__ . '/../client/php/vendor/autoload.php';

use Monolog\Handler\LogEntriesHandler;
use Monolog\Handler\SocketHandler;
use Monolog\Logger;
use Sediment\Monolog\SedimentFormatter;
use Sediment\Monolog\SedimentHandler;

[, $mode, $target, $token, $run, $count] = $argv;
$count = (int) $count;

if ($mode === 'tcp') {
    $h = new LogEntriesHandler($token, useSSL: false, host: '127.0.0.1', persistent: true, connectionTimeout: 1.0, writingTimeout: 2.0);
    (new ReflectionProperty(SocketHandler::class, 'connectionString'))->setValue($h, $target);
    $h->setFormatter(new SedimentFormatter('quick', ['instance' => 'check-host']));
} else {
    $h = new SedimentHandler($target, $token, producer: "check-{$run}", spool: $argv[6] ?? null, downSeconds: 0.5);
}
$log = new Logger('check', [$h]);

$pause = $argv[6] ?? null;
for ($i = 0; $i < $count; $i++) {
    if ($mode === 'tcp' && $pause !== null && $i === intdiv($count, 2)) {
        touch($pause);
        while (!file_exists($argv[7])) {
            usleep(50000);
        }
    }
    $level = ['debug', 'info', 'warning', 'error'][$i % 4];
    $log->$level("event {$i}", ['trace' => $run, 'i' => $i, 'password' => 'hunter2']);
}
$h->close();
if ($h instanceof SedimentHandler) {
    echo json_encode($h->stats()), "\n";
}
