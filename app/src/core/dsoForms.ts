// The shape of each deep-sky object, finer than its kind: a galaxy is a spiral, a barred spiral, an ellipse, a lens or
// has no order at all, a nebula glows, reflects or hides the light behind it, and so on. The drawing shown for an object
// with no photo follows it, and for galaxies and nebulae it is also named on the card.
import type { ObjId } from './types';

export type DsoForm =
  | 'spiral' | 'barred' | 'elliptical' | 'lenticular' | 'irregular'          // galaxies (Hubble's families)
  | 'emission' | 'reflection' | 'dark'                                      // nebulae
  | 'ring' | 'bipolar' | 'eye'                                              // planetary nebulae
  | 'rich' | 'sparse' | 'starCloud' | 'nebulous' | 'double';                // open clusters

const list = (form: DsoForm, ids: string): [string, DsoForm][] => ids.split(' ').map(id => [id, form]);
const FORMS: Record<string, DsoForm> = Object.fromEntries([
  ...list('spiral', 'M31 M33 M51 M63 M64 M65 M74 M81 M88 M94 M96 M98 M99 M100 M101 M104 M106 NGC253'),
  ...list('barred', 'M58 M61 M66 M77 M83 M90 M91 M95 M108 M109'),
  ...list('elliptical', 'M32 M49 M59 M60 M84 M87 M89 M105 M110'),
  ...list('lenticular', 'M85 M86 M102 NGC5128'),
  ...list('irregular', 'M82 LMC SMC'),
  ...list('emission', 'M8 M16 M17 M20 M42 M43 NGC3372 NGC2264 NGC7000 NGC2070'),
  ...list('reflection', 'M78'),
  ...list('dark', 'IC434'),
  ...list('ring', 'M57 NGC7293 M97'),
  ...list('bipolar', 'M27 M76'),
  ...list('eye', 'NGC6543'),
  ...list('rich', 'M11 M37 M46 M67 M52 M23 M50 M93 M38 M35 NGC3532 NGC2516 NGC6231 NGC4755 M26'),
  ...list('sparse', 'Mel25 Mel20 Mel111 Cr399 M39 M73 M40 IC2602 IC2391 M47 NGC2451 Cr140 M7'),
  ...list('starCloud', 'M24'),
  ...list('nebulous', 'NGC2244'),
  ...list('double', 'NGC869'),
]);
/** Shape of a deep-sky object, when it has one beyond its kind. */
export const dsoForm = (id: ObjId | string): DsoForm | null => FORMS[id.replace('dso:', '')] ?? null;
/** Forms that have a name of their own on the card. */
export const NAMED_FORMS: ReadonlySet<DsoForm> = new Set<DsoForm>(['spiral', 'barred', 'elliptical', 'lenticular', 'irregular', 'emission', 'reflection', 'dark']);

// Globular clusters by how tightly they are packed: the Shapley–Sawyer class, 1 (a hard bright core) to 12 (loose).
const PACKED: Record<string, number> = {
  M2: 2, M3: 6, M4: 9, M5: 5, M9: 8, M10: 7, M12: 9, M13: 5, M14: 8, M15: 4, M19: 8, M22: 7, M28: 4, M30: 5, M53: 5, M54: 3, M55: 11, M56: 10, M62: 4, M68: 10, M69: 5, M70: 5,
  M71: 11, M72: 9, M75: 1, M79: 5, M80: 2, M92: 4, M107: 10, NGC5139: 8, NGC104: 3,
};
export const globularClass = (id: ObjId | string): number => PACKED[id.replace('dso:', '')] ?? 6;
