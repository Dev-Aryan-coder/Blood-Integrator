'use strict';

// Looks inside functions for three mistakes that go wrong when two requests overlap or one is repeated.
// It matches text patterns; it does not understand or run the code, so every finding is a hint, not proof.

const MAX_LINE = 400;
const MAX_FUNCTION_LINES = 200;

const KINDS = {
  'check-then-create': 'checks first, then creates. Two requests at once can both pass the check, unless the database has a unique rule or a lock',
  'read-then-update': 'reads a value, changes it in memory, and saves it back. Two at once can lose one change',
  'repeatable-finish': 'marks something as finished and hands something out, without checking that it was not finished already. Running it twice may do it twice',
};

const NOT_A_NAME = /^(?:if|for|foreach|while|switch|catch|return|else|new|throw|synchronized|using|lock|do|try|when|await|yield|super|this|assert|function)$/;
const C_STYLE = /^\s*(?:@\w+(?:\([^)]*\))?\s+)*(?:[\w<>[\],.?]+\s+){1,8}(\w+)\s*\([^;=]*$/;
const HEADERS = {
  Java: [C_STYLE],
  'C#': [C_STYLE],
  Kotlin: [/\bfun\s+(?:<[^>]*>\s*)?(?:\w+\.)?(\w+)\s*\(/],
  JavaScript: [
    /\bfunction\b\s*\*?\s*(\w+)\s*\(/,
    /(?:^|[\s.])([\w$]+)\s*[:=]\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|\w+\s*=>)/,
    /\.((?:get|post|put|patch|delete)\(\s*['"`][^'"`]*['"`]).*(?:=>|function\b)/,
    /^\s*(?:(?:public|private|protected|static|async)\s+)*([\w$]+)\s*\([^)]*\)\s*(?::[^{]+)?\{\s*$/,
  ],
  Python: [/^\s*(?:async\s+)?def\s+(\w+)/],
  Ruby: [/^\s*def\s+(?:self\.)?(\w+[?!]?)/],
  PHP: [/\bfunction\s+&?(\w+)\s*\(/],
  Go: [/^func\s+(?:\([^)]*\)\s*)?(\w+)/],
};
HEADERS.TypeScript = HEADERS.JavaScript;

const SQL_READ = /\bSELECT\b.+\bFROM\b/i;
// cursor.fetchone(), $stmt->fetchColumn(): the answer to a query sent a line or two earlier.
const FETCH = /(?:\.|->)fetch(?:one|all|val|Column|All|Assoc|Object|_assoc|_row)?\s*\(/;
const SQL_INSERT = /\bINSERT\s+INTO\b/i;
// read: looks something up in a database. create: always makes a new row. save: may make a new row or change one.
const DATA = {
  Java: { read: /\w*(?:repo|repository|dao|mapper)\w*\s*\.\s*(?:find|exists|count|get|select)\w*\s*\(/i, create: /\w*(?:repo|repository|dao|mapper)\w*\s*\.\s*(?:insert|create|persist)\w*\s*\(|\b(?:em|entityManager)\.persist\(/i, save: /\w*(?:repo|repository|dao)\w*\s*\.\s*save\w*\s*\(/i },
  'C#': { read: /\.(?:Any|First|FirstOrDefault|Single|SingleOrDefault|Find|Count)(?:Async)?\s*\(/, create: /\w*(?:context|db|repo|repository)\w*(?:\.\w+)?\.(?:Add|Insert|Create)(?:Async)?\s*\(/i, save: /\.SaveChanges(?:Async)?\s*\(/ },
  JavaScript: { read: /\bawait\b.*\.(?:find|exists|count|aggregate|first)\w*\s*\(/, create: /\b(?:await|return)\b.*\.(?:create|insert)\w*\s*\(/, save: /\b(?:await|return)\b.*\.save\s*\(/ },
  Python: { read: /\.objects\b.*\.(?:filter|get|count|exists)\s*\(|\.query\b.*\.(?:filter|filter_by|get|first|count)\s*\(|\.(?:exists|scalar_one_or_none|find_one)\s*\(|\bsession\.(?:get|scalar|scalars|execute|query)\s*\(/, create: /\.objects\.create\s*\(|\bsession\.add\s*\(|\.insert_one\s*\(/, save: /\.save\s*\(/ },
  Ruby: { read: /\b[A-Z]\w*\.(?:find|find_by!?|exists\?|where|count)(?!\w)|\b\w+\.(?:exists\?|find_by!?)(?!\w)/, create: /\b[A-Z]\w*\.create!?(?!\w)|\b\w+\.create!/, save: /\.save!?(?:\s|$|\()/ },
  PHP: { read: /::(?:where|find|firstWhere|query)\w*\s*\(|->(?:findOneBy|findBy|find|exists|count)\w*\s*\(/, create: /::(?:create|insert)\s*\(|->(?:persist|insert)\s*\(/, save: /->save\s*\(/ },
  Go: { read: /\.(?:First|Find|Take|Count)\s*\(\s*&/, create: /\.Create\s*\(\s*&/, save: /\.Save\s*\(\s*&/ },
};
// Spring Data like Java, or the Exposed library: Table.select { }, Entity.findById(), Table.insert { }.
DATA.Kotlin = {
  read: new RegExp(`${DATA.Java.read.source}|\\b[A-Z]\\w*\\.(?:select|selectAll|find|findById)\\b`, 'i'),
  create: new RegExp(`${DATA.Java.create.source}|\\b[A-Z]\\w*\\.insert(?:AndGetId)?\\s*\\{`, 'i'),
  save: DATA.Java.save,
};
DATA.TypeScript = DATA.JavaScript;

// Writes a new value to an existing row without naming the object that was read.
const UPDATE = /\bUPDATE\b.+\bSET\b|\.update(?:!|_columns?|_attributes!?)?\s*\(/i;
// Saves every object changed so far, so the object itself is not named either.
const FLUSH = { 'C#': /\.SaveChanges(?:Async)?\s*\(/, PHP: /->flush\s*\(/, Python: /\bsession\.commit\s*\(/, Kotlin: /\btransaction\b/ };

// Something already protects the function, or the database does the work in one step.
const GUARD = /\b[sS]ynchronized\b|\bMutex\b|\.(?:lock|Lock|tryLock|withLock)\s*\(|\block\s*\(|@Lock\b|PESSIMISTIC|OPTIMISTIC|@Version\b|FOR\s+UPDATE|select_for_update|with_for_update|forUpdate\s*\(|lockForUpdate|insertIgnore|insert_all|on_?[cC]onflict|with_lock|lock!|SERIALIZABLE|Serializable|ON\s+CONFLICT|ON\s+DUPLICATE|INSERT\s+IGNORE|upsert|find_?[oO]r_?[cC]reate|get_or_create|first_?[oO]r_?[cC]reate|create_or_find_by|update_?[oO]r_?[cC]reate|IntegrityError|DataIntegrityViolation|DbUpdate\w*Exception|RecordNotUnique/;

const IF = /^\s*(?:\}\s*)?(?:else\s+)?(?:if|unless|elif|elsif)\b/;
const TRAILING_IF = /\b(?:return|raise|next)\b.*\b(?:if|unless)\b/; // Ruby: return if Model.exists?(...)
const EXITS = /\b(?:return|throw|raise|abort|panic|next|continue)\b|\bres\.\w+\(/;
const FOUND = /\bnull\s*!==?\s*[\w$]|(?:!==?)\s*(?:null|nil|undefined|0)\b|\bis\s+not\s+(?:None|null)|!\s*[\w$.>()-]*(?:isEmpty\b|empty\s*\()|isPresent\b|>=?\s*[\w$"']|\.(?:present|any)\?/;
const MISSING = /\bnull\s*===?\s*[\w$]|(?:===?)\s*(?:null|nil|undefined|0)\b|\bis\s+(?:None|null)\b|\bisEmpty\b|\bempty\s*\(|!\s*[\w$(]|\bnot\b|\bunless\b|\.(?:nil|blank|empty)\?|<=?\s*[\w$]/;

const FINISH = /(?:set_?status\s*\(|\bstatus\s*(?:=(?!=)|:)).*\b(?:completed?|finished|paid|closed|settled|refunded|redeemed|delivered)\b/i;
// UPDATE ... SET status = 'DONE' WHERE ... AND status <> 'DONE': the database lets only the first one through.
const FINISH_ONCE = /\bSET\b.+\bWHERE\b.+\bstatus\b/i;
const HAND_OUT = /\b(?:[aA]ward|[pP]ay|[pP]ayout|[rR]efund|[cC]redit|[cC]harge|[dD]educt|[tT]ransfer|[rR]edeem|[gG]rant)(?:_\w+|[A-Z]\w*)?!?\s*\(/;

const indentOf = (line) => line.length - line.trimStart().length;
const withoutStrings = (line) => line.replace(/"[^"]*"|'[^']*'|`[^`]*`/g, '""');
const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function cleanLines(text, language) {
  const comment = language === 'Python' || language === 'Ruby' ? /^\s*#/ : /^\s*(?:\/\/|\/\*|\*(?:\s|\/|$)|#(?!\[))/;
  const lines = text.split(/\r\n|\n|\r/).map((line) => {
    if (line.length > MAX_LINE) return ''; // Minified or generated; also keeps the patterns below fast.
    return comment.test(line) ? '' : line.replace(/\t/g, '    ');
  });
  // "x = db.Rows" + ".First(...)" on the next line is one statement, so move it up. Line numbers stay the same.
  let last = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    const continues = last >= 0 && (/^(?:\??\.|->)\w/.test(trimmed) || (lines[last].endsWith('(') && /^[@$]?["'`]/.test(trimmed)));
    if (continues && lines[last].length + trimmed.length <= MAX_LINE) {
      lines[last] += trimmed;
      lines[i] = '';
    } else {
      last = i;
    }
  }
  return lines;
}

function headerName(line, language) {
  for (const re of HEADERS[language]) {
    const match = re.exec(line);
    if (match && !NOT_A_NAME.test(match[1]) && !/^\s*(?:return|throw|new|else|await)\b|\b(?:class|record|struct|interface|enum)\s/.test(line)) return match[1];
  }
  return null;
}

// Functions found by indentation: a header line, then everything indented deeper than it.
function splitFunctions(lines, language) {
  const functions = [];
  for (let i = 0; i < lines.length; i += 1) {
    const name = lines[i] && headerName(lines[i], language);
    if (!name) continue;
    const base = indentOf(lines[i]);
    let end = i + 1;
    while (end < lines.length && end - i < MAX_FUNCTION_LINES) {
      const trimmed = lines[end].trim();
      if (trimmed && indentOf(lines[end]) <= base && trimmed !== '{' && !trimmed.startsWith(')')) break;
      end += 1;
    }
    if (end - i < 3) continue;
    functions.push({ name, start: i, lines: lines.slice(i, end) });
    i = end - 1;
  }
  return functions;
}

// Names that hold the result of a lookup on this line.
function resultNames(line) {
  const names = [];
  const code = withoutStrings(line);
  const unpacked = /\b(?:const|let|var|val)\s*([[({][^=]*[\])}])\s*=/.exec(code);
  if (unpacked) for (const [, name] of unpacked[1].matchAll(/(\w+)\s*[,\])}]/g)) names.push(name);
  const assigned = unpacked ? null : /(\$?\w+)\s*(?::=|=)(?![=>])/.exec(code);
  if (assigned && !/^(?:err|error)$/i.test(assigned[1])) names.push(assigned[1]);
  for (const [, name] of line.matchAll(/&(\w+)/g)) names.push(name);
  return names;
}

// Go reads in two steps: row := db.QueryRow(...), then row.Scan(&value).
function namesRead(lines, at) {
  const names = resultNames(lines[at]);
  for (const line of lines.slice(at + 1, at + 4)) {
    if (/\.Scan\s*\(/.test(line) && mentions(line, names)) names.push(...[...line.matchAll(/&(\w+)/g)].map((m) => m[1]));
  }
  return names;
}

const readsData = (line, data) => data.read.test(line) || SQL_READ.test(line) || FETCH.test(line);

// The condition must ask whether a row exists or how many there are. "user.getRole() != ADMIN" asks something else.
const EXISTENCE = '(?:\\s*(?:[!=]==?|[<>]=?|\\)|&&|\\|\\||:|\\{|$)|\\s+is\\b|\\s*\\.\\s*(?:isEmpty|isNotEmpty|isPresent|size|length|count|Count|Any|contains|containsKey|includes|exists|present\\?|any\\?|blank\\?|nil\\?|empty\\?|stream\\(\\)\\s*\\.\\s*anyMatch))';
// For a counted result, "rows[0].n >= max" is a question about how many there are too.
const comparesCount = (line, names) => names.some((name) => new RegExp(`(?<![\\w$.])${escapeRe(name)}(?:\\[\\d+\\]|(?:\\.|->)\\w+)*\\s*(?:[<>]=?)`).test(line));
const asksExistence = (line, names) => names.some((name) => new RegExp(`(?<![\\w$.])${escapeRe(name)}${EXISTENCE}`).test(line));

const mentions = (line, names) => names.some((name) => new RegExp(`(?<![\\w$])${escapeRe(name)}(?![\\w])`).test(line));

function makesNewRow(lines, at, data) {
  if (data.create.test(lines[at]) || SQL_INSERT.test(lines[at])) return true;
  if (!data.save.test(lines[at])) return false;
  const arg = /save\w*\s*\(\s*&?(new\s+\w+|[A-Z]\w*\s*\(|\$?\w+)/.exec(lines[at]);
  const receiver = /(\$?\w+)(?:\.|->)save\b/.exec(lines[at]);
  if (arg && /^(?:new\s|[A-Z]\w*\s*\()/.test(arg[1])) return true;
  const names = [arg && arg[1], receiver && receiver[1]].filter(Boolean);
  return names.some((name) => {
    const made = new RegExp(`(?<![\\w])${escapeRe(name)}\\s*(?::=|=)\\s*&?(?:new\\s+\\w|[A-Z]\\w*(?:\\.new\\b|\\s*[({])|[\\w.$]+\\.create\\s*\\()`);
    return lines.slice(0, at).some((line) => made.test(line));
  });
}

function checkThenCreate(lines, data, language) {
  for (let r = 1; r < lines.length; r += 1) {
    if (!readsData(lines[r], data)) continue;
    const names = namesRead(lines, r);
    const counted = /count/i.test(lines[r]);
    for (let c = r; c < lines.length; c += 1) {
      const line = lines[c];
      const trailing = TRAILING_IF.test(line) && !IF.test(line);
      if (!IF.test(line) && !trailing) continue;
      const goErr = language === 'Go' && /\berr\s*([!=]=)\s*nil/.exec(line);
      if (goErr && goErr[1] === '!=') continue;
      if (c !== r && !goErr && !asksExistence(line, names) && !(counted && comparesCount(line, names))) continue;
      // Without lambda arrows, so "t => t.Id" is not read as "greater than".
      const condition = (trailing ? line.slice(line.search(/\b(?:if|unless)\b/)) : line).replace(/[=-]>/g, '  ');
      const whenFound = Boolean(goErr) || FOUND.test(condition) || !MISSING.test(condition);
      const base = indentOf(line);
      let blockEnd = c + 1;
      while (blockEnd < lines.length && (!lines[blockEnd].trim() || lines[blockEnd].trim() === '{' || indentOf(lines[blockEnd]) > base)) blockEnd += 1;
      if (whenFound) {
        // "Already there? Leave." and then a new row is made further down.
        if (!lines.slice(c, Math.min(blockEnd, c + 8)).some((l) => EXITS.test(l))) continue;
        for (let s = blockEnd; s < lines.length; s += 1) if (makesNewRow(lines, s, data)) return true;
      } else {
        // "Not there? Make one."
        for (let s = c; s < blockEnd; s += 1) if (makesNewRow(lines, s, data)) return true;
      }
    }
  }
  return false;
}

// SELECT credits, then credits - amount, then UPDATE ... SET credits = <that number>.
function computesThenUpdates(lines, data) {
  for (let r = 1; r < lines.length; r += 1) {
    if (!readsData(lines[r], data)) continue;
    const names = namesRead(lines, r);
    const rest = lines.slice(r + 1);
    const math = names.map((name) => new RegExp(`(?<![\\w$.])${escapeRe(name)}(?:\\[\\w+\\]|(?:\\.|->)\\w+)*\\s*[+-](?![+\\->])=?\\s*[\\w$@(]`));
    if (rest.some((l) => math.some((re) => re.test(withoutStrings(l)))) && rest.some((l) => UPDATE.test(l))) return true;
  }
  return false;
}

function readThenUpdate(lines, data, language) {
  for (let i = 1; i < lines.length; i += 1) {
    const setter = /(\$?\w+)(?:\.|->)set(\w+)\(\s*\1(?:\.|->)(?:get|is)\2\(\)\s*[+-]/.exec(lines[i]);
    const field = /(\$?\w+)(?:\.|->)(\w+)\s*(?:[+-]=|=\s*\1(?:\.|->)\2\s*[+-])/.exec(lines[i]);
    const object = setter ? setter[1] : field && field[1];
    if (!object || /^\$?(?:this|self)$/.test(object) || /\bF\(/.test(lines[i])) continue;
    // The object must come from the database in this same function.
    const loaded = lines.slice(1, i).some((l) => readsData(l, data) && resultNames(l).includes(object));
    if (!loaded) continue;
    if (lines.slice(i + 1).some((l) => data.save.test(l) && mentions(l, [object]))) return true;
    if (FLUSH[language] && lines.some((l) => FLUSH[language].test(l))) return true;
  }
  return computesThenUpdates(lines, data);
}

function repeatableFinish(lines) {
  const at = lines.findIndex((line, i) => i > 0 && FINISH.test(line) && (!IF.test(line) || /\bUPDATE\b/.test(line)));
  if (at < 0 || FINISH_ONCE.test(lines[at])) return false;
  if (lines.slice(1, at).some((line) => IF.test(line) && /status(?!\s*\()|complete|finish|paid|closed|settled|refunded|redeemed|delivered/i.test(line))) return false;
  return lines.some((line, i) => i > 0 && HAND_OUT.test(line));
}

// Seeding data once at startup is not a race between users.
const STARTUP = /^(?:run|main|seed\w*|init\w*|initialize\w*|setUp|onApplicationEvent)$/i;
// Cheap test that skips most files before any real work.
const WRITES = /save|create|insert|persist|\.Add|status/i;

const RACE_LANGUAGES = new Set(Object.keys(DATA));

// Returns [{ kind, name, line }] with 1-based line numbers, at most one per function.
function findRaces(text, language) {
  if (!RACE_LANGUAGES.has(language) || !WRITES.test(text)) return [];
  const data = DATA[language];
  const findings = [];
  const lines = cleanLines(text, language);
  for (const fn of splitFunctions(lines, language)) {
    if (STARTUP.test(fn.name)) continue;
    const before = lines.slice(Math.max(0, fn.start - 4), fn.start).filter((l) => /^\s*[@[]/.test(l));
    if ([...before, ...fn.lines].some((line) => GUARD.test(line))) continue;
    let kind = null;
    if (checkThenCreate(fn.lines, data, language)) kind = 'check-then-create';
    else if (readThenUpdate(fn.lines, data, language)) kind = 'read-then-update';
    else if (repeatableFinish(fn.lines)) kind = 'repeatable-finish';
    if (kind) findings.push({ kind, name: fn.name, line: fn.start + 1 });
  }
  return findings;
}

module.exports = { KINDS, RACE_LANGUAGES, findRaces };
