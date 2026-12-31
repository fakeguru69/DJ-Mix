#include "djmix/realtime_mixer.hpp"

#include <array>
#include <cstdlib>
#include <cmath>
#include <cstdint>
#include <iostream>

using djmix::audio::AudioBufferView;
using djmix::audio::DeckId;
using djmix::audio::RealtimeMixer;

namespace {
#define CHECK(expression) do { \
  if (!(expression)) { \
    std::cerr << "Check failed at " << __FILE__ << ":" << __LINE__ \
              << ": " << #expression << "\\n"; \
    std::abort(); \
  } \
} while (false)

bool near(float actual, float expected, float tolerance = 1.0e-5F) {
  return std::abs(actual - expected) <= tolerance;
}

void testScheduledTwoDeckEqualPowerCrossfade() {
  RealtimeMixer mixer;
  std::array<float, 16> a{};
  std::array<float, 16> b{};
  for (std::size_t i = 0; i < 8; ++i) {
    a[i * 2] = 0.5F;
    a[i * 2 + 1] = 0.5F;
    b[i * 2] = 0.5F;
    b[i * 2 + 1] = 0.5F;
  }

  CHECK(mixer.scheduleLoad(DeckId::A, {a.data(), 8, 2}, 0));
  CHECK(mixer.schedulePlay(DeckId::A, 0.0, 1.0, 1.0F, 0));
  CHECK(mixer.scheduleLoad(DeckId::B, {b.data(), 8, 2}, 0));
  CHECK(mixer.schedulePlay(DeckId::B, 0.0, 1.0, 0.0F, 0));
  CHECK(mixer.scheduleEqualPowerCrossfade(DeckId::A, DeckId::B, 0, 4));

  std::array<float, 10> output{};
  mixer.render(output.data(), 5);
  CHECK(mixer.renderedFrames() == 5);

  CHECK(near(output[0], 0.5F));
  CHECK(near(output[1], 0.5F));
  CHECK(near(output[2], 0.65328148F));
  CHECK(near(output[4], 0.70710678F));
  CHECK(near(output[6], 0.65328148F));
  CHECK(near(output[8], 0.5F));
  CHECK(near(output[9], 0.5F));
}

void testMonoInputAndSplitRenderCalls() {
  RealtimeMixer mixer;
  std::array<float, 6> mono{0.25F, 0.5F, 0.75F, 1.0F, 0.5F, 0.0F};
  CHECK(mixer.scheduleLoad(DeckId::A, {mono.data(), mono.size(), 1}, 0));
  CHECK(mixer.schedulePlay(DeckId::A, 0.0, 1.0, 1.0F, 2));

  std::array<float, 8> first{};
  mixer.render(first.data(), 2);
  CHECK(near(first[0], 0.0F) && near(first[1], 0.0F));
  CHECK(near(first[2], 0.0F) && near(first[3], 0.0F));

  std::array<float, 8> second{};
  mixer.render(second.data(), 2);
  CHECK(near(second[0], 0.25F) && near(second[1], 0.25F));
  CHECK(near(second[2], 0.5F) && near(second[3], 0.5F));
  CHECK(mixer.renderedFrames() == 4);
}

void testFractionalPlaybackRateUsesLinearInterpolation() {
  RealtimeMixer mixer;
  std::array<float, 4> ramp{0.0F, 1.0F, 0.0F, 1.0F};
  CHECK(mixer.scheduleLoad(DeckId::A, {ramp.data(), ramp.size(), 1}, 0));
  CHECK(mixer.schedulePlay(DeckId::A, 0.0, 1.5, 1.0F, 0));

  std::array<float, 6> output{};
  mixer.render(output.data(), 3);
  CHECK(near(output[0], 0.0F) && near(output[1], 0.0F));
  CHECK(near(output[2], 0.5F) && near(output[3], 0.5F));
  CHECK(near(output[4], 1.0F) && near(output[5], 1.0F));
}

void testRejectsInvalidAndOutOfOrderCommands() {
  RealtimeMixer mixer;
  std::array<float, 2> samples{0.0F, 0.0F};
  CHECK(!mixer.scheduleLoad(DeckId::A, {samples.data(), 1, 3}, 0));
  CHECK(!mixer.schedulePlay(DeckId::A, 0.0, 0.0, 1.0F, 0));
  CHECK(mixer.scheduleStop(DeckId::A, 10));
  CHECK(!mixer.scheduleStop(DeckId::A, 9));

  std::array<float, 4> silence{};
  RealtimeMixer elapsed;
  elapsed.render(silence.data(), 2);
  CHECK(!elapsed.scheduleStop(DeckId::A, 1));
}

void testBoundedCommandQueueReportsOverflow() {
  RealtimeMixer mixer;
  for (std::uint64_t i = 0; i < RealtimeMixer::kCommandCapacity - 1; ++i) {
    CHECK(mixer.scheduleStop(DeckId::A, i));
  }
  CHECK(!mixer.scheduleStop(DeckId::A, RealtimeMixer::kCommandCapacity));
}

} // namespace

int main() {
  testScheduledTwoDeckEqualPowerCrossfade();
  testMonoInputAndSplitRenderCalls();
  testFractionalPlaybackRateUsesLinearInterpolation();
  testRejectsInvalidAndOutOfOrderCommands();
  testBoundedCommandQueueReportsOverflow();
  std::cout << "native audio core tests passed\n";
  return 0;
}
