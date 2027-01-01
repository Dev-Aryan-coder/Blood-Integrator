'use strict';

// What the scanner knows about languages, frameworks, and databases.
// Adding a stack should only need a new row here, plus a row in tests/any-stack.test.cjs.

const LANGUAGE_EXTS = {
  JavaScript: ['js', 'jsx', 'mjs', 'cjs'],
  TypeScript: ['ts', 'tsx', 'mts', 'cts'],
  Python: ['py', 'pyx', 'ipynb'],
  Java: ['java'],
  Kotlin: ['kt', 'kts'],
  Scala: ['scala', 'sc'],
  Groovy: ['groovy'],
  Clojure: ['clj', 'cljs', 'cljc'],
  Go: ['go'],
  Rust: ['rs'],
  C: ['c', 'h'],
  'C++': ['cc', 'cpp', 'cxx', 'hh', 'hpp', 'hxx'],
  'Objective-C': ['mm'],
  'Objective-C or MATLAB': ['m'],
  'C#': ['cs', 'cshtml', 'razor'],
  'F#': ['fs', 'fsx'],
  'Visual Basic': ['vb'],
  Swift: ['swift'],
  Dart: ['dart'],
  PHP: ['php'],
  Ruby: ['rb', 'rake'],
  Elixir: ['ex', 'exs'],
  Erlang: ['erl', 'hrl'],
  Haskell: ['hs'],
  OCaml: ['ml', 'mli'],
  Lua: ['lua', 'luau'],
  Perl: ['pl', 'pm'],
  R: ['r'],
  Julia: ['jl'],
  Zig: ['zig'],
  Nim: ['nim'],
  Crystal: ['cr'],
  Solidity: ['sol'],
  GDScript: ['gd'],
  Shell: ['sh', 'bash', 'zsh'],
  PowerShell: ['ps1', 'psm1'],
  SQL: ['sql'],
  Vue: ['vue'],
  Svelte: ['svelte'],
  Astro: ['astro'],
};
const LANGUAGE_BY_EXT = new Map(Object.entries(LANGUAGE_EXTS).flatMap(([name, exts]) => exts.map((ext) => [ext, name])));

function languageOf(fileName) {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? LANGUAGE_BY_EXT.get(fileName.slice(dot + 1).toLowerCase()) || null : null;
}

// Already compiled to fast native code, so moving a hot path to Blood may gain nothing.
const NATIVE_LANGUAGES = new Set(['Go', 'Rust', 'C', 'C++', 'Objective-C', 'Objective-C or MATLAB', 'Swift', 'Zig', 'Nim', 'Crystal']);
// Cannot start a program or load Wasm in any useful way, so there is nothing to connect.
const NO_CONNECT_LANGUAGES = new Set(['SQL', 'Solidity', 'Vue', 'Svelte', 'Astro']);
const JS_TEMPLATES = ['templates/sidecar-cli/call-sidecar.mjs', 'templates/wasm-kernel/load-wasm.mjs'];
const CONNECT_TEMPLATES = {
  JavaScript: JS_TEMPLATES,
  TypeScript: JS_TEMPLATES,
  Python: ['templates/sidecar-cli/call_sidecar.py'],
  Java: ['templates/sidecar-cli/SidecarCaller.java'],
  'C#': ['templates/sidecar-cli/SidecarCaller.cs'],
  Go: ['templates/sidecar-cli/call_sidecar.go'],
  Rust: ['templates/sidecar-cli/call_sidecar.rs'],
  PHP: ['templates/sidecar-cli/call_sidecar.php'],
  Ruby: ['templates/sidecar-cli/call_sidecar.rb'],
};
// Put a language here while its calling code has never run, with a note in its files. Take both out after
// tests/callers.test.cjs has passed for it. Empty since GitHub ran Go, Rust, PHP, and Ruby on 2027-01-01.
const UNTESTED_CALLERS = new Set();

// npm dependency name -> stack label
const NPM_STACKS = [
  [/^typescript$/, 'TypeScript'],
  [/^react$|^react-dom$/, 'React'],
  [/^react-native$/, 'React Native'],
  [/^expo$/, 'Expo'],
  [/^next$/, 'Next.js'],
  [/^vue$/, 'Vue'],
  [/^nuxt$/, 'Nuxt'],
  [/^svelte$/, 'Svelte'],
  [/^@angular\/core$/, 'Angular'],
  [/^solid-js$/, 'Solid'],
  [/^astro$/, 'Astro'],
  [/^electron$/, 'Electron'],
  [/^@tauri-apps\/api$/, 'Tauri'],
  [/^(?:express|fastify|hono|koa|@nestjs\/core|@hapi\/hapi)$/, 'Node.js Backend'],
  [/^hardhat$/, 'Solidity (Hardhat)'],
];

const PYTHON_STACKS = [
  [/\b(?:django|fastapi|flask)\b/i, 'Python Web Backend'],
  [/\b(?:pandas|numpy|polars|scikit-learn|torch|tensorflow)\b/i, 'Python Data / ML'],
];
const PYTHON_TESTS = [/\bpytest\b/i, 'Python tests (keep app/API tests in pytest)'];

// file: exact lower-case name or RegExp on it. stacks: [pattern or null (always), label]. tests: [pattern or null, advice].
const MANIFESTS = [
  {
    file: 'pom.xml',
    stacks: [[null, 'Java'], [/spring-boot|org\.springframework\.boot/i, 'Spring Boot']],
    tests: [[/spring-boot|org\.springframework\.boot/i, 'Spring Boot API/bean tests (stay in JUnit / Mockito / Testcontainers; Blood cannot run JVM/Spring)']],
  },
  {
    file: /^build\.gradle(?:\.kts)?$/,
    stacks: [
      [/com\.android\.|libs\.plugins\.android/i, 'Android'],
      [/\bkotlin\b/i, 'Kotlin'],
      [/^(?![\s\S]*(?:\bkotlin\b|com\.android\.|libs\.plugins\.android))/i, 'Java'],
      [/spring-boot|org\.springframework\.boot/i, 'Spring Boot'],
    ],
    tests: [
      [/spring-boot|org\.springframework\.boot/i, 'Spring Boot API/bean tests (stay in JUnit / Mockito / Testcontainers; Blood cannot run JVM/Spring)'],
      [/com\.android\.|libs\.plugins\.android/i, 'Android tests (stay in JUnit / Espresso / Compose tests)'],
    ],
  },
  { file: /^(?:pyproject\.toml|requirements.*\.txt|pipfile|setup\.py|setup\.cfg|environment\.ya?ml)$/, stacks: [[null, 'Python'], ...PYTHON_STACKS], tests: [PYTHON_TESTS] },
  { file: 'manage.py', stacks: [[/django/i, 'Python Web Backend']] },
  {
    file: 'go.mod',
    stacks: [[null, 'Go'], [/gin-gonic\/gin|labstack\/echo|gofiber\/fiber|go-chi\/chi/i, 'Go Web Backend']],
    tests: [[null, 'Go tests (keep app/DB tests in go test)']],
  },
  {
    file: 'cargo.toml',
    stacks: [[null, 'Rust'], [/^\s*(?:axum|actix-web|rocket|warp)\b/im, 'Rust Web Backend'], [/^\s*tauri\b/im, 'Tauri']],
    tests: [[null, 'Rust tests (keep app tests in cargo test)']],
  },
  {
    file: 'composer.json',
    stacks: [[null, 'PHP'], [/"laravel\/framework"/i, 'Laravel'], [/"symfony\/framework-bundle"/i, 'Symfony']],
    tests: [[null, 'PHP tests (keep them in PHPUnit / Pest)']],
  },
  {
    file: 'gemfile',
    stacks: [[null, 'Ruby'], [/^\s*gem\s+["']rails["']/im, 'Ruby on Rails']],
    tests: [[null, 'Ruby tests (keep them in RSpec / Minitest)']],
  },
  {
    file: /\.(?:cs|fs|vb)proj$/,
    stacks: [[null, '.NET'], [/Microsoft\.NET\.Sdk\.Web/i, 'ASP.NET Core'], [/<UseMaui>\s*true/i, '.NET MAUI'], [/<UseWPF>\s*true/i, 'WPF']],
    tests: [[null, '.NET tests (keep them in xUnit / NUnit / MSTest)']],
  },
  { file: /^(?:cmakelists\.txt|meson\.build|conanfile\.(?:txt|py)|vcpkg\.json)$/, stacks: [[null, 'C / C++']], tests: [[null, 'C/C++ tests (keep them in GoogleTest / Catch2 / CTest)']] },
  { file: 'package.swift', stacks: [[null, 'Swift']], tests: [[null, 'Swift tests (keep them in XCTest / Swift Testing)']] },
  { file: 'podfile', stacks: [[null, 'iOS / macOS (CocoaPods)']], tests: [[null, 'iOS/macOS tests (keep them in XCTest)']] },
  {
    file: 'pubspec.yaml',
    stacks: [[null, 'Dart'], [/^\s*flutter\s*:/im, 'Flutter']],
    tests: [[/^\s*flutter\s*:/im, 'Flutter widget/app tests (keep them in flutter test)']],
  },
  {
    file: 'mix.exs',
    stacks: [[null, 'Elixir'], [/:phoenix\b/, 'Phoenix']],
    tests: [[null, 'Elixir tests (keep them in ExUnit)']],
  },
  { file: 'rebar.config', stacks: [[null, 'Erlang']] },
  { file: 'build.sbt', stacks: [[null, 'Scala']], tests: [[null, 'Scala tests (keep them in ScalaTest / MUnit)']] },
  { file: /^(?:project\.clj|deps\.edn)$/, stacks: [[null, 'Clojure']] },
  { file: /^(?:stack\.yaml|cabal\.project|.+\.cabal)$/, stacks: [[null, 'Haskell']] },
  { file: 'dune-project', stacks: [[null, 'OCaml']] },
  { file: /^deno\.jsonc?$/, stacks: [[null, 'Deno']] },
  { file: 'build.zig', stacks: [[null, 'Zig']] },
  { file: 'project.godot', stacks: [[null, 'Godot']] },
  { file: 'projectversion.txt', stacks: [[/^m_EditorVersion:/m, 'Unity']] },
  { file: 'foundry.toml', stacks: [[null, 'Solidity (Foundry)']] },
];

function findManifest(lowerName) {
  return MANIFESTS.find((m) => (typeof m.file === 'string' ? m.file === lowerName : m.file.test(lowerName))) || null;
}

// Matched against dependency names (package.json) or manifest/compose text. Server databases first.
const DATABASES = [
  [/mysql|mariadb|myxql/i, 'MySQL'],
  [/postgres|postgrex|psycopg|asyncpg|npgsql|neondatabase|jackc\/pgx|lib\/pq\b|^pg$|^\s*gem\s+["']pg["']/im, 'PostgreSQL'],
  [/mongo(?:db|ose|id|-driver|engine|kit)|pymongo|image:\s*["']?mongo\b/i, 'MongoDB'],
  [/redis(?!t)/i, 'Redis'],
  [/mssql|sqlserver|sqlclient/i, 'SQL Server'],
  [/ojdbc|oracledb|cx_oracle|oracle\.manageddataaccess|godror/i, 'Oracle'],
  [/cassandra/i, 'Cassandra'],
  [/elasticsearch|opensearch/i, 'Elasticsearch / OpenSearch'],
  [/dynamodb/i, 'DynamoDB'],
  [/clickhouse/i, 'ClickHouse'],
  [/firestore|firebase[-_.]?(?:database|admin)|^firebase$/im, 'Firebase / Firestore'],
  [/supabase/i, 'Supabase'],
  [/sqlite|sqflite|androidx\.room/i, 'SQLite'],
  [/^(?:prisma|@prisma\/client|typeorm|sequelize|drizzle-orm|knex)$|\b(?:sqlalchemy|django\.db|peewee)\b/im, 'SQL ORM'],
  [/spring-boot-starter-data-jpa|hibernate|jdbc/i, 'SQL / JPA'],
];
// Not a database server of their own, so there is no "real engine" to name.
const NOT_AN_ENGINE = new Set(['SQL ORM', 'SQL / JPA', 'SQLite']);

module.exports = {
  CONNECT_TEMPLATES,
  DATABASES,
  NATIVE_LANGUAGES,
  NO_CONNECT_LANGUAGES,
  NOT_AN_ENGINE,
  NPM_STACKS,
  UNTESTED_CALLERS,
  findManifest,
  languageOf,
};
