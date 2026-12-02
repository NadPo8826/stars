// Reference figures for the Sun, Moon and planets (rounded values from NASA's planetary fact sheets).
// Numbers are language-neutral; labels and units come from the i18n strings.
export interface PlanetFacts {
  orbit: { aMkm: number; au: number; periMkm: number; aphMkm: number; periodDays: number; ecc: number; incl: number };
  body: { diameterKm: number; massE: number; gravityG: number; dayHours: number; tilt: number; moons: number; tempC: number; escape: number; density: number };
  /** Main gases as [string key suffix, percent]; empty when there is no real atmosphere. pressure in Earth atmospheres (null for gas giants). */
  atmo: { gases: [string, number][]; pressure: number | null };
}

export const PLANETS: Record<string, PlanetFacts> = {
  'planet:mercury': { orbit: { aMkm: 57.9, au: 0.387, periMkm: 46.0, aphMkm: 69.8, periodDays: 88.0, ecc: 0.206, incl: 7.0 }, body: { diameterKm: 4879, massE: 0.055, gravityG: 0.38, dayHours: 1407.6, tilt: 0.03, moons: 0, tempC: 167, escape: 4.3, density: 5.43 }, atmo: { gases: [], pressure: 0 } },
  'planet:venus': { orbit: { aMkm: 108.2, au: 0.723, periMkm: 107.5, aphMkm: 108.9, periodDays: 224.7, ecc: 0.007, incl: 3.39 }, body: { diameterKm: 12104, massE: 0.815, gravityG: 0.90, dayHours: 5832.5, tilt: 177.4, moons: 0, tempC: 464, escape: 10.4, density: 5.24 }, atmo: { gases: [['CO2', 96.5], ['N2', 3.5]], pressure: 92 } },
  'planet:mars': { orbit: { aMkm: 227.9, au: 1.524, periMkm: 206.7, aphMkm: 249.3, periodDays: 687.0, ecc: 0.093, incl: 1.85 }, body: { diameterKm: 6792, massE: 0.107, gravityG: 0.38, dayHours: 24.6, tilt: 25.2, moons: 2, tempC: -65, escape: 5.0, density: 3.93 }, atmo: { gases: [['CO2', 95], ['N2', 2.8], ['Ar', 2]], pressure: 0.006 } },
  'planet:jupiter': { orbit: { aMkm: 778.5, au: 5.20, periMkm: 740.6, aphMkm: 816.4, periodDays: 4331, ecc: 0.049, incl: 1.30 }, body: { diameterKm: 142984, massE: 317.8, gravityG: 2.5, dayHours: 9.9, tilt: 3.1, moons: 115, tempC: -110, escape: 59.5, density: 1.33 }, atmo: { gases: [['H2', 90], ['He', 10]], pressure: null } },
  'planet:saturn': { orbit: { aMkm: 1432, au: 9.57, periMkm: 1357.6, aphMkm: 1506.5, periodDays: 10759, ecc: 0.052, incl: 2.49 }, body: { diameterKm: 120536, massE: 95.2, gravityG: 1.06, dayHours: 10.7, tilt: 26.7, moons: 293, tempC: -140, escape: 35.5, density: 0.69 }, atmo: { gases: [['H2', 96.3], ['He', 3.25]], pressure: null } },
  'planet:uranus': { orbit: { aMkm: 2867, au: 19.17, periMkm: 2733, aphMkm: 3001, periodDays: 30687, ecc: 0.047, incl: 0.77 }, body: { diameterKm: 51118, massE: 14.5, gravityG: 0.90, dayHours: 17.2, tilt: 97.8, moons: 29, tempC: -195, escape: 21.3, density: 1.27 }, atmo: { gases: [['H2', 82.5], ['He', 15.2], ['CH4', 2.3]], pressure: null } },
  'planet:neptune': { orbit: { aMkm: 4515, au: 30.18, periMkm: 4471, aphMkm: 4559, periodDays: 60190, ecc: 0.010, incl: 1.77 }, body: { diameterKm: 49528, massE: 17.1, gravityG: 1.14, dayHours: 16.1, tilt: 28.3, moons: 16, tempC: -200, escape: 23.5, density: 1.64 }, atmo: { gases: [['H2', 80], ['He', 19], ['CH4', 1.5]], pressure: null } },
  moon: { orbit: { aMkm: 0.3844, au: 0.00257, periMkm: 0.3633, aphMkm: 0.4055, periodDays: 27.3, ecc: 0.055, incl: 5.1 }, body: { diameterKm: 3475, massE: 0.0123, gravityG: 0.166, dayHours: 655.7, tilt: 6.7, moons: 0, tempC: -20, escape: 2.4, density: 3.34 }, atmo: { gases: [], pressure: 0 } },
};

export const SUN = { diameterKm: 1391400, diameterEarths: 109, massE: 333000, tempK: 5772, rotationDays: 25, ageGyr: 4.6, spectral: 'G2V', gravityG: 28, escape: 617.6, density: 1.41, gases: [['H2', 73], ['He', 25]] as [string, number][] };
