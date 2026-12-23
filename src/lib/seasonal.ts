export type SeasonalEffect = 'snow' | 'fireworks' | null;

export function seasonalEffectFor(date = new Date()): SeasonalEffect {
  if (date.getMonth() !== 11) return null;
  return date.getDate() === 31 ? 'fireworks' : 'snow';
}
