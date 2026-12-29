// Matches against the computer can be recorded as the left player's inputs and played back
// exactly. The server uses this to check a leaderboard score instead of trusting the browser.
#pragma once
#include <string>

#include "game.hpp"

namespace pong {

// One character per run: 'u', 's' or 'd' followed by how many ticks it lasted.
class Recorder {
public:
    void add(int direction) {
        const char key = direction < 0 ? 'u' : direction > 0 ? 'd' : 's';
        if (key != key_) {
            flush();
            key_ = key;
        }
        ++count_;
    }
    std::string text() const { return count_ ? done_ + key_ + std::to_string(count_) : done_; }

private:
    std::string done_;
    char key_ = 's';
    long count_ = 0;

    void flush() {
        if (count_) done_ += key_ + std::to_string(count_);
        count_ = 0;
    }
};

// Plays the inputs into a fresh game. False if the text is damaged, runs past the end of the
// match, or is longer than maxTicks.
inline bool replay(Game& game, const std::string& inputs, long maxTicks = 120L * 60 * 20) {
    std::size_t i = 0;
    long total = 0;
    while (i < inputs.size()) {
        const char key = inputs[i++];
        if (key != 'u' && key != 's' && key != 'd') return false;
        long count = 0;
        const std::size_t start = i;
        while (i < inputs.size() && inputs[i] >= '0' && inputs[i] <= '9' && i - start < 7)
            count = count * 10 + (inputs[i++] - '0');
        total += count;
        if (count == 0 || total > maxTicks) return false;
        const int direction = key == 'u' ? -1 : key == 'd' ? 1 : 0;
        for (long t = 0; t < count; ++t) {
            if (game.over()) return false;
            game.step(kTick, {direction, 0});
        }
    }
    return true;
}

// Leaderboard points for a finished match: goals, the margin, returns, the longest rally,
// and a bonus for finishing quickly.
inline int score(const Game& g) {
    const int level = static_cast<int>(g.settings.level) + 1;
    int points = g.leftScore * 100 + g.leftHits * 10 + g.bestRally * 15;
    if (g.winner() < 0) {
        const int seconds = g.ticks / 120;
        points += 500 + (g.leftScore - g.rightScore) * 100 + std::max(0, 180 - seconds) * 2;
    }
    return points * level;
}

}  // namespace pong
