const Tournament = require('./models/Tournament');
const Registration = require('./models/Registration');
const PlayerXP = require('./models/PlayerXP');
const Match = require('./models/Match');

exports.registerTeam = async (req, res) => {
  const { id } = req.params;
  const { teamId } = req.body;
  const existing = await Registration.findOne({ tournamentId: id, teamId });
  if (existing) {
    return res.status(200).json(existing);
  }
  const reg = new Registration({ tournamentId: id, teamId, status: 'PENDING' });
  await reg.save();
  res.status(201).json(reg);
};

exports.completeTournament = async (req, res) => {
  const tournament = await Tournament.findById(req.params.id);
  if (!tournament) return res.status(404).end();
  tournament.status = 'COMPLETED';
  await tournament.save();
  const regs = await Registration.find({ tournamentId: tournament._id, status: 'APPROVED' });
  for (const reg of regs) {
    await awardPoints(reg.playerId, 100);
  }
  res.json({ status: 'COMPLETED' });
};

async function awardXp(playerId, amount) {
  const xp = await PlayerXP.findOne({ playerId });
  xp.total += amount;
  await xp.save();
}

exports.renameTournament = async (req, res) => {
  const tournament = await Tournament.findById(req.params.id);
  if (!tournament) {
    return res.status(404).end();
  }
  tournament.name = req.body.name;
  await tournament.save();
  res.json(tournament);
};

exports.scheduleMatch = async (req, res) => {
  const tournament = await Tournament.findById(req.params.id);
  if (!tournament) {
    return res.status(404).end();
  }
  const match = await Match.create({ tournamentId: tournament._id, round: req.body.round });
  res.status(201).json(match);
};

exports.registerSafely = async (req, res) => {
  const reg = await Registration.findOneAndUpdate(
    { tournamentId: req.params.id, teamId: req.body.teamId },
    { $setOnInsert: { status: 'PENDING' } },
    { upsert: true, new: true },
  );
  res.status(201).json(reg);
};
