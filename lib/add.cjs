'use strict';

const fs = require('fs');
const path = require('path');

const pkg = require('../package.json');
const { hasSymlinkAncestor, isSymlink, normalizeNewlines, readUtf8OrNull } = require('./install.cjs');
const { scanProject } = require('./scan.cjs');
const { NO_CONNECT_LANGUAGES, UNTESTED_CALLERS } = require('./stacks.cjs');

const TEMPLATES_DIR = path.resolve(__dirname, '..', 'templates');
const BUILD_IGNORE = '# Built programs are made for one system; build them again where you need them.\nbin/\n';

const JS = ['JavaScript', 'TypeScript'];
const fence = (command, output) => `\`\`\`sh\n${command}\n\`\`\`\n\nIt should print \`${output}\`.`;
const UNTESTED = '\n\n**UNTESTED:** this code was written without running it. Try it before you rely on it, and please report problems.';
const WORDCOUNT = '{"bytes":24,"lines":2,"words":4}';

// files are copied as they are; a caller is added only when the project uses one of its languages.
const STARTERS = {
  sidecar: {
    template: 'sidecar-cli',
    summary: 'a Blood program your app can run',
    files: ['blood-wordcount/package.blood', 'blood-wordcount/main.blood'],
    builds: true,
    callers: [
      { languages: JS, files: ['call-sidecar.mjs', 'try-sidecar.mjs'], readme: `**JavaScript / TypeScript:** use \`runSidecar\` from \`call-sidecar.mjs\`. Try it:\n\n${fence('node try-sidecar.mjs', WORDCOUNT)}` },
      { languages: ['Python'], files: ['call_sidecar.py', 'try_sidecar.py'], readme: `**Python:** use \`run_sidecar\` from \`call_sidecar.py\`. Try it:\n\n${fence('python3 try_sidecar.py', WORDCOUNT)}` },
      { languages: ['Java'], files: ['SidecarCaller.java'], readme: `**Java 17+:** copy \`SidecarCaller.java\` into your source folder, add your \`package\` line, and use \`SidecarCaller.run\`. Try it here first, with empty input:\n\n${fence('java SidecarCaller.java ./bin/blood-wordcount', '{"bytes":0,"lines":0,"words":0}')}` },
      // No runnable sample for C#: .NET compiles every .cs file under a project, and a second Main would break the user's build.
      { languages: ['C#'], files: ['SidecarCaller.cs'], readme: `**C# (.NET Core 3.0 or newer):** if this folder is inside your project folder, \`SidecarCaller.cs\` is already part of your build. If not, copy it into your project. Try it from your own code:\n\n\`\`\`csharp\nstring result = BloodSidecar.SidecarCaller.Run("blood/sidecar/bin/blood-wordcount", new string[0], "hello world\\nsecond line\\n");\n\`\`\`\n\nThe result should be \`${WORDCOUNT}\`. The path starts from the folder your app runs in.` },
      { languages: ['Go'], files: ['call_sidecar.go', 'call_sidecar_test.go'], readme: `**Go 1.20+:** import this folder as \`<your module>/blood/sidecar\` and call \`sidecar.Run\`. Try it:\n\n${fence('go test -v .', WORDCOUNT)}${UNTESTED}` },
      { languages: ['Rust'], files: ['call_sidecar.rs', 'try_sidecar.rs'], readme: `**Rust:** copy \`call_sidecar.rs\` into \`src/\`, add \`mod call_sidecar;\`, and call \`run_sidecar\`. Try it here first:\n\n${fence('rustc --edition 2021 try_sidecar.rs -o bin/try-sidecar\n./bin/try-sidecar', WORDCOUNT)}${UNTESTED}` },
      { languages: ['PHP'], files: ['call_sidecar.php', 'try_sidecar.php'], readme: `**PHP 7.4+:** require \`call_sidecar.php\` and call \`run_sidecar\`. Try it:\n\n${fence('php try_sidecar.php', WORDCOUNT)}${UNTESTED}` },
      { languages: ['Ruby'], files: ['call_sidecar.rb', 'try_sidecar.rb'], readme: `**Ruby 2.7+:** require \`call_sidecar.rb\` and call \`Sidecar.run\`. Try it:\n\n${fence('ruby try_sidecar.rb', WORDCOUNT)}${UNTESTED}` },
    ],
    withoutCaller: (names) => `**${names}:** there is no ready-made calling code for ${names} yet. Use your language's normal way to start a program, and:\n- pass the program and its arguments as a list, never through a shell\n- send the input on stdin and read the result from stdout\n- set a timeout and a limit on the output size\n- treat any exit code other than 0 as a failure\n\nTry the program by hand first:\n\n${fence("printf 'hello world\\nsecond line\\n' | ./bin/blood-wordcount", WORDCOUNT)}`,
  },
  wasm: {
    template: 'wasm-kernel',
    summary: 'a Blood function compiled to WebAssembly',
    files: ['blood-checksum/package.blood', 'blood-checksum/lib.blood'],
    builds: true,
    callers: [
      { languages: JS, files: ['load-wasm.mjs', 'try-wasm.mjs'], readme: `**Node.js:** load it once at startup with \`loadWasmKernel\` from \`load-wasm.mjs\`. \`try-wasm.mjs\` shows the whole call. Try it:\n\n${fence('node try-wasm.mjs', '3214735720')}` },
    ],
    withoutCaller: (names) => `**${names}:** there is no ready-made calling code for ${names} yet. You need a WebAssembly runtime for your language. The module needs nothing from the host. Call \`__wasm_call_ctors\` once, get memory with \`blood_alloc(length, 16)\`, copy the bytes in, call \`fnv1a_32(pointer, length)\`, then \`blood_free(pointer, length)\`. The text \`foobar\` should give \`3214735720\`.\n\nIf that is more work than it is worth, the \`sidecar\` starter is simpler.`,
  },
  spec: {
    template: 'design-time-spec',
    summary: 'a throwaway model that looks for races',
    files: ['blood-booking-spec/package.blood', 'blood-booking-spec/main.blood'],
    builds: false,
    callers: [],
    withoutCaller: null,
  },
};
// Helper scripts are in almost every project, so they are not worth a "no calling code" note of their own.
const SCRIPT_LANGUAGES = new Set(['Shell', 'PowerShell']);
const MAX_UNCOVERED = 3;
const STARTER_IDS = Object.keys(STARTERS);

const readTemplate = (...parts) => normalizeNewlines(fs.readFileSync(path.join(TEMPLATES_DIR, ...parts), 'utf8'));

// The starter's files, keyed by path inside its own folder. Always LF, whatever this checkout uses.
function buildFiles(starter, languages) {
  const names = languages.map((l) => l.name).filter((name) => !NO_CONNECT_LANGUAGES.has(name));
  const callers = starter.callers.filter((c) => c.languages.some((l) => names.includes(l)));
  const covered = new Set(callers.flatMap((c) => c.languages));
  const uncovered = starter.withoutCaller ? names.filter((name) => !covered.has(name) && !SCRIPT_LANGUAGES.has(name)).slice(0, MAX_UNCOVERED) : [];

  const call = callers.map((c) => c.readme);
  if (uncovered.length) call.push(starter.withoutCaller(uncovered.join(', ')));
  else if (starter.withoutCaller && !callers.length) call.push(starter.withoutCaller('your language'));

  const files = new Map([['README.md', readTemplate(starter.template, 'STARTER.md').replace('{{CALL}}', () => call.join('\n\n'))]]);
  if (starter.builds) files.set('.gitignore', BUILD_IGNORE);
  for (const rel of [...starter.files, ...callers.flatMap((c) => c.files)]) files.set(rel, readTemplate(starter.template, rel));
  const untested = callers.flatMap((c) => c.languages).filter((l) => UNTESTED_CALLERS.has(l));
  return { files, uncovered, untested };
}

// null when the path is free, 'same' when the file is already there, otherwise the reason it is in the way.
function inspectTarget(rootDir, abs, content) {
  if (hasSymlinkAncestor(rootDir, abs) || isSymlink(abs)) return 'The path goes through a link, which could point outside the project.';
  for (let dir = path.dirname(abs); dir !== rootDir; dir = path.dirname(dir)) {
    if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) {
      return `"${path.relative(rootDir, dir).split(path.sep).join('/')}" exists and is not a folder.`;
    }
  }
  if (!fs.existsSync(abs)) return null;
  if (!fs.statSync(abs).isFile()) return 'Something that is not a file is already here.';
  const existing = readUtf8OrNull(abs);
  return existing !== null && normalizeNewlines(existing) === content ? 'same' : 'A different file is already here.';
}

function writeAll(rootDir, entries, writeFile) {
  const made = [];
  try {
    for (const { abs, content } of entries) {
      const missing = [];
      for (let dir = path.dirname(abs); dir !== rootDir && !fs.existsSync(dir); dir = path.dirname(dir)) missing.unshift(dir);
      for (const dir of missing) {
        fs.mkdirSync(dir);
        made.push({ dir });
      }
      // "wx" fails instead of overwriting if a file appeared since the check above.
      writeFile(abs, content, { encoding: 'utf8', flag: 'wx' });
      made.push({ file: abs });
    }
  } catch (err) {
    for (const { file, dir } of made.reverse()) {
      try {
        if (file) fs.unlinkSync(file);
        else fs.rmdirSync(dir);
      } catch (undoErr) {
        // Leave anything that cannot be removed; the original error below matters more.
      }
    }
    throw err;
  }
}

function addStarter(targetDir, options = {}) {
  const id = options.starter;
  if (!Object.prototype.hasOwnProperty.call(STARTERS, id)) {
    throw new Error(`Unknown starter "${id}". Valid starters: ${STARTER_IDS.join(', ')}.`);
  }
  const starter = STARTERS[id];
  const dryRun = Boolean(options.dryRun);
  const rootDir = path.resolve(targetDir || process.cwd());
  const scan = scanProject(rootDir, { toolchainOptions: options.toolchainOptions });
  const { files, uncovered, untested } = buildFiles(starter, scan.languages);

  const checked = [...files].map(([rel, content]) => {
    const target = `blood/${id}/${rel}`;
    const abs = path.join(rootDir, ...target.split('/'));
    return { target, abs, content, found: inspectTarget(rootDir, abs, content) };
  });
  const ok = checked.every(({ found }) => found === null || found === 'same');
  if (ok && !dryRun) writeAll(rootDir, checked.filter(({ found }) => found === null), options.writeFile || fs.writeFileSync);

  const actions = checked.map(({ target, found }) => {
    if (found === 'same') return { target, status: 'skip', reason: 'Already there.' };
    if (found !== null) return { target, status: 'conflict', reason: found };
    return ok ? { target, status: 'create', reason: dryRun ? 'Would be added.' : 'Added.' } : { target, status: 'not-added', reason: 'Not added because of the conflict.' };
  });

  return {
    tool: 'bloody-code',
    version: pkg.version,
    testedBloodVersion: 'v0.0.30',
    mode: 'add',
    starter: id,
    dryRun,
    ok,
    target: rootDir,
    folder: `blood/${id}`,
    languagesWithoutCaller: uncovered,
    untestedCallers: untested,
    toolchain: { status: scan.toolchain.status, note: scan.toolchain.note },
    actions,
  };
}

function formatAddReport(result) {
  const lines = [
    `Bloody Code v${result.version} — add ${result.starter}: ${STARTERS[result.starter].summary}${result.dryRun ? ' (dry run, no files changed)' : ''}`,
    `Target: ${result.target}`,
    '',
    ...result.actions.map((a) => `  [${a.status.toUpperCase()}] ${a.target} — ${a.reason}`),
    '',
  ];
  if (!result.ok) {
    lines.push('Nothing was added, and your files are unchanged. Move or rename the conflicting path(s) above, then run this again.');
    return lines.join('\n');
  }
  const created = result.actions.filter((a) => a.status === 'create').length;
  if (!created) {
    lines.push('Everything is already there, so nothing changed.');
  } else {
    lines.push(result.dryRun ? `${created} file(s) would be added. No existing file would change.` : `Added ${created} file(s). No existing file was changed.`);
  }
  if (result.untestedCallers.length) {
    lines.push(`UNTESTED calling code for: ${result.untestedCallers.join(', ')}. Try it before you rely on it.`);
  }
  if (result.languagesWithoutCaller.length) {
    lines.push(`No ready-made calling code yet for: ${result.languagesWithoutCaller.join(', ')}. The README explains how to call it yourself.`);
  }
  lines.push('', `Next: open ${result.folder}/README.md. It is a working sample, so replace it with your own logic.`);
  lines.push(result.starter === 'spec' ? 'This model is throwaway: turn what it finds into real tests in your own stack.' : 'Measure your current code first, and keep Blood only if it really wins.');
  lines.push(`Blood on this machine: ${result.toolchain.note} Bloody Code never installs it for you.`);
  return lines.join('\n');
}

module.exports = { STARTERS, STARTER_IDS, addStarter, formatAddReport };
