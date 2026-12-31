#pragma once

#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>

namespace djmix::audio {

enum class DeckId : std::uint8_t { A = 0, B = 1 };

struct AudioBufferView {
  // Interleaved float PCM. The caller owns the memory and MUST keep it alive
  // until the deck has stopped and no render callback can still read it.
  const float* samples = nullptr;
  std::uint64_t frames = 0;
  std::uint32_t channels = 0; // 1 (mono) or 2 (stereo)
};

class RealtimeMixer final {
 public:
  static constexpr std::size_t kCommandCapacity = 256;

  RealtimeMixer() noexcept = default;
  RealtimeMixer(const RealtimeMixer&) = delete;
  RealtimeMixer& operator=(const RealtimeMixer&) = delete;

  // Control-thread API. Exactly one producer thread may call schedule*().
  // Commands must be submitted in nondecreasing audio-frame order.
  bool scheduleLoad(DeckId deck, AudioBufferView buffer,
                    std::uint64_t atFrame) noexcept;
  bool schedulePlay(DeckId deck, double sourceFrame, double rate,
                    float initialGain, std::uint64_t atFrame) noexcept;
  bool scheduleStop(DeckId deck, std::uint64_t atFrame) noexcept;
  bool scheduleEqualPowerCrossfade(DeckId outgoing, DeckId incoming,
                                   std::uint64_t startFrame,
                                   std::uint64_t endFrame) noexcept;

  // Audio callback API. Writes interleaved stereo output. No allocation,
  // locks, file I/O, logging or JS/native bridge calls occur in render().
  void render(float* output, std::size_t frames) noexcept;

  std::uint64_t renderedFrames() const noexcept {
    return renderedFrames_.load(std::memory_order_acquire);
  }

 private:
  enum class CommandType : std::uint8_t { Load, Play, Stop, Crossfade };

  struct Command {
    CommandType type = CommandType::Stop;
    DeckId deck = DeckId::A;
    DeckId other = DeckId::B;
    AudioBufferView buffer{};
    double sourceFrame = 0.0;
    double rate = 1.0;
    float gain = 1.0F;
    std::uint64_t atFrame = 0;
    std::uint64_t endFrame = 0;
  };

  struct DeckState {
    AudioBufferView buffer{};
    double sourceFrame = 0.0;
    double rate = 1.0;
    float gain = 0.0F;
    bool playing = false;
  };

  bool enqueue(const Command& command) noexcept;
  bool dequeue(Command& command) noexcept;
  void apply(const Command& command) noexcept;
  static std::size_t indexOf(DeckId deck) noexcept;
  static float sampleAt(const DeckState& deck, std::uint64_t channel) noexcept;

  // SPSC ring: one control producer, one audio-render consumer.
  std::array<Command, kCommandCapacity> commands_{};
  alignas(64) std::atomic<std::size_t> writeIndex_{0};
  alignas(64) std::atomic<std::size_t> readIndex_{0};
  std::uint64_t lastEnqueuedFrame_ = 0;
  bool hasEnqueuedCommand_ = false;

  std::array<DeckState, 2> decks_{};
  Command pending_{};
  bool hasPending_ = false;

  bool crossfadeActive_ = false;
  DeckId crossfadeOut_ = DeckId::A;
  DeckId crossfadeIn_ = DeckId::B;
  std::uint64_t crossfadeStart_ = 0;
  std::uint64_t crossfadeEnd_ = 0;

  std::uint64_t renderFrame_ = 0; // audio thread only
  std::atomic<std::uint64_t> renderedFrames_{0};
};

} // namespace djmix::audio
