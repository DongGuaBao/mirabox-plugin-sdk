#include <send_queue.hpp>
#include <chrono>
#include <cstdint>
#include <cstring>
#include <cstdlib>
#include <future>
#include <iostream>
#include <thread>
#include <type_traits>
#include <vector>

using mirabox::detail::Packet;
using mirabox::detail::SendQueue;
using mirabox::detail::FramePool;
using mirabox::FrameBuffer;

static_assert(!std::is_copy_constructible_v<FrameBuffer>);
static_assert(std::is_nothrow_move_assignable_v<FrameBuffer>);

namespace {
// Active in Release builds too. Fail immediately if a worker detects corruption.
void check(bool ok, int line) {
    if (!ok) {
        std::cerr << "Queue check failed at line " << line << std::endl;
        std::exit(1);
    }
}
#define CHECK(expr) check((expr), __LINE__)

Packet take(SendQueue& queue) {
    CHECK(queue.stats().queuedMessages > 0);
    Packet value;
    CHECK(queue.pop(value));
    return value;
}

void ordering() {
    SendQueue queue;
    CHECK(queue.push({false, "old", "a"}));
    CHECK(queue.push({false, "b", "b"}));
    std::string frame("a\0b", 3);
    CHECK(queue.push({true, frame, "a"}));
    frame.clear();
    CHECK(queue.push({false, "rpc", {}}));
    CHECK(queue.push({false, "next", "a"}));
    const auto s = queue.stats();
    CHECK(s.replaced == 1 && s.queuedMessages == 4 && s.queuedBytes == 11);
    CHECK(take(queue).key == "b");
    const auto image = take(queue);
    CHECK(image.binary && image.key == "a" && image.data == std::string("a\0b", 3));
    CHECK(take(queue).data == "rpc");
    CHECK(take(queue).data == "next");
    CHECK(queue.stats().queuedBytes == 0);

    CHECK(queue.push({false, "first", "a"}));
    CHECK(queue.push({false, "cmd", {}}));
    CHECK(queue.push({false, "other", "b"}));
    CHECK(queue.push({false, "last", "a"}));
    queue.discard("a");
    queue.discard("");
    CHECK(queue.stats().queuedBytes == 8);
    CHECK(take(queue).data == "cmd");
    CHECK(take(queue).key == "b");
}

void directFrames() {
    FramePool pool, other;
    SendQueue queue;
    const std::string header(259, 'h');
    const auto prefix = header.size() + 4;
    auto frame = pool.acquire(header, 4);
    CHECK(frame && frame.size() == 4 && frame.capacity() == 4);
    CHECK(pool.owns(frame) && !other.owns(frame));
    CHECK(!frame.resize(2));
    auto* pixels = frame.data();
    CHECK(reinterpret_cast<std::uintptr_t>(pixels) % 64 == 0);
    std::memcpy(pixels, "abc\0", 4);
    CHECK(queue.push({std::move(frame), "a"}));
    CHECK(!frame && frame.data() == nullptr && frame.size() == 0 && !pool.owns(frame));
    CHECK(queue.stats().queuedBytes == prefix + 4 && pool.idleBytes() == 0);
    auto out = take(queue);
    CHECK(out.binary && out.size() == prefix + 4);
    CHECK(out.bytes() + prefix == reinterpret_cast<char*>(pixels));
    CHECK(std::memcmp(out.bytes(), "\0\0\1\3", 4) == 0);
    CHECK(std::memcmp(out.bytes() + 4, header.data(), header.size()) == 0);
    CHECK(std::memcmp(out.bytes() + prefix, "abc\0", 4) == 0);
    CHECK(pool.idleBytes() == 0 && queue.stats().queuedBytes == 0);
    out = {}; // transport finished with the packet
    CHECK(pool.idleBytes() > 0);
    auto blob = pool.acquire(header, 4, true);
    CHECK(blob.data() == pixels);
    CHECK(blob.size() == 0 && blob.capacity() == 4);
    CHECK(!queue.push({pool.acquire(header, 4, true), "b"}));
    CHECK(!blob.resize(0) && !blob.resize(5));
    CHECK(blob.size() == 0);
    CHECK(blob.resize(2) && blob.size() == 2 && blob.capacity() == 4);
    std::memcpy(blob.data(), "im", 2);
    CHECK(queue.push({std::move(blob), "b"}));
    CHECK(queue.stats().queuedBytes == prefix + 4);
    const auto sent = take(queue);
    CHECK(sent.size() == prefix + 2);
    CHECK(sent.bytes() + prefix == reinterpret_cast<char*>(pixels));
    CHECK(std::memcmp(sent.bytes() + prefix, "im", 2) == 0);
    CHECK(queue.stats().queuedBytes == 0);
}

void externalFrames() {
    FramePool pool, other;
    SendQueue queue;
    const auto stream = std::make_shared<const std::string>(96, 'x');
    int releases = 0;
    auto make = [&]() {
        mirabox::FrameStorage src{std::shared_ptr<unsigned char[]>(new unsigned char[128], [&](unsigned char* p) {
            (void)queue.stats(); // would deadlock if a queue lock were held
            ++releases;
            delete[] p;
        }), 128, 64};
        auto* pixels = src.data.get() + src.offset;
        std::memcpy(pixels, "abcd", 4);
        pixels[-7] = 42;
        auto frame = pool.acquire("{}", 64, true, &src);
        CHECK(frame && frame.data() == pixels && frame.resize(4));
        CHECK(pool.owns(frame) && !other.owns(frame) && pixels[-7] == 42);
        Packet packet(std::move(frame), stream);
        CHECK(packet.bytes() + 6 == reinterpret_cast<char*>(pixels));
        CHECK(packet.size() == 10 && std::memcmp(packet.bytes(), "\0\0\0\2{}abcd", 10) == 0);
        CHECK(packet.reserved() == 128 && packet.context().data() == stream->data());
        return packet;
    };
    mirabox::FrameStorage bad{std::shared_ptr<unsigned char[]>(new unsigned char[16]{}), 16, 5};
    CHECK(!pool.acquire("{}", 4, false, &bad));
    bad.offset = SIZE_MAX;
    CHECK(!pool.acquire("{}", 4, false, &bad));
    bad.offset = 13;
    CHECK(!pool.acquire("{}", 4, false, &bad));
    bad.offset = 6;
    bad.capacity = SIZE_MAX;
    CHECK(!pool.acquire("{}", 4, false, &bad));
    CHECK(bad.data[3] == 0);
    bad.data.reset();
    bad.capacity = 16;
    CHECK(!pool.acquire("{}", 4, false, &bad));

    Packet writer;
    for (int i = 0; i < 1000; ++i) {
        CHECK(queue.push(make()));
        CHECK(queue.stats().queuedBytes == 128);
        CHECK(queue.pop(writer));
        CHECK(releases == i);
    }
    CHECK(queue.stats().allocatedNodes == 1);
    writer = {};
    CHECK(releases == 1000 && pool.idleBytes() == 0);
    CHECK(queue.push(make()) && queue.push(make()));
    CHECK(queue.stats().replaced == 1 && releases == 1001);
    CHECK(queue.push({false, "svg", *stream}));
    CHECK(releases == 1002 && take(queue).data == "svg");
    CHECK(queue.push(make()));
    queue.discard(*stream);
    CHECK(releases == 1003);
    CHECK(queue.push(make()));
    CHECK(queue.push({false, std::string(16 * 1024 * 1024, 'c'), {}}));
    CHECK(releases == 1004 && queue.stats().evicted == 1);
    // A by-value argument may be destroyed at the end of the full expression.
    CHECK(!queue.push(make()));
    CHECK(releases == 1005);
    take(queue);
    std::atomic<bool> active{false};
    CHECK(!queue.push(make(), &active));
    CHECK(releases == 1006);
    CHECK(queue.push(make()));
    queue.close();
    CHECK(releases == 1007 && pool.idleBytes() == 0);
}

void recycleFrames() {
    FramePool pool;
    SendQueue queue;
    constexpr std::size_t limit = 16 * 1024 * 1024;
    CHECK(!pool.acquire("{}", 0) && !pool.acquire("{}", limit - 5));
    CHECK(!pool.acquire("{}", SIZE_MAX));
    auto first = pool.acquire("{}", 4);
    const auto* pixels = first.data();
    CHECK(queue.push({std::move(first), "a"}));
    CHECK(queue.push({pool.acquire("{}", 4), "a"}));
    CHECK(queue.stats().replaced == 1);
    const auto blockSize = pool.idleBytes();
    CHECK(blockSize > 0);
    auto returned = pool.acquire("{}", 4);
    CHECK(returned.data() == pixels);
    auto third = pool.acquire("{}", 4);
    queue.discard("a");
    returned = {};
    third = {};
    CHECK(pool.idleBytes() == 2 * blockSize);
    pool.clear();
    CHECK(pool.idleBytes() == 0);

    // A shortened Blob must still reserve its full capacity against the limit.
    auto full = pool.acquire("{}", limit - 6, true);
    CHECK(full.resize(1));
    CHECK(queue.push({std::move(full), "a"}));
    CHECK(!queue.push({pool.acquire("{}", 4), "b"}));
    CHECK(pool.idleBytes() == blockSize);
    CHECK(queue.stats().queuedBytes == limit);
    queue.discard("a");
    CHECK(pool.idleBytes() <= limit);
    auto evicted = pool.acquire("{}", 4);
    CHECK(queue.push({std::move(evicted), "b"}));
    CHECK(queue.push({false, std::string(limit, 'x'), {}}));
    CHECK(queue.stats().evicted == 1 && pool.idleBytes() == blockSize);
    CHECK(take(queue).size() == limit);
    auto pending = pool.acquire("{}", 4);
    auto late = pool.acquire("{}", 4);
    CHECK(queue.push({std::move(pending), "b"}));
    queue.close();
    CHECK(pool.idleBytes() == blockSize);
    pool.close();
    CHECK(!pool.owns(late) && !pool.acquire("{}", 4));
    late = {};
    CHECK(pool.idleBytes() == 0);

    FrameBuffer orphan;
    {
        FramePool temporary;
        orphan = temporary.acquire("{}", 4);
    }
    CHECK(orphan && !pool.owns(orphan));
}

void limits() {
    constexpr std::size_t maxBytes = 16 * 1024 * 1024;
    SendQueue queue;
    CHECK(!queue.push({true, std::string(maxBytes + 1, 'a'), "a"}));
    CHECK(queue.push({false, "control", {}}));
    CHECK(queue.push({true, std::string(maxBytes - 7, 'a'), "a"}));
    CHECK(!queue.push({true, std::string(maxBytes, 'a'), "a"}));
    CHECK(!queue.push({false, std::string(maxBytes, 'x'), {}}));
    CHECK(queue.stats().queuedBytes == maxBytes);
    CHECK(queue.stats().evicted == 0 && queue.stats().rejected == 3);
    CHECK(queue.push({false, "urgent", {}}));
    CHECK(queue.stats().evicted == 1 && queue.stats().queuedBytes == 13);
    CHECK(take(queue).data == "control");
    CHECK(take(queue).data == "urgent");

    for (int i = 0; i < 1023; ++i) CHECK(queue.push({false, "x", {}}));
    CHECK(queue.push({true, "frame", "a"}));
    CHECK(queue.push({true, "new", "a"}));
    CHECK(!queue.push({true, "overflow", "b"}));
    CHECK(queue.push({false, "y", {}}));
    CHECK(!queue.push({false, "overflow", {}}));
    CHECK(queue.stats().queuedMessages == 1024 && queue.stats().queuedBytes == 1024);
    CHECK(queue.stats().evicted == 2);
    for (int i = 0; i < 1023; ++i) CHECK(take(queue).data == "x");
    CHECK(take(queue).data == "y");
}

void concurrentProducers() {
    SendQueue queue;
    constexpr int threads = 4;
    constexpr int frames = 5000;
    std::vector<std::thread> producers;
    // Stall the writer until every renderer has submitted all its frames.
    for (int i = 0; i < threads; ++i) {
        producers.emplace_back([&, i] {
            for (int j = 0; j < frames; ++j)
                CHECK(queue.push({true, std::to_string(j), std::to_string(i)}));
        });
    }
    for (auto& worker : producers) worker.join();
    const auto stats = queue.stats();
    CHECK(stats.replaced == threads * (frames - 1) && stats.queuedMessages == threads);
    std::vector<bool> seen(threads);
    for (int i = 0; i < threads; ++i) {
        const auto packet = take(queue);
        CHECK(packet.data == std::to_string(frames - 1));
        const auto id = std::stoul(packet.key);
        CHECK(id < threads && !seen[id]);
        seen[id] = true;
    }

    // Commands from each producer must remain ordered while pop runs concurrently.
    producers.clear();
    constexpr int commands = 200;
    std::thread writer([&] {
        std::vector<int> expected(threads);
        Packet packet;
        for (int i = 0; i < threads * commands; ++i) {
            CHECK(queue.pop(packet));
            const auto value = std::stoi(packet.data);
            CHECK(expected.at(value / commands)++ == value % commands);
        }
    });
    for (int i = 0; i < threads; ++i) {
        producers.emplace_back([&, i] {
            for (int j = 0; j < commands; ++j)
                CHECK(queue.push({false, std::to_string(i * commands + j), {}}));
        });
    }
    for (auto& worker : producers) worker.join();
    writer.join();
    CHECK(queue.stats().queuedBytes == 0 && queue.stats().queuedMessages == 0);
}

void shutdown() {
    SendQueue idle;
    std::promise<void> started;
    auto ready = started.get_future();
    auto reader = std::async(std::launch::async, [&] {
        Packet packet;
        started.set_value();
        return idle.pop(packet);
    });
    ready.wait();
    idle.close();
    CHECK(reader.wait_for(std::chrono::seconds(2)) == std::future_status::ready);
    CHECK(!reader.get());

    SendQueue busy;
    CHECK(busy.push({false, "cmd", {}}));
    CHECK(busy.push({true, "frame", "a"}));
    busy.close();
    busy.close();
    Packet packet;
    CHECK(!busy.pop(packet));
    CHECK(!busy.push({true, "late", "a"}));
    const auto s = busy.stats();
    CHECK(s.queuedMessages == 0 && s.queuedBytes == 0 && s.rejected == 1);
}
} // namespace

int main() {
    ordering();
    directFrames();
    externalFrames();
    recycleFrames();
    limits();
    concurrentProducers();
    shutdown();
    std::cout << "C++ send queue tests passed\n";
}
