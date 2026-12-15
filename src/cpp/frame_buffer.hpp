#pragma once
#include <cstddef>
#include <cstring>
#include <memory>
#include <mutex>
#include <string_view>
#include <utility>

namespace mirabox {
// A writable allocation with payload at data + offset. The SDK may overwrite
// the headroom immediately before the payload. Reuse only after final release.
struct FrameStorage {
    std::shared_ptr<unsigned char[]> data;
    std::size_t capacity = 0;
    std::size_t offset = 0;
};

namespace detail {
class FramePool;
struct Packet;

// The writer or any producer may return a block, including after sink revocation.
struct FrameCache {
    static constexpr std::size_t limit = 16 * 1024 * 1024;
    struct Block {
        std::unique_ptr<unsigned char[]> memory;
        std::size_t bytes = 0;
    };
    std::mutex mutex;
    Block newest, older;
    bool closed = false;
};

struct RecycleFrame {
    std::weak_ptr<FrameCache> owner;
    std::size_t bytes = 0;

    std::shared_ptr<unsigned char[]> external;

    void operator()(unsigned char* ptr) noexcept {
        if (external) {
            external.reset();
            return;
        }
        std::unique_ptr<unsigned char[]> block(ptr);
        if (bytes > FrameCache::limit) return;
        if (const auto cache = owner.lock()) {
            std::lock_guard lock(cache->mutex);
            if (cache->closed) return;
            // Prefer recently returned sizes when the output geometry changes.
            if (cache->newest.bytes + bytes <= FrameCache::limit)
                cache->older = std::move(cache->newest);
            else cache->older = {};
            cache->newest = {std::move(block), bytes};
        }
    }
};
} // namespace detail

// A single writable payload. Initialize every byte up to size() before handing
// ownership to the sink. Pointers become invalid for the producer on submission.
class FrameBuffer {
    friend class detail::FramePool;
    friend struct detail::Packet;
    std::unique_ptr<unsigned char[], detail::RecycleFrame> storage_;
    unsigned char* pixels_ = nullptr;
    std::size_t prefix_ = 0, used_ = 0, capacity_ = 0;
    bool resizable_ = false;

    void prepare(std::string_view header, unsigned char* payload, std::size_t bytes, bool resizable) {
        pixels_ = payload;
        prefix_ = header.size() + 4;
        capacity_ = bytes;
        used_ = resizable ? 0 : bytes;
        resizable_ = resizable;
        auto wire = pixels_ - prefix_;
        for (int i = 0; i < 4; ++i)
            wire[i] = static_cast<unsigned char>(header.size() >> (24 - 8 * i));
        std::memcpy(wire + 4, header.data(), header.size());
    }

public:
    FrameBuffer() = default;
    FrameBuffer(FrameBuffer&&) noexcept = default;
    FrameBuffer& operator=(FrameBuffer&&) noexcept = default;
    explicit operator bool() const noexcept { return bool(storage_); }
    unsigned char* data() noexcept { return storage_ ? pixels_ : nullptr; }
    const unsigned char* data() const noexcept { return storage_ ? pixels_ : nullptr; }
    std::size_t size() const noexcept { return storage_ ? used_ : 0; }
    std::size_t capacity() const noexcept { return storage_ ? capacity_ : 0; }

    // Blob encoders must commit their byte count before submitting. RGBA has a fixed size.
    bool resize(std::size_t used) noexcept {
        if (!storage_ || !resizable_ || !used || used > capacity_) return false;
        used_ = used;
        return true;
    }
};

namespace detail {
class FramePool {
    static constexpr std::size_t alignment = 64;
    std::shared_ptr<FrameCache> cache_ = std::make_shared<FrameCache>();

public:
    FramePool() = default;
    FramePool(const FramePool&) = delete;
    FramePool& operator=(const FramePool&) = delete;

    FrameBuffer acquire(std::string_view header, std::size_t payloadBytes, bool resizable = false,
                        const FrameStorage* external = nullptr) {
        if (!payloadBytes || header.empty() || header.size() > FrameCache::limit - 4 ||
            payloadBytes > FrameCache::limit - 4 - header.size()) return {};
        const auto prefix = header.size() + 4;
        if (external) {
            const auto& src = *external;
            if (!src.data || !src.data.use_count() || src.capacity > FrameCache::limit ||
                src.offset < prefix || src.offset > src.capacity || payloadBytes > src.capacity - src.offset) return {};
            {
                std::lock_guard lock(cache_->mutex);
                if (cache_->closed) return {};
            }
            FrameBuffer result;
            result.storage_ = decltype(result.storage_)(src.data.get(), RecycleFrame{cache_, src.capacity, src.data});
            result.prepare(header, src.data.get() + src.offset, payloadBytes, resizable);
            return result;
        }
        const auto bytes = prefix + payloadBytes + alignment - 1;
        std::unique_ptr<unsigned char[]> block;
        {
            std::lock_guard lock(cache_->mutex);
            if (cache_->closed) return {};
            if (cache_->newest.bytes == bytes) {
                block = std::move(cache_->newest.memory);
                cache_->newest = std::move(cache_->older);
                cache_->older = {};
            } else if (cache_->older.bytes == bytes) {
                block = std::move(cache_->older.memory);
                cache_->older = {};
            }
        }
        if (!block) block.reset(new unsigned char[bytes]); // Deliberately uninitialized.
        FrameBuffer result;
        result.storage_ = decltype(result.storage_)(block.release(), RecycleFrame{cache_, bytes, {}});
        // Put any alignment slack *before* the wire prefix, never inside the packet.
        auto space = bytes - prefix;
        void* start = result.storage_.get() + prefix;
        result.prepare(header, static_cast<unsigned char*>(std::align(alignment, payloadBytes, start, space)),
                       payloadBytes, resizable);
        return result;
    }

    bool owns(const FrameBuffer& frame) const {
        if (!frame || frame.storage_.get_deleter().owner.lock() != cache_) return false;
        std::lock_guard lock(cache_->mutex);
        return !cache_->closed;
    }

    std::size_t idleBytes() const {
        std::lock_guard lock(cache_->mutex);
        return cache_->newest.bytes + cache_->older.bytes;
    }

    void clear() {
        std::lock_guard lock(cache_->mutex);
        cache_->newest = {};
        cache_->older = {};
    }

    void close() {
        std::lock_guard lock(cache_->mutex);
        cache_->closed = true;
        cache_->newest = {};
        cache_->older = {};
    }
};
} // namespace detail
} // namespace mirabox
