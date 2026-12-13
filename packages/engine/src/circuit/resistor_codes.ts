export interface ResistorBandColor {
  name: string;
  digit: number;
  hex: string;
  multiplierPow: number;
}

export const EIA_BAND_COLORS: ResistorBandColor[] = [
  { name: 'Black', digit: 0, hex: '#111827', multiplierPow: 0 },
  { name: 'Brown', digit: 1, hex: '#78350f', multiplierPow: 1 },
  { name: 'Red', digit: 2, hex: '#dc2626', multiplierPow: 2 },
  { name: 'Orange', digit: 3, hex: '#f97316', multiplierPow: 3 },
  { name: 'Yellow', digit: 4, hex: '#eab308', multiplierPow: 4 },
  { name: 'Green', digit: 5, hex: '#16a34a', multiplierPow: 5 },
  { name: 'Blue', digit: 6, hex: '#2563eb', multiplierPow: 6 },
  { name: 'Violet', digit: 7, hex: '#9333ea', multiplierPow: 7 },
  { name: 'Grey', digit: 8, hex: '#6b7280', multiplierPow: 8 },
  { name: 'White', digit: 9, hex: '#f8fafc', multiplierPow: 9 },
];

export interface FourBandCode {
  band1: number;
  band2: number;
  multiplierPow: number;
  tolerancePct: 1 | 2 | 5 | 10;
}

export function encodeOhmsTo4Band(ohms: number): FourBandCode {
  const safe = Math.max(1, Math.round(ohms));
  const str = String(safe);
  if (str.length === 1) {
    return { band1: 0, band2: safe, multiplierPow: 0, tolerancePct: 5 };
  }
  const band1 = Number(str[0]);
  const band2 = Number(str[1]);
  const multiplierPow = Math.max(0, Math.min(7, str.length - 2));
  return { band1, band2, multiplierPow, tolerancePct: 5 };
}

export function decode4BandToOhms(code: FourBandCode): number {
  return (code.band1 * 10 + code.band2) * Math.pow(10, code.multiplierPow);
}

export function validate4BandAgainstOhms(
  code: FourBandCode,
  targetOhms: number,
  toleranceFraction = 0.05,
): { matched: boolean; decodedOhms: number; errorFraction: number } {
  const decodedOhms = decode4BandToOhms(code);
  const errorFraction = targetOhms > 0 ? Math.abs(decodedOhms - targetOhms) / targetOhms : 1;
  return {
    matched: errorFraction <= toleranceFraction,
    decodedOhms,
    errorFraction,
  };
}
