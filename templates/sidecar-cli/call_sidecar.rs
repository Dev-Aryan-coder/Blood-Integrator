//! Runs a compiled Blood program safely: no shell, a timeout, and an output limit.
//!
//! Status: UNTESTED. Written without a Rust compiler at hand, so try it before you rely on it.
//! Uses only the standard library.

use std::io::{self, Read, Write};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::thread;
use std::time::{Duration, Instant};

const STDERR_LIMIT: u64 = 64 * 1024;

pub struct Options<'a> {
    pub input: &'a str,
    pub timeout: Duration,
    pub max_bytes: usize,
}

impl Default for Options<'_> {
    fn default() -> Self {
        Options {
            input: "",
            timeout: Duration::from_secs(5),
            max_bytes: 1024 * 1024,
        }
    }
}

/// Returns the program's output when it exits with code 0, or a message that says what went wrong.
pub fn run_sidecar(program: &str, args: &[&str], options: Options<'_>) -> Result<String, String> {
    if program.is_empty() {
        return Err("program must not be empty".to_string());
    }
    if options.timeout.is_zero() || options.max_bytes == 0 {
        return Err("timeout and max_bytes must be positive".to_string());
    }

    let started = Instant::now();
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|err| format!("could not start sidecar \"{program}\": {err}"))?;

    // Read and write at the same time, so large input and output cannot block each other.
    let mut stdin = child.stdin.take().expect("stdin is piped");
    let input = options.input.as_bytes().to_vec();
    thread::spawn(move || {
        // The program may stop reading early; its exit code decides if that is a failure.
        let _ = stdin.write_all(&input);
    });

    let stdout = child.stdout.take().expect("stdout is piped");
    let limit = (options.max_bytes as u64).saturating_add(1);
    let (out_tx, out_rx) = mpsc::channel();
    thread::spawn(move || {
        let mut kept = Vec::new();
        let result = stdout.take(limit).read_to_end(&mut kept);
        let _ = out_tx.send(result.map(|_| kept));
    });

    let mut stderr = child.stderr.take().expect("stderr is piped");
    let (err_tx, err_rx) = mpsc::channel();
    thread::spawn(move || {
        let mut kept = Vec::new();
        let _ = stderr.by_ref().take(STDERR_LIMIT).read_to_end(&mut kept);
        // Keep reading without storing, so the program never blocks on a full pipe.
        let _ = io::copy(&mut stderr, &mut io::sink());
        let _ = err_tx.send(kept);
    });

    let timed_out = || format!("sidecar timed out after {} ms", options.timeout.as_millis());
    let output = match out_rx.recv_timeout(options.timeout.saturating_sub(started.elapsed())) {
        Ok(Ok(bytes)) => bytes,
        Ok(Err(err)) => {
            stop(&mut child);
            return Err(format!("could not read sidecar output: {err}"));
        }
        Err(_) => {
            stop(&mut child);
            return Err(timed_out());
        }
    };
    if output.len() > options.max_bytes {
        stop(&mut child);
        return Err(format!("sidecar output exceeded {} bytes", options.max_bytes));
    }

    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if started.elapsed() < options.timeout => thread::sleep(Duration::from_millis(2)),
            Ok(None) => {
                stop(&mut child);
                return Err(timed_out());
            }
            Err(err) => {
                stop(&mut child);
                return Err(format!("could not wait for sidecar: {err}"));
            }
        }
    };
    if !status.success() {
        let detail = err_rx.recv_timeout(Duration::from_secs(1)).unwrap_or_default();
        let detail = String::from_utf8_lossy(&detail).trim().to_string();
        let code = status.code().map_or_else(|| "a signal".to_string(), |code| format!("code {code}"));
        let separator = if detail.is_empty() { "" } else { ": " };
        return Err(format!("sidecar exited with {code}{separator}{detail}"));
    }
    String::from_utf8(output).map_err(|_| "sidecar output is not valid UTF-8".to_string())
}

fn stop(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}
