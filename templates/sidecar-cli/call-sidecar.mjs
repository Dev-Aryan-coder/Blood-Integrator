import { spawn } from 'node:child_process';

/**
 * Safely run a compiled sidecar binary (no shell, explicit timeout, output cap).
 * @param {string} binaryPath Path to the compiled executable.
 * @param {string[]} args Command-line arguments passed verbatim.
 * @param {{ input?: string, timeoutMs?: number, maxBytes?: number }} [options]
 * @returns {Promise<string>} UTF-8 stdout when exit code is 0.
 */
export function runSidecar(binaryPath, args = [], options = {}) {
  if (!binaryPath || typeof binaryPath !== 'string') {
    return Promise.reject(new Error('binaryPath must be a non-empty string.'));
  }
  if (!Array.isArray(args) || args.some((a) => typeof a !== 'string')) {
    return Promise.reject(new Error('args must be an array of strings.'));
  }

  const timeoutMs = options.timeoutMs === undefined ? 5000 : options.timeoutMs;
  const maxBytes = options.maxBytes === undefined ? 1024 * 1024 : options.maxBytes;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return Promise.reject(new Error('timeoutMs must be a positive number.'));
  }
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    return Promise.reject(new Error('maxBytes must be a positive number.'));
  }
  const input = options.input ?? '';

  return new Promise((resolve, reject) => {
    let settled = false;
    let stdoutBytes = 0;
    let stderrBytes = 0;
    const stdoutChunks = [];
    const stderrChunks = [];

    const child = spawn(binaryPath, args, {
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error(`Sidecar timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    const finishErr = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };

    child.on('error', (err) => {
      finishErr(new Error(`Failed to start sidecar "${binaryPath}": ${err.code || err.message}`));
    });

    child.stdout.on('data', (chunk) => {
      stdoutBytes += chunk.length;
      if (stdoutBytes > maxBytes) {
        child.kill('SIGKILL');
        finishErr(new Error(`Sidecar stdout exceeded ${maxBytes} bytes.`));
        return;
      }
      stdoutChunks.push(chunk);
    });

    child.stderr.on('data', (chunk) => {
      stderrBytes += chunk.length;
      if (stderrBytes <= maxBytes) stderrChunks.push(chunk);
    });

    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        const errText = Buffer.concat(stderrChunks).toString('utf8').trim();
        const reason = errText ? `: ${errText}` : '';
        reject(new Error(`Sidecar exited with ${signal ? `signal ${signal}` : `code ${code}`}${reason}`));
        return;
      }
      resolve(Buffer.concat(stdoutChunks).toString('utf8'));
    });

    if (input) {
      child.stdin.on('error', () => {
        // Process may close stdin early; exit code handler reports the real error.
      });
      child.stdin.write(input, 'utf8');
    }
    child.stdin.end();
  });
}
