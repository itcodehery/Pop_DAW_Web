export const NOTE_ROOTS = [
  'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B',
] as const;

export interface ScaleDef {
  id: string;
  label: string;
  /** Semitone offsets from root (0..11) */
  intervals: number[];
}

export const SCALES: ScaleDef[] = [
  { id: 'major', label: 'Major', intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', label: 'Minor', intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'harmonic_minor', label: 'Harmonic Minor', intervals: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'melodic_minor', label: 'Melodic Minor', intervals: [0, 2, 3, 5, 7, 9, 11] },
  { id: 'dorian', label: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', label: 'Phrygian', intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lydian', label: 'Lydian', intervals: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydian', label: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'locrian', label: 'Locrian', intervals: [0, 1, 3, 5, 6, 8, 10] },
  { id: 'maj_pent', label: 'Major Pentatonic', intervals: [0, 2, 4, 7, 9] },
  { id: 'min_pent', label: 'Minor Pentatonic', intervals: [0, 3, 5, 7, 10] },
  { id: 'blues', label: 'Blues', intervals: [0, 3, 5, 6, 7, 10] },
  { id: 'whole_tone', label: 'Whole Tone', intervals: [0, 2, 4, 6, 8, 10] },
  { id: 'diminished', label: 'Diminished (HW)', intervals: [0, 1, 3, 4, 6, 7, 9, 10] },
  { id: 'chromatic', label: 'Chromatic', intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];

export function getScaleDef(scaleId: string): ScaleDef {
  return SCALES.find((s) => s.id === scaleId) ?? SCALES[0];
}

export function isPitchInScale(pitch: number, rootIndex: number, scaleId: string): boolean {
  const scale = getScaleDef(scaleId);
  const rel = ((pitch - rootIndex) % 12 + 12) % 12;
  return scale.intervals.includes(rel);
}

export function snapPitchToScale(pitch: number, rootIndex: number, scaleId: string): number {
  if (isPitchInScale(pitch, rootIndex, scaleId)) return pitch;
  for (let d = 1; d <= 6; d++) {
    if (pitch - d >= 0 && isPitchInScale(pitch - d, rootIndex, scaleId)) return pitch - d;
    if (pitch + d <= 127 && isPitchInScale(pitch + d, rootIndex, scaleId)) return pitch + d;
  }
  return pitch;
}
