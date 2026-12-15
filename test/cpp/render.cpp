#include <mirabox.hpp>
#include <algorithm>
#include <atomic>
#include <cstdint>
#include <map>
#include <memory>
#include <stdexcept>

using namespace mirabox;

namespace {
// Keep only the SDK handle and independent counters after the Action is gone.
struct Probe {
    FrameSink sink;
    std::shared_ptr<std::atomic<unsigned>> ticks;
};
std::map<int, Probe> probes;

class RenderAction final : public Action {
    int generation = 0;

    void willAppear(const Json&) override {
        generation = settings.at("generation").get<int>();
        auto ticks = std::make_shared<std::atomic<unsigned>>(0);
        probes.emplace(generation, Probe{frameSink(), ticks});
        startRendering(20, [id = generation, ticks, craft = isCraft()](const FrameSink& sink, std::uint64_t frame) {
            ++*ticks;
            if (craft) {
                Bytes pixels{static_cast<unsigned char>(id), 0, 0, 255};
                for (unsigned shift = 0; shift < 32; shift += 8)
                    pixels.push_back(static_cast<unsigned char>(frame >> shift));
                sink.setImageRGBA(pixels, 2, 1);
            } else {
                sink.setSvg("<svg><title>" + std::to_string(id) + "," + std::to_string(frame) + "</title></svg>");
            }
        });
    }

    Json onRpc(const std::string& method, const Json& args) override {
        if (method == "probe") {
            const auto& old = probes.at(args.at(0).get<int>());
            return {{"accepted", old.sink.setImage("stale")}, {"ticks", old.ticks->load()}};
        }
        if (method == "stop") {
            stopRendering();
            return probes.at(generation).ticks->load();
        }
        if (method == "blob") {
            return frameSink().setImageBlob({0x89, 0x50, 0x4e, 0x47}, "image/png");
        }
        if (method == "externalBlob") {
            FrameStorage block{std::shared_ptr<unsigned char[]>(new unsigned char[512]), 512, 256};
            const unsigned char png[]{0x89, 0x50, 0x4e, 0x47};
            std::copy_n(png, sizeof(png), block.data.get() + block.offset);
            auto frame = frameSink().wrapBlob("image/png", block);
            return frame.resize(sizeof(png)) && frameSink().submit(std::move(frame));
        }
        if (method == "stall") {
            stopRendering();
            auto frame = frameSink().acquireRGBA(2048, 1536);
            if (!frame) throw std::runtime_error("large frame unavailable");
            std::fill_n(frame.data(), frame.size(), 0x42);
            return frameSink().submit(std::move(frame));
        }
        if (method == "burst" || method == "direct" || method == "external") {
            // Reuse and overwrite one MiB of RGBA memory. The queue must snapshot each frame.
            const auto sink = frameSink();
            Bytes pixels(method == "burst" ? 512 * 512 * 4 : 0, 0);
            const auto before = plugin().sendStats();
            for (unsigned char i = 1; i <= 64; ++i) {
                if (method == "external") {
                    constexpr size_t bytes = 512 * 512 * 4, offset = 256;
                    FrameStorage block{std::shared_ptr<unsigned char[]>(new unsigned char[bytes + offset]),
                                       bytes + offset, offset};
                    std::fill_n(block.data.get() + offset, bytes, i);
                    auto frame = sink.wrapRGBA(512, 512, block);
                    if (!sink.submit(std::move(frame))) throw std::runtime_error("external frame rejected");
                    continue;
                }
                if (method == "direct") {
                    auto frame = sink.acquireRGBA(512, 512);
                    if (!frame) throw std::runtime_error("frame unavailable");
                    std::fill_n(frame.data(), frame.size(), i);
                    if (!sink.submit(std::move(frame))) throw std::runtime_error("owned frame rejected");
                    continue;
                }
                pixels.front() = pixels.back() = i;
                if (!sink.setImageRGBA(pixels, 512, 512)) throw std::runtime_error("burst frame rejected");
            }
            if (!pixels.empty()) pixels.front() = pixels.back() = 0;
            const auto stats = plugin().sendStats();
            return {{"queuedBytes", stats.queuedBytes}, {"queuedMessages", stats.queuedMessages},
                    {"replaced", stats.replaced - before.replaced}, {"rejected", stats.rejected - before.rejected}};
        }
        return Action::onRpc(method, args);
    }
};
} // namespace

int main(int argc, char** argv) {
    Plugin plugin;
    plugin.regActionClass<RenderAction>("render");
#ifdef _WIN32
    (void)argc;
    (void)argv;
    return plugin.run();
#else
    return plugin.run(argc, argv);
#endif
}
