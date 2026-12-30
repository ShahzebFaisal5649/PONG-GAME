# Pong Classic

Pong written in C++17, playable two ways: a Windows program (plain Win32/GDI) and a web app that runs the same game compiled to WebAssembly, shown on a three.js arcade cabinet with a curved CRT.

Live: https://pong-classic.vercel.app. Full documentation: [docs/PongClassic-Documentation.pdf](docs/PongClassic-Documentation.pdf).

![The cabinet](docs/images/cabinet.jpg)

## What you can do

- **Arcade ladder:** five computer rivals; each one unlocks the next
- **Today's court:** same settings and serves for everyone that day (UTC)
- **Free play:** level, court (open, stone posts, sliding gate), spin, bonus tokens, and a practice aim line; or watch the computer play itself
- **Two players** on one keyboard, two gamepads or one touch screen
- **Tournament night:** a random single-elimination bracket for two to eight people, kept on the device
- **Replays:** the last twelve matches can be watched again with a position slider and 0.5x to 4x speed; each leaderboard entry's best run can be watched, and shared with its **Copy link** button (`/#replay=ID`)
- **Score sheet:** rally length point by point, where each goal was beaten, serves not returned, paddle travel
- **Service menu:** rebind the keys, set the volume, switch scanlines, tube curve and phosphor glow
- **Optional account:** leaderboards for each rival and the daily court

A submitted score is not trusted. The browser sends only the paddle inputs and the server replays the match with the same C++ code. This stops edited scores; it cannot stop a program that plays the game well. Replays of the current daily court stay private until the day ends, so a run cannot be copied and submitted.

| Playing | Replay |
| --- | --- |
| ![Playing](docs/images/playing.jpg) | ![Replay](docs/images/replay.jpg) |

## Run locally

```sh
cd web
npm install
npm start      # http://localhost:3000, with an in-memory database (PGlite)
npm test
```

After changing the C++, rebuild the WebAssembly from the repository root:

```sh
docker run --rm -v "$PWD:/src" emscripten/emsdk:4.0.10 sh web/wasm/build.sh
```

## Deploy (Vercel)

1. Import the repository and set **Root Directory** to `web`. No build command is needed: the WebAssembly is committed.
2. Set `DATABASE_URL` (or `POSTGRES_URL`) to a Postgres connection string. Tables are created on first use in the `pong_classic` schema; nothing is written to `public`. A database made by the earlier version gains the two replay columns on the first request.
3. Without a database the game still works signed out, and the account screens say that accounts are unavailable.

Accounts use salted scrypt password hashes, server-side sessions in an HttpOnly cookie and rate limits. There is no email address and therefore **no password reset**.

## Windows program

Needs a MinGW-w64 g++ (for example [w64devkit](https://github.com/skeeto/w64devkit)).

```sh
make          # builds pong.exe
make test     # game rules, replay and stats tests (also run on Linux)
./pong.exe
```

| Key | Action |
| --- | --- |
| `C` / `P` / `W` | Menu: vs computer / two players / watch |
| `1` `2` `3`, `A`, `S`, `B` | Menu: difficulty, arena, spin, bonuses |
| `W` `S`, Up / Down | Paddles |
| `Space` / `R` / `Esc` | Pause / rematch / menu |

The web additions (replays, tournament, score sheet, service menu) are not in the Windows program.

## Layout

- `src/game.hpp` - rules, physics, arenas, bonuses and computer player, with no OS dependencies
- `src/replay.hpp` - input recording, replay and scoring
- `src/stats.hpp`, `src/main.cpp` - Windows program
- `web/public/js` - the web app: `main.js` (match loop and screens), `cabinet.js` (3D), `court.js` (the picture), `tape.js`, `report.js`, `cup.js`, `config.js`
- `web/server`, `web/wasm` - API and WebAssembly bindings

Asset sources and licences: [web/public/assets/CREDITS.md](web/public/assets/CREDITS.md).
