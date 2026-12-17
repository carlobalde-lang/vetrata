# VETRATA — Light Atelier (OpenGame Game Jam)
3D sandbox puzzle about stained glass and light. Design stained-glass windows (Voronoi pieces + lead lines), place glass spheres, gems, panes, prisms, lenses and water, and move the sun to shape the coloured light on the floor. 12 commissions with measurable light goals and bonus stars, a free studio, and a photo mode that saves PNGs.

Run: open `index.html` (static files, works from file://). Mouse + keyboard on desktop; touch (tap, one-finger orbit, pinch) on mobile.
Controls: click floor = place · drag object = move · select object for rotate/scale/delete buttons (or Q/E, +/-, Del) · V = windows atelier · P = photo mode · H = help · G = god rays.
The "RTX" look is physically based glass (transmission, dispersion), analytic stained-glass light projection, floor reflections, volumetric rays and bloom — no hardware ray tracing.
Sources in `src/`; bundle: `npx esbuild src/main.js --bundle --minify --format=iife --outfile=game.js`.
Credits: three.js (MIT, see LICENSE-three.txt). Everything else is original and made during the Jam. Italian UI available via the language button.


## Prism physics
The prism is a vertical equilateral glass prism with flat caps. Each colour band is traced as a real ray through the solid: Snell refraction at every face using flint-glass indices (1.608–1.652), total internal reflection, unpolarised Fresnel reflection/transmission (energy is conserved, no artificial gain), up to 8 internal events, and beams start at the exit point. Nine parallel rays across the entrance face are traced and the best-transmitting path is used. The "Spectrum ×3" toggle exaggerates dispersion for visibility (off = real dispersion). Beams get a constant visual gain for display only.

## Gizmo
Select an object to get 3 arrows (move along X/Y/Z) and 3 gimbal rings (yaw, pitch, roll). The prism is traced with its full 3D orientation; lenses use their tilt to steer the beam (simplified model). The ⊙ button resets the tilt.

## Windows and freehand glass
In the atelier (V) you can add/remove windows (1–48; 16 on phones; windows beyond 16 reuse the designs of windows 1–16) and change each window's width and height (or all of them at once with the "All windows" sliders); the wall opening, light projection and metrics follow. The Freehand tool turns a closed outline drawn on the panel into a coloured glass piece with lead around it (Paint/Erase also work on shapes; Clear cells keeps only the drawn shapes).

## Room size and window rows
In the atelier you can change the room's width, depth (10–60) and height (7–36) (back wall, side walls, floor, light volume and object limits follow) and place up to 48 windows on up to 4 horizontal rows (the "Row" slider moves the selected window to another row; rows stack upward and shrink to fit the room height). Commissions always use the default 16×16×10.5 room with three windows.

## Glass roof
Turn on "Glass roof" in the atelier: the ceiling becomes a grid of 1–4 × 1–4 stained-glass panels (4 editable designs, "Roof 1–4", repeated across the panels). Sunlight passes through the panels along the sun direction, so it projects onto floor and walls, adds volumetric shafts, and counts in the commission metrics. The atlas is a 4×5 grid of 20 square 768 px cells (16 wall windows + 4 roof designs). Each panel is rendered at the window's own proportions with a pixel density that follows its size (up to 768 px on the long side), so wide windows keep sharp, undistorted glass and lead.

## Save / load / reset (Free studio)
The "Saves" button in the top bar (Free studio only) opens a panel with 3 browser slots (Save / Load), Export / Import of a `.json` file, and Reset room (asks for a second click to confirm). The whole room is stored: room size, windows, roof, glass designs and freehand shapes, objects and their orientation, time and direction. The studio is also autosaved.

## Image to stained glass
In the atelier (Glass tab, "From an image"): Load image… (or drop a picture on the editor) turns a photo into a window design. The picture is cropped to the window's proportions, levels and colour are boosted, Voronoi pieces are packed more densely where the image has edges and detail, and each piece takes the nearest glass colour of the palette from the average colour of its cell. The "Pieces" slider (12–140) re-generates the current window; afterwards it can be edited like any other design (Lead, Shape, Paint, Move…).


## Light targets and the 12 commissions
Rings on the floor are the core of the commissions. A ring counts as lit when at least 60% of its sample points receive light of its hue (red, gold, green, cyan, blue, violet; "any" accepts any light). A ring with an X (`dark`) is a relic that must stay dark (92% of its points unlit). A ring with a time (`t`) is evaluated with the sun at that hour, whatever the slider says; those commissions leave the time slider free (`timeFree`) and label the rings with their hour. Lit rings get a light column and play a bell note. Requirement `tgt` = number of satisfied rings; bonuses can cap coverage (`cov` max) or object count (`objcnt` max).
1 First ray (3 rings, tutorial) · 2 Traffic light (repaint glass) · 3 Sundial (rings at 8, 12 and 16: the sun moves, the window doesn't) · 4 Relic (keep a ring dark) · 5 Blue night (cold rings + placed glass) · 6 Symphony (six hues) · 7 Cathedral (five rings + lots of light) · 8 Eclipse (finale: three hours and a dark relic). 9 Rainbow (six hues in an arc) · 10 Relics (three dark relics, needs Black glass) · 11 Clock face (five hours, two rings share one window) · 12 Precision light (five rings with under 12% of the floor lit).
The dark relics are drawn in 3D: a stone pedestal with a glowing relic that dims and flickers when sunlight reaches it.
Every commission was checked with an automatic solver that paints the windows for each ring and runs the game's own evaluation; each starts with at most one ring already lit.
Targets are defined in `src/challenges.js` (`targets: [{ h, x, z, r, t? }]`).


## Black glass, undo, time field
`Black` (last colour) is opaque glass: it lets no light through, so it is the way to make dark zones (erasing a cell does not work: neighbouring cells grow into the gap). Undo / Redo (buttons, Ctrl+Z / Ctrl+Y) revert any edit to glass, windows, room and objects (time and direction are not part of the history). The time slider has a typed HH:MM field and -1h/+1h buttons.
