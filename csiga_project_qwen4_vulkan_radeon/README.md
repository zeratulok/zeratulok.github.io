# CSIGA — The Game

A browser-based side-scrolling game. Six friends, six missions, one goal: finish every mission and meet at the Trabant Pub.

Plain HTML, CSS and JavaScript with a Canvas 2D renderer. No build step, no dependencies, no external image or audio assets — every sprite, background and animation is drawn procedurally in code.

## Running it

Serve the folder and open the page:

```
python3 -m http.server 8000
```

Then visit <http://localhost:8000/>. Opening `index.html` directly from the file system also works, since the game uses classic script tags.

## Controls

Desktop: arrow keys or WASD to move (full up/down and left/right movement), Space to fire, keys 1–6 to switch character.

Mobile: an on-screen d-pad and a FIRE button appear automatically on narrow screens or touch devices. The touch controls are hidden entirely on desktop layouts.

Firing always aims at the nearest enemy, so you never have to face the right way.

## The six characters

| Character | Location | Objective | Enemies | Weapon | Target |
| --- | --- | --- | --- | --- | --- |
| Adriano | Szeged | Buy a csiga at the supermarket | Shoppers blocking the road | Snails | Animated csiga |
| Pali | Forest | Reach and defend his wooden house | Ants that block him and invade the house | Anti-pesticide spray | Wooden house |
| Attis | Residential area | Reach his flat safely | Women in bikinis who distract him | Clothing items | His flat |
| Gyurka | Mercedes factory | Reach his office | Workers who want his advice | Wrenches | Office |
| Miki | Switzerland | Reach his garage of expensive cars | Flying Toblerones and whiskey bottles | Banknotes | Luxury-car garage |
| Sanyi | Server room | Reach the mainframe | Colleagues and robots | Binary code | Mainframe |

Characters stay selectable from the avatar bar at the top of the screen until their own mission is done. When Attis is reached by a woman, Györgyi arrives in a car and drives her off.

A mission completes only when the character physically touches the target. Clicking or tapping the objective never counts — the canvas has no gameplay click handling at all.

## Difficulty

| Level | Enemies on screen | Enemy projectile speed | Simultaneous shooters |
| --- | --- | --- | --- |
| Beginner | 3 | 240 px/s | 1 |
| Intermediate | 4 | 340 px/s | 1 |
| Expert | 5 | 450 px/s | 2 |

Difficulty scales the *enemy* shots. Player projectiles are a constant fast 640 px/s so that combat stays responsive at every level.

## Rules implemented

- Enemies block movement; decorative scenery never does. Characters walk through and behind props.
- A defeated enemy plays a death animation, then respawns after 3 seconds inside the visible gameplay area. An enemy that falls well behind the player is relocated back into view.
- Enemy shots are fired at random intervals with a slight spread, travel independently after launch and never track the player. They disappear the moment they hit the player or leave the viewport, so nothing lingers on screen.
- Taking a hit plays a blinking, spinning death animation and resets the character to the stage start. Enemies then cannot shoot for 3 seconds.
- Each character keeps an independent kill score, shown in the top-right corner.
- Targets are larger than the surrounding scenery and continuously pulse and fade so they are easy to spot.
- Finishing all six missions triggers the two-scene Trabant Pub ending, with a Restart button that returns to the intro and clears all progress.

## Collision accuracy

Player movement is resolved in sub-steps, and projectiles use a swept segment-versus-box test, so fast shots cannot tunnel through an enemy and collisions stay correct while the camera scrolls and while the player moves diagonally. Goal detection triggers on touching the target boundary, not on reaching its centre.

## Project layout

- `index.html` — intro screen, difficulty screen, HUD, touch controls, end-game card
- `style.css` — responsive layout, character tabs, completed-tab greying
- `js/util.js` — maths helpers, box overlap, swept segment test
- `js/sprites.js` — all procedural character, enemy, projectile and target art
- `js/levels.js` — the six stage definitions and their themed parallax backgrounds
- `js/game.js` — engine: state machine, movement, camera, enemy AI, combat, scoring, missions
- `js/endgame.js` — the pub exterior and interior closing scenes
- `js/selftest.js` — headless verification suite

## Self-test

Append `?test=1` to the URL to run the built-in suite. It stops the animation loop, steps the simulation deterministically, and prints a report covering level content, movement, blocking, projectile collision, auto-targeting, respawn timing, enemy fire caps per difficulty, player damage and grace period, concurrent enemy fire, a random-play soak across all six characters and all three difficulties, mission completion by touch only, scoring, the end game, and pixel-level rendering checks for every level and both closing scenes.

```
curl "http://localhost:8000/index.html?test=1"   # or load it in a browser
```

Currently 110/110 checks pass.
