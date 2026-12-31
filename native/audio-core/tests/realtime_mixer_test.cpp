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
void check(bool condition) {
  if (!condition) std::abort();
}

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

  check(mixer.scheduleLoad(DeckId::A, {a.data(), 8, 2}, 0));
  assert(mixer.schedulePlay(DeckId::A, 0.0, 1.0, 1.0F, 0));
  assert(mixer.scheduleLoad(DeckId::B, {b.data(), 8, 2}, 0));
  assert(mixer.schedulePlay(DeckId::B, 0.0, 1.0, 0.0F, 0));
  assert(mixer.scheduleEqualPowerCrossfade(DeckId::A, DeckId::B, 0, 4));

  std::array<float, 10> output{};
  mixer.render(output.data(), 5);
  assert(mixer.renderedFrames() == 5);

  assert(near(output[0], 0.5F));
  assert(near(output[1], 0.5F));
  assert(near(output[2], 0.65328148F));
  assert(near(output[4], 0.70710678F));
  assert(near(output[6], 0.65328148F));
  assert(near(output[8], 0.5F));
  assert(near(output[9], 0.5F));
}

void testMonoInputAndSplitRenderCalls() {
  RealtimeMixer mixer;
  std::array<float, 6> mono{0.25F, 0.5F, 0.75F, 1.0F, 0.5F, 0.0F};
  assert(mixer.scheduleLoad(DeckId::A, {mono.data(), mono.size(), 1}, 0));
  assert(mixer.schedulePlay(DeckId::A, 0.0, 1.0, 1.0F, 2));

  std::array<float, 8> first{};
  mixer.render(first.data(), 2);
  assert(near(first[0], 0.0F) && near(first[1], 0.0F));
  assert(near(first[2], 0.0F) && near(first[3], 0.0F));

  std::array<float, 8> second{};
  mixer.render(second.data(), 2);
  assert(near(second[0], 0.25F) && near(second[1], 0.25F));
  assert(near(second[2], 0.5F) && near(second[3], 0.5F));
  assert(mixer.renderedFrames() == 4);
}

void testRejectsInvalidAndOutOfOrderCommands() {
  RealtimeMixer mixer;
  std::array<float, 2> samples{0.0F, 0.0F};
  assert(!mixer.scheduleLoad(DeckId::A, {samples.data(), 1, 3}, 0));
  assert(!mixer.schedulePlay(DeckId::A, 0.0, 0.0, 1.0F, 0));
  assert(mixer.scheduleStop(DeckId::A, 10));
  assert(!mixer.scheduleStop(DeckId::A, 9));
}

void testBoundedCommandQueueReportsOverflow() {
  RealtimeMixer mixer;
  for (std::uint64_t i = 0; i < RealtimeMixer::kCommandCapacity - 1; ++i) {
    assert(mixer.scheduleStop(DeckId::A, i));
  }
  assert(!mixer.scheduleStop(DeckId::A, RealtimeMixer::kCommandCapacity));
}

} // namespace

int main() {
  testScheduledTwoDeckEqualPowerCrossfade();
  testMonoInputAndSplitRenderCalls();
  testRejectsInvalidAndOutOfOrderCommands();
  testBoundedCommandQueueReportsOverflow();
  std::cout << "native audio core tests passed\n";
  return 0;
}
