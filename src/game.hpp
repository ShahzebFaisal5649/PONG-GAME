// Platform-independent Pong rules: no windows.h here, so the same code runs in the
// Windows game, in the unit tests and (compiled to WebAssembly) in the browser and server.
#pragma once
#include <algorithm>
#include <cmath>
#include <random>
#include <vector>

namespace pong {

constexpr float kWidth = 900, kHeight = 560;
constexpr float kPaddleW = 12, kPaddleH = 92, kPaddleInset = 30;
constexpr float kBallR = 9;
constexpr float kPaddleSpeed = 460, kServeSpeed = 390, kMaxSpeed = 820;
constexpr float kTick = 1.f / 120;  // the fixed step used for replays

enum class Mode { TwoPlayer, VsComputer, Watch };
enum class Level { Easy, Medium, Hard };
enum class Arena { Open, Posts, Gate };
enum class Bonus { None, Wide, Slow, Shrink };

inline const char* name(Level l) {
    return l == Level::Easy ? "Easy" : l == Level::Medium ? "Medium" : "Hard";
}
inline const char* name(Arena a) {
    return a == Arena::Open ? "Open court" : a == Arena::Posts ? "Posts" : "Sliding gate";
}

struct Settings {
    Mode mode = Mode::VsComputer;
    Level level = Level::Medium;
    Arena arena = Arena::Open;
    bool spin = false;     // a moving paddle makes the ball curve
    bool bonuses = false;  // tokens appear on court; the last player to touch the ball collects
    int target = 7;
};

struct Input {
    int left = 0;   // -1 up, 0 still, +1 down
    int right = 0;
};

struct Ball {
    float x = kWidth / 2, y = kHeight / 2, vx = 0, vy = 0;
};

struct Block {
    float x, y, w, h;  // centre and size
};

struct Token {
    Bonus kind = Bonus::None;
    float x = 0, y = 0;
};

// Things that happened during the last step, so a front end can play sounds and effects.
enum Event { kWall = 1, kPaddle = 2, kBlock = 4, kPoint = 8, kBonus = 16 };

// Where the ball will be (vertically) when it reaches targetX, allowing for wall bounces.
inline float predictY(const Ball& b, float targetX) {
    if (b.vx == 0) return b.y;
    const float t = (targetX - b.x) / b.vx;
    if (t < 0) return kHeight / 2;
    const float lo = kBallR, span = kHeight - 2 * kBallR;
    float y = std::fmod(b.y + b.vy * t - lo, 2 * span);
    if (y < 0) y += 2 * span;
    return lo + (y > span ? 2 * span - y : y);
}

class Game {
public:
    Settings settings;
    Ball ball;
    float leftY = kHeight / 2, rightY = kHeight / 2;  // paddle centres
    float spin = 0;                                   // vertical acceleration on the ball
    int leftScore = 0, rightScore = 0;
    int rally = 0, bestRally = 0;
    int leftHits = 0;  // returns made by the left player in the whole match
    int ticks = 0;     // steps taken
    int events = 0;    // Event bits raised by the last step
    Token token;

    explicit Game(const Settings& s, unsigned seed = 1) : settings(s), rng_(seed) {
        settings.target = std::max(1, settings.target);
        serve(random(0, 1) < 0.5f ? -1 : 1);
    }
    explicit Game(Mode m = Mode::VsComputer, Level l = Level::Medium, int points = 7, unsigned seed = 1)
        : Game(Settings{m, l, Arena::Open, false, false, points}, seed) {}

    bool over() const { return leftScore >= settings.target || rightScore >= settings.target; }
    // 0 while the match is running, -1 if the left side won, +1 if the right side won.
    int winner() const { return leftScore >= settings.target ? -1 : rightScore >= settings.target ? 1 : 0; }

    float leftHeight() const { return height(0); }
    float rightHeight() const { return height(1); }

    std::vector<Block> blocks() const {
        if (settings.arena == Arena::Posts)
            return {{kWidth / 2, kHeight * 0.27f, 26, 70}, {kWidth / 2, kHeight * 0.73f, 26, 70}};
        if (settings.arena == Arena::Gate) {
            const float swing = std::sin(static_cast<float>(ticks) * kTick * 1.1f);
            return {{kWidth / 2, kHeight / 2 + swing * (kHeight / 2 - 80), 22, 120}};
        }
        return {};
    }

    void serve(int direction) {
        const float angle = random(-0.6f, 0.6f);
        ball = {kWidth / 2, kHeight / 2,
                static_cast<float>(direction) * kServeSpeed * std::cos(angle),
                kServeSpeed * std::sin(angle)};
        // Serve from just in front of the centre so that arena blocks are never in the way.
        if (settings.arena != Arena::Open) ball.x += static_cast<float>(direction) * 40;
        rally = 0;
        spin = 0;
        lastHitter_ = direction < 0 ? 1 : 0;
        wait_ = 0.6f;
        aimError_ = newError();
    }

    void step(float dt, Input in) {
        events = 0;
        if (over() || !(dt > 0)) return;
        dt = std::min(dt, 0.1f);
        ++ticks;
        if (settings.mode == Mode::Watch)
            in.left = ai(leftY, kPaddleInset + kPaddleW, ball.vx < 0, Level::Medium);
        if (settings.mode != Mode::TwoPlayer)
            in.right = ai(rightY, kWidth - kPaddleInset - kPaddleW, ball.vx > 0, settings.level);
        const float leftSpeed = settings.mode == Mode::Watch ? speedFor(Level::Medium) : kPaddleSpeed;
        const float rightSpeed = settings.mode == Mode::TwoPlayer ? kPaddleSpeed : speedFor(settings.level);
        const float leftMoved = movePaddle(leftY, sign(in.left), leftSpeed, height(0), dt);
        const float rightMoved = movePaddle(rightY, sign(in.right), rightSpeed, height(1), dt);
        for (float& t : wide_) t = std::max(0.f, t - dt);
        for (float& t : small_) t = std::max(0.f, t - dt);
        slow_ = std::max(0.f, slow_ - dt);

        if (wait_ > 0) {
            wait_ -= dt;
            return;
        }
        if (settings.bonuses) tokenClock(dt);

        // Move in small slices so a fast ball cannot jump over a paddle or block.
        const float travel = std::hypot(ball.vx, ball.vy) * dt;
        const int slices = std::max(1, static_cast<int>(std::ceil(travel / (kBallR / 2))));
        const float h = dt / static_cast<float>(slices) * (slow_ > 0 ? 0.65f : 1.f);
        for (int i = 0; i < slices; ++i)
            if (!slice(h, leftMoved, rightMoved)) break;
    }

private:
    std::mt19937 rng_;
    float wait_ = 0, aimError_ = 0, slow_ = 0, tokenWait_ = 4;
    float wide_[2] = {0, 0}, small_[2] = {0, 0};
    int lastHitter_ = 0;

    // std::uniform_real_distribution differs between standard libraries; this does not.
    float random(float lo, float hi) {
        return lo + (hi - lo) * (static_cast<float>(rng_() >> 8) / 16777216.f);
    }

    static int sign(int v) { return (v > 0) - (v < 0); }

    static float speedFor(Level l) { return l == Level::Easy ? 240.f : l == Level::Medium ? 340.f : 460.f; }

    float height(int side) const {
        return kPaddleH * (wide_[side] > 0 ? 1.5f : 1.f) * (small_[side] > 0 ? 0.65f : 1.f);
    }

    float newError() {
        const float e = settings.level == Level::Easy ? 85.f : settings.level == Level::Medium ? 58.f : 30.f;
        return random(-e, e);
    }

    // One small movement. Returns false when a point has been scored.
    bool slice(float h, float leftMoved, float rightMoved) {
        const Ball before = ball;
        ball.vy += spin * h;
        spin *= 1 - 0.9f * h;
        ball.x += ball.vx * h;
        ball.y += ball.vy * h;

        if (ball.y < kBallR) {
            ball.y = 2 * kBallR - ball.y;
            ball.vy = std::fabs(ball.vy);
            spin *= 0.5f;
            events |= kWall;
        } else if (ball.y > kHeight - kBallR) {
            ball.y = 2 * (kHeight - kBallR) - ball.y;
            ball.vy = -std::fabs(ball.vy);
            spin *= 0.5f;
            events |= kWall;
        }

        for (const Block& b : blocks()) hitBlock(b, before);

        // A paddle only returns a ball that reaches its face from the front.
        const float leftFace = kPaddleInset + kPaddleW, rightFace = kWidth - kPaddleInset - kPaddleW;
        if (ball.vx < 0 && ball.x - kBallR <= leftFace && before.x - kBallR >= leftFace - 0.01f &&
            hits(leftY, height(0)))
            bounce(0, leftY, leftMoved, leftFace + kBallR);
        else if (ball.vx > 0 && ball.x + kBallR >= rightFace && before.x + kBallR <= rightFace + 0.01f &&
                 hits(rightY, height(1)))
            bounce(1, rightY, rightMoved, rightFace - kBallR);

        collect();

        if (ball.x < -kBallR) {
            ++rightScore;
            events |= kPoint;
            serve(-1);
            return false;
        }
        if (ball.x > kWidth + kBallR) {
            ++leftScore;
            events |= kPoint;
            serve(1);
            return false;
        }
        return true;
    }

    void hitBlock(const Block& b, const Ball& before) {
        const float hw = b.w / 2 + kBallR, hh = b.h / 2 + kBallR;
        if (std::fabs(ball.x - b.x) >= hw || std::fabs(ball.y - b.y) >= hh) return;
        if (std::fabs(before.x - b.x) >= hw) {  // came in from a side
            const float side = before.x < b.x ? -1.f : 1.f;
            ball.vx = side * std::fabs(ball.vx);
            ball.x = b.x + side * hw;
        } else {  // came in from above or below, or the gate slid into the ball
            const float side = ball.y < b.y ? -1.f : 1.f;
            ball.vy = side * std::fabs(ball.vy);
            ball.y = std::clamp(b.y + side * hh, kBallR, kHeight - kBallR);
        }
        spin = 0;
        events |= kBlock;
    }

    bool hits(float paddleY, float tall) const { return std::fabs(ball.y - paddleY) <= tall / 2 + kBallR; }

    void bounce(int side, float paddleY, float moved, float newX) {
        // Hitting near a paddle's edge sends the ball off at a steeper angle.
        const float offset = std::clamp((ball.y - paddleY) / (height(side) / 2), -1.f, 1.f);
        const float speed = std::min(std::hypot(ball.vx, ball.vy) * 1.06f, kMaxSpeed);
        const float angle = offset * 1.0f;
        ball.vx = (side == 0 ? 1.f : -1.f) * speed * std::cos(angle);
        ball.vy = speed * std::sin(angle);
        ball.x = newX;
        spin = settings.spin ? moved * 520.f : 0.f;
        lastHitter_ = side;
        if (side == 0) ++leftHits;
        bestRally = std::max(bestRally, ++rally);
        aimError_ = newError();
        events |= kPaddle;
    }

    void tokenClock(float dt) {
        if (token.kind != Bonus::None) return;
        tokenWait_ -= dt;
        if (tokenWait_ > 0) return;
        token.kind = static_cast<Bonus>(1 + static_cast<int>(random(0, 2.999f)));
        token.x = random(kWidth * 0.3f, kWidth * 0.7f);
        token.y = random(60, kHeight - 60);
    }

    void collect() {
        if (token.kind == Bonus::None || std::hypot(ball.x - token.x, ball.y - token.y) > kBallR + 16) return;
        if (token.kind == Bonus::Wide) wide_[lastHitter_] = 9;
        else if (token.kind == Bonus::Shrink) small_[1 - lastHitter_] = 9;
        else slow_ = 6;
        token.kind = Bonus::None;
        tokenWait_ = 6;
        events |= kBonus;
    }

    int ai(float paddleY, float face, bool approaching, Level l) const {
        float aim = kHeight / 2;
        if (approaching) aim = (l == Level::Easy ? ball.y : predictY(ball, face)) + aimError_;
        if (std::fabs(aim - paddleY) < 8) return 0;
        return aim < paddleY ? -1 : 1;
    }

    // Returns the direction actually moved (0 when held against a wall).
    static float movePaddle(float& y, int direction, float speed, float tall, float dt) {
        const float next = std::clamp(y + static_cast<float>(direction) * speed * dt, tall / 2, kHeight - tall / 2);
        const float moved = next == y ? 0.f : static_cast<float>(direction);
        y = next;
        return moved;
    }
};

}  // namespace pong
