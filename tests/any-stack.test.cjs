'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { scanProject } = require('../lib/scan.cjs');
const { formatReport } = require('../lib/report.cjs');

const NO_TOOLS = { probeTool: () => ({ found: false }) };

function scanFiles(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bloody-code-stack-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const full = path.join(dir, rel);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
    }
    return scanProject(dir, { toolchainOptions: NO_TOOLS, limits: { maxSampleItems: 100 } });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const npm = (...names) => JSON.stringify({ dependencies: Object.fromEntries(names.map((n) => [n, '1.0.0'])) });

// [label, manifest files, source extension, expected language, expected stacks]
const STACKS = [
  ['React + Express', { 'package.json': npm('react', 'express') }, 'js', 'JavaScript', ['React', 'Node.js Backend']],
  ['Angular', { 'package.json': npm('@angular/core') }, 'ts', 'TypeScript', ['Angular']],
  ['Electron', { 'package.json': npm('electron') }, 'js', 'JavaScript', ['Electron']],
  ['React Native', { 'package.json': npm('react', 'react-native') }, 'js', 'JavaScript', ['React Native']],
  ['Deno', { 'deno.json': '{}' }, 'ts', 'TypeScript', ['Deno']],
  ['Spring Boot', { 'pom.xml': '<artifactId>spring-boot-starter</artifactId>' }, 'java', 'Java', ['Java', 'Spring Boot']],
  ['Android Kotlin', { 'app/build.gradle.kts': 'plugins { id("com.android.application"); kotlin("android") }' }, 'kt', 'Kotlin', ['Android', 'Kotlin']],
  ['Python FastAPI', { 'requirements.txt': 'fastapi' }, 'py', 'Python', ['Python', 'Python Web Backend']],
  ['Python data', { 'requirements.txt': 'pandas\nnumpy' }, 'py', 'Python', ['Python', 'Python Data / ML']],
  ['Go', { 'go.mod': 'module x' }, 'go', 'Go', ['Go']],
  ['Rust', { 'Cargo.toml': '[package]' }, 'rs', 'Rust', ['Rust']],
  ['PHP Laravel', { 'composer.json': '{"require":{"laravel/framework":"^11"}}' }, 'php', 'PHP', ['PHP', 'Laravel']],
  ['Ruby on Rails', { Gemfile: 'gem "rails"' }, 'rb', 'Ruby', ['Ruby', 'Ruby on Rails']],
  ['ASP.NET', { 'src/Shop.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web" />' }, 'cs', 'C#', ['.NET', 'ASP.NET Core']],
  ['C++ CMake', { 'CMakeLists.txt': 'project(x)' }, 'cpp', 'C++', ['C / C++']],
  ['Swift', { 'Package.swift': '// swift-tools-version:5.9' }, 'swift', 'Swift', ['Swift']],
  ['Flutter', { 'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter\n' }, 'dart', 'Dart', ['Dart', 'Flutter']],
  ['Elixir Phoenix', { 'mix.exs': '{:phoenix, "~> 1.7"}' }, 'ex', 'Elixir', ['Elixir', 'Phoenix']],
  ['Scala', { 'build.sbt': 'name := "x"' }, 'scala', 'Scala', ['Scala']],
  ['Zig', { 'build.zig': '//' }, 'zig', 'Zig', ['Zig']],
  ['Lua, no manifest', {}, 'lua', 'Lua', []],
  ['Shell scripts, no manifest', {}, 'sh', 'Shell', []],
];

for (const [label, manifests, ext, language, stacks] of STACKS) {
  test(`any stack: ${label} is recognised and its code is checked`, () => {
    const res = scanFiles({
      ...manifests,
      [`src/csv_parser.${ext}`]: 'x',
      [`src/inventory.${ext}`]: 'x',
      [`src/auth.${ext}`]: 'x',
      [`src/main.${ext}`]: 'x',
    });
    assert.equal(res.languages[0].name, language);
    for (const stack of stacks) assert.ok(res.stacks.includes(stack), `${stack} missing from ${res.stacks}`);
    assert.deepEqual(res.candidates.hotPaths.items, [`src/csv_parser.${ext}`]);
    // Shell scripts drive other tools, so they are not suggested for a race/state spec.
    assert.deepEqual(res.candidates.specCandidates.items, language === 'Shell' ? [] : [`src/inventory.${ext}`]);
    assert.deepEqual(res.doNotUseBlood.items, [`src/auth.${ext}`]);
    assert.equal(res.verdict.code, 'maybe');
    assert.ok(formatReport(res).includes(language));
  });
}

test('a Kotlin Android app is not labelled as Java', () => {
  const res = scanFiles({ 'app/build.gradle.kts': 'plugins { id("com.android.application"); kotlin("android") }', 'app/src/Main.kt': 'x' });
  assert.equal(res.stacks.includes('Java'), false);
});

test('recognises a Django project that has no requirements file', () => {
  const res = scanFiles({ 'manage.py': 'os.environ.setdefault("DJANGO_SETTINGS_MODULE", "site.settings")' });
  assert.ok(res.stacks.includes('Python Web Backend'));
  assert.equal(scanFiles({ 'manage.py': 'print(1)' }).stacks.length, 0);
});

test('recognises databases across ecosystems', () => {
  const cases = [
    [{ 'package.json': npm('mongoose', 'redis') }, ['MongoDB', 'Redis']],
    [{ 'package.json': npm('pg', 'mysql2', 'better-sqlite3') }, ['MySQL', 'PostgreSQL', 'SQLite']],
    [{ Gemfile: 'gem "rails"\ngem "pg"\n' }, ['PostgreSQL']],
    [{ 'Shop.csproj': '<PackageReference Include="Microsoft.EntityFrameworkCore.SqlServer" />' }, ['SQL Server']],
    [{ 'go.mod': 'require (\n\tgithub.com/jackc/pgx/v5 v5.0.0\n\tgo.mongodb.org/mongo-driver v1.0.0\n)' }, ['MongoDB', 'PostgreSQL']],
    [{ 'mix.exs': '{:postgrex, ">= 0.0.0"}' }, ['PostgreSQL']],
    [{ 'pubspec.yaml': 'dependencies:\n  cloud_firestore: ^5.0.0\n' }, ['Firebase / Firestore']],
    [{ 'compose.yaml': 'services:\n  a:\n    image: redis:7\n  b:\n    image: mongo:7\n' }, ['MongoDB', 'Redis']],
  ];
  for (const [files, expected] of cases) {
    assert.deepEqual([...scanFiles(files).databases].sort(), expected, JSON.stringify(files));
  }
});

test('does not invent databases from look-alike words or package descriptions', () => {
  const res = scanFiles({
    'package.json': JSON.stringify({ description: 'moved away from mysql and mongodb', dependencies: { 'redistribute-items': '1', pgrep: '1' } }),
  });
  assert.deepEqual(res.databases, []);
});

test('the real database is named in the keep-native-tests advice', () => {
  const res = scanFiles({ 'package.json': npm('express', 'mongoose'), 'src/app.js': 'x' });
  assert.ok(res.skipTests.some((line) => line.includes('MongoDB') && line.includes('real engine')));
});

test('native test runners are suggested for stacks beyond JS, Java, and Python', () => {
  const advice = (files) => scanFiles(files).skipTests.join('\n');
  assert.match(advice({ 'composer.json': '{}' }), /PHPUnit/);
  assert.match(advice({ Gemfile: 'gem "rails"' }), /RSpec/);
  assert.match(advice({ 'Shop.csproj': '<Project />' }), /xUnit/);
  assert.match(advice({ 'pubspec.yaml': 'flutter:' }), /flutter test/);
  assert.match(advice({ 'Package.swift': '' }), /XCTest/);
});

test('UI files are never candidates in any UI framework, but are still checked for security names', () => {
  const res = scanFiles({
    'src/BookingCalendar.vue': 'x',
    'src/VideoPlayer.svelte': 'x',
    'lib/booking_screen.dart': 'x',
    'ios/BookingViewController.swift': 'x',
    'android/BookingActivity.kt': 'x',
    'resources/views/booking.blade.php': 'x',
    'Pages/Booking.razor': 'x',
    'src/LoginForm.vue': 'x',
  });
  assert.deepEqual(res.candidates.hotPaths.items, []);
  assert.deepEqual(res.candidates.specCandidates.items, []);
  assert.deepEqual(res.doNotUseBlood.items, ['src/LoginForm.vue']);
});

test('test files of other languages are not candidates, and ordinary names ending in "test" are not test files', () => {
  const res = scanFiles({
    'Shop.Tests/CsvParser.cs': 'x',
    'ShopTests/CsvParser.swift': 'x',
    'src/CsvParserTest.php': 'x',
    'src/CsvParserTests.cs': 'x',
    'src/CsvParserTest.kt': 'x',
    'spec/csv_parser_spec.rb': 'x',
    'test/csv_parser_test.exs': 'x',
    'pkg/csv_parser_test.go': 'x',
    'src/parser/latest.java': 'x',
    'src/contests/parser.py': 'x',
  });
  assert.deepEqual([...res.candidates.hotPaths.items].sort(), ['src/contests/parser.py', 'src/parser/latest.java']);
});

test('dependency and build folders of other ecosystems are ignored', () => {
  const res = scanFiles({
    'Pods/Lib/csv_parser.swift': 'x',
    '.dart_tool/csv_parser.dart': 'x',
    '_build/csv_parser.ex': 'x',
    'obj/csv_parser.cs': 'x',
    'src/main.cs': 'x',
  });
  assert.equal(res.stats.filesScanned, 1);
});

test('says so when no source code is recognised instead of giving a confident verdict', () => {
  const res = scanFiles({ 'notes.txt': 'x', 'data/parser.unknownlang': 'x' });
  assert.equal(res.stats.codeFiles, 0);
  assert.equal(res.verdict.code, 'skip');
  assert.match(res.verdict.summary, /no source code/i);
});

test('languages are listed by number of files', () => {
  const res = scanFiles({ 'a.py': 'x', 'b.py': 'x', 'c.go': 'x' });
  assert.deepEqual(res.languages, [{ name: 'Python', files: 2 }, { name: 'Go', files: 1 }]);
});

test('the report says which languages have ready-made calling code and which do not', () => {
  const text = formatReport(scanFiles({ 'src/csv_parser.py': 'x', 'src/main.ex': 'x', 'src/web.php': 'x', 'src/core.rs': 'x' }));
  assert.match(text, /Python: ready-made/);
  assert.match(text, /Elixir: no ready-made/);
  assert.match(text, /PHP: ready-made calling code \(UNTESTED\)/);
  assert.doesNotMatch(text, /Python: .*UNTESTED/);
  assert.match(text, /Rust: .*already compiled/);
});

test('calling-code paths named in the report exist in this repo', () => {
  const res = scanFiles({ 'a.js': 'x', 'b.py': 'x', 'c.java': 'x', 'd.ts': 'x' });
  const files = res.connect.flatMap((c) => c.templates);
  assert.ok(files.length >= 3);
  for (const file of files) assert.ok(fs.existsSync(path.join(__dirname, '..', file)), file);
});
