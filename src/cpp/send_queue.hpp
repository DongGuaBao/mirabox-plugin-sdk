#pragma once
#include "frame_buffer.hpp"
#include <atomic>
#include <condition_variable>
#include <cstddef>
#include <list>
#include <mutex>
#include <string>
#include <utility>
#include <vector>

namespace mirabox::detail {

struct Packet {
    bool binary = false;
    std::string data;
    std::string key; // Empty for commands. Only complete, replaceable images have a context key.
    FrameBuffer frame;
    std::shared_ptr<const std::string> stream;

    Packet() = default;
    Packet(bool binaryValue, std::string payload, std::string context)
        : binary(binaryValue), data(std::move(payload)), key(std::move(context)) {}
    Packet(FrameBuffer payload, std::string context)
        : binary(true), key(std::move(context)), frame(std::move(payload)) {}
    Packet(FrameBuffer payload, std::shared_ptr<const std::string> context)
        : binary(true), frame(std::move(payload)), stream(std::move(context)) {}
    std::string_view context() const noexcept { return stream ? *stream : key; }

    char* bytes() noexcept {
        return frame ? reinterpret_cast<char*>(frame.data() - frame.prefix_) : data.data();
    }
    const char* bytes() const noexcept {
        return frame ? reinterpret_cast<const char*>(frame.data() - frame.prefix_) : data.data();
    }
    std::size_t size() const noexcept { return frame ? frame.prefix_ + frame.size() : data.size(); }
    // A short encoded Blob still retains the entire reservation until sent.
    std::size_t reserved() const noexcept {
        if (!frame) return data.size();
        const auto& block = frame.storage_.get_deleter();
        return block.external ? block.bytes : frame.prefix_ + frame.capacity();
    }
};

struct QueueStats {
    std::size_t queuedBytes = 0;
    std::size_t queuedMessages = 0;
    std::size_t replaced = 0;
    std::size_t rejected = 0;
    std::size_t evicted = 0;
    std::size_t allocatedNodes = 0;
};

// Multiple producers, one transport writer. Limits cover queued wire reservations,
// excluding the packet already handed to the writer.
class SendQueue {
    static constexpr std::size_t maxBytes = 16 * 1024 * 1024;
    static constexpr std::size_t maxMessages = 1024;
    mutable std::mutex mutex_;
    std::condition_variable ready_;
    std::list<Packet> pending_, spare_;
    QueueStats stats_;
    bool closed_ = false;

    bool reject() {
        ++stats_.rejected;
        return false;
    }

public:
    bool push(Packet packet, const std::atomic<bool>* active = nullptr) {
        // Destruction can return external storage to a user pool. Always drop
        // those references after unlocking, including on replacement/rejection.
        std::vector<Packet> retired;
        std::unique_lock lock(mutex_);
        if (active && !active->load()) return false;
        const auto size = packet.reserved();
        if (closed_ || size > maxBytes || (packet.frame && !packet.frame.size())) return reject();

        // Keep the latest image at its actual position in the stream. A command
        // is a barrier even if the earlier image has the same context.
        if (!packet.context().empty()) {
            for (auto it = pending_.end(); it != pending_.begin();) {
                --it;
                if (it->context().empty()) break;
                if (it->context() != packet.context()) continue;
                const auto total = stats_.queuedBytes - it->reserved() + size;
                if (total > maxBytes) return reject();
                std::swap(*it, packet);
                pending_.splice(pending_.end(), pending_, it);
                stats_.queuedBytes = total;
                ++stats_.replaced;
                return true;
            }
        }

        // Commands may displace the oldest queued images. Plan first so a
        // command that cannot fit leaves every previously accepted packet intact.
        auto bytes = stats_.queuedBytes + size;
        auto count = pending_.size() + 1;
        const auto full = [&] { return bytes > maxBytes || count > maxMessages; };
        if (full()) {
            if (!packet.context().empty()) return reject();
            for (const auto& old : pending_) {
                if (old.context().empty()) continue;
                bytes -= old.reserved();
                --count;
                if (!full()) break;
            }
            if (full()) return reject();
            retired.reserve(pending_.size() + 1 - count);
        }
        if (spare_.empty()) {
            pending_.push_back(std::move(packet));
            ++stats_.allocatedNodes;
        } else {
            spare_.front() = std::move(packet);
            pending_.splice(pending_.end(), spare_, spare_.begin());
        }
        for (auto it = pending_.begin(); pending_.size() > count;) {
            if (it->context().empty()) ++it;
            else {
                retired.push_back(std::move(*it));
                it = pending_.erase(it);
                ++stats_.evicted;
            }
        }
        stats_.queuedBytes = bytes;
        lock.unlock();
        ready_.notify_one();
        return true;
    }

    bool pop(Packet& packet) {
        std::unique_lock lock(mutex_);
        ready_.wait(lock, [&] { return closed_ || !pending_.empty(); });
        if (closed_) return false;
        Packet next = std::move(pending_.front());
        if (spare_.size() < 32) spare_.splice(spare_.end(), pending_, pending_.begin());
        else pending_.pop_front();
        stats_.queuedBytes -= next.reserved();
        lock.unlock();
        packet = std::move(next);
        return true;
    }

    void discard(const std::string& key) {
        if (key.empty()) return;
        std::list<Packet> retired;
        std::lock_guard lock(mutex_);
        for (auto it = pending_.begin(); it != pending_.end();) {
            if (it->context() != key) ++it;
            else {
                stats_.queuedBytes -= it->reserved();
                retired.splice(retired.end(), pending_, it++);
            }
        }
    }

    void close() {
        std::list<Packet> retired;
        {
            std::lock_guard lock(mutex_);
            closed_ = true;
            retired.splice(retired.end(), pending_);
            stats_.queuedBytes = 0;
        }
        ready_.notify_all();
    }

    QueueStats stats() const {
        std::lock_guard lock(mutex_);
        auto snapshot = stats_;
        snapshot.queuedMessages = pending_.size();
        return snapshot;
    }
};

} // namespace mirabox::detail
