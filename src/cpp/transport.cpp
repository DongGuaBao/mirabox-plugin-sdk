#include "transport.hpp"
#include "send_queue.hpp"
#include <windows.h>
#include <winhttp.h>
#include <chrono>
#include <memory>
#include <system_error>
#include <thread>

namespace mirabox::detail {
namespace {
using namespace std::chrono_literals;
using Handle = std::unique_ptr<void, decltype(&WinHttpCloseHandle)>;

void check(DWORD code) {
    if (code) throw std::system_error(code, std::system_category());
}

Handle handle(HINTERNET value) {
    if (!value) check(GetLastError());
    return Handle(value, WinHttpCloseHandle);
}

// Both the callback context and the I/O buffers must outlive HANDLE_CLOSING,
// including when closing the async handle to cancel an outstanding operation.
class AsyncHandle {
    Handle handle_{nullptr, WinHttpCloseHandle};
    std::mutex mutex_;
    std::condition_variable changed_;
    DWORD completed_ = 0, error_ = 0;
    bool stopping_ = false;
    WINHTTP_WEB_SOCKET_STATUS read_{};

    static void CALLBACK status(HINTERNET, DWORD_PTR cookie, DWORD event, void* data, DWORD) {
        if (!cookie) return;
        auto& self = *reinterpret_cast<AsyncHandle*>(cookie);
        std::lock_guard lock(self.mutex_);
        if (event == WINHTTP_CALLBACK_STATUS_REQUEST_ERROR)
            self.error_ = static_cast<WINHTTP_ASYNC_RESULT*>(data)->dwError;
        if (event == WINHTTP_CALLBACK_STATUS_READ_COMPLETE)
            self.read_ = *static_cast<WINHTTP_WEB_SOCKET_STATUS*>(data);
        self.completed_ |= event;
        self.changed_.notify_all();
    }
public:
    DWORD_PTR cookie() { return reinterpret_cast<DWORD_PTR>(this); }
    HINTERNET get() const { return handle_.get(); }

    void attach(Handle value) {
        DWORD_PTR context = cookie();
        if (!WinHttpSetOption(value.get(), WINHTTP_OPTION_CONTEXT_VALUE, &context, sizeof(context))) check(GetLastError());
        if (WinHttpSetStatusCallback(value.get(), status, WINHTTP_CALLBACK_FLAG_ALL_NOTIFICATIONS, 0)
                == WINHTTP_INVALID_STATUS_CALLBACK) check(GetLastError());
        handle_ = std::move(value);
    }

    ~AsyncHandle() {
        if (!handle_) return;
        handle_.reset();
        std::unique_lock lock(mutex_);
        changed_.wait(lock, [&] { return completed_ & WINHTTP_CALLBACK_STATUS_HANDLE_CLOSING; });
    }

    void wait(DWORD event, std::chrono::milliseconds timeout = 10s) {
        std::unique_lock lock(mutex_);
        const auto done = [&] { return error_ || (completed_ & event) || stopping_; };
        if (timeout == 0ms) changed_.wait(lock, done);
        else if (!changed_.wait_for(lock, timeout, done)) error_ = ERROR_TIMEOUT;
        check(error_);
        if (!(completed_ & event)) check(ERROR_OPERATION_ABORTED);
        completed_ &= ~event;
    }

    WINHTTP_WEB_SOCKET_STATUS receive(char* buffer, DWORD capacity, const std::function<int()>& tick) {
        check(WinHttpWebSocketReceive(get(), buffer, capacity, nullptr, nullptr));
        for (;;) {
            const int ms = tick();
            std::unique_lock lock(mutex_);
            const auto done = [&] { return error_ || (completed_ & WINHTTP_CALLBACK_STATUS_READ_COMPLETE) || stopping_; };
            if (ms < 0) changed_.wait(lock, done);
            else if (!changed_.wait_for(lock, std::chrono::milliseconds(ms), done)) continue;
            check(error_);
            if (stopping_) check(ERROR_OPERATION_ABORTED);
            completed_ &= ~WINHTTP_CALLBACK_STATUS_READ_COMPLETE;
            return read_;
        }
    }

    void stop(DWORD error = 0) {
        std::lock_guard lock(mutex_);
        if (error) error_ = error;
        stopping_ = true;
        changed_.notify_all();
    }

    // Called only once both I/O loops have ended. If a send is pending, close
    // the async handle directly instead of waiting for the peer to resume.
    void finish() {
        {
            std::lock_guard lock(mutex_);
            if (error_) return;
            stopping_ = false;
        }
        if (WinHttpWebSocketClose(get(), 1000, nullptr, 0) == NO_ERROR) {
            try { wait(WINHTTP_CALLBACK_STATUS_CLOSE_COMPLETE, 1s); }
            catch (const std::system_error&) { /* Destructor cancels an unacknowledged close. */ }
        }
    }
};

void connect(HINTERNET connection, AsyncHandle& socket) {
    AsyncHandle request;
    request.attach(handle(WinHttpOpenRequest(connection, L"GET", L"/", nullptr, nullptr, nullptr, 0)));
    if (!WinHttpSetOption(request.get(), WINHTTP_OPTION_UPGRADE_TO_WEB_SOCKET, nullptr, 0) ||
        !WinHttpSendRequest(request.get(), nullptr, 0, nullptr, 0, 0, request.cookie())) check(GetLastError());
    request.wait(WINHTTP_CALLBACK_STATUS_SENDREQUEST_COMPLETE);
    if (!WinHttpReceiveResponse(request.get(), nullptr)) check(GetLastError());
    request.wait(WINHTTP_CALLBACK_STATUS_HEADERS_AVAILABLE);
    DWORD status = 0, size = sizeof(status);
    if (!WinHttpQueryHeaders(request.get(), WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                             nullptr, &status, &size, nullptr)) check(GetLastError());
    if (status != 101) throw std::runtime_error("Host rejected WebSocket upgrade");
    socket.attach(handle(WinHttpWebSocketCompleteUpgrade(request.get(), socket.cookie())));
}
} // namespace

void runTransport(unsigned short port, SendQueue& queue, const std::function<void(const std::string&)>& receive,
                  const std::function<int()>& tick) {
    auto session = handle(WinHttpOpen(L"MiraBox Plugin", WINHTTP_ACCESS_TYPE_NO_PROXY, nullptr, nullptr, WINHTTP_FLAG_ASYNC));
    auto connection = handle(WinHttpConnect(session.get(), L"127.0.0.1", port, 0));
    char buffer[16384];
    Packet packet;
    AsyncHandle socket;
    connect(connection.get(), socket);

    std::thread writer([&] {
        try {
            while (queue.pop(packet)) {
                const auto type = packet.binary ? WINHTTP_WEB_SOCKET_BINARY_MESSAGE_BUFFER_TYPE
                                                : WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE;
                check(WinHttpWebSocketSend(socket.get(), type, packet.bytes(), static_cast<DWORD>(packet.size())));
                socket.wait(WINHTTP_CALLBACK_STATUS_WRITE_COMPLETE);
                packet = {};
            }
        } catch (const std::system_error& error) {
            queue.close();
            socket.stop(static_cast<DWORD>(error.code().value()));
        }
    });

    auto stop = [&] {
        queue.close();
        socket.stop();
        writer.join();
    };
    try {
        std::string message;
        for (;;) {
            const auto frame = socket.receive(buffer, sizeof(buffer), tick);
            const auto type = frame.eBufferType;
            if (type == WINHTTP_WEB_SOCKET_CLOSE_BUFFER_TYPE) break;
            if (type != WINHTTP_WEB_SOCKET_UTF8_FRAGMENT_BUFFER_TYPE && type != WINHTTP_WEB_SOCKET_UTF8_MESSAGE_BUFFER_TYPE) continue;
            if (message.size() + frame.dwBytesTransferred > 16 * 1024 * 1024)
                throw std::length_error("Host message exceeds 16 MiB");
            message.append(buffer, frame.dwBytesTransferred);
            if (type == WINHTTP_WEB_SOCKET_UTF8_FRAGMENT_BUFFER_TYPE) continue;
            receive(message);
            message.clear();
        }
    } catch (...) {
        stop();
        throw;
    }
    stop();
    socket.finish();
}
} // namespace mirabox::detail
