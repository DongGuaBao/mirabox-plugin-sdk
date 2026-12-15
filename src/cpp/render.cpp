#include "mirabox.hpp"
#include "send_queue.hpp"
#include <cstdio>
#include <cstring>
#include <chrono>
#include <system_error>
#include <thread>

namespace mirabox {
namespace {
constexpr size_t maxBytes = 16 * 1024 * 1024;

// Encode directly into the final JSON message on both platforms.
void appendBase64(std::string& text, const std::string& svg) {
    constexpr char chars[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    auto data = reinterpret_cast<const unsigned char*>(svg.data());
    for (size_t i = 0; i < svg.size(); i += 3) {
        unsigned n = data[i] << 16;
        if (i + 1 < svg.size()) n |= data[i + 1] << 8;
        if (i + 2 < svg.size()) n |= data[i + 2];
        text.push_back(chars[n >> 18]);
        text.push_back(chars[(n >> 12) & 63]);
        text.push_back(i + 1 < svg.size() ? chars[(n >> 6) & 63] : '=');
        text.push_back(i + 2 < svg.size() ? chars[n & 63] : '=');
    }
}
} // namespace

struct FrameSink::State {
    State(std::shared_ptr<detail::SendQueue> output, std::string key, bool isCraft)
        : queue(std::move(output)), stream(std::make_shared<const std::string>(std::move(key))),
          context(*stream), craft(isCraft),
          imagePrefix("{\"event\":\"setImage\",\"context\":" + Json(context).dump() +
                      ",\"payload\":{\"target\":0,\"image\":\"data:image/svg+xml;base64,") {}

    std::mutex mutex;
    std::atomic<bool> active{true};
    const std::shared_ptr<detail::SendQueue> queue;
    const std::shared_ptr<const std::string> stream;
    const std::string& context;
    const bool craft;
    const std::string imagePrefix;
    detail::FramePool pool;
    unsigned width = 0, height = 0;
    std::string rgbaHeader, blobHeader, mime;

};

void FrameSink::revoke() {
    auto state = std::move(state_);
    if (!state) return;
    state->active = false;
    state->pool.close();
    state->queue->discard(state->context);
}

bool FrameSink::setImage(const std::string& url) const {
    if (!state_ || !state_->active || url.size() > maxBytes) return false;
    Json message = {{"event", "setImage"}, {"context", state_->context}, {"payload", {{"target", 0}, {"image", url}}}};
    return state_->queue->push({false, message.dump(), state_->context}, &state_->active);
}

bool FrameSink::setSvg(const std::string& svg) const {
    if (!state_ || !state_->active || svg.size() > maxBytes) return false;
    const auto length = state_->imagePrefix.size() + 4 * ((svg.size() + 2) / 3) + 3;
    if (length > maxBytes) return false;
    std::string message;
    message.reserve(length);
    message.append(state_->imagePrefix);
    appendBase64(message, svg);
    message.append("\"}}");
    return state_->queue->push({false, std::move(message), state_->context}, &state_->active);
}

FrameBuffer FrameSink::acquireRGBA(unsigned width, unsigned height) const {
    return prepareRGBA(width, height, nullptr);
}

FrameBuffer FrameSink::wrapRGBA(unsigned width, unsigned height, const FrameStorage& storage) const {
    return prepareRGBA(width, height, &storage);
}

FrameBuffer FrameSink::prepareRGBA(unsigned width, unsigned height, const FrameStorage* storage) const {
    if (!state_ || !state_->active) return {};
    std::lock_guard lock(state_->mutex);
    if (!state_->craft || !width || !height || width > SIZE_MAX / 4 / height)
        throw std::invalid_argument("Expected a Craft RGBA8 image with four bytes per pixel");
    if (width != state_->width || height != state_->height) {
        state_->rgbaHeader = Json{{"event", "setImageRGBA"}, {"context", state_->context},
            {"payload", {{"target", 0}, {"width", width}, {"height", height}}}}.dump();
        state_->width = width;
        state_->height = height;
    }
    return state_->pool.acquire(state_->rgbaHeader, size_t(width) * height * 4, false, storage);
}

FrameBuffer FrameSink::acquireBlob(std::size_t capacity, const std::string& mime) const {
    return prepareBlob(capacity, mime, nullptr);
}

FrameBuffer FrameSink::wrapBlob(const std::string& mime, const FrameStorage& storage) const {
    if (storage.offset >= storage.capacity) return {};
    return prepareBlob(storage.capacity - storage.offset, mime, &storage);
}

FrameBuffer FrameSink::prepareBlob(std::size_t capacity, const std::string& mime, const FrameStorage* storage) const {
    if (!state_ || !state_->active) return {};
    std::lock_guard lock(state_->mutex);
    if (!state_->craft || !capacity || mime.empty())
        throw std::invalid_argument("Expected an encoded Craft image and MIME type");
    if (mime.size() > maxBytes) return {};
    if (mime != state_->mime) {
        state_->blobHeader = Json{{"event", "setImage"}, {"context", state_->context}, {"payload", {{"type", mime}}}}.dump();
        state_->mime = mime;
    }
    return state_->pool.acquire(state_->blobHeader, capacity, true, storage);
}

bool FrameSink::submit(FrameBuffer frame) const {
    if (!state_ || !frame.size()) return false;
    if (!state_->pool.owns(frame)) return false;
    return state_->queue->push({std::move(frame), state_->stream}, &state_->active);
}

bool FrameSink::setImageRGBA(const Bytes& pixels, unsigned width, unsigned height) const {
    if (!height || width > SIZE_MAX / 4 / height || pixels.size() != size_t(width) * height * 4)
        throw std::invalid_argument("Expected four bytes per pixel");
    auto frame = acquireRGBA(width, height);
    if (!frame) return false;
    std::memcpy(frame.data(), pixels.data(), pixels.size());
    return submit(std::move(frame));
}

bool FrameSink::setImageBlob(const Bytes& bytes, const std::string& mime) const {
    auto frame = acquireBlob(bytes.size(), mime);
    if (!frame || !frame.resize(bytes.size())) return false;
    std::memcpy(frame.data(), bytes.data(), bytes.size());
    return submit(std::move(frame));
}

namespace detail {
class RenderLoop {
    std::mutex mutex_;
    std::condition_variable wake_;
    bool stopped_ = false;
    std::thread worker_;
public:
    RenderLoop(unsigned fps, FrameSink sink, RenderCallback render)
        : worker_([this, fps, sink = std::move(sink), render = std::move(render)] {
            using Clock = std::chrono::steady_clock;
            const auto interval = std::chrono::nanoseconds(1'000'000'000 / fps);
            auto deadline = Clock::now();
            try {
                for (std::uint64_t index = 0;; ++index) {
                    {
                        std::unique_lock lock(mutex_);
                        if (wake_.wait_until(lock, deadline, [&] { return stopped_; })) break;
                    }
                    render(sink, index);
                    deadline += interval;
                    // Skip missed ticks instead of producing a burst after a slow draw.
                    const auto now = Clock::now();
                    if (deadline < now) deadline += (1 + (now - deadline) / interval) * interval;
                }
            } catch (const std::exception& error) {
                std::fprintf(stderr, "MiraBox: %s\n", error.what());
            } catch (...) {
                std::fputs("MiraBox: render callback failed\n", stderr);
            }
        }) {}

    ~RenderLoop() {
        {
            std::lock_guard lock(mutex_);
            stopped_ = true;
        }
        wake_.notify_one();
        worker_.join();
    }
};
} // namespace detail

Action::Action() = default;
Action::~Action() { deactivate(); }

void Action::activate() {
    deactivate();
    sink_.state_ = std::make_shared<FrameSink::State>(plugin_->queue_, context, isCraft());
}

void Action::deactivate() {
    sink_.revoke();
    stopRendering();
}

void Action::startRendering(unsigned fps, RenderCallback render) {
    if (!fps || fps > 240 || !render) throw std::invalid_argument("Expected 1-240 fps and a render callback");
    stopRendering();
    if (sink_.state_) renderer_ = std::make_unique<detail::RenderLoop>(fps, sink_, std::move(render));
}

void Action::stopRendering() { renderer_.reset(); }

void Action::setImage(const std::string& url) const { sink_.setImage(url); }
void Action::setSvg(const std::string& svg) const { sink_.setSvg(svg); }
void Action::setImageRGBA(const Bytes& pixels, unsigned width, unsigned height) const {
    sink_.setImageRGBA(pixels, width, height);
}
void Action::setImageBlob(const Bytes& bytes, const std::string& mime) const { sink_.setImageBlob(bytes, mime); }
} // namespace mirabox
