// Asterisms: well-known star patterns that are not constellations of their own (Orion's Belt, the Big Dipper,
// the Summer Triangle…). Each is its own object, 'pat:<key>', drawn as its own lines when picked.
import type { Catalog } from './catalog';

export interface Asterism {
  key: string;
  /** The constellation it is part of; none for patterns that cross several. */
  con?: string;
  names: { en: string; he: string };
  /** Other names people search for. */
  aka: string[];
  /** Lines as pairs of Hipparcos numbers. */
  segs: [number, number][];
  about: { en: string; he: string };
}

const chain = (...h: number[]): [number, number][] => h.slice(1).map((x, i) => [h[i], x]);

export const ASTERISMS: Asterism[] = [
  { key: 'belt', con: 'Ori', names: { en: "Orion's Belt", he: 'חגורת אוריון' }, aka: ['Orions Belt', 'Three Kings', 'שלושת המלכים', 'החגורה'],
    segs: chain(25930, 26311, 26727),
    about: { en: 'Three bright stars in a straight line across Orion’s middle. Follow them down to Sirius, the brightest star of the night, and up the other way to Aldebaran.',
      he: 'שלושה כוכבים בהירים בשורה ישרה באמצע אוריון. המשיכו את הקו למטה ותגיעו לסיריוס, הכוכב הבהיר בשמי הלילה, ולכיוון השני לאלדבראן.' } },
  { key: 'bigdipper', con: 'UMa', names: { en: 'Big Dipper', he: 'העגלה הגדולה' }, aka: ['Plough', 'Plow', 'מצקת', 'העגלה'],
    segs: [...chain(67301, 65378, 62956, 59774, 58001, 53910, 54061, 59774)],
    about: { en: 'Seven stars of the Great Bear shaped like a ladle. The two stars at the end of the bowl, Merak and Dubhe, point straight to the North Star.',
      he: 'שבעה כוכבים של הדובה הגדולה בצורת מצקת. שני הכוכבים בקצה הקערה, מראק ודובהה, מצביעים ישר אל כוכב הצפון.' } },
  { key: 'littledipper', con: 'UMi', names: { en: 'Little Dipper', he: 'העגלה הקטנה' }, aka: ['העגלה'],
    segs: chain(11767, 85822, 82080, 77055, 79822, 75097, 72607, 77055),
    about: { en: 'A smaller ladle with the North Star at the tip of its handle. Only Polaris and the two stars at the end of the bowl are bright; the rest need a dark sky.',
      he: 'מצקת קטנה יותר, וכוכב הצפון בקצה הידית שלה. רק כוכב הצפון ושני הכוכבים בקצה הקערה בהירים; את השאר רואים רק בשמיים חשוכים.' } },
  { key: 'summer', names: { en: 'Summer Triangle', he: 'משולש הקיץ' }, aka: [],
    segs: chain(91262, 102098, 97649, 91262),
    about: { en: 'Vega, Deneb and Altair, each the brightest star of its own constellation. High overhead on summer evenings, with the Milky Way running through it.',
      he: 'וגה, דנב ואלטאיר, כל אחד הכוכב הבהיר בקבוצה שלו. גבוה מעל הראש בערבי הקיץ, ושביל החלב עובר דרכו.' } },
  { key: 'wintertri', names: { en: 'Winter Triangle', he: 'משולש החורף' }, aka: [],
    segs: chain(27989, 32349, 37279, 27989),
    about: { en: 'Betelgeuse, Sirius and Procyon form an almost equal-sided triangle on winter evenings, easy to find from Orion.',
      he: 'בטלגז, סיריוס ופרוקיון יוצרים משולש כמעט שווה צלעות בערבי החורף, וקל למצוא אותו מאוריון.' } },
  { key: 'hexagon', names: { en: 'Winter Hexagon', he: 'משושה החורף' }, aka: ['Winter Circle', 'מעגל החורף'],
    segs: chain(32349, 37279, 37826, 24608, 21421, 24436, 32349),
    about: { en: 'Six bright stars from six constellations in a huge ring around Orion: Sirius, Procyon, Pollux, Capella, Aldebaran and Rigel.',
      he: 'שישה כוכבים בהירים משש קבוצות שונות, בטבעת ענקית סביב אוריון: סיריוס, פרוקיון, פולוקס, קפלה, אלדבראן וריגל.' } },
  { key: 'square', con: 'Peg', names: { en: 'Great Square of Pegasus', he: 'ריבוע פגסוס' }, aka: ['Great Square', 'הריבוע הגדול'],
    segs: chain(113963, 113881, 677, 1067, 113963),
    about: { en: 'Four stars marking the body of the winged horse, high on autumn evenings. One corner, Alpheratz, actually belongs to Andromeda.',
      he: 'ארבעה כוכבים שמסמנים את גופו של הסוס המכונף, גבוה בערבי הסתיו. פינה אחת, אלפרץ, שייכת בעצם לאנדרומדה.' } },
  { key: 'casw', con: 'Cas', names: { en: 'The W of Cassiopeia', he: 'ה-W של קסיופאה' }, aka: ['W of Cassiopeia', 'האות W', 'Cassiopeia W'],
    segs: chain(746, 3179, 4427, 6686, 8886),
    about: { en: 'Five bright stars in a W (or an M, depending on the hour). It sits across the North Star from the Big Dipper, so one of them is always up.',
      he: 'חמישה כוכבים בהירים בצורת W (או M, תלוי בשעה). היא נמצאת מול העגלה הגדולה, משני צדי כוכב הצפון, כך שתמיד אחת מהן בשמיים.' } },
  { key: 'teapot', con: 'Sgr', names: { en: 'The Teapot', he: 'הקומקום' }, aka: ['Teapot'],
    segs: [[88635, 89931], [89931, 90185], [90185, 88635], [89931, 92041], [92041, 93506], [93506, 90185], [92041, 92855], [92855, 93864], [93864, 93506], [89931, 90496], [90496, 92041]],
    about: { en: 'The brightest stars of Sagittarius look like a teapot. The Milky Way rises from its spout like steam, toward the centre of our galaxy.',
      he: 'הכוכבים הבהירים של הקשת נראים כמו קומקום. שביל החלב עולה מהפייה שלו כמו אדים, לכיוון מרכז הגלקסיה שלנו.' } },
  { key: 'northcross', con: 'Cyg', names: { en: 'Northern Cross', he: 'צלב הצפון' }, aka: [],
    segs: [...chain(102098, 100453, 95947), ...chain(97165, 100453, 102488)],
    about: { en: 'The main stars of Cygnus the Swan, with Deneb at the top. It lies right along the Milky Way.',
      he: 'הכוכבים העיקריים של הברבור, ודנב בראש. הוא שוכב לאורך שביל החלב.' } },
  { key: 'sickle', con: 'Leo', names: { en: 'The Sickle', he: 'המגל' }, aka: ['Sickle of Leo', 'המגל של האריה'],
    segs: chain(49669, 49583, 50583, 50335, 48455, 47908),
    about: { en: 'A backward question mark that forms the Lion’s head and mane, with Regulus at its bottom.',
      he: 'סימן שאלה הפוך שיוצר את הראש והרעמה של האריה, ורגולוס בתחתיתו.' } },
];

export const asterismByKey = new Map(ASTERISMS.map(a => [a.key, a]));
export const asterismOf = (id: string) => (id.startsWith('pat:') ? asterismByKey.get(id.slice(4)) : undefined);

/** The pattern's lines as [ra, dec, ra, dec] in degrees, as constellations keep theirs. */
export function asterismLines(cat: Catalog, a: Asterism): number[][] {
  const out: number[][] = [];
  for (const [p, q] of a.segs) { const i = cat.hipIndex.get(p), j = cat.hipIndex.get(q); if (i !== undefined && j !== undefined) out.push([cat.ra[i], cat.dec[i], cat.ra[j], cat.dec[j]]); }
  return out;
}
/** Middle of the pattern (J2000 degrees). */
export function asterismCentre(cat: Catalog, a: Asterism): [number, number] {
  let x = 0, y = 0, z = 0;
  for (const h of new Set(a.segs.flat())) { const i = cat.hipIndex.get(h); if (i === undefined) continue; const r = cat.ra[i] * Math.PI / 180, d = cat.dec[i] * Math.PI / 180; x += Math.cos(d) * Math.cos(r); y += Math.cos(d) * Math.sin(r); z += Math.sin(d); }
  const l = Math.hypot(x, y, z) || 1;
  return [((Math.atan2(y, x) * 180 / Math.PI) + 360) % 360, Math.asin(z / l) * 180 / Math.PI];
}
