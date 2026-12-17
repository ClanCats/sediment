#!/usr/bin/env bash
#
# The PHP handler's tests against Monolog 2 (what PHP 8.1 apps such as PJAS still run), next to
# the Monolog 3 run in scripts/test.sh. Fetches Monolog 2.11.0 once into client/php/.monolog2 and
# runs client/php/tests/run.php with an autoloader for it.
#
#   scripts/monolog2-check.sh

set -euo pipefail
cd "$(dirname "$0")/../client/php"
cache=.monolog2
if [ ! -d "$cache/monolog/src" ]; then
    rm -rf "$cache"
    mkdir -p "$cache"
    git clone -q --depth 1 --branch 2.11.0 https://github.com/Seldaek/monolog "$cache/monolog"
    git clone -q --depth 1 --branch 3.0.2 https://github.com/php-fig/log "$cache/log"
fi
cat >"$cache/autoload.php" <<'PHP'
<?php
// Monolog 2, psr/log and clancats/sediment-monolog, nothing else
spl_autoload_register(function (string $class): void {
    $roots = [
        'Monolog\\' => __DIR__ . '/monolog/src/Monolog/',
        'Psr\\Log\\' => __DIR__ . '/log/src/',
        'Sediment\\Monolog\\' => __DIR__ . '/../src/',
    ];
    foreach ($roots as $prefix => $dir) {
        if (str_starts_with($class, $prefix)) {
            $file = $dir . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
            if (is_file($file)) {
                require $file;
            }
            return;
        }
    }
});
PHP
php -r 'require ".monolog2/autoload.php"; echo "Monolog ", class_exists(Monolog\LogRecord::class) ? "3" : "2", "\n";'
SEDIMENT_AUTOLOAD="$(pwd)/$cache/autoload.php" php tests/run.php
