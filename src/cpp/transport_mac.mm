#include "transport.hpp"
#include "send_queue.hpp"
#import <Foundation/Foundation.h>
#include <chrono>
#include <exception>
#include <memory>
#include <stdexcept>
#include <thread>

// A plugin's registration and settings must never follow an HTTP redirect
// away from the host's local WebSocket endpoint.
@interface MiraBoxLoopbackDelegate : NSObject <NSURLSessionTaskDelegate>
@end

@implementation MiraBoxLoopbackDelegate
- (void)URLSession:(NSURLSession*)session task:(NSURLSessionTask*)task
    willPerformHTTPRedirection:(NSHTTPURLResponse*)response newRequest:(NSURLRequest*)request
    completionHandler:(void (^)(NSURLRequest* _Nullable))completionHandler {
    completionHandler(nil);
}
@end

namespace mirabox::detail {
namespace {
using namespace std::chrono_literals;
constexpr std::size_t maxBytes = 16 * 1024 * 1024;

// Completion blocks can outlive the session on timeout/cancellation. They own
// this state, never the task, queue, user callbacks or the transport's stack.
struct State {
    std::mutex mutex;
    std::condition_variable changed;
    NSURLSessionWebSocketMessage* incoming = nil;
    // Do not retain NSError.userInfo, which may reference the URLSession task.
    NSString* error = nil;
    std::exception_ptr writerFailure;
    bool sent = false, stopped = false;
};

void writeOne(NSURLSessionWebSocketTask* socket, std::shared_ptr<State> state, std::shared_ptr<Packet> packet) {
    NSURLSessionWebSocketMessage* message;
    if (packet->binary) {
        // NSData borrows the wire buffer. Its deallocator owns the Packet,
        // including for cancellation while Foundation still references it.
        NSData* data = [[NSData alloc] initWithBytesNoCopy:packet->bytes() length:packet->size()
            deallocator:^(void*, NSUInteger) { (void)packet; }];
        message = [[NSURLSessionWebSocketMessage alloc] initWithData:data];
    } else {
        NSString* text = [[NSString alloc] initWithBytes:packet->bytes() length:packet->size()
                                                encoding:NSUTF8StringEncoding];
        if (!text) throw std::invalid_argument("WebSocket text is not UTF-8");
        message = [[NSURLSessionWebSocketMessage alloc] initWithString:text];
    }
    [socket sendMessage:message completionHandler:^(NSError* error) {
        (void)packet;
        NSString* reason = error.localizedDescription;
        std::lock_guard lock(state->mutex);
        if (state->stopped) return;
        if (error) state->error = reason;
        state->sent = true;
        state->changed.notify_all();
    }];
    std::unique_lock lock(state->mutex);
    if (!state->changed.wait_for(lock, 10s, [&] { return state->sent || state->stopped || state->error; }))
        throw std::runtime_error("WebSocket send timed out after 10s");
    state->sent = false;
}

NSURLSessionWebSocketMessage* readOne(NSURLSessionWebSocketTask* socket, std::shared_ptr<State> state,
                                      const std::function<int()>& tick) {
    // Only one receive is outstanding, even when RPC deadlines expire.
    [socket receiveMessageWithCompletionHandler:^(NSURLSessionWebSocketMessage* message, NSError* error) {
        NSString* reason = error.localizedDescription;
        std::lock_guard lock(state->mutex);
        if (state->stopped) return;
        if (error) state->error = reason;
        state->incoming = message;
        if (!message) state->stopped = true;
        state->changed.notify_all();
    }];
    for (;;) {
        const int ms = tick ? tick() : -1;
        std::unique_lock lock(state->mutex);
        const auto ready = [&] { return state->incoming || state->error || state->writerFailure || state->stopped; };
        if (ms < 0) state->changed.wait(lock, ready);
        else if (!state->changed.wait_for(lock, std::chrono::milliseconds(ms), ready)) continue;
        if (state->writerFailure) std::rethrow_exception(state->writerFailure);
        if (state->error) {
            NSString* reason = state->error;
            lock.unlock();
            const auto code = socket.closeCode;
            if (code == NSURLSessionWebSocketCloseCodeNormalClosure ||
                code == NSURLSessionWebSocketCloseCodeGoingAway ||
                code == NSURLSessionWebSocketCloseCodeNoStatusReceived) return nil;
            throw std::runtime_error(reason.UTF8String);
        }
        NSURLSessionWebSocketMessage* message = state->incoming;
        state->incoming = nil;
        return message;
    }
}
} // namespace

void runTransport(unsigned short port, SendQueue& queue, const std::function<void(const std::string&)>& receive,
                  const std::function<int()>& tick) {
    @autoreleasepool {
        auto state = std::make_shared<State>();
        NSString* url = [NSString stringWithFormat:@"ws://127.0.0.1:%u/", static_cast<unsigned>(port)];
        auto config = [NSURLSessionConfiguration ephemeralSessionConfiguration];
        config.connectionProxyDictionary = @{};
        NSURLSession* session = [NSURLSession sessionWithConfiguration:config
            delegate:[MiraBoxLoopbackDelegate new] delegateQueue:nil];
        NSURLSessionWebSocketTask* socket = [session webSocketTaskWithURL:[NSURL URLWithString:url]];
        socket.maximumMessageSize = maxBytes;
        std::thread writer;
        auto stop = [&] {
            {
                std::lock_guard lock(state->mutex);
                state->stopped = true;
                state->changed.notify_all();
            }
            queue.close();
            if (writer.joinable()) writer.join();
            [session invalidateAndCancel];
        };
        try {
            [socket resume];
            writer = std::thread([socket, state, &queue] {
                try {
                    Packet packet;
                    while (queue.pop(packet)) {
                        @autoreleasepool {
                            writeOne(socket, state, std::make_shared<Packet>(std::move(packet)));
                        }
                        std::lock_guard lock(state->mutex);
                        if (state->stopped || state->error) return;
                    }
                } catch (...) {
                    queue.close();
                    std::lock_guard lock(state->mutex);
                    state->writerFailure = std::current_exception();
                    state->changed.notify_all();
                }
            });
            for (;;) {
                @autoreleasepool {
                    auto message = readOne(socket, state, tick);
                    if (!message) break;
                    if (message.type != NSURLSessionWebSocketMessageTypeString) continue;
                    NSString* text = message.string;
                    const auto length = [text lengthOfBytesUsingEncoding:NSUTF8StringEncoding];
                    if (length > maxBytes) throw std::length_error("Host message exceeds 16 MiB");
                    receive(std::string(text.UTF8String, length));
                }
            }
        } catch (...) {
            stop();
            throw;
        }
        stop();
    }
}
} // namespace mirabox::detail
