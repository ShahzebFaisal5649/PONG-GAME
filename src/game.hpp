// Platform-independent Pong rules: no windows.h here, so it can be unit tested anywhere.
#pragma once
#include <algorithm>
#include <cmath>
#include <random>

namespace pong {

constexpr float kWidth = 900, kHeight = 560;
constexpr float kPaddleW = 12, kPaddleH = 92, kPaddleInset = 30;
constexpr float kBallR = 9;
constexpr float kPaddleSpeed = 460, kServeSpeed = 390, kMaxSpeed = 820;

enum class Mode { TwoPlayer, VsComputer, Demo };
enum class Level { Easy, Medium, Hard };

inline const char* name(Level l) {
    return l == Level::Easy ? "Easy" : l == Level::Medium ? "Medium" : "Hard";
}

struct Input {
    int left = 0;   // -1 up, 0 still, +1 down
    int right = 0;
};

struct Ball {
    float x = kWidth / 2, y = kHeight / 2, vx = 0, vy = 0;
};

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
    Mode mode;
    Level level;
    int target;
    Ball ball;
    float leftY = kHeight / 2, rightY = kHeight / 2;  // paddle centres
    int leftScore = 0, rightScore = 0;
    int rally = 0, bestRally = 0;

    explicit Game(Mode m = Mode::VsComputer, Level l = Level::Medium, int points = 7, unsigned seed = 1)
        : mode(m), level(l), target(std::max(1, points)), rng_(seed) {
        serve(random(0, 1) < 0.5f ? -1 : 1);
    }

    bool over() const { return leftScore >= target || rightScore >= target; }
    // 0 while the match is running, -1 if the left side won, +1 if the right side won.
    int winner() const { return leftScore >= target ? -1 : rightScore >= target ? 1 : 0; }

    void serve(int direction) {
        const float angle = random(-0.6f, 0.6f);
        ball = {kWidth / 2, kHeight / 2,
                static_cast<float>(direction) * kServeSpeed * std::cos(angle),
                kServeSpeed * std::sin(angle)};
        rally = 0;
        wait_ = 0.6f;
        aimError_ = newError();
    }

    void step(float dt, Input in) {
        if (over()) return;
        if (mode == Mode::Demo) in.left = ai(leftY, kPaddleInset + kPaddleW, ball.vx < 0, Level::Medium);
        if (mode != Mode::TwoPlayer) in.right = ai(rightY, kWidth - kPaddleInset - kPaddleW, ball.vx > 0, level);
        movePaddle(leftY, in.left, mode == Mode::Demo ? speedFor(Level::Medium) : kPaddleSpeed, dt);
        movePaddle(rightY, in.right, mode == Mode::TwoPlayer ? kPaddleSpeed : speedFor(level), dt);

        if (wait_ > 0) {
            wait_ -= dt;
            return;
        }
        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;

        if (ball.y < kBallR) {
            ball.y = 2 * kBallR - ball.y;
            ball.vy = std::fabs(ball.vy);
        } else if (ball.y > kHeight - kBallR) {
            ball.y = 2 * (kHeight - kBallR) - ball.y;
            ball.vy = -std::fabs(ball.vy);
        }

        const float leftFace = kPaddleInset + kPaddleW, rightFace = kWidth - kPaddleInset - kPaddleW;
        if (ball.vx < 0 && ball.x - kBallR <= leftFace && ball.x >= kPaddleInset && hits(leftY))
            bounce(leftY, 1, leftFace + kBallR);
        else if (ball.vx > 0 && ball.x + kBallR >= rightFace && ball.x <= kWidth - kPaddleInset && hits(rightY))
            bounce(rightY, -1, rightFace - kBallR);

        if (ball.x < -kBallR) {
            ++rightScore;
            serve(-1);
        } else if (ball.x > kWidth + kBallR) {
            ++leftScore;
            serve(1);
        }
    }

private:
    std::mt19937 rng_;
    float wait_ = 0, aimError_ = 0;

    float random(float lo, float hi) { return std::uniform_real_distribution<float>(lo, hi)(rng_); }

    static float speedFor(Level l) { return l == Level::Easy ? 240.f : l == Level::Medium ? 340.f : 460.f; }

    float newError() {
        const float e = level == Level::Easy ? 85.f : level == Level::Medium ? 58.f : 30.f;
        return random(-e, e);
    }

    bool hits(float paddleY) const { return std::fabs(ball.y - paddleY) <= kPaddleH / 2 + kBallR; }

    void bounce(float paddleY, int direction, float newX) {
        // Hitting near a paddle's edge sends the ball off at a steeper angle.
        const float offset = std::clamp((ball.y - paddleY) / (kPaddleH / 2), -1.f, 1.f);
        const float speed = std::min(std::hypot(ball.vx, ball.vy) * 1.06f, kMaxSpeed);
        const float angle = offset * 1.0f;
        ball.vx = static_cast<float>(direction) * speed * std::cos(angle);
        ball.vy = speed * std::sin(angle);
        ball.x = newX;
        bestRally = std::max(bestRally, ++rally);
        aimError_ = newError();
    }

    int ai(float paddleY, float face, bool approaching, Level l) const {
        float aim = kHeight / 2;
        if (approaching) aim = (l == Level::Easy ? ball.y : predictY(ball, face)) + aimError_;
        if (std::fabs(aim - paddleY) < 8) return 0;
        return aim < paddleY ? -1 : 1;
    }

    static void movePaddle(float& y, int direction, float speed, float dt) {
        y = std::clamp(y + static_cast<float>(direction) * speed * dt, kPaddleH / 2, kHeight - kPaddleH / 2);
    }
};

}  // namespace pong
