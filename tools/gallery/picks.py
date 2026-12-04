# The photos chosen for the gallery, by hand, from NASA's Image and Video Library.
# Each row: NASA id, Hebrew caption, English caption, and the credit when the library's own field is empty or untidy.
G = 'GSFC_20171208_Archive_'
SP_HE, SP_EN = 'באור תת־אדום (טלסקופ החלל שפיצר)', 'In infrared light (Spitzer Space Telescope)'
WISE_HE, WISE_EN = 'באור תת־אדום (טלסקופ החלל WISE)', 'In infrared light (WISE space telescope)'
GX_HE, GX_EN = 'באור על־סגול (טלסקופ החלל GALEX)', 'In ultraviolet light (GALEX space telescope)'
HB_HE, HB_EN = 'בצילום טלסקופ החלל האבל', 'Seen by the Hubble Space Telescope'
HERITAGE = 'NASA, ESA and the Hubble Heritage Team (STScI/AURA)'
MESS = 'NASA/Johns Hopkins University Applied Physics Laboratory/Carnegie Institution of Washington'
ACS = 'NASA, H. Ford (JHU), G. Illingworth (UCSC/LO), M. Clampin (STScI), G. Hartig (STScI), the ACS Science Team and ESA'
PICKS = {
 'sun': [
  (G + 'e000790', 'סיב כהה וארוך של גז חוצה את פני השמש, פברואר 2015', 'A long dark filament of gas across the Sun, February 2015', 'NASA/Goddard/SDO'),
  ('PIA18167', 'סיב ענק מתפרץ מהשמש אל החלל, אוגוסט 2012', 'A giant filament erupts from the Sun, August 2012', None),
  (G + 'e002168', 'בליטת גז מתפרצת משפת השמש, מרץ 2010', 'A prominence erupts from the edge of the Sun, March 2010', 'NASA/GSFC/SDO'),
  (G + 'e000759', 'שני חורים בעטרת השמש, האזורים הכהים, באור על־סגול', 'Two coronal holes, the dark areas, in ultraviolet light', 'NASA/Goddard/SDO'),
  ('PIA22645', 'לולאות של גז לוהט מעל אזור פעיל בשמש', 'Loops of hot gas above an active region', None)],
 'moon': [
  ('as11-44-6667', 'הירח המלא בצילום מהחללית אפולו 11, יולי 1969', 'The full Moon photographed from Apollo 11, July 1969', 'NASA'),
  ('as08-14-2383', 'כדור הארץ עולה מעל אופק הירח. אפולו 8, דצמבר 1968', 'Earth rising over the Moon’s horizon. Apollo 8, December 1968', 'NASA'),
  ('art002e021278', 'כדור הארץ שוקע מאחורי הירח. ארטמיס 2, אפריל 2026', 'Earth setting behind the Moon. Artemis II, April 2026', 'NASA'),
  ('PIA00405', 'הירח בצילום החללית גלילאו, 1992. המכתש הבהיר למטה הוא טיכו', 'The Moon seen by the Galileo spacecraft, 1992. The bright crater at the bottom is Tycho', None),
  ('PIA12927', 'הרים על הירח בצילום החללית LRO', 'Mountains on the Moon, seen by the Lunar Reconnaissance Orbiter', None)],
 'planet:mercury': [
  ('PIA11220', 'כוכב חמה בצילום החללית מסנג׳ר', 'Mercury seen by the MESSENGER spacecraft', None),
  (G + 'e001545', 'כוכב חמה בצבעים מודגשים, שמבליטים את ההבדלים בין הסלעים', 'Mercury in enhanced colours that bring out the differences between its rocks', MESS),
  (G + 'e000764', 'אגן קלוריס, מכתש הפגיעה הענק של כוכב חמה, בצבעים מודגשים', 'Caloris basin, Mercury’s giant impact basin, in enhanced colour', MESS),
  ('PIA10176', 'האופק של כוכב חמה', 'Mercury’s horizon', None)],
 'planet:venus': [
  ('PIA23791', 'העננים של נוגה בצילום החללית מארינר 10, 1974', 'The clouds of Venus, photographed by Mariner 10 in 1974', None),
  ('PIA00104', 'פני השטח של נוגה מתחת לעננים, במיפוי מכ״ם של החללית מגלן', 'The surface of Venus beneath the clouds, mapped by radar from the Magellan spacecraft', None),
  ('PIA00234', 'הר הגעש גולה מונס, בהדמיה שנבנתה מנתוני המכ״ם של מגלן', 'The volcano Gula Mons, a view built from Magellan’s radar data', None)],
 'planet:mars': [
  ('PIA00003', 'מאדים וקניון ואלס מרינריס לרוחבו. פסיפס מצילומי החללית ויקינג', 'Mars with the Valles Marineris canyon across it. A mosaic of Viking Orbiter images', None),
  ('PIA03154', 'מאדים בצילום טלסקופ החלל האבל, 2001', 'Mars seen by the Hubble Space Telescope, 2001', 'NASA and the Hubble Heritage Team (STScI/AURA)'),
  ('PIA02005', 'הרי הגעש של תרסיס וקניון ואלס מרינריס', 'The Tharsis volcanoes and Valles Marineris', None),
  ('PIA21605', 'ערוצים במדרון של מכתש קרופאק, בצבעים מודגשים', 'Gullies on the slope of Krupac Crater, in enhanced colour', None),
  ('PIA21600', 'חול כהה שנישא ברוח מעל שכבות סלע בקניון גנגס', 'Dark windblown sand over rock layers in Ganges Chasma', None)],
 'planet:jupiter': [
  ('PIA04866', 'צדק בצילום החללית קסיני, 2000', 'Jupiter seen by the Cassini spacecraft, 2000', None),
  ('PIA01384', 'הכתם האדום הגדול בצילום וויאג׳ר 1, 1979', 'The Great Red Spot seen by Voyager 1, 1979', None),
  ('hubble-captures-vivid-auroras-in-jupiters-atmosphere_28000029525_o', 'זוהר קוטב בצדק: צילום של האבל באור על־סגול, על גבי תמונה באור נראה', 'Auroras on Jupiter: Hubble’s ultraviolet view laid over a visible-light picture', 'NASA, ESA and J. Nichols (University of Leicester)'),
  ('PIA02873', 'צדק בצבע אמיתי, מצילומי החללית קסיני', 'Jupiter in true colour, from Cassini images', None),
  ('PIA00343', 'רצועות העננים של צדק בצילום וויאג׳ר, 1979', 'Jupiter’s cloud bands seen by Voyager, 1979', None),
  ('PIA21033', 'הזוהר הדרומי של צדק באור תת־אדום, בצילום החללית ג׳ונו', 'Jupiter’s southern aurora in infrared, seen by the Juno spacecraft', None)],
 'planet:saturn': [
  ('PIA06193', 'שבתאי וטבעותיו בצילום החללית קסיני, 2004', 'Saturn and its rings seen by the Cassini spacecraft, 2004', None),
  ('PIA08329', 'שבתאי מסתיר את השמש, והטבעות מוארות מאחור. קסיני, 2006', 'Saturn hides the Sun and the rings are lit from behind. Cassini, 2006', None),
  ('PIA14945', 'הקוטב הצפוני של שבתאי והסערה המשושה שסביבו', 'Saturn’s north pole and the six-sided storm around it', None),
  ('PIA11141', 'שבתאי בצבע טבעי. קסיני, 2008', 'Saturn in natural colour. Cassini, 2008', None),
  ('PIA17172', 'מבט לאחור אל שבתאי. הנקודה הקטנה מתחת לטבעות היא כדור הארץ. קסיני, 2013', 'Looking back at Saturn. The small dot below the rings is Earth. Cassini, 2013', None),
  ('PIA21352', 'הטבעות נעלמות מעבר לאופק של שבתאי', 'The rings curving away beyond Saturn’s horizon', None)],
 'planet:uranus': [
  ('PIA18182', 'אורנוס בצילום וויאג׳ר 2, 1986', 'Uranus seen by Voyager 2, 1986', None),
  ('PIA00032', 'אורנוס בצבע אמיתי (משמאל) ובצבעים מודגשים', 'Uranus in true colour (left) and in false colour', None),
  ('PIA00346', 'סהר של אורנוס, מראה שאי אפשר לראות מכדור הארץ', 'A crescent Uranus, a view never possible from Earth', None),
  ('PIA18185', 'מירנדה, ירח קפוא של אורנוס', 'Miranda, an icy moon of Uranus', None)],
 'planet:neptune': [
  ('PIA01492', 'נפטון בצילום וויאג׳ר 2, 1989', 'Neptune seen by Voyager 2, 1989', None),
  ('PIA00048', 'הכתם הכהה הגדול והעננים הבהירים של נפטון', 'Neptune’s Great Dark Spot and bright clouds', None),
  ('PIA02215', 'הסהרים של נפטון ושל ירחו טריטון, במבט לאחור של וויאג׳ר 2', 'The crescents of Neptune and its moon Triton, as Voyager 2 looked back', None),
  ('PIA02246', 'טריטון, הירח הגדול של נפטון', 'Triton, Neptune’s largest moon', None)],
 'planet:pluto': [
  ('PIA19952', 'פלוטו בצבעים מודגשים, בצילום החללית ניו הורייזנס, 2015', 'Pluto in enhanced colour, seen by the New Horizons spacecraft, 2015', None),
  ('PIA19948', 'הרי קרח ומישורים קפואים בפלוטו, קרוב לשקיעה', 'Pluto’s ice mountains and frozen plains near sunset', None),
  ('PIA20291', 'פלוטו בצבע, יום לפני המעבר הקרוב של ניו הורייזנס', 'Pluto in colour, a day before New Horizons’ closest pass', None),
  ('PIA21590', 'האטמוספרה הכחולה של פלוטו, מוארת מאחור', 'Pluto’s blue atmosphere, lit from behind', None)],
 'sat:25544': [
  ('jsc2021e064213_alt', 'תחנת החלל בצילום מחללית דרגון, 2021', 'The Space Station photographed from a Dragon spacecraft, 2021', 'NASA'),
  ('jsc2021e064215_alt', 'התחנה מזווית אחרת, באותה טיסה סביבה', 'The station from another angle, on the same fly-around', 'NASA'),
  ('sts105-713-037', 'התחנה מעל כדור הארץ ב־2001, כשהייתה קטנה בהרבה', 'The station above Earth in 2001, when it was much smaller', 'NASA'),
  ('iss044e012986', 'זוהר הקוטב מחלון התחנה, 2015', 'An aurora seen from the station’s window, 2015', 'NASA')],
 'sat:20580': [
  ('s125e012033', 'האבל אחרי השחרור ממעבורת החלל אטלנטיס, בביקור האחרון אצלו, 2009', 'Hubble after its release from Space Shuttle Atlantis, on the last visit to it, 2009', 'NASA'),
  ('s109e5700', 'האבל עם לוחות שמש חדשים, 2002', 'Hubble with new solar arrays, 2002', 'NASA'),
  ('sts061-86-030', 'האבל במפרץ המטען של המעבורת אנדוור, במשימת התיקון הראשונה, 1993', 'Hubble in Space Shuttle Endeavour’s cargo bay on the first repair mission, 1993', 'NASA'),
  ('sts082-709-097', 'האבל מורם ממפרץ המטען של המעבורת דיסקברי, 1997', 'Hubble lifted out of Space Shuttle Discovery’s cargo bay, 1997', 'NASA')],
 'dso:M1': [
  ('PIA03606', HB_HE, HB_EN, 'NASA, ESA, J. Hester and A. Loll (Arizona State University)'),
  (G + 'e000273', 'לב הערפילית בצילום האבל. במרכז נמצא הפולסר, כוכב נייטרונים שמסתובב 30 פעם בשנייה', 'The heart of the nebula, by Hubble. At its centre is the pulsar, a neutron star spinning 30 times a second', 'NASA and ESA; acknowledgement: J. Hester (ASU) and M. Weisskopf (NASA/MSFC)')],
 'dso:M5': [(G + 'e001116', HB_HE, HB_EN, 'ESA/Hubble & NASA')],
 'dso:M8': [
  (G + 'e001955', 'לב הערפילית בצילום האבל', 'The heart of the nebula, by Hubble', 'NASA, ESA'),
  (G + 'e000671', 'ענני גז ואבק במרכז הערפילית, בצילום האבל', 'Clouds of gas and dust at the centre of the nebula, by Hubble', 'NASA, ESA, J. Trauger (Jet Propulsion Laboratory)'),
  ('PIA13453', 'הערפילית כולה ' + WISE_HE, 'The whole nebula in infrared light (WISE space telescope)', None),
  ('PIA14728', SP_HE, SP_EN, None)],
 'dso:M16': [
  (G + 'e000842', '״עמודי הבריאה״ באור תת־אדום קרוב, בצילום האבל, 2014', 'The “Pillars of Creation” in near-infrared light, by Hubble, 2014', HERITAGE),
  ('PIA09107', SP_HE, SP_EN, None),
  ('PIA25433', 'הערפילית וסביבתה ' + WISE_HE, 'The nebula and its surroundings in infrared light (WISE space telescope)', None)],
 'dso:M17': [
  ('0302063', HB_HE, HB_EN, 'NASA'),
  ('0203048', 'מרכז הערפילית בצילום האבל, 2002', 'The centre of the nebula, by Hubble, 2002', ACS),
  ('PIA23409', 'באור תת־אדום, מהמצפה המוטס SOFIA', 'In infrared light, from the airborne observatory SOFIA', None)],
 'dso:M20': [
  ('PIA17834', WISE_HE, WISE_EN, None),
  ('0302064', 'פרט מהערפילית בצילום האבל', 'A detail of the nebula, by Hubble', 'NASA'),],
 'dso:M27': [
  ('PIA04249', 'פרט מהערפילית בצילום האבל: גושים של גז ואבק', 'A close-up by Hubble: knots of gas and dust', None),
  ('PIA14417', 'הערפילית כולה ' + SP_HE, 'The whole nebula in infrared light (Spitzer Space Telescope)', None)],
 'dso:M31': [
  ('PIA15416', 'באור על־סגול נראים הכוכבים הצעירים והחמים שבזרועות (GALEX)', 'Ultraviolet light shows the hot young stars in the arms (GALEX)', None),
  ('PIA12832', WISE_HE, WISE_EN, None),
  ('PIA26276', 'כוכבים וענני אבק ' + SP_HE, 'Stars and dust clouds in infrared light (Spitzer Space Telescope)', None)],
 'dso:M33': [
  (G + 'e001913', 'באור על־סגול (טלסקופ החלל סוויפט)', 'In ultraviolet light (Swift space telescope)', 'NASA/Swift Science Team/Stefan Immler'),
  ('PIA13452', WISE_HE, WISE_EN, None)],
 'dso:M42': [
  ('PIA01322', 'לב הערפילית, בשילוב צילומים של האבל ושל שפיצר', 'The heart of the nebula, combining Hubble and Spitzer images', None),
  ('PIA04227', 'פרט מהערפילית בצילום האבל: גל הלם סביב כוכב צעיר', 'A close-up by Hubble: a bow shock around a young star', 'NASA and the Hubble Heritage Team (STScI/AURA)'),
  ('PIA08653', SP_HE, SP_EN, None),
  ('PIA16684', 'הערפילית וסביבתה ' + WISE_HE, 'The nebula and its surroundings in infrared light (WISE space telescope)', None)],
 'dso:M45': [
  ('PIA09263', 'הצביר וענני האבק שסביבו ' + SP_HE, 'The cluster and the dust clouds around it, in infrared light (Spitzer Space Telescope)', None),
  ('PIA09262', 'ענני אבק בתוך הצביר ' + SP_HE, 'Dust clouds inside the cluster, in infrared light (Spitzer Space Telescope)', None)],
 'dso:M51': [
  ('PIA04230', HB_HE, HB_EN, 'NASA and the Hubble Heritage Team (STScI/AURA)'),
  (G + 'e001925', 'הזרועות בצילום האבל', 'The arms, by Hubble', 'NASA, ESA, S. Beckwith (STScI) and the Hubble Heritage Team (STScI/AURA)'),
  ('PIA04628', GX_HE, GX_EN, None)],
 'dso:M57': [
  (G + 'e001464', 'בצילום האבל, בשילוב תצפיות מהקרקע', 'By Hubble, combined with observations from the ground', 'NASA, ESA, C.R. O’Dell (Vanderbilt University) and D. Thompson (Large Binocular Telescope Observatory)'),
  ('PIA14443', 'בצילום האבל, בצבעים קרובים לאמיתיים', 'By Hubble, in colours close to the real ones', None),
  ('PIA07343', 'באור תת־אדום נגלית מעטפת חיצונית שדומה לפרח (שפיצר)', 'Infrared light reveals a flower-like outer shell (Spitzer)', None)],
 'dso:M58': [('PIA08007', SP_HE, SP_EN, None)],
 'dso:M63': [(G + 'e000615', HB_HE, HB_EN, 'ESA/Hubble & NASA'), ('PIA13901', SP_HE, SP_EN, None)],
 'dso:M81': [
  ('PIA09579', 'שילוב של אור נראה, תת־אדום ועל־סגול (האבל, שפיצר ו־GALEX)', 'Visible, infrared and ultraviolet light combined (Hubble, Spitzer and GALEX)', None),
  ('PIA04936', SP_HE, SP_EN, None),
  ('PIA13454', 'M81 ושכנתה M82 ' + WISE_HE, 'M81 and its neighbour M82 in infrared light (WISE space telescope)', None)],
 'dso:M82': [
  ('PIA04218', HB_HE, HB_EN, None),
  ('PIA13454', 'M82 ושכנתה M81 ' + WISE_HE, 'M82 and its neighbour M81 in infrared light (WISE space telescope)', None)],
 'dso:M83': [
  (G + 'e001262', HB_HE, HB_EN, HERITAGE),
  ('PIA13117', WISE_HE, WISE_EN, None),
  ('PIA07903', GX_HE, GX_EN, None)],
 'dso:M94': [
  (G + 'e000526', 'מרכז הגלקסיה בצילום האבל', 'The centre of the galaxy, by Hubble', 'ESA/Hubble & NASA'),
  ('PIA17245', 'טבעת של כוכבים צעירים באור על־סגול (GALEX)', 'A ring of young stars in ultraviolet light (GALEX)', None),
  ('PIA17011', SP_HE, SP_EN, None)],
 'dso:M96': [(G + 'e000623', HB_HE, HB_EN, 'ESA/Hubble & NASA and the LEGUS Team; acknowledgement: R. Gendler')],
 'dso:M100': [('PIA15910', SP_HE, SP_EN, None)],
 'dso:M101': [('PIA10967', SP_HE, SP_EN, None), ('PIA14403', WISE_HE, WISE_EN, None)],
 'dso:M104': [
  ('PIA15226', HB_HE, HB_EN, None),
  ('PIA07899', 'שילוב של אור נראה (האבל) ותת־אדום (שפיצר)', 'Visible light (Hubble) and infrared (Spitzer) combined', 'NASA/JPL-Caltech/University of Arizona/STScI'),
  ('PIA15426', SP_HE, SP_EN, None)],
 'dso:LMC': [
  ('PIA07136', 'הענן כולו ' + SP_HE, 'The whole cloud in infrared light (Spitzer Space Telescope)', None),
  (G + 'e001642', 'אזור של לידת כוכבים בענן, בצילום האבל', 'A star-forming region in the cloud, by Hubble', 'NASA, ESA; acknowledgement: Josh Lake'),
  ('PIA04609', 'שרידי התפוצצות של כוכב בענן, בצילום האבל', 'The remains of an exploded star in the cloud, by Hubble', None)],
 'dso:SMC': [
  ('PIA13124', 'הענן כולו ' + WISE_HE, 'The whole cloud in infrared light (WISE space telescope)', None),
  ('PIA08516', 'שריד של סופרנובה ואזור של לידת כוכבים בענן (שפיצר)', 'A supernova remnant and a star-forming region in the cloud (Spitzer)', None)],
 'dso:NGC5139': [('PIA13125', WISE_HE, WISE_EN, None)],
 'dso:NGC104': [(G + 'e000722', 'מרכז הצביר בצילום האבל', 'The centre of the cluster, by Hubble', 'NASA, ESA, H. Richer and J. Heyl (University of British Columbia); acknowledgement: J. Mack (STScI) and G. Piotto (University of Padova)')],
 'dso:NGC3372': [
  ('carina_nebula', '״הצוקים הקוסמיים״ בשולי הערפילית, בצילום טלסקופ החלל ג׳יימס וב', 'The “Cosmic Cliffs” at the edge of the nebula, seen by the James Webb Space Telescope', 'NASA, ESA, CSA, STScI'),
  (G + 'e002076', 'עמוד של גז ואבק בערפילית, בצילום האבל', 'A pillar of gas and dust in the nebula, by Hubble', 'NASA, ESA, M. Livio and the Hubble 20th Anniversary Team (STScI)'),
  ('PIA03515', 'עמודי אבק ' + SP_HE, 'Pillars of dust in infrared light (Spitzer Space Telescope)', None)],
 'dso:NGC2244': [
  ('PIA13126', 'ערפילית הרוזטה שסביב הצביר ' + WISE_HE, 'The Rosette Nebula around the cluster, in infrared light (WISE space telescope)', None),],
 'dso:NGC2264': [
  ('PIA03244', 'כוכבים צעירים ' + SP_HE, 'Young stars in infrared light (Spitzer Space Telescope)', None),
  ('0203047', 'ערפילית החרוט בצילום האבל, 2002', 'The Cone Nebula, by Hubble, 2002', ACS)],
 'dso:NGC7293': [
  ('PIA18164', HB_HE, HB_EN, None),
  ('PIA09178', SP_HE, SP_EN, None),
  ('PIA15817', 'שילוב של אור תת־אדום ועל־סגול (שפיצר ו־GALEX)', 'Infrared and ultraviolet light combined (Spitzer and GALEX)', None)],
 'dso:NGC7000': [('PIA13843', SP_HE, SP_EN, None)],
 'dso:NGC253': [('PIA17256', SP_HE, SP_EN, None), ('PIA13440', WISE_HE, WISE_EN, None)],
 'dso:NGC5128': [
  (G + 'e001893', 'נתיבי האבק במרכז הגלקסיה, בצילום האבל', 'The dust lanes at the centre of the galaxy, by Hubble', 'NASA, ESA and the Hubble Heritage (STScI/AURA)-ESA/Hubble Collaboration; acknowledgement: R. O’Connell (University of Virginia) and the WFC3 Scientific Oversight Committee'),
  ('PIA06007', SP_HE, SP_EN, None),
  ('PIA07912', GX_HE, GX_EN, None)],
 'dso:NGC2070': [
  (G + 'e001677', 'צבירי הכוכבים שבלב הערפילית, בצילום האבל', 'The star clusters at the heart of the nebula, by Hubble', 'NASA, ESA and E. Sabbi (ESA/STScI)'),
  ('PIA23647', SP_HE, SP_EN, None),
  ('PIA04200', HB_HE, HB_EN, 'NASA, N. Walborn and J. Maíz-Apellániz (STScI), R. Barbá (La Plata Observatory)')],
 'dso:IC434': [
  ('PIA16008', 'ערפילית ראש הסוס באור תת־אדום, בצילום האבל, 2013', 'The Horsehead Nebula in infrared light, by Hubble, 2013', None),
  ('PIA04215', 'באור נראה, בצילום האבל', 'In visible light, by Hubble', 'NASA, NOAO, ESA and the Hubble Heritage Team (STScI/AURA)'),
  ('PIA13448', 'ראש הסוס וערפילית הלהבה ' + WISE_HE, 'The Horsehead and the Flame Nebula in infrared light (WISE space telescope)', None),
  ('PIA18905', SP_HE, SP_EN, None)],
 'dso:NGC6960': [
  (G + 'e000607', 'פרט מהערפילית בצילום האבל, 2015', 'A detail of the nebula, by Hubble, 2015', HERITAGE),
  ('PIA15415', 'לולאת הברבור כולה, שהערפילית היא חלק ממנה, באור על־סגול (GALEX)', 'The whole Cygnus Loop, of which the nebula is one part, in ultraviolet light (GALEX)', None)],
 'dso:NGC6543': [('PIA16009', HB_HE, HB_EN, None)],
}
