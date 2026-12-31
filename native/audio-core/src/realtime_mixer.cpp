#include "djmix/realtime_mixer.hpp"

#include <cmath>

namespace djmix::audio {

namespace {
constexpr double kHalfPi = 1.57079632679489661923;
}

std::size_t RealtimeMixer::indexOf(DeckId deck) noexcept {
  return deck == DeckId::A ? 0U : 1U;
}

bool RealtimeMixer::enqueue(const Command& command) noexcept {
  // Reject commands older than the last fully rendered callback boundary.
  // The caller must still provide at least one callback quantum of lead time:
  // the render thread can advance inside a block before this boundary is published.
  if (command.atFrame < renderedFrames_.load(std::memory_order_acquire)) return false;
  if (hasEnqueuedCommand_ && command.atFrame < lastEnqueuedFrame_) return false;

  const auto write = writeIndex_.load(std::memory_order_relaxed);
  const auto next = (write + 1U) % kCommandCapacity;
  if (next == readIndex_.load(std::memory_order_acquire)) return false;

  commands_[write] = command;
  writeIndex_.store(next, std::memory_order_release);
  lastEnqueuedFrame_ = command.atFrame;
  hasEnqueuedCommand_ = true;
  return true;
}

bool RealtimeMixer::dequeue(Command& command) noexcept {
  const auto read = readIndex_.load(std::memory_order_relaxed);
  if (read == writeIndex_.load(std::memory_order_acquire)) return false;

  command = commands_[read];
  readIndex_.store((read + 1U) % kCommandCapacity, std::memory_order_release);
  return true;
}

bool RealtimeMixer::scheduleLoad(DeckId deck, AudioBufferView buffer,
                                 std::uint64_t atFrame) noexcept {
  if (buffer.samples == nullptr || buffer.frames == 0 ||
      (buffer.channels != 1U && buffer.channels != 2U)) return false;
  Command command{};
  command.type = CommandType::Load;
  command.deck = deck;
  command.buffer = buffer;
  command.atFrame = atFrame;
  return enqueue(command);
}

bool RealtimeMixer::schedulePlay(DeckId deck, double sourceFrame, double rate,
                                 float initialGain, std::uint64_t atFrame) noexcept {
  if (!std::isfinite(sourceFrame) || sourceFrame < 0.0 ||
      !std::isfinite(rate) || rate <= 0.0 ||
      !std::isfinite(initialGain) || initialGain < 0.0F) return false;
  Command command{};
  command.type = CommandType::Play;
  command.deck = deck;
  command.sourceFrame = sourceFrame;
  command.rate = rate;
  command.gain = initialGain;
  command.atFrame = atFrame;
  return enqueue(command);
}

bool RealtimeMixer::scheduleStop(DeckId deck, std::uint64_t atFrame) noexcept {
  Command command{};
  command.type = CommandType::Stop;
  command.deck = deck;
  command.atFrame = atFrame;
  return enqueue(command);
}

bool RealtimeMixer::scheduleEqualPowerCrossfade(DeckId outgoing, DeckId incoming,
                                                std::uint64_t startFrame,
                                                std::uint64_t endFrame) noexcept {
  if (outgoing == incoming || endFrame <= startFrame) return false;
  Command command{};
  command.type = CommandType::Crossfade;
  command.deck = outgoing;
  command.other = incoming;
  command.atFrame = startFrame;
  command.endFrame = endFrame;
  return enqueue(command);
}

void RealtimeMixer::apply(const Command& command) noexcept {
  auto& deck = decks_[indexOf(command.deck)];
  switch (command.type) {
    case CommandType::Load:
      deck.buffer = command.buffer;
      deck.sourceFrame = 0.0;
      deck.rate = 1.0;
      deck.gain = 0.0F;
      deck.playing = false;
      break;
    case CommandType::Play:
      deck.sourceFrame = command.sourceFrame;
      deck.rate = command.rate;
      deck.gain = command.gain;
      deck.playing = deck.buffer.samples != nullptr &&
                     command.sourceFrame < static_cast<double>(deck.buffer.frames);
      break;
    case CommandType::Stop:
      deck.playing = false;
      deck.gain = 0.0F;
      break;
    case CommandType::Crossfade:
      crossfadeOut_ = command.deck;
      crossfadeIn_ = command.other;
      crossfadeStart_ = command.atFrame;
      crossfadeEnd_ = command.endFrame;
      crossfadeActive_ = true;
      break;
  }
}

float RealtimeMixer::sampleAt(const DeckState& deck, std::uint64_t channel) noexcept {
  if (!deck.playing || deck.buffer.samples == nullptr ||
      deck.sourceFrame >= static_cast<double>(deck.buffer.frames)) return 0.0F;

  const auto frame0 = static_cast<std::uint64_t>(deck.sourceFrame);
  const auto frame1 = frame0 + 1U < deck.buffer.frames ? frame0 + 1U : frame0;
  const auto fraction = static_cast<float>(deck.sourceFrame - static_cast<double>(frame0));
  const auto channels = static_cast<std::uint64_t>(deck.buffer.channels);
  const auto sourceChannel = deck.buffer.channels == 1U ? 0U : channel;
  const float a = deck.buffer.samples[frame0 * channels + sourceChannel];
  const float b = deck.buffer.samples[frame1 * channels + sourceChannel];
  return a + (b - a) * fraction;
}

void RealtimeMixer::render(float* output, std::size_t frames) noexcept {
  if (output == nullptr) return;

  for (std::size_t i = 0; i < frames; ++i, ++renderFrame_) {
    while (true) {
      if (!hasPending_ && !dequeue(pending_)) break;
      hasPending_ = true;
      if (pending_.atFrame > renderFrame_) break;
      apply(pending_);
      hasPending_ = false;
    }

    float gainA = decks_[0].gain;
    float gainB = decks_[1].gain;
    if (crossfadeActive_ && renderFrame_ >= crossfadeStart_) {
      const double span = static_cast<double>(crossfadeEnd_ - crossfadeStart_);
      const double progress = renderFrame_ >= crossfadeEnd_
          ? 1.0
          : static_cast<double>(renderFrame_ - crossfadeStart_) / span;
      const double angle = progress * kHalfPi;
      const float outgoingGain = static_cast<float>(std::cos(angle));
      const float incomingGain = static_cast<float>(std::sin(angle));
      if (crossfadeOut_ == DeckId::A) {
        gainA = outgoingGain;
        gainB = incomingGain;
      } else {
        gainB = outgoingGain;
        gainA = incomingGain;
      }
      if (renderFrame_ >= crossfadeEnd_) {
        decks_[indexOf(crossfadeOut_)].gain = 0.0F;
        decks_[indexOf(crossfadeIn_)].gain = 1.0F;
        crossfadeActive_ = false;
        gainA = decks_[0].gain;
        gainB = decks_[1].gain;
      }
    }

    output[i * 2U] = sampleAt(decks_[0], 0U) * gainA +
                     sampleAt(decks_[1], 0U) * gainB;
    output[i * 2U + 1U] = sampleAt(decks_[0], 1U) * gainA +
                          sampleAt(decks_[1], 1U) * gainB;

    for (auto& deck : decks_) {
      if (deck.playing) {
        deck.sourceFrame += deck.rate;
        if (deck.sourceFrame >= static_cast<double>(deck.buffer.frames)) {
          deck.playing = false;
        }
      }
    }
  }

  renderedFrames_.store(renderFrame_, std::memory_order_release);
}

} // namespace djmix::audio
