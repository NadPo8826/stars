// Turns a bought star into everything the certificate needs: wording in the current language, facts, and the chart.
import type { Catalog } from '../core/catalog';
import { designationOf, nameOf, getObj } from '../core/catalog';
import { bodyStates } from '../core/astro';
import type { CertData, ChartSpec } from '../core/certificate';
import { certNumber } from '../core/naming';
import { useApp } from '../core/store';
import { currentLang, isRtl, loc, t } from '../core/i18n';
import type { StarGift } from '../core/types';
import { fmtMag, type ObjInfo } from './common';

const GENITIVE: Record<string, string> = {
  And: 'Andromedae', Ant: 'Antliae', Aps: 'Apodis', Aqr: 'Aquarii', Aql: 'Aquilae', Ara: 'Arae', Ari: 'Arietis', Aur: 'Aurigae', Boo: 'Boötis', Cae: 'Caeli', Cam: 'Camelopardalis', Cnc: 'Cancri',
  CVn: 'Canum Venaticorum', CMa: 'Canis Majoris', CMi: 'Canis Minoris', Cap: 'Capricorni', Car: 'Carinae', Cas: 'Cassiopeiae', Cen: 'Centauri', Cep: 'Cephei', Cet: 'Ceti', Cha: 'Chamaeleontis',
  Cir: 'Circini', Col: 'Columbae', Com: 'Comae Berenices', CrA: 'Coronae Australis', CrB: 'Coronae Borealis', Crv: 'Corvi', Crt: 'Crateris', Cru: 'Crucis', Cyg: 'Cygni', Del: 'Delphini', Dor: 'Doradus',
  Dra: 'Draconis', Equ: 'Equulei', Eri: 'Eridani', For: 'Fornacis', Gem: 'Geminorum', Gru: 'Gruis', Her: 'Herculis', Hor: 'Horologii', Hya: 'Hydrae', Hyi: 'Hydri', Ind: 'Indi', Lac: 'Lacertae', Leo: 'Leonis',
  LMi: 'Leonis Minoris', Lep: 'Leporis', Lib: 'Librae', Lup: 'Lupi', Lyn: 'Lyncis', Lyr: 'Lyrae', Men: 'Mensae', Mic: 'Microscopii', Mon: 'Monocerotis', Mus: 'Muscae', Nor: 'Normae', Oct: 'Octantis',
  Oph: 'Ophiuchi', Ori: 'Orionis', Pav: 'Pavonis', Peg: 'Pegasi', Per: 'Persei', Phe: 'Phoenicis', Pic: 'Pictoris', Psc: 'Piscium', PsA: 'Piscis Austrini', Pup: 'Puppis', Pyx: 'Pyxidis', Ret: 'Reticuli',
  Sge: 'Sagittae', Sgr: 'Sagittarii', Sco: 'Scorpii', Scl: 'Sculptoris', Sct: 'Scuti', Ser: 'Serpentis', Sex: 'Sextantis', Tau: 'Tauri', Tel: 'Telescopii', Tri: 'Trianguli', TrA: 'Trianguli Australis',
  Tuc: 'Tucanae', UMa: 'Ursae Majoris', UMi: 'Ursae Minoris', Vel: 'Velorum', Vir: 'Virginis', Vol: 'Volantis', Vul: 'Vulpeculae',
};
const GREEK: Record<string, string> = { α: 'Alpha', β: 'Beta', γ: 'Gamma', δ: 'Delta', ε: 'Epsilon', ζ: 'Zeta', η: 'Eta', θ: 'Theta', ι: 'Iota', κ: 'Kappa', λ: 'Lambda', μ: 'Mu', ν: 'Nu', ξ: 'Xi', ο: 'Omicron', π: 'Pi', ρ: 'Rho', σ: 'Sigma', τ: 'Tau', υ: 'Upsilon', φ: 'Phi', χ: 'Chi', ψ: 'Psi', ω: 'Omega' };
const SUP = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];
/** "Alpha Canis Majoris", "79 Ursae Majoris", "HIP 12345": the formal designation, written out. */
function formal(o: ObjInfo['obj']): string {
  const gen = GENITIVE[o.con ?? ''] ?? o.con ?? '';
  if (o.bayer) { const m = o.bayer.match(/^(\D+)(\d*)$/), letter = m ? (GREEK[m[1]] ?? m[1]) + [...(m[2] ?? '')].map(d => SUP[+d]).join('') : o.bayer; return `${letter} ${gen}`; }
  if (o.flam) return `${o.flam} ${gen}`;
  return `HIP ${o.id.slice(5)}`;
}
const hm = (deg: number) => { const h = deg / 15, H = Math.floor(h), M = Math.round((h - H) * 60); return `${M === 60 ? H + 1 : H}h ${String(M === 60 ? 0 : M).padStart(2, '0')}m`; };
const dm = (deg: number) => { const a = Math.abs(deg), D = Math.floor(a), M = Math.round((a - D) * 60); return `⁦${deg < 0 ? '−' : '+'}${M === 60 ? D + 1 : D}° ${String(M === 60 ? 0 : M).padStart(2, '0')}′⁩`; };
const fmtDay = (ms: number) => new Intl.DateTimeFormat(loc(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ms));

export function buildCertData(g: StarGift, info: ObjInfo, cat: Catalog): CertData {
  const o = info.obj, lang = currentLang(), kind = o.kind === 'constellation' ? 'con' : o.kind === 'planet' ? 'planet' : o.kind === 'moon' ? 'moon' : 'star', s = useApp.getState();
  let real = info.realName, chart: ChartSpec, facts: CertData['facts'];
  if (kind === 'star') {
    const des = lang === 'en' ? formal(o) : designationOf(cat, o, lang), named = !!cat.starNames[o.id.slice(5)]?.n;
    real = named ? `${info.realName} · ${des}` : des;
    chart = { ra: o.ra, dec: o.dec, radius: 24, target: { ra: o.ra, dec: o.dec }, host: o.con };
    facts = [...(o.con ? [{ label: t('cert.f.con'), value: nameOf(getObj(cat, 'con:' + o.con), lang) }] : []), { label: t('cert.f.ra'), value: hm(o.ra) }, { label: t('cert.f.dec'), value: dm(o.dec) }, { label: t('cert.f.mag'), value: t('cert.magValue', { m: fmtMag(o.mag) }) }];
  } else if (kind === 'con') {
    const c = cat.conById.get(o.id.slice(4)), la = o.names.la ?? ''; let far = 12;
    if (c) for (const l of c.lines) for (let i = 0; i < l.length; i += 2) { const d1 = o.dec * Math.PI / 180, d2 = l[i + 1] * Math.PI / 180, da = (l[i] - o.ra) * Math.PI / 180; far = Math.max(far, Math.acos(Math.max(-1, Math.min(1, Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(da)))) * 180 / Math.PI); }
    chart = { ra: o.ra, dec: o.dec, radius: Math.min(48, far + 5), target: null, host: o.id.slice(4) };
    facts = [...(la && la !== info.realName ? [{ label: t('cert.f.latin'), value: la }] : []), { label: t('cert.f.ra'), value: hm(o.ra) }, { label: t('cert.f.dec'), value: dm(o.dec) }];
  } else {
    // A planet or the Moon moves: the certificate records where it stood on the day it was named.
    const b = bodyStates(new Date(g.at), s.location.lat, s.location.lon).find(x => x.id === o.id), ra = b?.ra ?? o.ra, dec = b?.dec ?? o.dec;
    chart = { ra, dec, radius: 24, target: { ra, dec } };
    facts = [{ label: t('cert.f.type'), value: t(kind === 'moon' ? 'kind.moon' : 'kind.planet') }, { label: t('cert.f.ra'), value: hm(ra) }, { label: t('cert.f.dec'), value: dm(dec) }];
  }
  return {
    rtl: isRtl(), lang, title: t(kind === 'con' ? 'cert.titleCon' : kind === 'planet' ? 'cert.titlePlanet' : kind === 'moon' ? 'cert.titleMoon' : 'cert.title'), pre: t(`cert.pre.${kind}`), real, verb: t(`cert.verb.${kind}`), name: g.name,
    message: g.message, from: g.from ? t('gift.from', { name: g.from }) : '', facts, dateLabel: t('cert.date'), date: fmtDay(g.at), noLabel: t('cert.no'), no: certNumber(g), note: g.scope === 'public' && g.status === 'live' ? t('cert.notePublic') : '',   // the wording above already says the name is the one used in the Starloom sky
    year: new Date(g.at).getFullYear(), cardinals: [t('dir.N'), t('dir.E'), t('dir.S'), t('dir.W')], photo: g.photo, chart,
  };
}
