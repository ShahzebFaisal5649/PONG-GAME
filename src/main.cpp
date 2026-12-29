// Win32/GDI front end. Every frame is drawn off screen first, so there is no flicker.
#ifndef UNICODE
#define UNICODE
#endif
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>

#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>

#include "game.hpp"
#include "stats.hpp"

namespace {

using namespace pong;

const char* const kStatsFile = "pong_stats.txt";
constexpr int kW = static_cast<int>(kWidth), kH = static_cast<int>(kHeight);

struct App {
    Game game;
    Stats stats;
    bool menu = true, paused = false, recorded = false;
    Settings choice;
} app;

void fill(HDC dc, int l, int t, int r, int b, COLORREF c) {
    RECT rc{l, t, r, b};
    HBRUSH brush = CreateSolidBrush(c);
    FillRect(dc, &rc, brush);
    DeleteObject(brush);
}

void text(HDC dc, const std::string& s, int y, int size, COLORREF c, int cx = kW / 2) {
    HFONT font = CreateFontW(size, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE, DEFAULT_CHARSET, OUT_OUTLINE_PRECIS,
                             CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY, FIXED_PITCH, L"Consolas");
    HGDIOBJ old = SelectObject(dc, font);
    SetTextColor(dc, c);
    SetBkMode(dc, TRANSPARENT);
    SetTextAlign(dc, TA_CENTER | TA_TOP);
    const std::wstring w(s.begin(), s.end());  // all strings here are ASCII
    TextOutW(dc, cx, y, w.c_str(), static_cast<int>(w.size()));
    SelectObject(dc, old);
    DeleteObject(font);
}

void render(HDC dc) {
    const COLORREF bg = RGB(13, 17, 28), line = RGB(52, 62, 90), fg = RGB(235, 240, 255);
    const COLORREF cyan = RGB(72, 219, 251), pink = RGB(255, 107, 129), dim = RGB(140, 150, 180);
    fill(dc, 0, 0, kW, kH, bg);

    if (app.menu) {
        text(dc, "PONG", 80, 120, cyan);
        text(dc, "[C]  Play the computer", 240, 30, fg);
        text(dc, "[P]  Two players", 282, 30, fg);
        text(dc, "[W]  Watch the computer play itself", 324, 30, fg);
        const Settings& c = app.choice;
        text(dc, std::string("[1/2/3]  Difficulty: ") + name(c.level), 372, 24, pink);
        text(dc, std::string("[A]  Arena: ") + name(c.arena), 398, 24, pink);
        text(dc, std::string("[S]  Spin: ") + (c.spin ? "on" : "off") + "    [B]  Bonuses: " + (c.bonuses ? "on" : "off"),
             424, 24, pink);
        const Stats& s = app.stats;
        text(dc, "Matches " + std::to_string(s.matches) + "   Won " + std::to_string(s.winsVsComputer) +
                     "   Lost " + std::to_string(s.lossesVsComputer) + "   Best rally " + std::to_string(s.bestRally),
             470, 22, dim);
        return;
    }

    const Game& g = app.game;
    for (int y = 6; y < kH; y += 30) fill(dc, kW / 2 - 2, y, kW / 2 + 2, y + 16, line);
    text(dc, std::to_string(g.leftScore), 18, 72, cyan, kW / 2 - 90);
    text(dc, std::to_string(g.rightScore), 18, 72, pink, kW / 2 + 90);

    for (const Block& k : g.blocks())
        fill(dc, static_cast<int>(k.x - k.w / 2), static_cast<int>(k.y - k.h / 2), static_cast<int>(k.x + k.w / 2),
             static_cast<int>(k.y + k.h / 2), line);
    if (g.token.kind != Bonus::None) {
        const char* label = g.token.kind == Bonus::Wide ? "WIDE" : g.token.kind == Bonus::Slow ? "SLOW" : "SMALL";
        text(dc, label, static_cast<int>(g.token.y) - 10, 20, fg, static_cast<int>(g.token.x));
    }

    const int inset = static_cast<int>(kPaddleInset), pw = static_cast<int>(kPaddleW);
    const int ly = static_cast<int>(g.leftY), ry = static_cast<int>(g.rightY);
    const int lh = static_cast<int>(g.leftHeight() / 2), rh = static_cast<int>(g.rightHeight() / 2);
    fill(dc, inset, ly - lh, inset + pw, ly + lh, cyan);
    fill(dc, kW - inset - pw, ry - rh, kW - inset, ry + rh, pink);

    HBRUSH brush = CreateSolidBrush(fg);
    HGDIOBJ oldBrush = SelectObject(dc, brush), oldPen = SelectObject(dc, GetStockObject(NULL_PEN));
    const int x = static_cast<int>(g.ball.x), y = static_cast<int>(g.ball.y), r = static_cast<int>(kBallR);
    Ellipse(dc, x - r, y - r, x + r + 1, y + r + 1);
    SelectObject(dc, oldBrush);
    SelectObject(dc, oldPen);
    DeleteObject(brush);

    const Mode m = g.settings.mode;
    const std::string mode = m == Mode::TwoPlayer ? "Two players"
                             : m == Mode::Watch   ? "Computer vs computer"
                                                  : std::string("vs Computer (") + name(g.settings.level) + ")";
    text(dc, mode + "   first to " + std::to_string(g.settings.target) + "   rally " + std::to_string(g.rally), kH - 34,
         20, dim);

    if (g.over()) {
        const char* who = g.winner() < 0 ? (m == Mode::VsComputer ? "You win!" : "Left player wins!")
                          : (m == Mode::VsComputer ? "Computer wins" : "Right player wins!");
        text(dc, who, 210, 60, fg);
        text(dc, "[R] rematch    [Esc] menu", 290, 26, dim);
    } else if (app.paused) {
        text(dc, "PAUSED", 230, 60, fg);
    }
}

void start(Mode mode) {
    Settings s = app.choice;
    s.mode = mode;
    app.game = Game(s, GetTickCount());
    app.menu = app.paused = app.recorded = false;
}

LRESULT CALLBACK windowProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    if (msg == WM_DESTROY) {
        PostQuitMessage(0);
        return 0;
    }
    if (msg == WM_KEYDOWN) {
        if (lp & (1L << 30)) return 0;  // ignore auto-repeat, or a held Space would flicker pause
        if (app.menu) {
            if (wp == 'C') start(Mode::VsComputer);
            else if (wp == 'P') start(Mode::TwoPlayer);
            else if (wp == 'W') start(Mode::Watch);
            else if (wp >= '1' && wp <= '3') app.choice.level = static_cast<Level>(wp - '1');
            else if (wp == 'A') app.choice.arena = static_cast<Arena>((static_cast<int>(app.choice.arena) + 1) % 3);
            else if (wp == 'S') app.choice.spin = !app.choice.spin;
            else if (wp == 'B') app.choice.bonuses = !app.choice.bonuses;
            else if (wp == VK_ESCAPE) DestroyWindow(hwnd);
        } else if (wp == VK_ESCAPE) {
            app.menu = true;
        } else if (wp == VK_SPACE) {
            app.paused = !app.paused;
        } else if (wp == 'R') {
            start(app.game.settings.mode);
        }
        return 0;
    }
    if (msg == WM_PAINT) {
        PAINTSTRUCT ps;
        HDC dc = BeginPaint(hwnd, &ps);
        HDC mem = CreateCompatibleDC(dc);
        HBITMAP bmp = CreateCompatibleBitmap(dc, kW, kH);
        HGDIOBJ old = SelectObject(mem, bmp);
        render(mem);
        BitBlt(dc, 0, 0, kW, kH, mem, 0, 0, SRCCOPY);
        SelectObject(mem, old);
        DeleteObject(bmp);
        DeleteDC(mem);
        EndPaint(hwnd, &ps);
        return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

bool down(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }

void tick(float dt, bool focused) {
    if (app.menu || app.paused) return;
    Input in;
    if (focused) {
        const bool two = app.game.settings.mode == Mode::TwoPlayer;
        in.left = down('S') - down('W');
        if (two) in.right = down(VK_DOWN) - down(VK_UP);
        else in.left = (down('S') || down(VK_DOWN)) - (down('W') || down(VK_UP));
    }
    app.game.step(dt, in);
    const Mode mode = app.game.settings.mode;
    if (app.game.over() && !app.recorded && mode != Mode::Watch) {
        app.stats.record(app.game.winner(), mode == Mode::VsComputer, app.game.bestRally);
        app.stats.save(kStatsFile);
        app.recorded = true;
    }
}

// Renders a computer match to numbered 24-bit BMP files without opening a window.
int capture(const std::string& dir, int frames) {
    BITMAPINFO info{};
    info.bmiHeader = {sizeof(BITMAPINFOHEADER), kW, kH, 1, 24, BI_RGB, 0, 0, 0, 0, 0};
    void* bits = nullptr;
    HDC dc = CreateCompatibleDC(nullptr);
    HBITMAP bmp = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &bits, nullptr, 0);
    if (!dc || !bmp) return 1;
    SelectObject(dc, bmp);
    const DWORD size = static_cast<DWORD>((kW * 3 + 3) / 4 * 4 * kH);
    BITMAPFILEHEADER head{};
    head.bfType = 0x4D42;
    head.bfOffBits = sizeof(head) + sizeof(BITMAPINFOHEADER);
    head.bfSize = head.bfOffBits + size;

    app.game = Game(Mode::Watch, Level::Medium, 7, 7);
    for (int i = 0; i < frames; ++i) {
        app.menu = i < 40;  // show the menu briefly first
        if (!app.menu)
            for (int k = 0; k < 4; ++k) app.game.step(1.f / 60, {});
        render(dc);
        GdiFlush();
        char file[32];
        std::snprintf(file, sizeof(file), "/frame%04d.bmp", i);
        FILE* f = std::fopen((dir + file).c_str(), "wb");
        if (!f) {
            std::fprintf(stderr, "cannot write to %s\n", dir.c_str());
            return 1;
        }
        std::fwrite(&head, sizeof(head), 1, f);
        std::fwrite(&info.bmiHeader, sizeof(BITMAPINFOHEADER), 1, f);
        std::fwrite(bits, 1, size, f);
        std::fclose(f);
    }
    DeleteObject(bmp);
    DeleteDC(dc);
    return 0;
}

}  // namespace

int main(int argc, char** argv) {
    app.stats = Stats::load(kStatsFile);
    if (argc >= 3 && std::strcmp(argv[1], "--capture") == 0)
        return capture(argv[2], argc >= 4 ? std::atoi(argv[3]) : 300);

    WNDCLASSW wc{};
    wc.lpfnWndProc = windowProc;
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.hCursor = LoadCursor(nullptr, IDC_ARROW);
    wc.lpszClassName = L"PongWindow";
    RegisterClassW(&wc);

    const DWORD style = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX;
    RECT rc{0, 0, kW, kH};
    AdjustWindowRect(&rc, style, FALSE);
    HWND hwnd = CreateWindowW(wc.lpszClassName, L"Pong", style, CW_USEDEFAULT, CW_USEDEFAULT, rc.right - rc.left,
                              rc.bottom - rc.top, nullptr, nullptr, wc.hInstance, nullptr);
    if (!hwnd) return 1;
    ShowWindow(hwnd, SW_SHOW);

    using Clock = std::chrono::steady_clock;  // GetTickCount only moves every 16 ms
    Clock::time_point last = Clock::now();
    MSG msg{};
    while (msg.message != WM_QUIT) {
        if (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
            continue;
        }
        const Clock::time_point now = Clock::now();
        const float elapsed = std::chrono::duration<float>(now - last).count();
        if (elapsed < 0.008f) {
            Sleep(1);
            continue;
        }
        tick(std::min(elapsed, 0.05f), GetForegroundWindow() == hwnd);
        last = now;
        InvalidateRect(hwnd, nullptr, FALSE);
    }
    return 0;
}
