#include <cstdio>
#include <string>

#include "../src/game.hpp"
#include "../src/replay.hpp"
#include "../src/stats.hpp"

static int failures = 0;
#define CHECK(x) \
    do { if (!(x)) { std::printf("FAIL line %d: %s\n", __LINE__, #x); ++failures; } } while (0)

using namespace pong;

static void run(Game& g, float seconds, Input in = {}) {
    for (int i = 0; i < static_cast<int>(seconds * 120); ++i) g.step(1.f / 120, in);
}

int main() {
    {  // paddles stay on the field
        Game g(Mode::TwoPlayer);
        run(g, 3, {-1, 1});
        CHECK(g.leftY == kPaddleH / 2);
        CHECK(g.rightY == kHeight - kPaddleH / 2);
    }
    {  // the ball bounces off a wall
        Game g(Mode::TwoPlayer);
        run(g, 1);
        g.ball = {kWidth / 2, kBallR + 1, 0, -300};
        g.step(0.05f, {});
        CHECK(g.ball.vy > 0);
        CHECK(g.ball.y >= kBallR);
    }
    {  // a paddle returns the ball and counts the rally
        Game g(Mode::TwoPlayer);
        run(g, 1);
        g.ball = {kPaddleInset + kPaddleW + kBallR + 1, g.leftY, -400, 0};
        g.step(0.02f, {});
        CHECK(g.ball.vx > 0);
        CHECK(g.rally == 1);
    }
    {  // a miss scores for the other side and the match ends at the target
        Game g(Mode::TwoPlayer, Level::Medium, 2);
        for (int i = 0; i < 2; ++i) {
            run(g, 1);
            g.ball = {-kBallR - 1, 20, -300, 0};
            g.step(0.01f, {});
        }
        CHECK(g.rightScore == 2);
        CHECK(g.over());
        CHECK(g.winner() == 1);
        const float x = g.ball.x;
        run(g, 1);
        CHECK(g.ball.x == x);
    }
    {  // prediction follows wall bounces
        const Ball b{0, 100, 100, -200};
        const float y = predictY(b, 100);
        CHECK(y > 117 && y < 119);
    }
    {  // computer matches always finish
        for (unsigned seed = 1; seed <= 5; ++seed) {
            Game g(Mode::Watch, Level::Easy, 3, seed);
            for (int i = 0; i < 60 * 600 && !g.over(); ++i) g.step(1.f / 60, {});
            CHECK(g.over());
        }
    }
    {  // stats survive a save and load, and a missing file is harmless
        const std::string path = "test_stats.txt";
        Stats s;
        s.record(-1, true, 9);
        s.record(1, true, 4);
        CHECK(s.save(path));
        const Stats t = Stats::load(path);
        CHECK(t.matches == 2 && t.winsVsComputer == 1 && t.lossesVsComputer == 1 && t.bestRally == 9);
        std::remove(path.c_str());
        CHECK(Stats::load("no_such_file").matches == 0);
    }
    {  // a fast ball on a slow frame cannot pass through a paddle
        Game g(Mode::TwoPlayer);
        run(g, 1);
        g.ball = {kPaddleInset + kPaddleW + 30, g.leftY, -kMaxSpeed, 0};
        g.step(0.1f, {});
        CHECK(g.ball.vx > 0 && g.rightScore == 0);
    }
    {  // a ball already behind the paddle face is not saved
        Game g(Mode::TwoPlayer);
        run(g, 1);
        g.ball = {kPaddleInset + 2, g.leftY, -300, 0};
        g.step(0.02f, {});
        CHECK(g.ball.vx < 0 && g.rally == 0);
    }
    {  // a moving paddle puts spin on the ball only when spin is on
        for (bool on : {false, true}) {
            Game g(Settings{Mode::TwoPlayer, Level::Medium, Arena::Open, on, false, 7});
            run(g, 1);
            g.ball = {kPaddleInset + kPaddleW + kBallR + 1, g.leftY + 5, -400, 0};
            g.step(0.01f, {1, 0});
            CHECK((g.spin > 0) == on);
        }
    }
    {  // blocks in the arena deflect the ball
        Game g(Settings{Mode::TwoPlayer, Level::Medium, Arena::Posts, false, false, 7});
        run(g, 1);
        const Block b = g.blocks().front();
        g.ball = {b.x - b.w / 2 - kBallR - 1, b.y, 400, 0};
        g.step(0.02f, {});
        CHECK(g.ball.vx < 0);
        CHECK((g.events & kBlock) != 0);
    }
    {  // a token is collected and widens the last hitter's paddle or slows play
        bool seen = false;
        for (unsigned seed = 1; seed < 40 && !seen; ++seed) {
            Game g(Settings{Mode::TwoPlayer, Level::Medium, Arena::Open, false, true, 7}, seed);
            for (int i = 0; i < 120 * 30 && g.token.kind == Bonus::None; ++i) {
                g.ball = {kWidth / 2, kBallR + 2, 0, 0};
                g.step(kTick, {});
            }
            if (g.token.kind != Bonus::Wide) continue;
            g.ball = {g.token.x, g.token.y, 1, 0};
            g.step(kTick, {});
            seen = g.leftHeight() > kPaddleH || g.rightHeight() > kPaddleH;
        }
        CHECK(seen);
    }
    {  // a recorded match replays to the same result, and damaged input is refused
        const Settings s{Mode::VsComputer, Level::Easy, Arena::Gate, true, true, 3};
        Game live(s, 42);
        Recorder rec;
        while (!live.over() && live.ticks < 120 * 600) {
            const int d = live.ball.y < live.leftY - 8 ? -1 : live.ball.y > live.leftY + 8 ? 1 : 0;
            rec.add(d);
            live.step(kTick, {d, 0});
        }
        CHECK(live.over());
        Game again(s, 42);
        CHECK(replay(again, rec.text()));
        CHECK(again.leftScore == live.leftScore && again.rightScore == live.rightScore);
        CHECK(again.ticks == live.ticks && score(again) == score(live));
        Game bad(s, 42);
        CHECK(!replay(bad, "x3"));
        CHECK(!replay(bad, "u"));
        CHECK(!replay(bad, "s99999999"));
    }
    std::printf(failures ? "%d check(s) failed\n" : "All tests passed\n", failures);
    return failures ? 1 : 0;
}
