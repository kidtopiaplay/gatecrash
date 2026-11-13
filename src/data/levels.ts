// The road: 25 levels in five regions (design §5, §B). A typed row per level. Banner
// numbers are never authored — they are generated for the live count as each pair rises.

export type RegionId = 'meadow' | 'seaside' | 'hills' | 'snow' | 'sky';
export type Feature = 'pots' | 'sliders' | 'bridges' | 'forks';
/** s small, m medium, b big (go around), p paint pot. */
export type BlockLetter = 's' | 'm' | 'b' | 'p';

export interface LevelRow {
  id: number;
  region: RegionId;
  /** Number of banner decisions on the road (sets its length: ~10 s each). */
  gates: number;
  /** Block template pool; the level seed draws each stretch's blocks from it. */
  blocks: string;
  features: Feature[];
  seed: number;
  picture: string;
}

export const REGIONS: readonly RegionId[] = ['meadow', 'seaside', 'hills', 'snow', 'sky'];

export const LEVELS: LevelRow[] = [
  { id: 1, region: 'meadow', gates: 3, blocks: 'ssm', features: [], seed: 101, picture: 'whale' },
  { id: 2, region: 'meadow', gates: 3, blocks: 'ssmm', features: [], seed: 202, picture: 'sunflower' },
  { id: 3, region: 'meadow', gates: 4, blocks: 'smmb', features: [], seed: 303, picture: 'tree' },
  { id: 4, region: 'meadow', gates: 4, blocks: 'smmb', features: [], seed: 404, picture: 'ladybug' },
  { id: 5, region: 'meadow', gates: 5, blocks: 'smmbb', features: [], seed: 505, picture: 'house' },
  { id: 6, region: 'seaside', gates: 4, blocks: 'ssmb', features: ['pots'], seed: 606, picture: 'lighthouse' },
  { id: 7, region: 'seaside', gates: 4, blocks: 'smmb', features: ['pots', 'sliders'], seed: 707, picture: 'sailboat' },
  { id: 8, region: 'seaside', gates: 5, blocks: 'smmb', features: ['sliders'], seed: 808, picture: 'fish' },
  { id: 9, region: 'seaside', gates: 5, blocks: 'smbb', features: ['pots', 'sliders'], seed: 909, picture: 'crab' },
  { id: 10, region: 'seaside', gates: 5, blocks: 'smmbb', features: ['pots', 'sliders'], seed: 1010, picture: 'starfish' },
  { id: 11, region: 'hills', gates: 4, blocks: 'ssmb', features: ['bridges'], seed: 1111, picture: 'balloon' },
  { id: 12, region: 'hills', gates: 5, blocks: 'smmb', features: ['bridges', 'pots'], seed: 1212, picture: 'windmill' },
  { id: 13, region: 'hills', gates: 5, blocks: 'smmb', features: ['bridges', 'sliders'], seed: 1313, picture: 'mountain' },
  { id: 14, region: 'hills', gates: 5, blocks: 'smbb', features: ['bridges', 'pots'], seed: 1414, picture: 'castle' },
  { id: 15, region: 'hills', gates: 5, blocks: 'smmbb', features: ['bridges', 'pots', 'sliders'], seed: 1515, picture: 'snail' },
  { id: 16, region: 'snow', gates: 4, blocks: 'ssmb', features: ['forks'], seed: 1616, picture: 'snowman' },
  { id: 17, region: 'snow', gates: 5, blocks: 'smmb', features: ['forks', 'pots'], seed: 1717, picture: 'penguin' },
  { id: 18, region: 'snow', gates: 5, blocks: 'smmb', features: ['forks', 'bridges'], seed: 1818, picture: 'igloo' },
  { id: 19, region: 'snow', gates: 5, blocks: 'smbb', features: ['forks', 'sliders'], seed: 1919, picture: 'pine' },
  { id: 20, region: 'snow', gates: 5, blocks: 'smmbb', features: ['forks', 'pots', 'bridges'], seed: 2020, picture: 'mitten' },
  { id: 21, region: 'sky', gates: 5, blocks: 'smmb', features: ['pots', 'sliders'], seed: 2121, picture: 'rocket' },
  { id: 22, region: 'sky', gates: 5, blocks: 'smmb', features: ['bridges', 'forks'], seed: 2222, picture: 'rainbow' },
  { id: 23, region: 'sky', gates: 5, blocks: 'smbb', features: ['pots', 'sliders', 'forks'], seed: 2323, picture: 'kite' },
  { id: 24, region: 'sky', gates: 5, blocks: 'smmbb', features: ['bridges', 'sliders', 'pots'], seed: 2424, picture: 'bird' },
  { id: 25, region: 'sky', gates: 5, blocks: 'smmbb', features: ['pots', 'sliders', 'bridges', 'forks'], seed: 2525, picture: 'moon' },
];

export function levelById(id: number): LevelRow {
  const row = LEVELS[id - 1];
  if (!row || row.id !== id) throw new Error(`unknown level ${id}`);
  return row;
}
