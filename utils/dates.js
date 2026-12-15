const IST = 5.5 * 60 * 60 * 1000;

function istDay(offsetDays) {
  return new Date(Date.now() + IST + (offsetDays || 0) * 86400000).toISOString().slice(0, 10);
}

function istMonday() {
  const d = new Date(Date.now() + IST);
  const dow = (d.getUTCDay() + 6) % 7;          // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

module.exports = { istDay, istMonday };