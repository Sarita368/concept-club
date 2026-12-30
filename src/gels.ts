/**
 * Lighting colours. Each look pairs the overhead rig (a) with the floor lights (b),
 * and the liquid uses both. Avoid reds for b: red liquid on walls reads as blood.
 */
export interface Gel {
  name: string;
  a: string;
  b: string;
}

export const gels: Gel[] = [
  { name: 'Valentine', a: '#ff8fbd', b: '#c21fd0' },
  { name: 'Rose and cobalt', a: '#ff7ab0', b: '#3f63ff' },
  { name: 'Amber and teal', a: '#ffbf7d', b: '#14cfc0' },
  { name: 'Ice and violet', a: '#cfeeff', b: '#8a3dff' },
  { name: 'Lime and Bescode lilac', a: '#d8ff7a', b: '#9b85ff' },
];
