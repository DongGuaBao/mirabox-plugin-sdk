#pragma once
#include <mirabox.hpp>
#include <utility>

// Craft: a moving vertical line. The SDK stops its renderer on hide or disconnect.
class RgbaStream final : public mirabox::Action {
public:
    void willAppear(const mirabox::Json&) override {
        if (!isCraft()) return;
        startRendering(30, [](const mirabox::FrameSink& sink, std::uint64_t tick) {
            constexpr unsigned width = 128, height = 64;
            auto frame = sink.acquireRGBA(width, height);
            if (!frame) return;
            auto* pixel = frame.data();
            for (unsigned y = 0; y < height; ++y) {
                for (unsigned x = 0; x < width; ++x) {
                    *pixel++ = x == tick % width ? 255 : 0;
                    *pixel++ = static_cast<unsigned char>(y * 4);
                    *pixel++ = 32;
                    *pixel++ = 255;
                }
            }
            // Drop a rejected frame and wait for the next tick.
            sink.submit(std::move(frame));
        });
    }
};
