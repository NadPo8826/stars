// Short "did you know" lines for the best-known objects. One of them, chosen at random, is shown under the name
// on the card and on the page, a different one each time.
// Every line is a single plain fact that needs no source note: nothing disputed, and no figure that is likely to
// change (counts of moons are given as "more than"). The two languages do not have to match line for line: a fact
// that only works in one of them (a figure of speech, what can be seen from Israel) appears only there.
import type { ObjId } from '../core/types';

const FACTS: Record<ObjId, { en: string[]; he: string[] }> = {
  sun: {
    en: ['Sunlight takes about 8 minutes to reach us.', 'The Sun holds 99.8% of all the matter in the Solar System.', 'About a million Earths would fit inside the Sun.',
      'The Sun is about 4.6 billion years old, roughly halfway through its life.', 'Every second the Sun turns about four million tonnes of matter into light.',
      'Light needs many thousands of years to work its way out from the Sun’s core to its surface.', 'The Sun’s surface is about 5,500 °C. Its core is about 15 million.'],
    he: ['אור השמש מגיע אלינו אחרי כ־8 דקות.', 'השמש מחזיקה 99.8% מכל החומר במערכת השמש.', 'בתוך השמש היו נכנסים בערך מיליון כדורי ארץ.',
      'השמש בת כ־4.6 מיליארד שנה, בערך באמצע החיים שלה.', 'בכל שנייה השמש הופכת כארבעה מיליון טונות של חומר לאור.',
      'לאור לוקח אלפי שנים רבות לפלס דרך מליבת השמש אל פני השטח שלה.', 'על פני השמש חם כ־5,500 מעלות. בליבה: כ־15 מיליון.'],
  },
  moon: {
    en: ['The Moon always shows us the same face.', 'The Moon drifts away from us by about 3.8 cm a year.', 'Twelve people have walked on the Moon, the last of them in 1972.',
      'Footprints on the Moon can last for millions of years: there is no wind or rain to wipe them away.', 'The Moon is about 384,000 km away. Thirty Earths would fit in the gap.',
      'The pull of the Moon raises the tides in our seas.', 'A day on the Moon lasts about two weeks, and so does a night.',
      'The Sun is 400 times wider than the Moon and 400 times farther away, so the two look the same size in our sky.'],
    he: ['הירח מפנה אלינו תמיד את אותו צד.', 'הירח מתרחק מאיתנו בכ־3.8 סנטימטרים בשנה.', 'שנים־עשר בני אדם הלכו על הירח. האחרון שבהם, בשנת 1972.',
      'טביעות רגליים על הירח נשארות מיליוני שנים: אין שם רוח או גשם שימחקו אותן.', 'הירח נמצא במרחק של כ־384,000 קילומטרים. ברווח הזה היו נכנסים שלושים כדורי ארץ.',
      'כוח המשיכה של הירח הוא שיוצר את הגאות והשפל בים.', 'יום על הירח נמשך כשבועיים, וגם הלילה.',
      'השמש רחבה מהירח פי 400 ורחוקה ממנו פי 400, ולכן שניהם נראים לנו באותו גודל.'],
  },
  'planet:mercury': {
    en: ['A year on Mercury lasts just 88 days.', 'The smallest planet: not much bigger than our Moon.', 'By day Mercury reaches 430 °C. At night it drops to −180 °C.',
      'From one sunrise to the next on Mercury takes 176 days: two of its years.', 'Mercury is the fastest planet: about 47 km every second.',
      'Mercury and Venus are the only planets with no moons.', 'There is ice on Mercury, in craters near its poles that never see the Sun.'],
    he: ['שנה על כוכב חמה נמשכת 88 ימים בלבד.', 'כוכב הלכת הקטן ביותר: לא הרבה יותר גדול מהירח שלנו.', 'ביום חם על כוכב חמה 430 מעלות. בלילה הטמפרטורה צונחת ל־180 מתחת לאפס.',
      'מזריחה לזריחה על כוכב חמה עוברים 176 ימים, שהם שתי שנים שלו.', 'כוכב חמה הוא כוכב הלכת המהיר ביותר: כ־47 קילומטרים בכל שנייה.',
      'כוכב חמה ונוגה הם כוכבי הלכת היחידים בלי ירחים.', 'על כוכב חמה יש קרח, במכתשים ליד הקטבים שהשמש לא מגיעה אליהם אף פעם.'],
  },
  'planet:venus': {
    en: ['On Venus, a single day is longer than a whole year.', 'Venus is the hottest planet, about 465 °C. Hotter even than Mercury.', 'Venus spins backwards: there, the Sun rises in the west.',
      'After the Sun and the Moon, Venus is the brightest thing in our sky.', 'The air pressure on Venus is like being 900 metres under the sea.', 'Venus is almost exactly the size of Earth.',
      'Like the Moon, Venus has phases. A small telescope shows it as a crescent.', 'Venus is both the Morning Star and the Evening Star.'],
    he: ['על נוגה, יום אחד ארוך משנה שלמה.', 'נוגה הוא כוכב הלכת החם ביותר, כ־465 מעלות. חם אפילו יותר מכוכב חמה.', 'נוגה מסתובב הפוך: שם השמש זורחת במערב.',
      'אחרי השמש והירח, נוגה הוא הדבר הבהיר ביותר בשמיים שלנו.', 'לחץ האוויר על נוגה הוא כמו בעומק של 900 מטרים מתחת לים.', 'נוגה כמעט בדיוק בגודל של כדור הארץ.',
      'כמו לירח, גם לנוגה יש מופעים. בטלסקופ קטן רואים אותו כסהר.', 'כשנוגה זורח לפני השמש קוראים לו גם ״איילת השחר״.'],
  },
  'planet:mars': {
    en: ['Mars has the tallest volcano in the Solar System, more than twice the height of Everest.', 'A day on Mars is only about 40 minutes longer than ours.', 'Mars is red because its soil is full of rust.',
      'Mars has two tiny moons, Phobos and Deimos.', 'One canyon on Mars is about 4,000 km long, as far as the United States is wide.', 'Sunsets on Mars are blue.',
      'On Mars you would weigh about a third of what you weigh here.', 'A year on Mars lasts 687 days, almost two of ours.'],
    he: ['על מאדים נמצא הר הגעש הגבוה במערכת השמש, יותר מפי שניים מהאוורסט.', 'יום על מאדים ארוך משלנו בכ־40 דקות בלבד.', 'מאדים אדום כי האדמה שלו מלאה חלודה.',
      'למאדים יש שני ירחים קטנטנים: פובוס ודימוס.', 'על מאדים יש קניון באורך של כ־4,000 קילומטרים, כמו הרוחב של ארצות הברית.', 'השקיעות על מאדים כחולות.',
      'על מאדים הייתם שוקלים בערך שליש ממה שאתם שוקלים כאן.', 'שנה על מאדים נמשכת 687 ימים, כמעט שנתיים שלנו.'],
  },
  'planet:jupiter': {
    en: ['Jupiter is so big that all the other planets would fit inside it.', 'The Great Red Spot is a storm bigger than Earth that has raged for more than 150 years.',
      'A day on Jupiter lasts less than 10 hours, the shortest of any planet.', 'Jupiter has more than 90 known moons.', 'Binoculars are enough to see Jupiter’s four big moons.',
      'Ganymede, a moon of Jupiter, is bigger than the planet Mercury.', 'Jupiter has no ground to stand on: it is made almost entirely of hydrogen and helium.',
      'Jupiter is more than twice as heavy as all the other planets put together.', 'A year on Jupiter lasts almost 12 of ours.'],
    he: ['צדק גדול כל כך, שכל שאר כוכבי הלכת היו נכנסים בתוכו.', 'הכתם האדום הגדול הוא סערה גדולה מכדור הארץ, שמשתוללת כבר יותר מ־150 שנה.',
      'יום על צדק נמשך פחות מ־10 שעות, הקצר ביותר מבין כוכבי הלכת.', 'לצדק יש יותר מ־90 ירחים ידועים.', 'משקפת מספיקה כדי לראות את ארבעת הירחים הגדולים של צדק.',
      'גנימד, ירח של צדק, גדול יותר מכוכב הלכת כוכב חמה.', 'על צדק אין קרקע לעמוד עליה: הוא עשוי כמעט כולו מימן והליום.',
      'צדק כבד יותר מפי שניים מכל שאר כוכבי הלכת יחד.', 'שנה על צדק נמשכת כמעט 12 שנים שלנו.'],
  },
  'planet:saturn': {
    en: ['Saturn is light enough to float on water, if there were an ocean big enough.', 'A year on Saturn lasts about 29 of ours.',
      'Saturn’s rings are countless pieces of ice, from grains of dust to lumps the size of a house.', 'The rings are about 280,000 km wide, yet in most places only tens of metres thick.',
      'A small telescope is enough to see Saturn’s rings.', 'Titan, Saturn’s largest moon, has lakes and rain. Not of water, but of liquid methane.', 'Saturn has more known moons than any other planet.',
      'Winds on Saturn reach 1,800 km an hour.', 'About every 15 years the rings turn edge-on to us and almost vanish.', 'At Saturn’s north pole the clouds form a giant hexagon.'],
    he: ['שבתאי קל כל כך שהיה צף על מים, אילו היה אוקיינוס גדול מספיק.', 'שנה על שבתאי נמשכת כ־29 שנים שלנו.',
      'הטבעות של שבתאי עשויות מאינספור גושי קרח, מגרגירי אבק ועד גושים בגודל של בית.', 'הטבעות רחבות כ־280,000 קילומטרים, אבל העובי שלהן ברוב המקומות רק עשרות מטרים.',
      'טלסקופ קטן מספיק כדי לראות את הטבעות של שבתאי.', 'על טיטאן, הירח הגדול של שבתאי, יש אגמים וגשם. לא של מים, אלא של מתאן נוזלי.', 'לשבתאי יש יותר ירחים ידועים מלכל כוכב לכת אחר.',
      'הרוחות על שבתאי מגיעות ל־1,800 קילומטרים בשעה.', 'בערך כל 15 שנה הטבעות פונות אלינו בדיוק מהצד, וכמעט נעלמות.', 'בקוטב הצפוני של שבתאי העננים יוצרים משושה ענק.'],
  },
  'planet:uranus': {
    en: ['Uranus spins lying on its side, like a rolling ball.', 'Uranus was the first planet found with a telescope, in 1781.', 'A year on Uranus lasts 84 of ours.',
      'Each pole of Uranus gets 42 years of sunlight, then 42 years of darkness.', 'Uranus is the coldest planet: its clouds have been measured at −224 °C.',
      'Most of the moons of Uranus are named after characters from Shakespeare.', 'Uranus has rings too, thin and dark.', 'On a very dark night Uranus can just be seen without binoculars.'],
    he: ['אורנוס מסתובב על הצד, כמו כדור מתגלגל.', 'אורנוס היה כוכב הלכת הראשון שהתגלה בטלסקופ, בשנת 1781.', 'שנה על אורנוס נמשכת 84 שנים שלנו.',
      'כל קוטב של אורנוס מקבל 42 שנים של אור שמש, ואחריהן 42 שנים של חושך.', 'אורנוס הוא כוכב הלכת הקר ביותר: בעננים שלו נמדדו 224 מעלות מתחת לאפס.',
      'רוב הירחים של אורנוס נקראים על שם דמויות מהמחזות של שייקספיר.', 'גם לאורנוס יש טבעות, דקות וכהות.', 'בלילה חשוך מאוד אפשר לראות את אורנוס גם בלי משקפת, בקושי.'],
  },
  'planet:neptune': {
    en: ['Neptune was found by calculation before anyone had seen it.', 'Neptune has the fastest winds in the Solar System: more than 2,000 km an hour.',
      'A year on Neptune lasts 165 of ours. Since its discovery in 1846 it has gone round the Sun just once.', 'Neptune is the only planet you can never see without binoculars or a telescope.',
      'Sunlight takes about four hours to reach Neptune.', 'Triton, Neptune’s big moon, circles it backwards.', 'Neptune is 30 times farther from the Sun than we are.'],
    he: ['את נפטון גילו בחישוב, עוד לפני שמישהו ראה אותו.', 'על נפטון נושבות הרוחות המהירות ביותר במערכת השמש: יותר מ־2,000 קילומטרים בשעה.',
      'שנה על נפטון נמשכת 165 שנים שלנו. מאז שהתגלה ב־1846 הוא הקיף את השמש פעם אחת בלבד.', 'נפטון הוא כוכב הלכת היחיד שאי אפשר לראות בלי משקפת או טלסקופ.',
      'לאור השמש לוקח כארבע שעות להגיע לנפטון.', 'טריטון, הירח הגדול של נפטון, מקיף אותו בכיוון ההפוך.', 'נפטון רחוק מהשמש פי 30 מאיתנו.'],
  },
  // Sirius
  'star:32349': {
    en: ['The brightest star in the night sky.', 'Sirius is only 8.6 light-years away, one of our closest neighbours.', 'Sirius has a tiny companion: a white dwarf the size of Earth.',
      'The ancient Egyptians watched for Sirius to know when the Nile would flood.', 'Its name comes from the Greek for “scorching”.', 'The “dog days” of summer are named after Sirius, the Dog Star.',
      'Low in the sky, Sirius flashes in many colours. That is our air, not the star.'],
    he: ['הכוכב הבהיר ביותר בשמי הלילה.', 'סיריוס רחוק מאיתנו רק 8.6 שנות אור, מהשכנים הקרובים ביותר שלנו.', 'לסיריוס יש בן לוויה זעיר: ננס לבן בגודל של כדור הארץ.',
      'המצרים הקדמונים חיכו להופעה של סיריוס כדי לדעת מתי הנילוס יעלה על גדותיו.', 'מקור השם ביוונית: ״הלוהט״.', 'כשסיריוס נמוך בשמיים הוא מנצנץ בכל מיני צבעים. זה האוויר שלנו, לא הכוכב.'],
  },
  // Canopus
  'star:30438': {
    en: ['The second-brightest star in the night sky. Spacecraft steer by it.', 'Canopus is about 310 light-years away, and still outshines almost every other star.', 'Canopus gives off about 10,000 times as much light as the Sun.',
      'From most of Europe, Canopus never rises.'],
    he: ['הכוכב השני בבהירותו בשמי הלילה. חלליות מנווטות לפיו.', 'קאנופוס רחוק מאיתנו כ־310 שנות אור, ועדיין בהיר כמעט מכל כוכב אחר.', 'קאנופוס פולט בערך פי 10,000 יותר אור מהשמש.',
      'מישראל רואים אותו בחורף, נמוך מאוד מעל האופק הדרומי.'],
  },
  // Arcturus
  'star:69673': {
    en: ['The brightest star in the northern half of the sky.', 'Follow the curve of the Big Dipper’s handle and you arrive at Arcturus.', 'Its name means “guardian of the bear”.', 'Arcturus is 37 light-years away.',
      'Arcturus is an orange giant, about 25 times wider than the Sun.', 'Light from Arcturus was used to switch on the lights of the 1933 Chicago World’s Fair.'],
    he: ['הכוכב הבהיר ביותר בחצי הצפוני של השמיים.', 'המשיכו את הקשת של ידית העגלה הגדולה, ותגיעו לארקטורוס.', 'פירוש השם: ״שומר הדובה״.', 'ארקטורוס רחוק מאיתנו 37 שנות אור.',
      'ארקטורוס הוא ענק כתום, רחב מהשמש בערך פי 25.', 'האור של ארקטורוס שימש להדלקת האורות ביריד העולמי בשיקגו ב־1933.'],
  },
  // Vega
  'star:91262': {
    en: ['In about 12,000 years Vega will be the North Star.', 'Vega was the first star, after the Sun, ever to be photographed, in 1850.', 'Vega is 25 light-years away.', 'Vega, Deneb and Altair form the Summer Triangle.',
      'Vega turns once in about 12 and a half hours, fast enough to bulge at its equator.', 'For generations astronomers used Vega as the yardstick for the brightness of every other star.'],
    he: ['בעוד כ־12,000 שנה כוכב הצפון יהיה וגה.', 'וגה היה הכוכב הראשון שצולם, אחרי השמש, בשנת 1850.', 'וגה רחוק מאיתנו 25 שנות אור.', 'וגה, דנב ואלטאיר יוצרים יחד את ״משולש הקיץ״.',
      'וגה משלים סיבוב בתוך כ־12 שעות וחצי, מהר כל כך שהוא מתנפח בקו המשווה.', 'במשך דורות וגה שימש לאסטרונומים אמת מידה לבהירות של כל שאר הכוכבים.'],
  },
  // Capella
  'star:24608': {
    en: ['It looks like one star, but it is really four.', 'Its name means “little she-goat”.', 'Capella is 43 light-years away.', 'Its two main stars are yellow giants, each about ten times wider than the Sun.',
      'From northern Europe, Capella never sets.'],
    he: ['נראה כמו כוכב אחד, אבל אלה בעצם ארבעה.', 'פירוש השם: ״העז הקטנה״.', 'קאפלה רחוק מאיתנו 43 שנות אור.', 'שני הכוכבים הראשיים שלו הם ענקים צהובים, כל אחד רחב מהשמש בערך פי עשרה.'],
  },
  // Rigel
  'star:24436': {
    en: ['Rigel shines with the light of tens of thousands of Suns.', 'Rigel marks Orion’s foot. Its name comes from the Arabic for “foot”.', 'Rigel is about 860 light-years away.',
      'Rigel is a blue supergiant, nearly 80 times wider than the Sun.', 'Blue-white Rigel and red Betelgeuse sit at opposite corners of Orion.'],
    he: ['ריג׳ל מאיר כמו עשרות אלפי שמשות.', 'ריג׳ל מסמן את כף הרגל של אוריון. מקור השם בערבית: ״רגל״.', 'ריג׳ל רחוק מאיתנו כ־860 שנות אור.',
      'ריג׳ל הוא על־ענק כחול, רחב מהשמש כמעט פי 80.', 'ריג׳ל הכחלחל וביטלג׳וז האדום נמצאים בשתי פינות מנוגדות של אוריון.'],
  },
  // Procyon
  'star:37279': {
    en: ['One of our nearest neighbours, just over 11 light-years away.', 'Its name means “before the dog”: it rises just before Sirius, the Dog Star.', 'Procyon, Sirius and Betelgeuse form the Winter Triangle.',
      'Like Sirius, Procyon has a white dwarf for a companion.'],
    he: ['אחד השכנים הקרובים שלנו, קצת יותר מ־11 שנות אור מכאן.', 'פירוש השם: ״לפני הכלב״. הוא זורח קצת לפני סיריוס, כוכב הכלב.', 'פרוקיון, סיריוס וביטלג׳וז יוצרים יחד את ״משולש החורף״.',
      'כמו לסיריוס, גם לפרוקיון יש בן לוויה שהוא ננס לבן.'],
  },
  // Betelgeuse
  'star:27989': {
    en: ['So large that in the Sun’s place it would swallow the orbit of Mars.', 'Betelgeuse will end its life as a supernova, probably within the next 100,000 years.',
      'In late 2019 Betelgeuse dimmed for months: it had puffed out a cloud of dust.', 'Betelgeuse is only about 10 million years old, and already near the end of its life.', 'Its orange-red colour is easy to see without any instrument.'],
    he: ['ענק כל כך, שבמקום השמש הוא היה בולע גם את המסלול של מאדים.', 'ביטלג׳וז יסיים את חייו בסופרנובה, כנראה בתוך 100,000 השנים הבאות.',
      'בסוף 2019 ביטלג׳וז התעמעם למשך חודשים: הוא פלט ענן של אבק.', 'ביטלג׳וז רק בן כ־10 מיליון שנה, וכבר קרוב לסוף חייו.', 'את הצבע הכתום־אדום שלו קל לראות גם בלי שום מכשיר.'],
  },
  // Achernar
  'star:7588': {
    en: ['It spins so fast that it is flattened like an egg.', 'Its name means “the end of the river”: it closes the constellation of the River.', 'Achernar is 139 light-years away.'],
    he: ['מסתובב מהר כל כך, שהוא פחוס כמו ביצה.', 'פירוש השם: ״סוף הנהר״. הוא חותם את קבוצת הכוכבים ארידנוס, הנהר.', 'אכרנר רחוק מאיתנו 139 שנות אור.'],
  },
  // Altair
  'star:97649': {
    en: ['Altair turns once in about 9 hours. The Sun takes almost a month.', 'Altair is just 17 light-years away.', 'Its name comes from the Arabic for “the flying eagle”.', 'Altair, Vega and Deneb form the Summer Triangle.'],
    he: ['אלטאיר משלים סיבוב בתוך כ־9 שעות. לשמש זה לוקח כמעט חודש.', 'אלטאיר רחוק מאיתנו רק 17 שנות אור.', 'מקור השם בערבית: ״הנשר המעופף״.', 'אלטאיר, וגה ודנב יוצרים יחד את ״משולש הקיץ״.'],
  },
  // Aldebaran
  'star:21421': {
    en: ['The red eye of the Bull.', 'Its name means “the follower”: it follows the Pleiades across the sky.', 'Aldebaran is 65 light-years away.', 'Aldebaran is an orange giant, about 45 times wider than the Sun.',
      'The Pioneer 10 probe is drifting roughly towards Aldebaran. The trip would take about two million years.', 'Aldebaran seems to belong to the Hyades cluster, but it is less than half as far away.'],
    he: ['העין האדומה של השור.', 'פירוש השם: ״ההולך אחרי״. הוא הולך בשמיים אחרי הפליאדות.', 'אלדברן רחוק מאיתנו 65 שנות אור.', 'אלדברן הוא ענק כתום, רחב מהשמש בערך פי 45.',
      'החללית פיוניר 10 נעה בערך לכיוון של אלדברן. הדרך תימשך כשני מיליון שנה.', 'אלדברן נראה כמו חלק מצביר ההיאדות, אבל הוא קרוב אלינו יותר מפי שניים.'],
  },
  // Antares
  'star:80763': {
    en: ['Its name means “rival of Mars”, after its red colour.', 'So large that in the Sun’s place it would reach beyond the orbit of Mars.', 'The heart of the Scorpion.', 'Antares is about 550 light-years away.'],
    he: ['פירוש השם: ״היריב של מאדים״, בגלל הצבע האדום.', 'ענק כל כך, שבמקום השמש הוא היה מגיע אל מעבר למסלול של מאדים.', 'הלב של העקרב.', 'אנטארס רחוק מאיתנו כ־550 שנות אור.'],
  },
  // Spica
  'star:65474': {
    en: ['Two stars so close that they circle each other every four days.', 'Its name means “ear of grain”: the Virgin holds it in her hand.', 'Spica is about 250 light-years away.',
      'Watching Spica helped Hipparchus discover, 2,100 years ago, that the Earth’s axis slowly wobbles.'],
    he: ['שני כוכבים קרובים כל כך, שהם מקיפים זה את זה כל ארבעה ימים.', 'פירוש השם: ״שיבולת״. הבתולה מחזיקה אותה ביד.', 'ספיקה רחוק מאיתנו כ־250 שנות אור.',
      'בעזרת ספיקה גילה היפרכוס, לפני 2,100 שנה, שהציר של כדור הארץ מתנדנד לאט.'],
  },
  // Pollux
  'star:37826': {
    en: ['The nearest giant star to the Sun, with a planet of its own.', 'Pollux and Castor are the heads of the Twins.', 'Pollux is 34 light-years away.', 'Pollux is listed second in the Twins, yet it is brighter than Castor.'],
    he: ['הכוכב הענק הקרוב ביותר לשמש, ויש לו כוכב לכת משלו.', 'פולוקס וקסטור הם הראשים של התאומים.', 'פולוקס רחוק מאיתנו 34 שנות אור.', 'פולוקס רשום שני בקבוצת תאומים, אבל הוא בהיר יותר מקסטור.'],
  },
  // Fomalhaut
  'star:113368': {
    en: ['It is circled by a huge ring of dust, photographed by space telescopes.', 'Its name means “mouth of the fish”.', 'Fomalhaut is 25 light-years away.', 'It is called the Lonely Star of Autumn: no other bright star is near it.'],
    he: ['מוקף טבעת ענקית של אבק, שצולמה בטלסקופי חלל.', 'פירוש השם: ״פה הדג״.', 'פומלהוט רחוק מאיתנו 25 שנות אור.', 'מכנים אותו ״הכוכב הבודד של הסתיו״: אין לידו אף כוכב בהיר אחר.'],
  },
  // Deneb
  'star:102098': {
    en: ['The most distant of the brightest stars. Its light set out more than a thousand years ago.', 'Its name means “tail”: the tail of the Swan.', 'Deneb gives off tens of thousands of times as much light as the Sun.',
      'Deneb, Vega and Altair form the Summer Triangle.', 'Deneb is the top of the Northern Cross.'],
    he: ['הרחוק ביותר מבין הכוכבים הבהירים. האור שלו יצא לדרך לפני יותר מאלף שנה.', 'פירוש השם: ״זנב״. הזנב של הברבור.', 'דנב פולט עשרות אלפי פעמים יותר אור מהשמש.',
      'דנב, וגה ואלטאיר יוצרים יחד את ״משולש הקיץ״.', 'דנב הוא הראש של ״הצלב הצפוני״.'],
  },
  // Regulus
  'star:49669': {
    en: ['Its name means “little king”. It marks the heart of the Lion.', 'Regulus is 79 light-years away.', 'Regulus turns once in 16 hours. Much faster, and it would tear itself apart.',
      'Regulus lies almost on the Sun’s path, so the Moon sometimes passes right in front of it.', 'Regulus is really four stars.'],
    he: ['פירוש השם: ״המלך הקטן״. הוא מסמן את לב האריה.', 'רגולוס רחוק מאיתנו 79 שנות אור.', 'רגולוס משלים סיבוב בתוך 16 שעות. קצת יותר מהר, והוא היה מתפרק.',
      'רגולוס נמצא כמעט על המסלול של השמש בשמיים, ולכן הירח עובר לפעמים בדיוק לפניו.', 'רגולוס הוא בעצם ארבעה כוכבים.'],
  },
  // Polaris
  'star:11767': {
    en: ['It stays almost still while the whole sky turns around it.', 'The North Star is not especially bright: about the 50th brightest star in the sky.', 'Its height above the horizon equals your latitude.',
      'Polaris is more than 400 light-years away.', 'Polaris is really three stars.', 'The two stars at the end of the Big Dipper’s bowl point straight to it.',
      'It will not be the North Star for ever: the Earth’s axis wobbles slowly, once in 26,000 years.'],
    he: ['נשאר כמעט במקום, וכל השמיים מסתובבים סביבו.', 'כוכב הצפון לא בהיר במיוחד: הוא בערך במקום ה־50 בבהירות בשמיים.', 'הגובה שלו מעל האופק שווה לקו הרוחב שבו אתם נמצאים.',
      'כוכב הצפון רחוק מאיתנו יותר מ־400 שנות אור.', 'כוכב הצפון הוא בעצם שלושה כוכבים.', 'שני הכוכבים שבקצה הקערה של העגלה הגדולה מצביעים ישר אליו.',
      'הוא לא יישאר כוכב הצפון לתמיד: הציר של כדור הארץ מתנדנד לאט, סיבוב אחד ב־26,000 שנה.'],
  },
  // Castor
  'star:36850': {
    en: ['One point of light, six stars.', 'Castor is 51 light-years away.', 'A small telescope splits Castor into two stars.'],
    he: ['נקודת אור אחת, שישה כוכבים.', 'קסטור רחוק מאיתנו 51 שנות אור.', 'בטלסקופ קטן קסטור מתפצל לשני כוכבים.'],
  },
  // Alpha Centauri
  'star:71683': {
    en: ['The closest star system to the Sun, 4.4 light-years away.', 'It is three stars. The smallest, Proxima, is the closest star of all to the Sun.', 'The third-brightest star in the night sky.',
      'A planet circles Proxima: the nearest known planet beyond our Solar System.', 'Voyager 1, travelling at 17 km a second, would need about 75,000 years to get this far.', 'From Europe and most of the United States it never rises.'],
    he: ['מערכת הכוכבים הקרובה ביותר לשמש, 4.4 שנות אור מכאן.', 'אלה שלושה כוכבים. הקטן שבהם, פרוקסימה, הוא הכוכב הקרוב ביותר לשמש.', 'הכוכב השלישי בבהירותו בשמי הלילה.',
      'סביב פרוקסימה חג כוכב לכת: כוכב הלכת הקרוב ביותר שמוכר לנו מחוץ למערכת השמש.', 'החללית וויאג׳ר 1, שנעה 17 קילומטרים בשנייה, הייתה צריכה כ־75,000 שנה כדי להגיע עד לכאן.', 'מישראל אי אפשר לראות אותו: הוא רחוק מדי בדרום השמיים.'],
  },
  // Mizar
  'star:65378': {
    en: ['Look closely: a fainter star, Alcor, sits right beside it. An old test of eyesight.', 'Mizar was the first double star ever seen through a telescope, in 1617.', 'Mizar is four stars and Alcor is two: six in all.',
      'Mizar is the middle star in the handle of the Big Dipper.', 'Mizar is 83 light-years away.'],
    he: ['הביטו היטב: ממש לידו יש כוכב חלש יותר, אלקור. מבחן ראייה עתיק.', 'מיזר היה הכוכב הכפול הראשון שנראה בטלסקופ, בשנת 1617.', 'מיזר הוא ארבעה כוכבים ואלקור שניים: שישה בסך הכול.',
      'מיזר הוא הכוכב האמצעי בידית של העגלה הגדולה.', 'מיזר רחוק מאיתנו 83 שנות אור.'],
  },
  // Algol
  'star:14576': {
    en: ['The “Demon Star” dims for a few hours about every three days.', 'It dims when a fainter star passes in front of the bright one.', 'Its name comes from the Arabic for “the ghoul”.', 'Algol marks the head of Medusa, held up by Perseus.',
      'Algol is about 90 light-years away.'],
    he: ['״כוכב השד״ מתעמעם לכמה שעות בערך כל שלושה ימים.', 'הוא מתעמעם כשכוכב חלש יותר עובר לפני הכוכב הבהיר.', 'מקור השם בערבית: ״הע׳וּל״, השד.', 'אלגול מסמן את הראש של מדוזה, שפרסאוס מחזיק ביד.',
      'אלגול רחוק מאיתנו כ־90 שנות אור.'],
  },
  // Albireo
  'star:95947': {
    en: ['In a small telescope it splits into a gold star and a blue one.', 'Albireo marks the head of the Swan.', 'Albireo is about 400 light-years away.'],
    he: ['בטלסקופ קטן הוא מתפצל לכוכב זהוב ולכוכב כחול.', 'אלביראו מסמן את הראש של הברבור.', 'אלביראו רחוק מאיתנו כ־400 שנות אור.'],
  },
  'dso:M31': {
    en: ['The most distant thing you can see without a telescope: 2.5 million light-years away.', 'The light you see left Andromeda 2.5 million years ago, long before there were modern humans.', 'Andromeda holds about a trillion stars.',
      'Andromeda and the Milky Way are drawing closer, and may merge in a few billion years.', 'In the sky Andromeda is as wide as six full Moons, but only its bright centre is easy to see.',
      'Until the 1920s, people thought Andromeda was a cloud inside our own galaxy.'],
    he: ['הדבר הרחוק ביותר שאפשר לראות בלי טלסקופ: 2.5 מיליון שנות אור מכאן.', 'האור שאתם רואים יצא מאנדרומדה לפני 2.5 מיליון שנה, הרבה לפני שהיה אדם מודרני.', 'באנדרומדה יש בערך טריליון כוכבים.',
      'אנדרומדה ושביל החלב מתקרבות זו לזו, ואולי יתמזגו בעוד כמה מיליארדי שנים.', 'בשמיים אנדרומדה רחבה כמו שישה ירחים מלאים, אבל קל לראות רק את המרכז הבהיר שלה.',
      'עד שנות ה־20 של המאה ה־20 חשבו שאנדרומדה היא ענן בתוך הגלקסיה שלנו.'],
  },
  'dso:M42': {
    en: ['A cloud where new stars are being born right now.', 'The Orion Nebula is about 1,350 light-years away.', 'Without a telescope it is the fuzzy middle “star” of Orion’s sword.', 'The cloud is about 24 light-years across.',
      'Four young stars at its heart, the Trapezium, light up the whole cloud.'],
    he: ['ענן שבו נולדים כוכבים חדשים ממש עכשיו.', 'ערפילית אוריון רחוקה מאיתנו כ־1,350 שנות אור.', 'בלי טלסקופ, זה ה״כוכב״ המטושטש שבאמצע החרב של אוריון.', 'רוחב הענן כ־24 שנות אור.',
      'ארבעה כוכבים צעירים בלב הערפילית, ״הטרפז״, מאירים את כל הענן.'],
  },
  'dso:M45': {
    en: ['Most people count six stars. A telescope shows hundreds.', 'The Pleiades are about 440 light-years away.', 'These stars are young: when the first dinosaurs walked the Earth, they did not exist yet.',
      'In Japan the Pleiades are called Subaru. Look at the badge on the cars.', 'The Pleiades appear in the Bible, in Homer and in the stories of almost every people.', 'They are also called the Seven Sisters.'],
    he: ['רוב האנשים סופרים שישה כוכבים. בטלסקופ רואים מאות.', 'הפליאדות רחוקות מאיתנו כ־440 שנות אור.', 'אלה כוכבים צעירים: כשהדינוזאורים הראשונים הלכו על כדור הארץ, הם עוד לא היו קיימים.',
      'ביפן קוראים לפליאדות ״סובארו״. הביטו בסמל של המכוניות.', 'בתנ״ך הפליאדות נקראות ״כימה״.', 'מכנים אותן גם ״שבע האחיות״.'],
  },
};

// Each object's lines are dealt like a pack of cards: shuffled, shown one after another, and shuffled again when
// they run out, so the same line does not come up twice in a row.
const deck = new Map<string, number[]>();
/** A fact about an object in the given language, a different one on each call, or null when there are none. Other languages get the English lines. */
export function nextFact(id: ObjId, lang: string): string | null {
  const f = FACTS[id]; if (!f) return null;
  const list = lang === 'he' ? f.he : f.en, key = id + '|' + lang; let left = deck.get(key);
  if (!left || !left.length) {
    const last = left ? deck.get(key + '|last')?.[0] : undefined;
    left = list.map((_, i) => i); for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
    if (left.length > 1 && left[left.length - 1] === last) left.reverse();   // the new pack does not open with the line just shown
    deck.set(key, left);
  }
  const i = left.pop()!; deck.set(key + '|last', [i]); return list[i];
}
/** Whether an object has facts at all (used by tests and tools). */
export const factCount = (id: ObjId, lang: string) => { const f = FACTS[id]; return f ? (lang === 'he' ? f.he : f.en).length : 0; };
