export const maxInhaleMs = 2000;
const baselineMg = 8;

// Fractions of the original paper length. Passive burn continues during a draw.
export function passiveBurn(elapsedMs, progress = 0) {
  // Leave the last 1% for an actual draw. Waiting alone must never finish a round.
  return Math.min(elapsedMs / 150000, Math.max(0, 0.99 - progress));
}

// Game tuning only. The 8 mg design keeps the original 24.5 s active rate.
export function inhaleBurn(elapsedMs, tarMg) {
  const mg = Number.isFinite(tarMg) && tarMg > 0 ? tarMg : baselineMg;
  return elapsedMs / 24500 * (baselineMg / mg);
}

export function fullDrawPercent(tarMg) {
  return ((passiveBurn(maxInhaleMs) + inhaleBurn(maxInhaleMs, tarMg)) * 100).toFixed(1);
}
