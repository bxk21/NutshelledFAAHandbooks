// What words in the real handbooks open. The sentences are the handbooks' own,
// each once linked wrongly. A term a new edition drops from its glossary is
// passed over, so this never holds an update back.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sectionHash } from '../src/lib/nutshell-match.mjs';
import { loadReferences, sharedGlossary } from '../src/lib/references.mjs';
import { plainText } from '../src/lib/subscript.mjs';

const slugOf = (refs, chapter) => (chapter === 'glossary' ? chapter : refs.chapters.get(chapter).slug);

const TERMS = [
  // handbook, chapter, sentence with the word in ‹›, what it opens (null: nothing)
  ['phak', 5, 'With the aircraft in a nose-high ‹attitude›, there is a vertical component of thrust.', '/glossary#Attitude'],
  ['phak', 2, 'For example, ‹attitude› affects the quality of decisions.', '/glossary#Attitude'],
  ['phak', 12, 'An approaching ‹front› of any type brings a change in the weather.', '/glossary#Front'],
  ['phak', 14, 'The aircraft is parked in ‹front› of the terminal.', null],
  ['phak', 14, 'Read back your complete ATC ‹clearance› with your aircraft call sign.', '/glossary#Clearance'],
  ['phak', 17, 'A pilot must have a medical ‹clearance› from an examiner.', null],
  ['phak', 8, 'Deviation depends on the heading: a compass error called ‹deviation›.', '/glossary#Deviation'],
  ['phak', 14, 'Any ‹deviation› from the taxi instructions is a pilot error.', null],
  ['phak', 16, 'As the aircraft drifts off ‹course›, the needle moves.', '/glossary#Course'],
  ['phak', 2, 'Of ‹course›, the pilot may choose another ‹course› of action.', null],
  ['phak', 6, 'Moving the control surface and in ‹holding› it in the desired position.', null],
  ['phak', 5, 'The pitching ‹moment› changes as the CP moves aft.', '/glossary#Moment'],
  ['phak', 2, 'At that ‹moment›, the pilot looked up.', null],
  ['phak', 12, 'The ‹stability› of an air mass determines its weather, since stable atmosphere resists.', null],
  ['afh', 3, 'The ability to sense a skid or ‹slip› is developed over time.', '/glossary#Slip'],
  ['afh', 2, 'It can cause the person pulling the propeller through to ‹slip› into the rotating blades.', null],
  ['afh', 12, 'Rpm can be maintained up to the ‹critical altitude›.', '/glossary#Criticalaltitude'],
  ['afh', 4, 'Below a certain ‹critical altitude› there is no time left to recover.', null],
  ['afh', 13, 'A simulated low ‹altitude engine› inoperative emergency.', null],
  ['afh', 5, 'The pilot should ‹roll› the airplane into a bank.', '/glossary#Roll'],
  ['afh', 9, 'The ground ‹roll› is longer with a tailwind.', null],
  ['afh', 9, 'Hard braking may cause the tires to ‹skid›.', null],
  ['afh', 15, 'The engine takes longer to ‹spool› up.', null],
  ['afh', 9, 'The airplane is at an ‹altitude› of 200 feet above the ground.', null],
  ['ifh', 10, 'On an IFR ‹clearance›, the pilot reads back the route.', '/glossary#Clearance'],
  ['ifh', 1, 'It gives obstruction ‹clearance› within 22 NM of a VOR.', null],
  ['ifh', 10, 'When leaving any assigned ‹holding› fix or point.', '/glossary#Holding'],
  ['ifh', 5, 'The ‹variation› is 10° west of true north.', '/glossary#Variation'],
  ['awh', 7, 'This is the ‹dewpoint› of the air.', '/glossary#Dewpoint'],
  ['awh', 13, 'A characteristic of an inversion is its ‹stability›.', null],
  ['awh', 12, 'Clouds form given sufficient ‹lift› and moisture.', null],
  ['awh', 22, 'A gust increases airspeed, which increases ‹lift›.', '/glossary#Lift'],
  ['awh', 2, 'It is one of two ICAO World ‹Area Forecast› Centers.', null],
  ['awh', 11, 'A band of weather, concentrated along the ‹leading edge› of the front.', null],
  ['awh', 20, 'It forms horns near the top and bottom of the airfoil’s ‹leading edge›.', '/glossary#Leadingedge'],
  ['awh', 25, 'The radiosonde observation from Vandenberg Space ‹Force› Base.', null],
  ['awh', 18, 'A haze layer has a definite ‹ceiling›.', null],
  ['awh', 24, 'The ‹ceiling› is the lowest broken or overcast layer.', '/glossary#Ceiling'],
];

test('a word opens its glossary entry only where it means what the entry says', () => {
  const wrong = [];
  for (const [handbook, chapter, marked, wanted] of TERMS) {
    const refs = loadReferences(handbook);
    const text = marked.replace(/[‹›]/g, '');
    const word = marked.match(/‹([^›]+)›/)[1];
    if (wanted && !sharedGlossary().entries.some((e) => wanted === `/glossary${sectionHash(plainText(e.heading))}`)) continue;
    const hits = refs.matchTerms(text, slugOf(refs, chapter)).filter((t) => t.text.toLowerCase() === word.toLowerCase());
    const opens = [...new Set(hits.map((h) => h.href))].join(' ') || null;
    if (opens !== wanted) wrong.push(`${handbook} ${chapter} "${marked}" opens ${opens}, not ${wanted}`);
  }
  assert.deepEqual(wrong, []);
});

const ACRONYMS = [
  ['phak', 2, 'Changing the navigation source on the e-HSI from GPS to ‹LOC› or VOR.', /localizer/i],
  ['phak', 5, 'Material that pilots need to prevent a ‹LOC› scenario after a stall.', /loss of control/i],
  ['phak', 'glossary', 'Charts that include ‹DPs›, STARs and IAPs.', /departure/i],
  ['phak', 16, 'Many receivers assume that ‹SA› is still active.', /selective/i],
  ['phak', 14, 'Remain cautious and maintain ‹SA›.', /situational/i],
  ['phak', 16, 'For a ‹TC› of 065° the TH would be the same.', /true course/i],
  ['phak', 3, 'A ‹TC› is issued to the aircraft as a whole.', /type certificate/i],
  ['afh', 5, 'Continued flight from visual conditions into marginal ‹VMC›.', /visual meteorological/i],
  ['ifh', 1, 'The ‹TAA› is controlled airspace.', /terminal arrival area/i],
  ['ifh', 9, 'The angular movement of a conventional ‹LOC› needle.', /localizer/i],
  ['ifh', 1, 'File and fly a ‹DP› at night.', /departure/i],
  ['ifh', 5, 'Find it by correcting ‹IAS› for instrument error.', /indicated airspeed/i],
  ['ifh', 4, 'For every degree above ‹ISA›, add 120 feet.', /standard atmosphere/i],
  ['ifh', 8, 'See the ‹RFM› for the limits.', /rotorcraft flight manual/i],
  ['ifh', 10, 'AIRMET (WA), Severe Weather Outlook (‹AC›), Center Weather Advisory (CWA).', /convective outlook/i],
  ['ifh', 10, 'Operated in accordance with Advisory Circular (‹AC›) 90-94.', /advisory circular/i],
  ['phak', 9, 'An Aircraft Registration Application, Aeronautical Center (‹AC›) Form 8050-1.', /aeronautical center/i],
  ['phak', 9, 'Inoperative equipment can be found in ‹AC› 91-67.', /advisory circular/i],
  ['awh', 20, 'Refer to ‹AC› 91-74, Pilot Guide: Flight in Icing Conditions.', /advisory circular/i],
  ['awh', 27, 'Narrative and graphical Convective Outlooks (‹AC›).', /convective outlook/i],
  ['awh', 27, 'The SAW was formerly known as the Alert Severe Weather Watch Bulletin (‹AWW›).', /alert severe weather watch/i],
  ['awh', 26, 'The ‹AWW› is issued for select larger airports.', /airport weather warning/i],
  ['awh', 26, 'A SIGMET for a tropical cyclone (‹TC›).', /tropical cyclone/i],
  ['awh', 26, 'The information is observed, using “‹OBS›” and/or “FCST.”', /observed/i],
  ['awh', 27, 'The ‹WS› group remains the prevailing condition.', /wind shear/i],
  ['awh', 24, 'An ‹IR› image is calibrated to temperature.', /infrared/i],
  ['awh', 24, 'Coded with dust (DU), sand (‹SA›), and snow (SN).', /sand/i],
  ['awh', 24, 'The sensor is not operating, the remark VISNO ‹LOC› is coded.', /location/i],
  ['awh', 24, 'Reportable types are RIME, clear (‹CLR›), or mixed (MX).', /clear icing/i],
  ['awh', 24, 'A report of clear skies (SKC or ‹CLR›).', /^clear$/i],
];

test('an acronym with two meanings opens the one the page is using', () => {
  const wrong = [];
  for (const [handbook, chapter, marked, wanted] of ACRONYMS) {
    const refs = loadReferences(handbook);
    const word = marked.match(/‹([^›]+)›/)[1].replace(/s$/, '');
    const to = refs.acronymsIn(marked.replace(/[‹›]/g, ''), slugOf(refs, chapter)).find((a) => a.abbr === word)?.to;
    const opens = to?.sense?.expansion ?? to?.term;
    if (!wanted.test(opens ?? '')) wrong.push(`${handbook} ${chapter} "${marked}" opens ${opens}`);
  }
  assert.deepEqual(wrong, []);
});

test('a divided chapter is opened at its first section', () => {
  const refs = loadReferences('ifh');
  if (refs.chapters.has(6)) assert.match(refs.chapters.get(6).slug, /section-i-/);
});
