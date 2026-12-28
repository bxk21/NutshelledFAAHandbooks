# Glossary entries that could say more

A reading of all 1,141 entries of the shared glossary in December 2026. These are the ones that leave a student short: they are wrong, they do not say how the term differs from the one it is confused with, or they only spell out letters.

The FAA's definitions stay as printed. What is missing goes in a site note, in `notes` in `sources/glossary.json` (see [glossary.md](glossary.md)). V<sub>X</sub> and V<sub>Y</sub> have one. The rest of this list is still to be written.

## Wrong or misleading

The chapter named says it correctly, or says more.

| Term | The entry says | What is wrong |
| --- | --- | --- |
| Slant range | "The horizontal distance" from the aircraft to the station | It is the straight-line distance, which is longer than the horizontal one (IFH ch. 9) |
| Mach meter | "The ratio of the speed of sound to the true airspeed" | Upside down: true airspeed over the speed of sound, as under Mach number |
| Servo tab | The same words as Balance tab | A servo tab moves to help move the whole control surface the way the pilot wants (PHAK ch. 6) |
| V<sub>A</sub> | The AFH calls it the "rough air" speed for "abrupt maneuvers" | It protects against one full movement of one control, one time, in smooth air (PHAK ch. 5) |
| Transonic | "At the speed of sound" | A range, about Mach 0.75 to 1.20, where some of the airflow is supersonic and some is not (PHAK ch. 5) |
| Parasite drag | "Varies directly with the airspeed" | It increases with the square of the airspeed (PHAK ch. 5) |
| Ultra-high frequency | The IFH gives 962 to 1213 MHz, the PHAK 300 to 3,000 MHz | The PHAK's is the UHF band; the IFH's is a part of it |
| Climb gradient | "The ratio between distance traveled and altitude gained" | The other way around: altitude gained for the distance |
| Acceleration | "Force involved in overcoming inertia" | A change in velocity over time; the force causes it |
| Force | "The energy applied to an object" | A push or a pull, not energy |
| Work | "A measurement of force used to produce movement" | Force multiplied by the distance moved |
| Fuel efficiency | Fuel used, divided by the power in the same fuel | The useful power obtained, compared with the energy in the fuel |
| Frost | Formed "by sublimation" | The glossary's own Deposition is gas to solid; its Sublimation is solid to gas |
| Slip | "An intentional maneuver" | Says what it is for, never what it is, and then that it can be unintentional |
| 100-hour inspection | Aircraft "used to carry passengers for hire" | Leaves out flight instruction for hire in an aircraft the instructor provides (PHAK ch. 9) |
| Radar services | How radar works | Never says what the services are |
| Obstacle departure procedures | The IFH says "Obstacle clearance protection" | It is a procedure to fly, as the PHAK says |
| ILS categories | "the following types of instrument landing systems:" | Ends at the colon. The categories are the five entries after it |

## Should be told apart from a neighbor

These define one term of a pair or a family as if the other did not exist, as V<sub>X</sub> and V<sub>Y</sub> did.

**Speeds**

| Terms | What to say |
| --- | --- |
| V<sub>XSE</sub>, V<sub>YSE</sub> | The same difference as V<sub>X</sub> and V<sub>Y</sub>, with one engine out. V<sub>YSE</sub> is the blue line |
| V<sub>S0</sub>, V<sub>S1</sub> | Stall speed with gear and flaps down, and in another configuration, usually clean. The two ends of the arcs |
| V<sub>FE</sub>, V<sub>FO</sub> | Flying with the flaps out, and moving them |
| V<sub>LE</sub>, V<sub>LO</sub> | Flying with the gear down, and moving it. Why V<sub>LO</sub> is often lower |
| V<sub>NO</sub>, V<sub>NE</sub>, V<sub>A</sub> | Smooth air only, never, and full control movement. What each protects |
| V<sub>MC</sub>, VMC | Minimum control speed, and weather good enough for visual flight. The letters are the same |
| V<sub>1</sub>, V<sub>EF</sub>, V<sub>R</sub>, V<sub>LOF</sub>, V<sub>2</sub> | The order they come in on one takeoff, and what the pilot does at each |
| V<sub>MO</sub>, M<sub>MO</sub> | One limit in knots and one in Mach, and why a jet needs both |
| V<sub>MD</sub>, Minimum drag speed (L/D<sub>MAX</sub>), Best glide | How they are related. V<sub>MD</sub> says only "Minimum drag speed" |
| Indicated, calibrated, equivalent and true airspeed, Groundspeed | The chain: which correction turns each into the next |

**Altitudes and minimums**

| Terms | What to say |
| --- | --- |
| Absolute, true, pressure, density and indicated altitude | Each one's zero, and what a pilot uses it for |
| Decision altitude, Decision height, Minimum descent altitude | Above sea level or above the runway; a point to decide at, or a floor to level at |
| MEA, MOCA, MCA, MRA, MVA, MSA | What each guarantees: obstacles, navigation signal, or both |
| Absolute ceiling, Service ceiling | No climb at all, and 100 feet per minute |
| Altimeter setting, Kollsman window | The number, and the window it is set in |

**Airplane and engine**

| Terms | What to say |
| --- | --- |
| Region of reverse command, Back side of the power curve | One thing with two names; the entries are identical and do not mention each other |
| P-factor, Asymmetric thrust | The same words. Asymmetric thrust is also what an engine failure leaves |
| Hydroplaning, Dynamic hydroplaning | The same words. Dynamic is one kind; viscous and reverted rubber are missing |
| Wingtip vortices, Wake turbulence | The vortices, and the hazard they leave for the next aircraft |
| Adjustable-pitch, Controllable-pitch, Constant-speed propeller | Changed on the ground, by the pilot, or by a governor |
| Supercharger, Turbocharger | Driven by the engine or by exhaust. The Supercharger entry says either |
| Preignition, Detonation | Burning too early, and exploding instead of burning. What a pilot does about each |
| Balance, servo, antiservo and trim tab | Which way each moves, and whether it makes the control lighter or heavier |
| Turn coordinator, Turn-and-slip indicator | Roll and yaw, or yaw only |
| Slipping turn, Skidding turn | Too much bank, or too much rudder. Which one leads to a spin |
| Forward slip, Sideslip | Losing altitude, and landing in a crosswind |
| Static stability, Dynamic stability | The first tendency, and what happens over time |
| Standard, basic and licensed empty weight | What each leaves out. Licensed leaves out full oil (AFH ch. 13) |

**Navigation, airspace and weather**

| Terms | What to say |
| --- | --- |
| Heading, Course, Track, Bearing | Where the nose points, where you mean to go, where you go, where the station is |
| Variation, Deviation | The Earth's error, and the airplane's |
| Localizer, LDA, SDF | How each is lined up and how precise it is |
| WAAS, LAAS | The same words. One covers a continent, the other an airport |
| Class A to G airspace | What the pilot needs to enter: a clearance, radio contact or nothing |
| Prohibited, restricted, warning and alert areas, MOA | Whether you may enter, and whom to ask |
| AIRMET, SIGMET, Convective SIGMET | How severe, and for which aircraft |
| METAR, TAF | An observation, and a forecast in the same code |
| Clear, rime and mixed ice | Which is worst, and where each forms |
| VFR on top, VFR over the top | An instrument clearance, and a visual flight |

## Too thin to help

| Terms | What is missing |
| --- | --- |
| Balked landing ("A go-around."), Go-around ("Terminating a landing approach.") | When to do it, and how |
| Critical engine | Which one it is and why, usually the left |
| Critical angle of attack | That it is the same at every airspeed is there; about how large it is, is not |
| Mushing, Porpoising, Ground loop, Wheelbarrowing | How to get out of each |
| Pitot pressure, Static pressure | That airspeed is the difference between the two |
| Load factor | An example: 2 Gs in a level turn at 60° of bank |
| Spiral instability | What the airplane does: the bank slowly steepens |
| Weight and balance, V-speeds, Turbulence | They describe the words, not the subject |
| Minimum equipment list | What a pilot without one must do |
| Mean aerodynamic chord | What it is used for: the center of gravity is given as a percentage of it |

## Out of date

Things that have ended or changed their names. Check the date before writing any of these.

- **Ended**: En Route Flight Advisory Service (EFAS), DUATS, LORAN, HIWAS, the area forecast for the contiguous states, the radar summary and weather depiction charts, World Aeronautical Charts, selective availability, microwave landing systems, the National Aeronautical Charting Group.
- **Renamed**: Airport/Facility Directory, now the Chart Supplement; Local Area Augmentation System, now the Ground Based Augmentation System.

## Letters only

These spell out the letters and stop. Most have a full entry or an acronym entry that says more, and the letters should lead there:

A.C., ATC, CAS, CDI, D.C., DGPS, DOD, EM wave, FAA, GAMA, HF, Hg, KIAS, MHz, MM, Mode C, NAV/COM, NAVAID, NM, NOAA, NWS, OM, RF.
