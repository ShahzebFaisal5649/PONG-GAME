# Pong

Classic Pong for Windows, written in C++17 with plain Win32/GDI (no libraries to install).

## Features

- Play the computer (Easy, Medium, Hard), a friend, or watch a demo match
- Ball angle depends on where it meets the paddle, and speeds up through a rally
- Flicker-free drawing, pause and rematch, first to 7
- Match record and longest rally saved to `pong_stats.txt`

## Controls

| Key | Action |
| --- | --- |
| `C` / `P` / `D` | Menu: vs computer / two players / demo |
| `1` `2` `3` | Menu: difficulty |
| `W` `S` | Left paddle (arrows also work against the computer) |
| Up / Down | Right paddle in two player mode |
| `Space` / `R` / `Esc` | Pause / rematch / menu |

## Build and run

Needs Windows and a MinGW-w64 g++ (for example [w64devkit](https://github.com/skeeto/w64devkit)).

```sh
make          # builds pong.exe
make test     # game rules and stats tests (these also run on Linux)
./pong.exe
```

Without make: `g++ -std=c++17 -O2 src/main.cpp -o pong.exe -lgdi32`

## Layout

- `src/game.hpp` - rules, physics and computer player, with no OS dependencies
- `src/stats.hpp` - saved results
- `src/main.cpp` - window, drawing and keyboard
- `tests/` - unit tests
