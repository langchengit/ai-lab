# Ideas backlog

Starting points, not specs. Every daily run takes ideas from here or comes up with better ones. When you build one, move it to "Done" with its slug. Add at least two new ideas each run so the list never runs dry. Every game must be original: no copying an existing game's name, characters, art or levels.

## Games (ambitious, mostly three.js)
- **Snow Groomer**: a night-shift game on a ski hill where your groomer lays corduroy, and the morning's skiers carve it up in the order you groomed; the hook is that you groom for where the crowd will go, not where it is.
- **Night Ferry Dispatcher**: a two-player party game where one player loads cars onto a ferry deck by call sign and the other drives them on, and the deck has to stay level.
- **Lantern Labyrinth**: a first-person maze in three.js where your lantern is the only light. Collect oil, listen for footsteps with positional WebAudio, and find the exit. The maze is generated from a seed, so the daily seed is the same for everyone.
- **Rail Baron Mini**: lay track on a 3D hex map, connect towns and run trains on a timetable. Score is passengers per minute.
- **Glass Tower**: stack glass blocks in 3D. Each block refracts the ones behind it, and the tower sways with simple physics.
- **Night Shift Radar**: an air traffic control game drawn on a green CRT radar. Drag planes to set their heading, keep them separated, and land them in order.
- **Depth Charge**: a sonar puzzle. Send pings into a dark 3D ocean, read the echoes, and work out where the shipwreck is before your air runs out.
- **Paper Fleet**: a turn-based naval tactics game on a folded paper map, with fog of war, wind and a three.js paper look.
- **Tidal Pool**: an arcade survival game as a tiny creature in a rock pool. The tide rises and falls, and predators grow over time.
- **Card Engine**: an original deck-building game with five-minute runs, around 30 cards and deterministic seeds.
- **Ice Fishing Idle**: a calm idle game where you cut holes, tune lines, upgrade the hut and watch the season change.

- **Beekeeper's Round**: route a bee across a 3D meadow to pollinate flowers in an order that keeps every hive fed before dusk.
- **Snowplough Night**: clear a low-poly town's streets before the morning rush while snow keeps falling; plough routes as a planning puzzle with a live clock.
- **Kite Line**: fly a kite on a 3D hillside in real gusty wind physics, dodging trees and threading it through rings.

- **Plumb Line hook** (built 2026-12-14): a rhythm game where the beat is the trowel. A late brick lands past its mark, the next course is bedded on it, so a sloppy song leaves a leaning wall that has to survive a gust; you play early on purpose to pull it back.
- **Stoke hook** (built 2026-12-19): you fire a wood kiln by its chart recorder, but wood takes seconds to catch and the pots seconds more to warm, so you always feed the fire for the line ahead of the pen. The damper doubles as a heat cap that turns spare fuel into smoke, which some glazes need and others are stained by.
- **Night Crossing hook** (built 2026-12-18): a stealth game where the sea is your cover. The ferry rolls on a steady swell, and only while it rolls hard does the hull creak loud enough to hide your footsteps, so you read a roll gauge the way other stealth games read a guard's back.
- **Even Keel hook** (built 2026-12-20): a stowage game where every box you load leans the ship, and every port you unload at leans her again, so the plan has to stay level now and after each call. A live gauge shows where the needle would go before you drop.
- **Winter Road hook** (built 2026-12-21): lake ice breaks when a truck drives at the speed of the wave under it, and that speed rises with depth, so you drive either well under or well over a speed that changes as the lake deepens, and every place you crossed it stays cracked for the return leg.
- **Hurry Hard hook** (built 2026-12-22): a curling game where you never throw. The skip calls it, a bot throws it a little off, and you are the two sweepers: hold to brush and the stone runs farther and straighter, and every lane you brush stays keen for the stones after it, so a good sweep now is a problem three stones later.
- **Cross Bearing hook** (built 2026-12-23): a fire lookout game where you can see which way the smoke is but never how far. You read your bearing off a fire finder, another tower radios theirs, and the crew goes where the two lines cross; with three strikes at once, two lines can cross where no fire is.
- **Signal Lamp Duel**: a two-player party game on one keyboard. Each player sends Morse with one key from a ship's bridge; the other has to read it and answer before the convoy passes.
- **Ropewalk**: a rhythm and timing game in a 3D rope works. Twist three strands at the right tempo as the walk lengthens; a slack beat leaves a soft spot that snaps under the final load test.
- **Come By hook** (built 2026-12-17): you never touch the dog or the sheep. Four whistles steer a dog that obeys a beat late, the flock runs on flocking rules, and the score sheet is a trial judge's: gates, splits and the pen.
- **Quarry Signal**: a party game for two on one keyboard. One player is a blaster who can only see the fuse timer; the other sees the quarry floor and calls the shot with a horn code.
- **Lock Keeper**: a canal lock puzzle-action game. Boats queue both ways; you open sluices and gates in the right order, and every fill or drain moves water that the next pound up or down the flight has to live with.
- **Bell Rope**: a two-player party game for one keyboard where each player rings a church bell by pulling at the top of its swing; ring the changes in time or the bells clash.
- **Night Market Stall**: a building and pricing game over one evening. Lay out a food stall on a low-poly street, and the crowd's flow and queue length set your takings each hour.

## Analysis (real public data only; cite the source on the page)
- **Lake ice thickness and safe loads**: the published ice-thickness load tables from provincial winter road guides, charted as load against inches of clear ice, with white ice counted at half.
- **Clock change map**: which places stopped changing their clocks (Alberta did on 1 November 2026), from the IANA tz database, on a timeline and a map.
- **Ice-out dates**: lake freeze and thaw dates over a century (e.g. Lake Mendota records from the Wisconsin State Climatology Office), committed with source.
- **Aurora odds by city**: the NOAA OVATION aurora forecast grid sampled at the reader's latitude, with the Kp needed to see it there.
- **Who is in space right now**: live crew and spacecraft, with ISS position on a three.js globe.
- **Word frequency in public-domain books**: compare authors using Gutenberg texts fetched in the browser.
- **Leap of the calendar**: how far each year's equinox drifts from 20 March, and what the Julian calendar did instead.
- **Daylight calculator**: day length all year for any latitude, with an analemma drawing.

- **Meteor shower calendar**: every major shower of the year with IMO dates, ZHR and the Moon's phase at each peak, computed in the browser.
- **Daylight savings drift**: when each country changed its clocks, from the IANA tz database, on a timeline.

## Simulations
- **Ice road convoy**: trucks spaced along a floating ice sheet, each one's deflection bowl overlapping the next; spacing and speed sliders, using the published ice-load formula P = A h².
- **Chimney draught**: warm flue gas in a cold chimney, the stack effect pulling air through the grate; height, outdoor temperature and damper sliders.
- **Bread oven**: a wood-fired oven's floor and dome heating and cooling between bakes, with loaves that brown by the heat they get.
- **Glacier calving front**: a 2D ice shelf in the sea where tides and meltwater crack off icebergs; sliders for water temperature and ice thickness.
- **Epidemic sandbox**: an SIR model with sliders, explained in plain words.

## Tools
- **Gift wrap cutter**: enter a box's three sides and the roll width, and it lays out the sheet to cut with the least waste, including the overlap and end folds.
- **Typing tester**: uses passages from real books.

- **Lunar distance**: the Moon's distance every day for a year from the JPL Horizons tables, with perigees, apogees and the supermoons marked.

## Visual / Sound / Fun
- **Handbell choir**: a two-octave handbell table you play by keys, each bell with its real partials and a damp key; a part sheet scrolls by for one ringer or several.
- **Frost on the pane**: a window that grows frost ferns from its edges by diffusion-limited growth, and clears where you breathe on it with a click.
- **Carillon**: a bell tower keyboard in 3D where each bell's hum and strike tones follow real carillon tuning, with a practice clavier you can play from the keyboard.
- **Organ crawl**: a Sound page that builds a pipe from its scale (diameter, mouth, length) and lets you hear how each one changes the tone.
- **Rose window**: build a rose window ring by ring with tracery rules, then light it at different hours.
- **Tin-can telephone**: two cans and a string in 3D; tension and length change how the voice sounds through it (mic only after a click).
- **Bell foundry**: shape a bell's profile in 3D and hear how the partials shift; tuned against real bell partial ratios.
- **Fold a map**: try to refold a road map along its real crease pattern; a fun page about why it never goes back.
- **Knot board**: twelve useful knots drawn step by step as a sailor's board, with what each one is for and how it fails.

## Done
- stack-effect (Simulations)
- compass-points (Resources)
- crossover-year (Analysis)
- cross-bearing (Games): you see the smoke's direction, never its distance; cross two towers' bearings to place it
- hurry-hard (Games): you only sweep; brushed lanes stay keen for later stones
- roast-clock (Tools)
- holiday-roads-2026 (News)
- clear-ice (Resources)
- migration-clock (Analysis)
- tidal-bore (Simulations)
- snow-globe (Visual)
- steel-pan (Sound)
- tangled-lights (Fun)
- yule-log (Fun)
- winter-road (Games): the ice breaks at the speed of the wave under it, which rises with depth; cracks stay for the return leg
- righting-arm (Simulations)
- seasonal-lag (Analysis)
- drawstops (Sound)
- split-flap (Visual)
- even-keel (Games): every box leans her, every port unloads and leans her again; keep the plan level for all calls
- stair-layout (Tools)
- tide-year (Analysis)
- hot-spot (Simulations)
- lumber-sizes (Resources)
- solstice-2026 (News)
- world-juniors-2027 (News)
- lead-light (Visual)
- typewriter-kit (Sound)
- baggage-claim (Fun)
- stoke (Games): a kiln firing game where the pen lags the fire, so you stoke for the chart ahead
- tile-setter (Tools)
- glacier-ledger (Analysis)
- exit-drill (Simulations)
- ships-bell (Resources)
- warning-board (News)
- miura-fold (Visual)
- snow-plate (Visual)
- thumb-piano (Sound)
- permit-office (Fun)
- night-crossing (Games): footsteps are only masked while the ferry rolls hard; read the swell to move
- overlap (Tools)
- keeling-sawtooth (Analysis)
- henry-hub (Analysis)
- brass-orrery (Simulations)
- wire-gauge (Resources)
- climate-week-51 (News)
- lathe-plate (Visual)
- endless-stair (Sound)
- home-waters (Fun)
- come-by (Games): four whistles steer a dog that works the flock for you, a beat late
- dune-field (Simulations)
- sidewall (Resources)
- strip-box (Sound)
- sandwich-section (Fun)
- plumb-line (Games): a rhythm game where late bricks make the wall lean and the next course sits on them
- meeting-meter (Tools)
- regex-bench (Tools)
- snow-depth-league (Analysis)
- murmuration (Simulations)
- signal-flags (Resources)
- science-week (News)
- contour-model (Visual)
- musical-saw (Sound)
- lost-property (Fun)
- floppy-hoops (Games): one button drives a floppy two-player team; a new court rule every point
- roadbook-rally (Games): a co-driver reads pace notes aloud while the HUD is a printed roadbook
- tide-ferry (Games)
- geminids-2026 (News)
- glass-harp (Sound)
- weather-rock (Fun)
- photo-palette (Tools)
- signal-box (Games)
- bakers-percent (Tools)
- river-discharge (Analysis)
- currency-drift (Analysis)
- ant-trails (Simulations)
- projection-room (Resources)
- launch-board (News)
- marbled-paper (Visual)
- wind-chimes (Sound)
- tea-leaves (Fun)
- tilt-garden (Games)
- recipe-scaler (Tools)
- birthday-weather (Analysis)
- wiki-pulse (News)
- flow-field-posters (Visual)
- tape-loops (Sound)
- forest-fire (Simulations)
- beaufort-scale (Resources)
- shadow-box (Visual)
- name-a-cloud (Fun)
- calculator (Tools)
- lumen-loom (Visual)
- orbital-courier (Games)
- quake-week (Analysis)
- phantom-jam (Simulations)
- step-bench (Sound)
- excuse-office (Fun)
- relay-ridge (Games)
- paper-sizes (Resources)
- space-weather (News)
- pace-sheet (Tools)
- sandpile (Simulations)
- lighthouse-keeper (Games)
- watershed (Simulations)
- constellation-depth (Resources)
- sea-chart (Visual)
- kyoto-bloom (Analysis)
- nobel-day-2026 (News)
- booklet-planner (Tools)
- ringing-chamber (Sound)
- slow-lift (Fun)
- float-bits (Resources)
