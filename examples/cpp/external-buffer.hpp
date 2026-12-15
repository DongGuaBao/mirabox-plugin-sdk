#pragma once
#include <mirabox.hpp>
#include <array>
#include <atomic>
#include <condition_variable>
#include <mutex>
#include <thread>
#include <utility>

// Craft: replace capture() with a producer writing tightly packed RGBA8.
class ExternalCapture final : public mirabox::Action {
    static constexpr unsigned width = 128, height = 64;
    static constexpr std::size_t offset = 512, capacity = offset + 4 * width * height;
    struct State {
        std::array<std::array<unsigned char, capacity>, 3> slots;
        std::array<std::atomic<bool>, 3> busy{false, false, false};
        std::mutex mutex;
        std::condition_variable wake;
        bool stopped = false;
    };
    std::shared_ptr<State> state;
    std::thread worker;

    static void capture(unsigned char* pixels, unsigned char level) {
        for (unsigned i = 0; i < width * height; ++i) {
            *pixels++ = 12;
            *pixels++ = level;
            *pixels++ = 180;
            *pixels++ = 255;
        }
    }

    static void run(std::shared_ptr<State> pool, mirabox::FrameSink sink) {
        unsigned char level = 0;
        for (;;) {
            for (std::size_t i = 0; i < pool->slots.size(); ++i) {
                if (pool->busy[i].exchange(true)) continue;
                // The SDK may release this block after the producer exits, on another thread.
                std::shared_ptr<unsigned char[]> block(pool->slots[i].data(), [pool, i](unsigned char*) noexcept {
                    pool->busy[i].store(false);
                });
                capture(block.get() + offset, ++level);
                auto frame = sink.wrapRGBA(width, height, {std::move(block), capacity, offset});
                if (!frame) return; // revoked sink or insufficient headroom
                sink.submit(std::move(frame));
                break;
            }
            // If all slots are busy, skip this sample. Never overwrite an in-flight buffer.
            std::unique_lock lock(pool->mutex);
            if (pool->wake.wait_for(lock, std::chrono::milliseconds(33), [&] { return pool->stopped; })) return;
        }
    }
    void stop() {
        if (!worker.joinable()) return;
        {
            std::lock_guard lock(state->mutex);
            state->stopped = true;
        }
        state->wake.notify_one();
        worker.join();
        state.reset();
    }

public:
    void willAppear(const mirabox::Json&) override {
        stop(); // repeated willAppear is legal
        if (!isCraft()) return;
        state = std::make_shared<State>();
        worker = std::thread(run, state, frameSink());
    }
    void willDisappear(const mirabox::Json&) override { stop(); }
    void deleteAction(const mirabox::Json&) override { stop(); }
    ~ExternalCapture() override { stop(); }
};
