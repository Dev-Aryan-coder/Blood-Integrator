'use strict';

// Every language's calling code must pass the same checks. A language whose tools are missing is skipped, not passed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const { addStarter } = require('../lib/add.cjs');
const { CONNECT_TEMPLATES, UNTESTED_CALLERS } = require('../lib/stacks.cjs');

const ROOT = path.resolve(__dirname, '..');
const ENV = { ...process.env, PYTHONDONTWRITEBYTECODE: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' };
const TEXT = 'héllo नमस्ते\n';
const BIG = 2000000;

// Stands in for the Blood program, so these checks need no Blood installation.
const CHILD = `
const mode = process.argv[2];
if (mode === 'echo') process.stdin.pipe(process.stdout);
else if (mode === 'ignore') { process.stdout.write('done', () => process.exit(0)); }
else if (mode === 'fail') { process.stderr.write('bad input'); process.exitCode = 3; }
else if (mode === 'hang') setTimeout(() => {}, 60000);
else if (mode === 'runaway') { const go = () => { while (process.stdout.write('x'.repeat(65536))); process.stdout.once('drain', go); }; go(); }
else if (mode === 'exact') process.stdout.write('x'.repeat(50));
else if (mode === 'noisy') process.stderr.write('e'.repeat(500000), () => process.stdout.write('ok'));
else if (mode === 'args') process.stdout.write(JSON.stringify(process.argv.slice(3)));
`;

const run = (cmd, args, cwd) => spawnSync(cmd, args, { encoding: 'utf8', cwd, env: ENV, timeout: 90000 });
const mustRun = (cmd, args, cwd) => {
  const res = run(cmd, args, cwd);
  assert.equal(res.status, 0, `${cmd} ${args.join(' ')}\n${res.error || ''}\n${res.stdout}\n${res.stderr}`);
};
const has = (cmd, ...args) => run(cmd, args).status === 0;

// Each driver is a tiny program: driver <timeoutMs> <maxBytes> <none|text|big> <program> [args...]
// It prints "OK:<output>" (or "OK:#<length>" when long) or "ERR:<message>".
const LANGUAGES = {
  JavaScript: {
    file: 'a.js',
    available: () => true,
    prepare: (dir, starter) => {
      fs.writeFileSync(path.join(dir, 'driver.mjs'), `
import { runSidecar } from ${JSON.stringify(pathToFileURL(path.join(starter, 'call-sidecar.mjs')).href)};
const [timeoutMs, maxBytes, kind, program, ...args] = process.argv.slice(2);
const input = { none: '', text: ${JSON.stringify(TEXT)}, big: 'a'.repeat(${BIG}) }[kind];
try {
  const out = await runSidecar(program, args, { input, timeoutMs: Number(timeoutMs), maxBytes: Number(maxBytes) });
  process.stdout.write('OK:' + (out.length > 200 ? '#' + out.length : out));
} catch (err) { process.stdout.write('ERR:' + err.message); }
`);
      return [process.execPath, 'driver.mjs'];
    },
  },
  Python: {
    file: 'a.py',
    available: () => has('python', '--version'),
    prepare: (dir, starter) => {
      fs.writeFileSync(path.join(dir, 'driver.py'), `
import sys
sys.path.insert(0, ${JSON.stringify(starter)})
from call_sidecar import run_sidecar
timeout_ms, max_bytes, kind, program, *args = sys.argv[1:]
data = {"none": "", "text": ${JSON.stringify(TEXT)}, "big": "a" * ${BIG}}[kind]
try:
    out = run_sidecar(program, args, input_text=data, timeout_s=float(timeout_ms) / 1000, max_bytes=int(max_bytes))
    result = "OK:" + (f"#{len(out)}" if len(out) > 200 else out)
except (RuntimeError, ValueError) as exc:
    result = f"ERR:{exc}"
sys.stdout.buffer.write(result.encode("utf-8"))
`);
      return ['python', 'driver.py'];
    },
  },
  Java: {
    file: 'A.java',
    available: () => has('javac', '-version'),
    prepare: (dir, starter) => {
      fs.writeFileSync(path.join(dir, 'Driver.java'), `
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
public class Driver {
  public static void main(String[] a) throws Exception {
    String input = a[2].equals("big") ? "a".repeat(${BIG}) : a[2].equals("text") ? "h\\u00e9llo \\u0928\\u092e\\u0938\\u094d\\u0924\\u0947\\n" : "";
    String result;
    try {
      String out = SidecarCaller.run(a[3], Arrays.asList(a).subList(4, a.length), input, Long.parseLong(a[0]), Integer.parseInt(a[1]));
      result = "OK:" + (out.length() > 200 ? "#" + out.length() : out);
    } catch (java.io.IOException | IllegalArgumentException e) { result = "ERR:" + e.getMessage(); }
    System.out.write(result.getBytes(StandardCharsets.UTF_8));
    System.out.flush();
  }
}
`);
      mustRun('javac', ['-encoding', 'UTF-8', '-d', dir, path.join(starter, 'SidecarCaller.java'), 'Driver.java'], dir);
      return ['java', '-cp', dir, 'Driver'];
    },
  },
  'C#': {
    file: 'App.csproj',
    // Strict settings on purpose: the added file is compiled into the user's project automatically and must not break it.
    content: '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net$NET</TargetFramework><Nullable>enable</Nullable><ImplicitUsings>disable</ImplicitUsings><TreatWarningsAsErrors>true</TreatWarningsAsErrors><AnalysisLevel>latest</AnalysisLevel></PropertyGroup></Project>',
    available: () => has('dotnet', '--version'),
    prepare: (dir) => {
      const sdk = run('dotnet', ['--version']).stdout.trim().split('.').slice(0, 2).join('.');
      const proj = path.join(dir, 'App.csproj');
      fs.writeFileSync(proj, fs.readFileSync(proj, 'utf8').replace('$NET', sdk));
      fs.writeFileSync(path.join(dir, 'Program.cs'), `
using System;
using System.IO;
using System.Linq;
using System.Text;
using BloodSidecar;
string input = args[2] == "big" ? new string('a', ${BIG}) : args[2] == "text" ? "h\\u00e9llo \\u0928\\u092e\\u0938\\u094d\\u0924\\u0947\\n" : "";
string result;
try {
  string o = SidecarCaller.Run(args[3], args.Skip(4), input, int.Parse(args[0]), int.Parse(args[1]));
  result = "OK:" + (o.Length > 200 ? "#" + o.Length : o);
} catch (Exception e) when (e is IOException || e is TimeoutException || e is ArgumentException) { result = "ERR:" + e.Message; }
byte[] bytes = Encoding.UTF8.GetBytes(result);
using Stream stdout = Console.OpenStandardOutput();
stdout.Write(bytes, 0, bytes.Length);
`);
      mustRun('dotnet', ['build', '-o', path.join(dir, 'out'), '--nologo', '-v', 'q'], dir);
      return ['dotnet', path.join(dir, 'out', 'App.dll')];
    },
  },
  Go: {
    file: 'go.mod',
    content: 'module example.test/app\n\ngo 1.20\n',
    extra: { 'main_lib.go': 'package main\n' },
    badTimeout: '-1',
    available: () => has('go', 'version'),
    prepare: (dir) => {
      fs.writeFileSync(path.join(dir, 'main_lib.go'), `package main

import (
	"context"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"example.test/app/blood/sidecar"
)

func main() {
	a := os.Args[1:]
	ms, _ := strconv.Atoi(a[0])
	max, _ := strconv.Atoi(a[1])
	input := map[string]string{"none": "", "text": ${JSON.stringify(TEXT)}, "big": strings.Repeat("a", ${BIG})}[a[2]]
	out, err := sidecar.Run(context.Background(), a[3], a[4:], sidecar.Options{Input: input, Timeout: time.Duration(ms) * time.Millisecond, MaxBytes: max})
	if err != nil {
		fmt.Print("ERR:", err)
	} else if len(out) > 200 {
		fmt.Print("OK:#", len(out))
	} else {
		fmt.Print("OK:" + out)
	}
}
`);
      mustRun('go', ['vet', './...'], dir);
      mustRun('go', ['test', './...'], dir);
      if (process.platform !== 'win32') {
        // The Go sample is a test that is skipped until the program exists, so give it a stand-in.
        const bin = path.join(dir, 'blood', 'sidecar', 'bin');
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, 'blood-wordcount'), '#!/bin/sh\ncat > /dev/null\necho \'{"bytes":24,"lines":2,"words":4}\'\n', { mode: 0o755 });
        const sample = run('go', ['test', '-count=1', '-v', './blood/sidecar'], dir);
        assert.match(sample.stdout, /--- PASS: TestBloodSample/, sample.stdout + sample.stderr);
      }
      const exe = path.join(dir, process.platform === 'win32' ? 'driver.exe' : 'driver');
      mustRun('go', ['build', '-o', exe, '.'], dir);
      return [exe];
    },
  },
  Rust: {
    file: 'a.rs',
    available: () => has('rustc', '--version'),
    prepare: (dir, starter) => {
      fs.copyFileSync(path.join(starter, 'call_sidecar.rs'), path.join(dir, 'call_sidecar.rs'));
      fs.writeFileSync(path.join(dir, 'driver.rs'), `
mod call_sidecar;
use call_sidecar::{run_sidecar, Options};
use std::time::Duration;
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let big = "a".repeat(${BIG});
    let input = match a[2].as_str() { "big" => big.as_str(), "text" => ${JSON.stringify(TEXT)}, _ => "" };
    let args: Vec<&str> = a[4..].iter().map(String::as_str).collect();
    let options = Options { input, timeout: Duration::from_millis(a[0].parse().unwrap()), max_bytes: a[1].parse().unwrap() };
    match run_sidecar(&a[3], &args, options) {
        Ok(out) if out.len() > 200 => print!("OK:#{}", out.len()),
        Ok(out) => print!("OK:{out}"),
        Err(err) => print!("ERR:{err}"),
    }
}
`);
      const exe = path.join(dir, process.platform === 'win32' ? 'driver.exe' : 'driver');
      mustRun('rustc', ['--edition', '2021', '-D', 'warnings', '-A', 'dead_code', '-o', exe, 'driver.rs'], dir);
      mustRun('rustc', ['--edition', '2021', '-D', 'warnings', '-A', 'dead_code', '-o', path.join(dir, 'try-it.exe'), path.join(starter, 'try_sidecar.rs')], dir);
      return [exe];
    },
    sample: (starter) => [path.join(starter, '..', '..', 'try-it.exe')],
  },
  PHP: {
    file: 'a.php',
    available: () => has('php', '--version'),
    prepare: (dir, starter) => {
      fs.writeFileSync(path.join(dir, 'driver.php'), `<?php
require ${JSON.stringify(starter.replace(/\\/g, '/') + '/call_sidecar.php')};
[$ms, $max, $kind, $program] = array_slice($argv, 1, 4);
$input = ['none' => '', 'text' => ${JSON.stringify(TEXT)}, 'big' => str_repeat('a', ${BIG})][$kind];
try {
    $out = run_sidecar($program, array_slice($argv, 5), $input, $ms / 1000, (int) $max);
    echo 'OK:', strlen($out) > 200 ? '#' . strlen($out) : $out;
} catch (RuntimeException | InvalidArgumentException $e) {
    echo 'ERR:', $e->getMessage();
}
`);
      return ['php', '-d', 'error_reporting=-1', 'driver.php'];
    },
    sample: (starter) => ['php', '-d', 'error_reporting=-1', path.join(starter, 'try_sidecar.php')],
  },
  Ruby: {
    file: 'a.rb',
    available: () => has('ruby', '--version'),
    prepare: (dir, starter) => {
      fs.writeFileSync(path.join(dir, 'driver.rb'), `
require ${JSON.stringify(starter.replace(/\\/g, '/') + '/call_sidecar')}
ms, max, kind, program, *args = ARGV
input = { 'none' => '', 'text' => ${JSON.stringify(TEXT)}, 'big' => 'a' * ${BIG} }.fetch(kind)
$stdout.binmode # Otherwise Ruby on Windows turns \\n into \\r\\n in what this driver prints.
begin
  out = Sidecar.run(program, args, input: input, timeout: ms.to_f / 1000, max_bytes: max.to_i)
  $stdout.write('OK:', out.bytesize > 200 ? "##{out.bytesize}" : out)
rescue Sidecar::Error, ArgumentError => e
  $stdout.write('ERR:', e.message)
end
`);
      return ['ruby', '-w', 'driver.rb'];
    },
    sample: (starter) => ['ruby', '-w', path.join(starter, 'try_sidecar.rb')],
  },
};

for (const [language, spec] of Object.entries(LANGUAGES)) {
  test(`calling code for ${language} passes the shared checks`, async (t) => {
    if (!spec.available()) {
      t.skip(`${language} tools are not installed here`);
      return;
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bloody-code-call-'));
    try {
      for (const [rel, text] of Object.entries({ [spec.file]: spec.content || '', ...spec.extra })) fs.writeFileSync(path.join(dir, rel), text);
      if (spec.file === 'App.csproj') fs.writeFileSync(path.join(dir, 'Program.cs'), '');
      assert.equal(addStarter(dir, { starter: 'sidecar' }).ok, true);
      const child = path.join(dir, 'child.cjs');
      fs.writeFileSync(child, CHILD);
      const [cmd, ...prefix] = spec.prepare(dir, path.join(dir, 'blood', 'sidecar'));

      const call = (mode, { timeout = 20000, max = 5000000, input = 'none', program = process.execPath, extra = [] } = {}) => {
        const started = Date.now();
        const res = run(cmd, [...prefix, String(timeout), String(max), input, program, child, mode, ...extra], dir);
        assert.equal(res.status, 0, `${mode}: ${res.error || ''} ${res.stderr}`);
        return { out: res.stdout, ms: Date.now() - started };
      };

      assert.equal(call('echo', { input: 'text' }).out, `OK:${TEXT}`, 'UTF-8 must survive the round trip');
      assert.equal(call('echo', { input: 'big' }).out, `OK:#${BIG}`, 'large input and output must not deadlock');
      assert.equal(call('ignore', { input: 'big' }).out, 'OK:done', 'a program that ignores its input is not an error');
      assert.equal(call('noisy').out, 'OK:ok', 'a lot of stderr must not block');
      assert.equal(call('exact', { max: 50 }).out, `OK:${'x'.repeat(50)}`, 'output of exactly the limit is allowed');
      assert.match(call('exact', { max: 49 }).out, /^ERR:.*exceeded 49 bytes/i);
      assert.match(call('fail').out, /^ERR:.*code 3.*bad input/is);
      assert.match(call('echo', { program: path.join(dir, 'no-such-program') }).out, /^ERR:/);
      assert.match(call('echo', { timeout: spec.badTimeout || 0 }).out, /^ERR:.*(?:timeout|positive)/i);

      const hang = call('hang', { timeout: 700 });
      assert.match(hang.out, /^ERR:.*timed out/i);
      assert.ok(hang.ms < 15000, `took ${hang.ms} ms to stop a hanging program`);
      const runaway = call('runaway', { timeout: 20000, max: 1000000 });
      assert.match(runaway.out, /^ERR:.*exceeded 1000000 bytes/i);
      assert.ok(runaway.ms < 15000, `took ${runaway.ms} ms to stop endless output`);

      if (spec.sample) {
        const [sampleCmd, ...sampleArgs] = spec.sample(path.join(dir, 'blood', 'sidecar'));
        const sample = run(sampleCmd, [...sampleArgs, process.execPath, child, 'echo'], dir);
        assert.equal(sample.stdout.replace(/\r/g, ''), 'hello world\nsecond line\n', `${sample.error || ''} ${sample.stderr}`);
      }

      // No bare "*" here: on Windows java.exe and ruby.exe expand it themselves before the driver sees it.
      const extra = ['a b', '$HOME', '; echo hi', '%PATH%'];
      assert.equal(call('args', { extra }).out, `OK:${JSON.stringify(extra)}`, 'arguments must never go through a shell');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
}

test('every language with calling code is covered by the shared checks', () => {
  const same = { TypeScript: 'JavaScript' };
  for (const language of Object.keys(CONNECT_TEMPLATES)) assert.ok(LANGUAGES[same[language] || language], language);
});

test('untested calling code says so in the file itself, and tested code does not', () => {
  for (const [language, files] of Object.entries(CONNECT_TEMPLATES)) {
    for (const file of files) {
      const head = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n').slice(0, 12).join('\n');
      assert.equal(/UNTESTED/.test(head), UNTESTED_CALLERS.has(language), `${language}: ${file}`);
    }
  }
});
