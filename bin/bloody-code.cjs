#!/usr/bin/env node
'use strict';

const pkg = require('../package.json');
const { scanProject } = require('../lib/scan.cjs');
const { formatReport } = require('../lib/report.cjs');
const { VALID_AGENT_IDS, formatInstallReport, manageRules } = require('../lib/install.cjs');

const USAGE = [
  `Bloody Code v${pkg.version} — honest Blood fit scanner & multi-agent rule installer`,
  '',
  'Usage:',
  '  bloody-code --check [path] [--json]',
  '  bloody-code --install [path] [--agent auto|all|LIST] [--dry-run] [--json]',
  '  bloody-code --update [path] [--agent auto|all|LIST] [--dry-run] [--json]',
  '  bloody-code --remove [path] [--agent auto|all|LIST] [--dry-run] [--json]',
  '  bloody-code --help',
  '  bloody-code --version',
  '',
  'Options:',
  '  --check [path]     Scan a project read-only (defaults to current folder).',
  '  --install [path]   Add Bloody Code rules without overwriting existing files.',
  '  --update [path]    Refresh existing Bloody Code-managed rules (saves .bak).',
  '  --remove [path]    Remove only Bloody Code-managed rules/blocks.',
  `  --agent VALUE      Target agents: auto (default), all, or comma list (${VALID_AGENT_IDS.join(',')}).`,
  '  --dry-run          Preview install/update/remove changes with zero writes.',
  '  --json             Print the report as JSON.',
  '  --help, -h         Show this help.',
  '  --version, -v      Show the version.',
  '',
  'Exit codes: 0 ok, 1 path/IO error, 2 invalid arguments.',
].join('\n');

function parseArgs(argv) {
  const modes = [];
  let json = false;
  let dryRun = false;
  let help = false;
  let version = false;
  let agents = 'auto';
  const positionals = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') modes.push('check');
    else if (arg === '--install') modes.push('install');
    else if (arg === '--update') modes.push('update');
    else if (arg === '--remove') modes.push('remove');
    else if (arg === '--json') json = true;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--version' || arg === '-v') version = true;
    else if (arg === '--agent') {
      if (i + 1 >= argv.length || !argv[i + 1].trim() || argv[i + 1].startsWith('-')) {
        return { error: 'Option --agent requires a non-empty value.' };
      }
      agents = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--agent=')) {
      const value = arg.slice('--agent='.length);
      if (!value.trim()) return { error: 'Option --agent requires a non-empty value.' };
      agents = value;
    } else if (arg.startsWith('-')) {
      return { error: `Unknown option: ${arg}` };
    } else {
      positionals.push(arg);
    }
  }

  if (modes.length > 1) {
    return { error: `Choose only one mode at a time (got: ${modes.map((m) => `--${m}`).join(', ')}).` };
  }
  if (positionals.length > 1) {
    return { error: `Too many paths provided: ${positionals.join(', ')}` };
  }

  return {
    mode: modes[0] || null,
    json,
    dryRun,
    help,
    version,
    agents,
    target: positionals[0] || process.cwd(),
  };
}

function main(argv = process.argv.slice(2)) {
  const parsed = parseArgs(argv);
  if (parsed.error) {
    process.stderr.write(`${parsed.error}\n\n${USAGE}\n`);
    return 2;
  }
  if (parsed.help || (!parsed.mode && !parsed.version && argv.length === 0)) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (parsed.version) {
    process.stdout.write(`${pkg.version}\n`);
    return 0;
  }
  if (!parsed.mode) {
    process.stderr.write(`Pass --check, --install, --update, or --remove.\n\n${USAGE}\n`);
    return 2;
  }
  if (parsed.mode === 'check' && parsed.dryRun) {
    process.stderr.write('--dry-run applies only to --install, --update, or --remove (--check is always read-only).\n');
    return 2;
  }

  try {
    if (parsed.mode === 'check') {
      const result = scanProject(parsed.target);
      process.stdout.write(parsed.json ? `${JSON.stringify(result, null, 2)}\n` : `${formatReport(result)}\n`);
      return 0;
    }
    const result = manageRules(parsed.target, {
      mode: parsed.mode,
      dryRun: parsed.dryRun,
      agents: parsed.agents,
    });
    process.stdout.write(parsed.json ? `${JSON.stringify(result, null, 2)}\n` : `${formatInstallReport(result)}\n`);
    return 0;
  } catch (err) {
    if (/Unknown agent|Agent list is empty/.test(err.message)) {
      process.stderr.write(`Error: ${err.message}\n`);
      return 2;
    }
    process.stderr.write(`Error: ${err.message}\n`);
    return 1;
  }
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { main, parseArgs };
