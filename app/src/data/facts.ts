// One short "did you know" line for the best-known objects, shown under the name on the card and the page.
// Each line is a single plain fact that needs no source note: nothing that is disputed or likely to change.
import type { ObjId } from '../core/types';

const FACTS: Record<ObjId, { en: string; he: string }> = {
  sun: { en: 'Sunlight takes about 8 minutes to reach us.', he: 'אור השמש מגיע אלינו אחרי כ־8 דקות.' },
  moon: { en: 'The Moon always shows us the same face.', he: 'הירח מפנה אלינו תמיד את אותו צד.' },
  'planet:mercury': { en: 'A year on Mercury lasts just 88 days.', he: 'שנה על כוכב חמה נמשכת 88 ימים בלבד.' },
  'planet:venus': { en: 'On Venus, a single day is longer than a whole year.', he: 'על נוגה, יום אחד ארוך משנה שלמה.' },
  'planet:mars': { en: 'Mars has the tallest volcano in the Solar System, more than twice the height of Everest.', he: 'על מאדים נמצא הר הגעש הגבוה במערכת השמש, יותר מפי שניים מהאוורסט.' },
  'planet:jupiter': { en: 'Jupiter is so big that all the other planets would fit inside it.', he: 'צדק גדול כל כך, שכל שאר כוכבי הלכת היו נכנסים בתוכו.' },
  'planet:saturn': { en: 'Saturn is light enough to float on water, if there were an ocean big enough.', he: 'שבתאי קל כל כך שהיה צף על מים, אילו היה אוקיינוס גדול מספיק.' },
  'planet:uranus': { en: 'Uranus spins lying on its side, like a rolling ball.', he: 'אורנוס מסתובב על הצד, כמו כדור מתגלגל.' },
  'planet:neptune': { en: 'Neptune was found by calculation before anyone had seen it.', he: 'את נפטון גילו בחישוב, עוד לפני שמישהו ראה אותו.' },
  'star:32349': { en: 'The brightest star in the night sky.', he: 'הכוכב הבהיר ביותר בשמי הלילה.' },
  'star:30438': { en: 'The second-brightest star in the night sky. Spacecraft steer by it.', he: 'הכוכב השני בבהירותו בשמי הלילה. חלליות מנווטות לפיו.' },
  'star:69673': { en: 'The brightest star in the northern half of the sky.', he: 'הכוכב הבהיר ביותר בחצי הצפוני של השמיים.' },
  'star:91262': { en: 'In about 12,000 years Vega will be the North Star.', he: 'בעוד כ־12,000 שנה כוכב הצפון יהיה וגה.' },
  'star:24608': { en: 'It looks like one star, but it is really four.', he: 'נראה כמו כוכב אחד, אבל אלה בעצם ארבעה.' },
  'star:24436': { en: 'Rigel shines with the light of tens of thousands of Suns.', he: 'ריגל מאיר כמו עשרות אלפי שמשות.' },
  'star:37279': { en: 'One of our nearest neighbours, just over 11 light-years away.', he: 'אחד השכנים הקרובים שלנו, קצת יותר מ־11 שנות אור מכאן.' },
  'star:27989': { en: 'So large that in the Sun’s place it would swallow the orbit of Mars.', he: 'ענק כל כך, שבמקום השמש הוא היה בולע גם את המסלול של מאדים.' },
  'star:7588': { en: 'It spins so fast that it is flattened like an egg.', he: 'מסתובב מהר כל כך, שהוא פחוס כמו ביצה.' },
  'star:97649': { en: 'Altair turns once in about 9 hours. The Sun takes almost a month.', he: 'אלטאיר משלים סיבוב בתוך כ־9 שעות. לשמש זה לוקח כמעט חודש.' },
  'star:21421': { en: 'The red eye of the Bull.', he: 'העין האדומה של השור.' },
  'star:80763': { en: 'Its name means “rival of Mars”, after its red colour.', he: 'פירוש השם: ״היריב של מאדים״, בגלל הצבע האדום.' },
  'star:65474': { en: 'Two stars so close that they circle each other every four days.', he: 'שני כוכבים קרובים כל כך, שהם מקיפים זה את זה כל ארבעה ימים.' },
  'star:37826': { en: 'The nearest giant star to the Sun, with a planet of its own.', he: 'הכוכב הענק הקרוב ביותר לשמש, ויש לו כוכב לכת משלו.' },
  'star:113368': { en: 'It is circled by a huge ring of dust, photographed by space telescopes.', he: 'מוקף טבעת ענקית של אבק, שצולמה בטלסקופי חלל.' },
  'star:102098': { en: 'The most distant of the brightest stars. Its light set out more than a thousand years ago.', he: 'הרחוק ביותר מבין הכוכבים הבהירים. האור שלו יצא לדרך לפני יותר מאלף שנה.' },
  'star:49669': { en: 'Its name means “little king”. It marks the heart of the Lion.', he: 'פירוש השם: ״המלך הקטן״. הוא מסמן את לב האריה.' },
  'star:11767': { en: 'It stays almost still while the whole sky turns around it.', he: 'נשאר כמעט במקום, וכל השמיים מסתובבים סביבו.' },
  'star:36850': { en: 'One point of light, six stars.', he: 'נקודת אור אחת, שישה כוכבים.' },
  'star:71683': { en: 'The closest star system to the Sun, 4.4 light-years away.', he: 'מערכת הכוכבים הקרובה ביותר לשמש, 4.4 שנות אור מכאן.' },
  'star:65378': { en: 'Look closely: a fainter star, Alcor, sits right beside it. An old test of eyesight.', he: 'הביטו היטב: ממש לידו יש כוכב חלש יותר, אלקור. מבחן ראייה עתיק.' },
  'star:14576': { en: 'The “Demon Star” dims for a few hours about every three days.', he: '״כוכב השד״ מתעמעם לכמה שעות בערך כל שלושה ימים.' },
  'star:95947': { en: 'In a small telescope it splits into a gold star and a blue one.', he: 'בטלסקופ קטן הוא מתפצל לכוכב זהוב ולכוכב כחול.' },
  'dso:M31': { en: 'The most distant thing you can see without a telescope: 2.5 million light-years away.', he: 'הדבר הרחוק ביותר שאפשר לראות בלי טלסקופ: 2.5 מיליון שנות אור מכאן.' },
  'dso:M42': { en: 'A cloud where new stars are being born right now.', he: 'ענן שבו נולדים כוכבים חדשים ממש עכשיו.' },
  'dso:M45': { en: 'Most people count six stars. A telescope shows hundreds.', he: 'רוב האנשים סופרים שישה כוכבים. בטלסקופ רואים מאות.' },
};

/** The fact for an object in the given language, or null. Other languages get the English line. */
export const factFor = (id: ObjId, lang: string): string | null => { const f = FACTS[id]; return f ? (lang === 'he' ? f.he : f.en) : null; };
