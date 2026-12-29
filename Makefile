CXX ?= g++
CXXFLAGS = -std=c++17 -O2 -Wall -Wextra -Wpedantic -Wshadow

all: pong.exe

# The game itself needs Windows (GDI).
pong.exe: src/main.cpp src/game.hpp src/stats.hpp src/replay.hpp
	$(CXX) $(CXXFLAGS) -static src/main.cpp -o $@ -lgdi32

# The rules and stats are portable and tested everywhere.
test: tests/test_game.cpp src/game.hpp src/stats.hpp src/replay.hpp
	$(CXX) $(CXXFLAGS) tests/test_game.cpp -o test_game
	./test_game

clean:
	rm -f pong.exe test_game test_game.exe

.PHONY: all test clean
