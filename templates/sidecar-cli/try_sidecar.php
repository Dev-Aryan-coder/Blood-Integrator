<?php
// Runs the Blood program on a small sample: php try_sidecar.php [program] [args...]
// Status: UNTESTED.

declare(strict_types=1);

require_once __DIR__ . '/call_sidecar.php';

$program = $argv[1] ?? __DIR__ . '/bin/blood-wordcount';
echo trim(run_sidecar($program, array_slice($argv, 2), "hello world\nsecond line\n")), PHP_EOL;
