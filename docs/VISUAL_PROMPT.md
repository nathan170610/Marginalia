# Orrery visual prompt (v0.5)

The goal in one line: a living, cinematic solar system that you understand in five seconds.

## Look
- Real lighting: every planet is a 3D sphere lit by the sun in the middle, with a night side, an atmosphere and its own surface (gas bands, continents with clouds, craters). A note always looks the same.
- The sun has a moving surface and a corona. Bright things bloom softly.
- The background is deep: a painted nebula, three star layers that move at different speeds, a rare shooting star.
- Links are light, not lines: soft beams with a pulse that travels along them.
- Ideas borrowed from Stellar Graph 3D and Galaxy Graph: a black hole with an accretion disk that bends the sky behind it, and a coloured cloud around each folder.

## Every effect means something
| You see | It means |
|---|---|
| Sun and golden stars | you: core notes |
| Planet, moon, asteroid | project or person, linked note, loose note |
| Black hole | the most linked note |
| Rings | one of the next most linked notes |
| Comet tail | changed in the last 3 days |
| Coloured cloud | one folder |

If an effect has no meaning and hurts reading, remove it.

## Simple
- Four buttons at the top right at most. Everything else lives in Settings or Ctrl+K.
- A short guide explains the sky the first time, and behind `?`.
- Labels always win over effects: they stay readable in all five themes.

## Technical limits
- No runtime dependency: hand-written WebGL2 in `src/renderer/gl.ts`. The old 2D drawing stays as the fallback, and `X` switches to it.
- Shapes are drawn on the graphics card, one instanced draw per kind. Aim for 60 fps with 500 notes; lower the resolution automatically when a machine is slow.
- Reduced motion stops spin, pulses, twinkle and shooting stars.
