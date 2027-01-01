"""Safe Python wrapper for calling a compiled sidecar binary (no shell, timeout, bounded reads)."""

from __future__ import annotations

import math
import subprocess
import threading
from typing import Sequence


def _drain_bounded(
    stream,
    buf: bytearray,
    store_limit: int,
    overflow_event: threading.Event | None = None,
    proc: subprocess.Popen[bytes] | None = None,
) -> None:
    try:
        while True:
            chunk = stream.read(4096)
            if not chunk:
                break
            remaining = store_limit - len(buf)
            if remaining > 0:
                buf.extend(chunk[:remaining])
            if overflow_event is not None and len(buf) >= store_limit:
                overflow_event.set()
                if proc is not None and proc.poll() is None:
                    try:
                        proc.kill()
                    except OSError:
                        pass
                break
    except (OSError, ValueError):
        pass
    finally:
        try:
            stream.close()
        except OSError:
            pass


def _write_stdin(stream, data: bytes) -> None:
    try:
        if data:
            stream.write(data)
            stream.flush()
    except (BrokenPipeError, OSError, ValueError):
        pass
    finally:
        try:
            stream.close()
        except OSError:
            pass


def run_sidecar(
    binary_path: str,
    args: Sequence[str] = (),
    *,
    input_text: str = "",
    timeout_s: float = 5.0,
    max_bytes: int = 1024 * 1024,
) -> str:
    if not binary_path or not isinstance(binary_path, str):
        raise ValueError("binary_path must be a non-empty string.")
    if any(not isinstance(a, str) for a in args):
        raise ValueError("args must contain only strings.")
    if isinstance(timeout_s, bool) or not isinstance(timeout_s, (int, float)) or not math.isfinite(timeout_s) or timeout_s <= 0:
        raise ValueError("timeout_s must be a finite positive number.")
    if isinstance(max_bytes, bool) or not isinstance(max_bytes, (int, float)) or not math.isfinite(max_bytes) or not isinstance(max_bytes, int) or max_bytes <= 0:
        raise ValueError("max_bytes must be a finite positive integer.")

    try:
        proc = subprocess.Popen(
            [binary_path, *args],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            shell=False,
        )
    except FileNotFoundError as exc:
        raise RuntimeError(f'Sidecar binary not found: "{binary_path}"') from exc

    stdout_buf = bytearray()
    stderr_buf = bytearray()
    overflow = threading.Event()

    out_thread = threading.Thread(
        target=_drain_bounded,
        args=(proc.stdout, stdout_buf, max_bytes + 1, overflow, proc),
        daemon=True,
    )
    err_thread = threading.Thread(
        target=_drain_bounded,
        args=(proc.stderr, stderr_buf, max_bytes, None, None),
        daemon=True,
    )
    in_thread = threading.Thread(
        target=_write_stdin,
        args=(proc.stdin, input_text.encode("utf-8")),
        daemon=True,
    )

    out_thread.start()
    err_thread.start()
    in_thread.start()

    try:
        returncode = proc.wait(timeout=timeout_s)
    except subprocess.TimeoutExpired as exc:
        proc.kill()
        proc.wait(timeout=5)
        out_thread.join(timeout=1)
        err_thread.join(timeout=1)
        in_thread.join(timeout=1)
        raise RuntimeError(f"Sidecar timed out after {timeout_s}s.") from exc

    out_thread.join(timeout=1)
    err_thread.join(timeout=1)
    in_thread.join(timeout=1)

    if overflow.is_set() or len(stdout_buf) > max_bytes:
        raise RuntimeError(f"Sidecar stdout exceeded {max_bytes} bytes.")

    if returncode != 0:
        err_text = bytes(stderr_buf).decode("utf-8", errors="replace").strip()
        suffix = f": {err_text}" if err_text else ""
        raise RuntimeError(f"Sidecar exited with code {returncode}{suffix}")

    return bytes(stdout_buf).decode("utf-8", errors="replace")
