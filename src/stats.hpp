// Lifetime results, kept in a small "key value" text file.
#pragma once
#include <algorithm>
#include <fstream>
#include <string>

namespace pong {

struct Stats {
    int matches = 0;
    int winsVsComputer = 0;
    int lossesVsComputer = 0;
    int bestRally = 0;

    // A missing or damaged file simply gives zeroes.
    static Stats load(const std::string& path) {
        Stats s;
        std::ifstream in(path);
        std::string key;
        int value = 0;
        while (in >> key >> value) {
            if (value < 0) continue;
            if (key == "matches") s.matches = value;
            else if (key == "wins") s.winsVsComputer = value;
            else if (key == "losses") s.lossesVsComputer = value;
            else if (key == "best_rally") s.bestRally = value;
        }
        return s;
    }

    bool save(const std::string& path) const {
        std::ofstream out(path);
        out << "matches " << matches << "\nwins " << winsVsComputer << "\nlosses " << lossesVsComputer
            << "\nbest_rally " << bestRally << "\n";
        return static_cast<bool>(out);
    }

    // winner: -1 left player, +1 right side (the computer when vsComputer is true).
    void record(int winner, bool vsComputer, int rally) {
        ++matches;
        if (vsComputer) ++(winner < 0 ? winsVsComputer : lossesVsComputer);
        bestRally = std::max(bestRally, rally);
    }
};

}  // namespace pong
