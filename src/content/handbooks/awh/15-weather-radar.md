---
title: "Weather Radar"
handbook: awh
chapter: 15
kind: chapter
edition: FAA-H-8083-28B
source: https://www.faa.gov/sites/faa.gov/files/FAA-H-8083-28B.pdf
pages: "15-1 to 15-19"
---

## 15.1 Introduction

The most effective tool to detect precipitation is radar. Radar, which is an acronym that stands for “radio detection and ranging,” has been used to detect precipitation since the 1940s. Radar enhancements have enabled more precision in detecting and displaying precipitation.

## 15.2 Principles of Weather Radar

The radar used by the NWS is called the Weather Surveillance Radar—1988 Doppler (WSR-88D). The prototype radar was built in 1988.

It is essential to understand some principles of weather radar. This will allow correct interpretation of WSR-88D images. This chapter will also include a comparison between some WSR-88D principles and aircraft radar principles. These comparisons will help explain the strengths and limitations of the WSR-88D and aircraft radar.

### 15.2.1 Antenna

The antenna (see Figure 15-1) alternately emits and receives radio waves into the atmosphere. Pulses of energy from the radio waves may strike a target. If they do, part of that energy will return to the antenna.

<figure id="figure-15-1">
<p><a href="/figures/awh/15-weather-radar/figure-15-1.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-1.webp" alt="Figure 15-1. Radar Antenna" width="338" height="432" loading="lazy" decoding="async"></a><br><strong>Figure 15-1.</strong> <em>Radar Antenna</em></p>
</figure>

The shape of an antenna determines the shape of a beam. The WSR-88D has a parabolic-shaped antenna. This focuses the radio waves into a narrow, coned-shaped beam. The antenna can be tilted to scan many altitudes of the atmosphere.

### 15.2.2 Backscattered Energy

The amount of energy returned directly back to the radar after striking a target is called backscattered energy (see Figure 15-2).

<figure id="figure-15-2" data-figure-words="TRANSMITTED RADAR PULSE TARGET BACKSCATTERED ENERGY" data-pagefind-index-attrs="data-figure-words">
<p><a href="/figures/awh/15-weather-radar/figure-15-2.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-2.webp" alt="Figure 15-2. Backscattered Energy" width="662" height="521" loading="lazy" decoding="async"></a><br><strong>Figure 15-2.</strong> <em>Backscattered Energy</em></p>
</figure>

Targets may include precipitation, clouds, dust, birds, insects, buildings, air mass boundaries, terrain features, wind farms/turbines, etc. Reflectivity is a measurement of the amount of backscattered energy. An echo is the appearance on a radar display of the backscattered energy (i.e., reflectivity).

### 15.2.3 Power Output

The WSR-88D has a peak power output of 750 kilowatts (kW). This allows for better detection of low reflectivity (small) targets in the atmosphere, such as clouds, dust, insects, etc.

Most aircraft radars have a peak power output of less than 50 kW. Therefore, smaller targets are difficult to detect with aircraft radar.

### 15.2.4 Wavelengths

The wavelength is the distance between two crests or two troughs within the radio wave emitted from the radar (see Figure 15-3). The WSR-88D has a wavelength of 10 cm. Most aircraft radars have a wavelength of 3 cm. Although shorter wavelengths are better at detecting smaller targets, they are significantly more attenuated than longer wavelengths.

<figure id="figure-15-3">
<p><a href="/figures/awh/15-weather-radar/figure-15-3.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-3.webp" alt="Figure 15-3. Wavelengths" width="446" height="241" loading="lazy" decoding="async"></a><br><strong>Figure 15-3.</strong> <em>Wavelengths</em></p>
</figure>

### 15.2.5 Attenuation

Attenuation is any process that reduces energy within the radar beam. This reduces the amount of backscattered energy.

#### 15.2.5.1 Precipitation Attenuation

Precipitation attenuation (see Figure 15-4) is the decrease of the intensity of energy within the radar beam due to absorption or scattering of the energy from precipitation particles.

<figure id="figure-15-4">
<p><a href="/figures/awh/15-weather-radar/figure-15-4.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-4.webp" alt="Figure 15-4. Precipitation Attenuation" width="554" height="285" loading="lazy" decoding="async"></a><br><strong>Figure 15-4.</strong> <em>Precipitation Attenuation</em></p>
</figure>

Precipitation close to the radar absorbs and scatters energy within the radar beam. Therefore, very little, if any, energy will reach targets beyond the initial area of precipitation. Because of precipitation attenuation, distant targets (i.e., precipitation) may not be displayed on a radar image.

The amount of precipitation attenuation is related to the wavelength of the radar (see Figure 15-5). As the wavelength of the radar decreases, the amount of precipitation attenuation increases.

<figure id="figure-15-5">
<p><a href="/figures/awh/15-weather-radar/figure-15-5.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-5.webp" alt="Figure 15-5. Precipitation Attenuation versus Wavelength" width="554" height="299" loading="lazy" decoding="async"></a><br><strong>Figure 15-5.</strong> <em>Precipitation Attenuation versus Wavelength</em></p>
</figure>

The WSR-88D’s 10-cm wavelength is not significantly attenuated by precipitation. However, aircraft radars, which typically have 3-cm wavelengths, have a significant precipitation attenuation problem. As a result, aircraft weather radar typically only shows the leading edge of extreme intensity echoes.

#### 15.2.5.2 Range Attenuation

Range attenuation is the decrease of the intensity of energy within the radar beam as the beam gets farther away from the antenna. If not compensated for, a target that is farther away from the radar will appear less intense than an identical target closer to the radar.

Range attenuation is automatically compensated for by the WSR-88D. However, most airborne radars only compensate for range attenuation out to a distance of 50 to 75 NM. Targets beyond these ranges will appear less intense than they actually are.

### 15.2.6 Resolution

Resolution is the ability of the radar to show targets separately.

#### 15.2.6.1 Beam Resolution

Beam resolution is the ability of the radar to identify targets separately at the same range but with different azimuths (see Figure 15-6).

<figure id="figure-15-6">
<p><a href="/figures/awh/15-weather-radar/figure-15-6.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-6.webp" alt="Figure 15-6. Beam Resolution" width="662" height="376" loading="lazy" decoding="async"></a><br><strong>Figure 15-6.</strong> <em>Beam Resolution</em></p>
</figure>

Two targets must be separated by at least one beam width (diameter) in order to be displayed as two separate echoes on a radar image.

The WSR-88D has a beam width of 0.95°. Therefore, at a range of 60 NM, targets separated by at least 1 NM will be displayed separately. At a range of 120 NM, targets separated by at least 2 NM will be displayed separately.

Aircraft radars have beam widths that vary between 3° and 10°. Assuming an average beam width of 5° at a range of 60 NM, targets separated by at least 5.5 NM will be displayed separately. At a range of 120 NM, targets separated by at least 10 NM will be displayed separately.

The beam resolution is better for the WSR-88D than aircraft radar (see Figure 15-7).

<figure id="figure-15-7">
<p><a href="/figures/awh/15-weather-radar/figure-15-7.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-7.webp" alt="Figure 15-7. Beam Resolution Comparison Between WSR-88D and Aircraft Weather Radar" width="662" height="566" loading="lazy" decoding="async"></a><br><strong>Figure 15-7.</strong> <em>Beam Resolution Comparison Between WSR-88D and Aircraft Weather Radar</em></p>
</figure>

In the example above, the targets (thunderstorms) are at the same range in azimuths for both the aircraft and WSR-88D radar. At 10 NM, the beam width is small enough for both the WSR-88D and aircraft radar to display the thunderstorms separately. At 60 NM, the WSR-88D beam width is still small enough to display both thunderstorms separately. However, the aircraft radar beam width is larger, which results in the two thunderstorms being displayed as one echo.

Note that the beam becomes wider at greater distances from the radar. Therefore, the beam resolution decreases with increasing range from the radar. As a result, lines of precipitation may appear to break up as they move closer to the radar. In reality, the breaks in the precipitation were most likely always there.

### 15.2.7 Wave Propagation

Radar beams do not travel in a straight line. The beam is bent due to differences in atmospheric density. These density differences, caused by variations in temperature, moisture, and pressure, occur in both the vertical and horizontal directions and affect the speed and direction of the radar beam.

In a denser atmosphere, the beam travels slower. Conversely, in the less dense atmosphere, the beam travels faster. Changes in density can occur over very small distances, so it is common for the beam to be in areas of different densities at the same time as it gets larger. The beam will bend in the direction of the slower portion of the wave.

#### 15.2.7.1 Normal (Standard) Refraction

Under normal (i.e., standard) conditions, the atmosphere’s density gradually decreases with increasing height. As a result, the upper portion of a radar beam travels faster than the lower portion of the beam. This causes the beam to bend downward (see Figure 15-8).

<figure id="figure-15-8">
<p><a href="/figures/awh/15-weather-radar/figure-15-8.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-8.webp" alt="Figure 15-8. Normal Refraction" width="662" height="273" loading="lazy" decoding="async"></a><br><strong>Figure 15-8.</strong> <em>Normal Refraction</em></p>
</figure>

The radar beam curvature is less than the curvature of the Earth. Therefore, the height of the radar beam above the Earth’s surface increases with an increasing range.

#### 15.2.7.2 Subrefraction

Atmospheric conditions are never normal or standard. Sometimes, the density of the atmosphere decreases with height at a more-than-normal rate (actual density is less than normal). When this occurs, the radar beam bends less than normal and climbs skyward. This phenomenon is known as subrefraction (see Figure 15-9).

<figure id="figure-15-9">
<p><a href="/figures/awh/15-weather-radar/figure-15-9.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-9.webp" alt="Figure 15-9. Subrefraction" width="662" height="273" loading="lazy" decoding="async"></a><br><strong>Figure 15-9.</strong> <em>Subrefraction</em></p>
</figure>

Subrefraction may cause the radar beam to overshoot objects that would normally be detected. For example, distant thunderstorms may not be detected with subrefraction. Subrefraction may also cause radar to underestimate the true strength of a thunderstorm. Thunderstorms may appear weaker on radar because subrefraction causes the radar beam to strike the thunderstorm near the top of the cumulonimbus cloud, where the precipitation particles tend to be smaller.

#### 15.2.7.3 Superrefraction

Conversely, sometimes the density of the atmosphere decreases with height at a less-than-normal rate (actual density is greater than normal) or even increases with height. When this occurs, the radar beam will bend more than normal toward the Earth’s surface. This phenomenon is called superrefraction (see Figure 15-10).

<figure id="figure-15-10">
<p><a href="/figures/awh/15-weather-radar/figure-15-10.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-10.webp" alt="Figure 15-10. Superrefraction" width="662" height="273" loading="lazy" decoding="async"></a><br><strong>Figure 15-10.</strong> <em>Superrefraction</em></p>
</figure>

Superrefraction causes the radar beam to travel closer to the Earth’s surface than what would occur in a normal atmosphere. This can lead to overestimating the strength of a thunderstorm, as the beam would detect the stronger core of the storm, where precipitation-sized particles are larger.

#### 15.2.7.4 Ducting

If the atmospheric condition that causes superrefraction bends the beam equal to, or greater than, the Earth’s curvature, then a condition called ducting (or trapping) occurs (see Figure 15-11).

<figure id="figure-15-11">
<p><a href="/figures/awh/15-weather-radar/figure-15-11.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-11.webp" alt="Figure 15-11. Ducting" width="662" height="273" loading="lazy" decoding="async"></a><br><strong>Figure 15-11.</strong> <em>Ducting</em></p>
</figure>

When ducting occurs, the radar beam will hit the surface of the Earth, causing some of the beam’s energy to backscatter. This often leads to false echoes, also known as anomalous propagation (AP), to appear in the radar display.

### 15.2.8 Radar Beam Overshooting and Undershooting

Radar beam overshooting may occur because the lowest radar beam can be higher than the top of precipitation. This will most likely occur with stratiform precipitation and low-topped convection. For example, at a distance of 124 NM from the radar, the lowest radar beam is at an altitude of approximately 18,000 ft; at 248 NM the beam height is approximately 54,000 ft. Any precipitation with tops below these altitudes and distances will **not** be displayed on a single-site radar image. Therefore, it is quite possible that precipitation may be occurring where none appears on the single-site radar image.

Radar overshooting occurs more often in the mountainous western United States where some radars are located on a mountaintop (e.g., the WSR-88D near Cedar City, UT).

Radar undershooting occurs when precipitation occurs above the lowest radar beam, usually with high-cloud-based precipitation near the radar site. This often occurs in the western United States during the summer months.

Undershooting may occur at and near the radar site even in mosaic products when the precipitation is above the highest elevation angle. This region above the radar is known as the “cone of silence” (see Figure 15-12).

<figure id="figure-15-12">
<p><a href="/figures/awh/15-weather-radar/figure-15-12.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-12.webp" alt="Figure 15-12. Cone of Silence" width="580" height="230" loading="lazy" decoding="async"></a><br><strong>Figure 15-12.</strong> <em>Cone of Silence</em></p>
</figure>

### 15.2.9 Beam Blockage

Beam blockage (see Figure 15-13) occurs when the radar beam is blocked by terrain and is particularly predominant in mountainous terrain. See Section 24.6.1 for more information on the WSR-88D.

<figure id="figure-15-13">
<p><a href="/figures/awh/15-weather-radar/figure-15-13.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-13.webp" alt="Figure 15-13. WSR-88D Weather Radar Beam Blockage on Base Reflectivity Product Example" width="446" height="353" loading="lazy" decoding="async"></a><br><strong>Figure 15-13.</strong> <em>WSR-88D Weather Radar Beam Blockage on Base Reflectivity Product Example</em></p>
</figure>

Beam blockage is most easily seen on the lowest radar beam (also known as “Base Reflectivity,” “Lowest Tilt,” and “Reflectivity at Lowest Altitude”) images where it appears as a pie-shaped area (or areas) perpetually void of echoes. When animating the imagery, the beam blockage area will remain clear of echoes even as precipitation and other targets pass through. In many cases, the beam blockage effect seen on a single-site radar can be minimized by viewing mosaic images.

### 15.2.10 Ground Clutter

Ground clutter (see Figure 15-14) is radar echoes’ returns from trees, buildings, or other objects on the ground. It appears as a roughly circular region of high reflectivity at ranges close to the radar. Ground clutter appears stationary when animating images and can mask precipitation located near the radar. Most ground clutter is automatically removed from WSR-88D imagery, so typically it is does not interfere with image interpretation.

<figure id="figure-15-14">
<p><a href="/figures/awh/15-weather-radar/figure-15-14.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-14.webp" alt="Figure 15-14. WSR-88D Weather Radar Ground Clutter Example" width="446" height="446" loading="lazy" decoding="async"></a><br><strong>Figure 15-14.</strong> <em>WSR-88D Weather Radar Ground Clutter Example</em></p>
</figure>

### 15.2.11 Ghost

A ghost (see Figure 15-15) is a diffused echo in apparently clear air caused by a “cloud” of point targets, such as insects, or by refraction returns of the radar beam in truly clear air.

<figure id="figure-15-15">
<p><a href="/figures/awh/15-weather-radar/figure-15-15.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-15.webp" alt="Figure 15-15. WSR-88D Weather Radar Ghost Example" width="446" height="446" loading="lazy" decoding="async"></a><br><strong>Figure 15-15.</strong> <em>WSR-88D Weather Radar Ghost Example</em></p>
</figure>

The latter case commonly develops at sunset due to superrefraction during the warm season. The ghost develops as an area of low reflectivity echoes (typically less than 15 decibels of Z (dBZ)) near the radar site and quickly expands. When animating the imagery, the ghost echo shows little movement.

### 15.2.12 Angels

Angels are echoes caused by a physical phenomenon not discernible by the eye at the radar site. They are usually caused by bats, birds, or insects. Angels typically appear as a donut-shaped echo with low reflectivity values (see Figure 15-16). When animated, the echo expands and becomes more diffuse with time.

<figure id="figure-15-16">
<p><a href="/figures/awh/15-weather-radar/figure-15-16.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-16.webp" alt="Figure 15-16. WSR-88D Weather Radar Angel Example. This angel was caused by bats departing Selman Bat Cave at Alabaster Caverns State Park, OK, around sunset." width="446" height="410" loading="lazy" decoding="async"></a><br><strong>Figure 15-16.</strong> <em>WSR-88D Weather Radar Angel Example. This angel was caused by bats departing Selman Bat Cave at Alabaster Caverns State Park, OK, around sunset.</em></p>
</figure>

Angels typically only appear when the WSR-88D radar is in Clear Air Mode because of their weak reflectivity (see Section 24.6.1.3 for additional information on modes). Echoes caused by birds are typically detected in the morning when they take flight for the day. Echoes caused by bats are typically detected in the evening when they are departing from caves.

### 15.2.13 Anomalous Propagation (AP)

AP (see Figure 15-17) is an extended pattern of ground echoes caused by superrefraction of the radar beam. Superrefraction causes the radar beam to bend downward and strike the ground. It differs from ground clutter because it can occur anywhere within the radar’s range, not just at ranges close to the radar.

<figure id="figure-15-17">
<p><a href="/figures/awh/15-weather-radar/figure-15-17.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-17.webp" alt="Figure 15-17. WSR-88D Weather Radar AP Example" width="446" height="348" loading="lazy" decoding="async"></a><br><strong>Figure 15-17.</strong> <em>WSR-88D Weather Radar AP Example</em></p>
</figure>

AP typically appears as speckled or blotchy high-reflectivity echoes. When animating images, AP tends to “bloom up” and dissipate, and has no continuity of motion. AP can sometimes be misinterpreted as thunderstorms; differentiating between the two is determined by animating the images. Thunderstorms move with a smooth, continuous motion while AP appears to “bloom up” and dissipate randomly.

### 15.2.14 Other Non-Meteorological Phenomena

#### 15.2.14.1 Wind Farms

Wind farms can affect the return signal of the radar beam. Depending on the proximity of the wind farm to the radar site (generally within 10 NM), wind farm turbines can result in beam blockage, false echoes, or high reflectivity values (see Figure 15-18).

<figure id="figure-15-18">
<p><a href="/figures/awh/15-weather-radar/figure-15-18.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-18.webp" alt="Figure 15-18. Wind Farms Can Make Benign Echoes Appear as Small Storms" width="446" height="397" loading="lazy" decoding="async"></a><br><strong>Figure 15-18.</strong> <em>Wind Farms Can Make Benign Echoes Appear as Small Storms</em></p>
</figure>

#### 15.2.14.2 Chaff

Chaff is a counter measure used by the military to distract enemy radars from their true targets (see Figure 15-19) .

<figure id="figure-15-19">
<p><a href="/figures/awh/15-weather-radar/figure-15-19.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-19.webp" alt="Figure 15-19. Radar Image of Chaff" width="534" height="330" loading="lazy" decoding="async"></a><br><strong>Figure 15-19.</strong> <em>Radar Image of Chaff</em></p>
</figure>

### 15.2.15 Precipitation

#### 15.2.15.1 Intensity of Precipitation

The intensity of precipitation is determined from the amount of energy backscattered by precipitation, also known as reflectivity. Reflectivity is determined by:

- The size of precipitation particles.
- The precipitation state (liquid or solid).
- The concentration of precipitation (particles per volume).
- The shape of the precipitation.

##### 15.2.15.1.1 Intensity of Liquid Precipitation

The most significant factor in determining the reflectivity of liquid particles is the size of the precipitation particle (see Figure 15-20).

<figure id="figure-15-20">
<p><a href="/figures/awh/15-weather-radar/figure-15-20.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-20.webp" alt="Figure 15-20. Reflectivity Associated with Liquid Targets" width="446" height="296" loading="lazy" decoding="async"></a><br><strong>Figure 15-20.</strong> <em>Reflectivity Associated with Liquid Targets</em></p>
</figure>

Larger particles have greater reflectivity than smaller particles. For example, a particle with a 1/4-in diameter backscatters the same amount of energy as 64 particles that each have a 1/8-in diameter.

Radar images/intensity scales are associated with reflectivities that are measured in dBZ. The dBZ values increase based on the strength of the return signal from targets in the atmosphere.

Typically, liquid precipitation-sized particle reflectivities are associated with values that are 15 dBZ or greater. Values less than 15 dBZ are typically associated with liquid cloud-sized particles. However, these lower values can also be associated with dust, pollen, insects, or other small particles in the atmosphere.

##### 15.2.15.1.2 Convective Precipitation

Convective precipitation (see Figure 15-21) is distinguished by the following radar characteristics:

<figure id="figure-15-21">
<p><a href="/figures/awh/15-weather-radar/figure-15-21.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-21.webp" alt="Figure 15-21. WSR-88D Weather Radar Convective Precipitation on the 0.5° Base Reflectivity Product Example" width="446" height="410" loading="lazy" decoding="async"></a><br><strong>Figure 15-21.</strong> <em>WSR-88D Weather Radar Convective Precipitation on the 0.5° Base Reflectivity Product Example</em></p>
</figure>

- Echoes tend to form as lines or cells.
- Reflectivity gradients are strong.
- Precipitation intensities generally vary from moderate to extreme.
- Occasionally, precipitation intensities can be light.
- Echo patterns change rapidly when animating the image.

Numerous hazards are associated with convective precipitation. These hazards include turbulence, Low-Level Wind Shear (LLWS), strong and gusty surface winds, icing above the freezing level, hail, lightning, tornadoes, and localized IFR conditions below the cloud base due to heavy precipitation.

##### 15.2.15.1.3 Stratiform Precipitation

Stratiform precipitation (see Figure 15-22) has the following radar characteristics:

<figure id="figure-15-22">
<p><a href="/figures/awh/15-weather-radar/figure-15-22.webp" class="figure-zoom"><img src="/figures/awh/15-weather-radar/figure-15-22.webp" alt="Figure 15-22. WSR-88D Weather Radar Stratiform Precipitation on the 0.5° Base Reflectivity Product Example. Hazards associated with stratiform precipitation include possible widespread icing above the freezing level, low ceilings, and reduced visibilities." width="446" height="409" loading="lazy" decoding="async"></a><br><strong>Figure 15-22.</strong> <em>WSR-88D Weather Radar Stratiform Precipitation on the 0.5° Base Reflectivity Product Example. Hazards associated with stratiform precipitation include possible widespread icing above the freezing level, low ceilings, and reduced visibilities.</em></p>
</figure>

- Widespread in aerial coverage.
- Weak reflectivity gradients.
- Precipitation intensities are generally light or moderate (39 dBZ or less).
- Occasionally, precipitation intensities can be stronger.
- Echo patterns change slowly when animating the image.

##### 15.2.15.1.4 Intensity of Snow

A radar image cannot reliably be used to determine the intensity of snowfall. However, snowfall rates generally increase with increasing reflectivity.

##### 15.2.15.1.5 Bright Band

Bright band is a distinct feature observed by radar that denotes the freezing (melting) level. The term originates from a band of enhanced reflectivity that can result when a radar antenna scans through precipitation. The freezing level in a cloud contains ice particles that are coated with liquid water. These particles reflect significantly more energy (appearing to the radar as large raindrops) than the portions of the cloud above and below the freezing layer.
