<?php
// Runs a compiled Blood program safely: no shell, a timeout, and an output limit.
// Status: UNTESTED. Written without PHP at hand, so try it before you rely on it.
// Needs PHP 7.4 or newer, with proc_open allowed (some shared hosts turn it off).

declare(strict_types=1);

/**
 * Returns the program's output when it exits with code 0.
 *
 * @param string[] $args
 * @throws InvalidArgumentException when a setting is not usable
 * @throws RuntimeException when the program cannot start, fails, times out, or prints too much
 */
function run_sidecar(string $program, array $args = [], string $input = '', float $timeoutSeconds = 5.0, int $maxBytes = 1048576): string
{
    if ($program === '') {
        throw new InvalidArgumentException('program must be a non-empty string.');
    }
    if (!is_finite($timeoutSeconds) || $timeoutSeconds <= 0 || $maxBytes <= 0) {
        throw new InvalidArgumentException('timeoutSeconds and maxBytes must be positive.');
    }

    // Temporary files instead of pipes: PHP cannot wait on pipes with a timeout on Windows,
    // and files cannot fill up and block the way pipes do. PHP deletes them when they are closed.
    $stdin = tmpfile();
    $stdout = tmpfile();
    $stderr = tmpfile();
    if ($stdin === false || $stdout === false || $stderr === false) {
        throw new RuntimeException('Could not create temporary files for the sidecar.');
    }
    if (fwrite($stdin, $input) !== strlen($input) || !fflush($stdin)) {
        throw new RuntimeException('Could not write the sidecar input.');
    }

    // The program opens the files by name. Passing the open files would share one read/write position with it,
    // and this code would then look for the output after the end of the file.
    $nameOf = static fn ($file): string => stream_get_meta_data($file)['uri'];
    $files = [
        0 => ['file', $nameOf($stdin), 'r'],
        1 => ['file', $nameOf($stdout), 'w'],
        2 => ['file', $nameOf($stderr), 'w'],
    ];

    // A list (not a string) starts the program directly, so no shell ever sees the arguments.
    $command = array_merge([$program], array_map('strval', array_values($args)));
    $process = @proc_open($command, $files, $pipes);
    if (!is_resource($process)) {
        throw new RuntimeException("Could not start sidecar \"$program\".");
    }

    $deadline = hrtime(true) + (int) ($timeoutSeconds * 1e9);
    $problem = null;
    while (true) {
        // Read the status first, so output written just before the end is still counted below.
        $status = proc_get_status($process);
        if (fstat($stdout)['size'] > $maxBytes) {
            $problem = "Sidecar output exceeded $maxBytes bytes.";
        } elseif (fstat($stderr)['size'] > max($maxBytes, 1048576)) {
            $problem = 'Sidecar printed too much error output.';
        } elseif ($status['running'] && hrtime(true) >= $deadline) {
            $problem = "Sidecar timed out after $timeoutSeconds seconds.";
        }
        if ($problem !== null || !$status['running']) {
            break;
        }
        usleep(2000);
    }
    if ($status['running']) {
        proc_terminate($process, 9);
    }
    proc_close($process);
    if ($problem !== null) {
        throw new RuntimeException($problem);
    }

    if ($status['signaled'] || $status['exitcode'] !== 0) {
        $reason = $status['signaled'] ? "signal {$status['termsig']}" : "code {$status['exitcode']}";
        $detail = trim((string) file_get_contents($nameOf($stderr), false, null, 0, 65536));
        throw new RuntimeException("Sidecar exited with $reason" . ($detail === '' ? '.' : ": $detail"));
    }
    $output = file_get_contents($nameOf($stdout));
    if ($output === false) {
        throw new RuntimeException('Could not read the sidecar output.');
    }
    return $output;
}
