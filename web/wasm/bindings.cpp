// Exposes the C++ game in ../../src to JavaScript. The browser plays it and the server
// replays the same code to check leaderboard scores.
#include <emscripten/bind.h>
#include <emscripten/val.h>

#include <string>

#include "../../src/game.hpp"
#include "../../src/replay.hpp"

using emscripten::val;
using namespace pong;

namespace {

struct Match {
    Game game;
    Recorder recorder;

    Match(int mode, int level, int arena, bool spin, bool bonuses, int target, unsigned seed)
        : game(Settings{static_cast<Mode>(mode), static_cast<Level>(level), static_cast<Arena>(arena), spin, bonuses,
                        target},
               seed) {}

    // One fixed tick. Returns the Event bits.
    int step(int left, int right) {
        if (game.over()) return 0;
        recorder.add(left);
        game.step(kTick, {left, right});
        return game.events;
    }

    std::string inputs() const { return recorder.text(); }
    bool play(const std::string& text) { return replay(game, text); }
    int points() const { return score(game); }

    val state() const {
        val out = val::object(), blocks = val::array();
        for (const Block& b : game.blocks()) {
            val row = val::object();
            row.set("x", b.x);
            row.set("y", b.y);
            row.set("w", b.w);
            row.set("h", b.h);
            blocks.call<void>("push", row);
        }
        out.set("x", game.ball.x);
        out.set("y", game.ball.y);
        out.set("vx", game.ball.vx);
        out.set("vy", game.ball.vy);
        out.set("spin", game.spin);
        out.set("leftY", game.leftY);
        out.set("rightY", game.rightY);
        out.set("leftH", game.leftHeight());
        out.set("rightH", game.rightHeight());
        out.set("leftScore", game.leftScore);
        out.set("rightScore", game.rightScore);
        out.set("rally", game.rally);
        out.set("bestRally", game.bestRally);
        out.set("leftHits", game.leftHits);
        out.set("ticks", game.ticks);
        out.set("winner", game.winner());
        out.set("blocks", blocks);
        out.set("token", static_cast<int>(game.token.kind));
        out.set("tokenX", game.token.x);
        out.set("tokenY", game.token.y);
        return out;
    }
};

}  // namespace

EMSCRIPTEN_BINDINGS(match) {
    emscripten::class_<Match>("Match")
        .constructor<int, int, int, bool, bool, int, unsigned>()
        .function("step", &Match::step)
        .function("inputs", &Match::inputs)
        .function("replay", &Match::play)
        .function("score", &Match::points)
        .function("state", &Match::state);
}
