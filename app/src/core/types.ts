/** Object ids used everywhere (catalogue, content packs, lessons, deep links):
 *  'sun' | 'moon' | 'planet:saturn' | 'star:<HIP>' | 'con:<IAU abbr>' | 'pat:<asterism>' | 'dso:M31' | 'sat:<NORAD id>' */
export type ObjId = string;
export type Kind = 'star' | 'planet' | 'sun' | 'moon' | 'constellation' | 'dso' | 'satellite' | 'shower' | 'comet' | 'asteroid' | 'asterism';

export interface SkyObj {
  id: ObjId;
  kind: Kind;
  /** J2000 right ascension / declination in degrees (updated live for solar-system bodies). */
  ra: number;
  dec: number;
  mag: number;
  /** Names keyed by language code. 'en' is always present; 'la' for constellations. */
  names: Record<string, string>;
  /** Constellation abbreviation the object belongs to, when known. */
  con?: string;
  /** Stars: B−V colour index, Bayer letter, Flamsteed number. */
  bv?: number;
  bayer?: string;
  flam?: string;
  /** Deep-sky: catalogue type and angular size (arc-minutes, as given by the catalogue). */
  dsoKind?: 'galaxy' | 'openCluster' | 'globular' | 'nebula' | 'planetaryNebula' | 'supernovaRemnant';
  dim?: string;
  ngc?: string;
}

export interface Constellation {
  id: string;
  n: Record<string, string>;
  common?: Record<string, string>;
  rank: number;
  c: [number, number];
  /** Each line is a flat [ra, dec, ra, dec, …] polyline in degrees. */
  lines: number[][];
  /** Worked out when the catalogue loads (see figureCentre): the middle of the stick figure, [ra, dec], and how far its
   *  farthest star is from there, in degrees. `c` is only where the name is written, often well beside the figure. */
  fc?: [number, number]; fr?: number;
  /** Figure drawing: file path under public/, size, three [px, py, ra, dec] anchors. style 1 = engraving texture
   *  (R ink, G body, B soft body) with `p` as its ready-made preview picture; otherwise a white-on-black painting. */
  art: { f: string; w: number; h: number; a: [number, number, number, number][]; style?: number; p?: string } | null;
}

/** A star or constellation the user bought a private in-app name for (or received through a share link). */
export interface StarGift { gid: string; obj: ObjId; name: string; from: string; message: string; at: number; photo?: string; received?: boolean; celebrated?: boolean; style?: 'midnight' | 'charter' | 'atlas';
  /** Set on a public name (see core/registry.ts): where its check stands, the key that lets this device change it,
   *  and `unsent` while the payment went through but the server has not confirmed the name yet. */
  scope?: 'public'; status?: 'pending' | 'live' | 'refused'; key?: string; unsent?: string; }
/** A name every Starloom user sees on a star. Only the name is public: no dedication, sender or photo. */
export interface PublicName { obj: ObjId; name: string; at: number; }

export interface GeoLocation { lat: number; lon: number; name: string; source: 'gps' | 'manual' | 'default'; }

export interface Layers {
  advanced?: boolean;
  lines: boolean; art: boolean; labels: boolean; ground: boolean; milkyway: boolean;
  planets: boolean; dsos: boolean; satellites: boolean;
  /** Coordinate grids: altitude and azimuth around the viewer, and right ascension and declination on the sky. */
  gridAlt: boolean; gridEq: boolean;
  /** Path lines of the selected object: tonight's arc, and a planet's months-long path among the stars. */
  paths: boolean;
}

export const kindOf = (id: ObjId): Kind =>
  id === 'sun' ? 'sun' : id === 'moon' ? 'moon' : id.startsWith('planet:') ? 'planet' : id.startsWith('star:') ? 'star'
    : id.startsWith('con:') ? 'constellation' : id.startsWith('pat:') ? 'asterism' : id.startsWith('dso:') ? 'dso' : id.startsWith('shower:') ? 'shower' : id.startsWith('comet:') ? 'comet' : id.startsWith('ast:') ? 'asteroid' : 'satellite';
