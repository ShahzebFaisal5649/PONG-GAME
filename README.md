# Pong Classic

Flat-court Pong written in C++17, playable two ways: a Windows program (plain Win32/GDI) and a web app that runs the same game compiled to WebAssembly on a three.js arcade cabinet.

## Play

- Five computer rivals in an arcade ladder; each one unlocks the next
- A daily court: same settings and serves for everyone that day (UTC)
- Free play with level, court (open, stone posts, sliding gate), spin and bonus tokens
- Two players on one keyboard, or watch the computer play itself
- Keyboard, touch drag or on-screen buttons; a flat screen view if you prefer it or WebGL is unavailable
- Optional account: leaderboards for each rival and the daily court

A submitted score is not trusted. The browser sends only the paddle inputs and the server replays the match with the same C++ code. This stops edited scores; it cannot stop a program that plays the game well.

## Deploy (Vercel)

1. Import the repository and set **Root Directory** to `web`. No build command is needed: the WebAssembly is committed.
2. Set the environment variable `DATABASE_URL` (or `POSTGRES_URL`) to a Postgres connection string. All tables are created on first use in the `pong_classic` schema; nothing is written to `public`.
3. Without a database the site still works signed out, and the account screens say that accounts are unavailable.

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

Accounts use salted scrypt password hashes, server-side sessions in an HttpOnly cookie and rate limits on sign-in. There is no email address and therefore **no password reset**.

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

## Layout

- `src/game.hpp` - rules, physics, arenas, bonuses and computer player, with no OS dependencies
- `src/replay.hpp` - input recording, replay and scoring
- `src/stats.hpp`, `src/main.cpp` - Windows program
- `web/` - web app, API (`web/server`) and WebAssembly bindings (`web/wasm`)
