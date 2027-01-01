'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { findRaces } = require('../lib/races.cjs');
const { scanProject } = require('../lib/scan.cjs');
const { formatReport } = require('../lib/report.cjs');

const kinds = (code, language) => findRaces(code, language).map((f) => `${f.kind}:${f.name}`);

// Same mistake, different languages: look for a row, decide, then add one. Two requests can both pass the check.
const CHECK_THEN_CREATE = {
  Java: `
class S {
  public Registration register(Long tournamentId, Long teamId) {
    List<Registration> existing = registrationRepo.findByTournamentIdAndTeamId(tournamentId, teamId);
    if (existing != null && !existing.isEmpty()) {
      return existing.get(0);
    }
    Registration reg = new Registration();
    reg.setTeamId(teamId);
    return registrationRepo.save(reg);
  }
}`,
  Kotlin: `
class S {
    fun register(teamId: Long): Registration {
        if (registrationRepository.existsByTeamId(teamId)) {
            throw IllegalStateException("taken")
        }
        return registrationRepository.save(Registration(teamId))
    }
}`,
  'C#': `
class S
{
    public async Task Register(int teamId)
    {
        var existing = await _context.Registrations.FirstOrDefaultAsync(r => r.TeamId == teamId);
        if (existing != null)
        {
            return;
        }
        _context.Registrations.Add(new Registration { TeamId = teamId });
        await _context.SaveChangesAsync();
    }
}`,
  JavaScript: `
async function register(req, res) {
  const existing = await Registration.findOne({ teamId: req.body.teamId });
  if (existing) return res.status(409).end();
  await Registration.create({ teamId: req.body.teamId });
  res.status(201).end();
}`,
  TypeScript: `
export const register = async (teamId: string) => {
  const count = await prisma.registration.count({ where: { slotId } });
  if (count >= 10) {
    throw new Error('full');
  }
  return await prisma.registration.create({ data: { teamId } });
};`,
  Python: `
def register(team_id):
    if Registration.objects.filter(team_id=team_id).exists():
        raise ValueError("taken")
    Registration.objects.create(team_id=team_id)
`,
  PHP: `<?php
class S {
    public function register($teamId) {
        $existing = Registration::where('team_id', $teamId)->first();
        if (!$existing) {
            Registration::create(['team_id' => $teamId]);
        }
    }
}`,
  Ruby: `
class S
  def register(team_id)
    return if Registration.exists?(team_id: team_id)
    Registration.create!(team_id: team_id)
  end
end`,
  Go: `package s

func (s *S) Register(ctx context.Context, teamID int) error {
	var count int
	err := s.db.QueryRow("SELECT COUNT(*) FROM registrations WHERE team_id = ?", teamID).Scan(&count)
	if err != nil {
		return err
	}
	if count > 0 {
		return ErrTaken
	}
	_, err = s.db.Exec("INSERT INTO registrations (team_id) VALUES (?)", teamID)
	return err
}`,
};

for (const [language, code] of Object.entries(CHECK_THEN_CREATE)) {
  test(`finds "check, then create" in ${language}`, () => {
    const [found, ...rest] = findRaces(code, language);
    assert.ok(found, 'expected a finding');
    assert.equal(found.kind, 'check-then-create');
    assert.match(found.name, /^register$/i);
    assert.equal(rest.length, 0);
    const line = code.split('\n')[found.line - 1];
    assert.match(line, /regist/i, `line ${found.line} should point at the function: ${line}`);
  });
}

// Read a number, change it in memory, save it back. Two at once lose one change.
const READ_THEN_UPDATE = {
  Java: 'class S {\n  void award(Long id, int xp) {\n    PlayerXP p = xpRepo.findByPlayerId(id);\n    p.setTotalXp(p.getTotalXp() + xp);\n    xpRepo.save(p);\n  }\n}',
  JavaScript: 'async function award(id) {\n  const p = await Product.findById(id);\n  p.stock -= 1;\n  await p.save();\n}',
  Python: 'def award(id):\n    p = Product.objects.get(id=id)\n    p.stock = p.stock - 1\n    p.save()\n',
  PHP: '<?php\nfunction award($id) {\n    $p = Product::find($id);\n    $p->stock -= 1;\n    $p->save();\n}',
  Ruby: 'def award(id)\n  p = Product.find(id)\n  p.stock -= 1\n  p.save!\nend',
  'C#': 'class S\n{\n    public void Award(int id)\n    {\n        var p = _context.Products.Find(id);\n        p.Stock -= 1;\n        _context.SaveChanges();\n    }\n}',
};

for (const [language, code] of Object.entries(READ_THEN_UPDATE)) {
  test(`finds "read, change, save back" in ${language}`, () => {
    assert.deepEqual(kinds(code, language).map((k) => k.toLowerCase()), ['read-then-update:award']);
  });
}

test('finds a finishing step that hands out rewards without checking it already ran', () => {
  const code = `class S {
  public void completeTournament(Long id) {
    Tournament t = tournamentRepo.findById(id).orElse(null);
    if (t == null) return;
    t.setStatus(TournamentStatus.COMPLETED);
    tournamentRepo.save(t);
    for (Result r : results) {
      awardXpToPlayer(r.getPlayerId(), 500);
    }
  }
}`;
  assert.deepEqual(kinds(code, 'Java'), ['repeatable-finish:completeTournament']);
  const guarded = code.replace('if (t == null) return;', 'if (t == null || t.getStatus() == TournamentStatus.COMPLETED) return;');
  assert.deepEqual(kinds(guarded, 'Java'), []);
});

test('stays quiet about code that is safe or unrelated', () => {
  const safe = {
    'plain update of one row': ['Java', 'class S {\n  void rename(Long id, String n) {\n    User u = userRepo.findById(id).orElse(null);\n    if (u == null) return;\n    u.setName(n);\n    userRepo.save(u);\n  }\n}'],
    'parent must exist': ['Java', 'class S {\n  void add(Long id) {\n    Team t = teamRepo.findById(id).orElse(null);\n    if (t == null) {\n      throw new NotFound();\n    }\n    Member m = new Member();\n    memberRepo.save(m);\n  }\n}'],
    'row lock': ['Python', 'def take(id):\n    p = Product.objects.select_for_update().get(id=id)\n    p.stock -= 1\n    p.save()\n'],
    'database does the math': ['Python', "def take(id):\n    p = Product.objects.get(id=id)\n    p.stock = F('stock') - 1\n    p.save()\n"],
    'upsert': ['JavaScript', 'async function put(id) {\n  const a = await X.findOne({ id });\n  if (a) return a;\n  await X.upsert({ id });\n}'],
    'get_or_create': ['Python', 'def put(id):\n    a, made = X.objects.get_or_create(id=id)\n    if made:\n        a.save()\n'],
    'synchronized': ['Java', CHECK_THEN_CREATE.Java.replace('public Registration', 'public synchronized Registration')],
    'plain arrays': ['JavaScript', 'function pick(list) {\n  const a = list.find((x) => x.id === 1);\n  if (a) return a;\n  list.push({ id: 1 });\n}'],
    'check and insert in different functions': ['JavaScript', 'async function a() {\n  const x = await X.findOne({});\n  if (x) return x;\n}\n\nasync function b() {\n  await X.create({});\n}'],
    'only in a comment': ['Java', CHECK_THEN_CREATE.Java.split('\n').map((l) => `// ${l}`).join('\n')],
    'status check by another name': ['Java', 'class S {\n  void finish(Order o) {\n    if (o.isCompleted()) return;\n    o.setStatus(Status.COMPLETED);\n    creditPoints(o);\n  }\n}'],
    'role check on a loaded user': ['Java', 'class S {\n  void add(Long id) {\n    User u = userRepo.findById(id).orElseThrow();\n    if (u.getRole() != Role.TEACHER) {\n      throw new Denied();\n    }\n    Task t = new Task();\n    taskRepo.save(t);\n  }\n}'],
    'status check on a loaded row': ['Java', 'class S {\n  void log(Long id) {\n    Referral r = referralRepo.findById(id).orElseThrow();\n    if (r.getState() != State.OPEN) {\n      return;\n    }\n    History h = new History();\n    historyRepo.save(h);\n  }\n}'],
    'startup seeding': ['Java', 'class S {\n  public void run(String... args) {\n    if (!userRepo.existsByEmail("a")) {\n      userRepo.save(new User("a"));\n    }\n  }\n}'],
    'nothing at all': ['Java', ''],
  };
  for (const [label, [language, code]] of Object.entries(safe)) assert.deepEqual(kinds(code, language), [], label);
  assert.deepEqual(findRaces(CHECK_THEN_CREATE.Java, 'Lua'), [], 'a language it does not know');
});

test('finds a capacity check, and a limit check through a collection', () => {
  assert.deepEqual(kinds('class S {\n  void add(Long box) {\n    int n = itemDAO.countByBoxId(box);\n    if (n >= 10) {\n      throw new Full();\n    }\n    Item i = new Item();\n    itemDAO.insert(i);\n  }\n}', 'Java'), ['check-then-create:add']);
  assert.deepEqual(kinds('class S {\n  void addType(Long id, String t) {\n    if (typeDAO.getTypesFor(id).contains(t)) {\n      return;\n    }\n    typeDAO.insert(new Type(t));\n  }\n}', 'Java'), ['check-then-create:addType']);
});

test('copes with Windows line endings, tabs, and very long or broken files', () => {
  assert.equal(findRaces(CHECK_THEN_CREATE.Java.replace(/\n/g, '\r\n').replace(/ {2}/g, '\t'), 'Java').length, 1);
  const started = Date.now();
  findRaces(`${'a('.repeat(100000)}\n${'if (x.find(y '.repeat(20000)}`, 'JavaScript');
  findRaces('x\n'.repeat(100000), 'Python');
  findRaces(`${' '.repeat(200000)}x`, 'Java');
  assert.ok(Date.now() - started < 3000, `took ${Date.now() - started} ms`);
});

function withProject(files, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bloody-code-races-'));
  try {
    for (const [rel, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), text);
    }
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('--check reports races from the code even when no file name gives a hint', () => {
  withProject({ 'pom.xml': 'spring-boot', 'src/TournamentService.java': CHECK_THEN_CREATE.Java }, (dir) => {
    const res = scanProject(dir);
    assert.equal(res.verdict.code, 'maybe');
    assert.match(res.verdict.summary, /1 possible race/);
    assert.equal(res.candidates.races.total, 1);
    assert.equal(res.candidates.races.items[0].file, 'src/TournamentService.java');
    const text = formatReport(res);
    assert.match(text, /src\/TournamentService\.java:3 register/);
    assert.match(text, /--add spec/);
    assert.match(text, /not proof/i);
  });
});

test('--check does not look for races in tests or in security files', () => {
  withProject({ 'src/AuthService.java': CHECK_THEN_CREATE.Java, 'src/RegisterTest.java': CHECK_THEN_CREATE.Java, 'src/Ok.java': 'class Ok {}' }, (dir) => {
    const res = scanProject(dir);
    assert.equal(res.candidates.races.total, 0);
    assert.equal(res.doNotUseBlood.total, 1);
  });
});
