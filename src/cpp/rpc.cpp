#include "mirabox.hpp"
#include "send_queue.hpp"
#include <algorithm>
#include <atomic>
#include <cstdio>
#include <limits>
#include <random>
#include <utility>

namespace mirabox {
namespace {
using Clock = std::chrono::steady_clock;
using Millis = std::chrono::milliseconds;

std::string nextId() {
    static const auto channel = std::to_string(std::random_device{}());
    static std::atomic<std::uint64_t> sequence{0};
    return channel + ":" + std::to_string(++sequence);
}

void deliver(RpcCallback callback, RpcResult result) {
    try { callback(std::move(result)); }
    catch (...) { std::fputs("MiraBox: RPC callback failed\n", stderr); }
}
} // namespace

struct detail::RpcChannel {
    struct Pending {
        Clock::time_point deadline;
        RpcCallback callback;
    };
    // Only the host thread modifies pending. The queue checks active at enqueue.
    std::unordered_map<std::string, Pending> pending;
    std::atomic<bool> active{true};
};

void Action::callPropertyInspector(const std::string& method, Json args, RpcCallback callback, Millis timeout) {
    if (method.empty() || !args.is_array() || !callback || timeout.count() < 0 ||
        timeout.count() > std::numeric_limits<int>::max())
        throw std::invalid_argument("Expected method, argument array, callback and valid RPC timeout");
    if (cancelling_ || !sink_.state_) throw std::logic_error("Action is inactive");
    if (!rpc_) rpc_ = std::make_shared<detail::RpcChannel>();
    if (rpc_->pending.size() >= 1024) throw std::length_error("Too many pending PI calls");
    const auto id = nextId();
    const auto deadline = Clock::now() + timeout;
    rpc_->pending.emplace(id, detail::RpcChannel::Pending{deadline, std::move(callback)});
    try {
        sendToPropertyInspector({{"__rpc_call", true}, {"__callId", id}, {"method", method}, {"args", std::move(args)}});
        plugin_->nextRpc_ = std::min(plugin_->nextRpc_, deadline);
    } catch (...) {
        rpc_->pending.erase(id);
        throw;
    }
}

void Action::cancelRpc(const char* reason) {
    auto channel = std::move(rpc_);
    if (!channel) return;
    channel->active = false;
    cancelling_ = true;
    for (auto& item : channel->pending)
        deliver(std::move(item.second.callback), RpcResult::failure(reason));
    cancelling_ = false;
}

int Plugin::pollRpc() {
    const auto now = Clock::now();
    if (now >= nextRpc_) {
        nextRpc_ = Clock::time_point::max();
        std::vector<RpcCallback> expired;
        for (auto& item : instances_) {
            auto& channel = item.second->rpc_;
            if (!channel) continue;
            for (auto it = channel->pending.begin(); it != channel->pending.end();) {
                if (it->second.deadline <= now) {
                    expired.push_back(std::move(it->second.callback));
                    it = channel->pending.erase(it);
                } else {
                    nextRpc_ = std::min(nextRpc_, it->second.deadline);
                    ++it;
                }
            }
        }
        for (auto& callback : expired)
            deliver(std::move(callback), RpcResult::failure("Property inspector RPC timed out"));
    }
    if (nextRpc_ == Clock::time_point::max()) return -1;
    return static_cast<int>(std::max<Millis::rep>(0, std::chrono::ceil<Millis>(nextRpc_ - Clock::now()).count()));
}

bool Action::handleRpc(const Json& payload) {
    if (payload.value("__rpc_result", false)) {
        if (!rpc_ || !payload.contains("__callId") || !payload["__callId"].is_string()) return true;
        auto entry = rpc_->pending.extract(payload["__callId"].get<std::string>());
        if (entry.empty()) return true; // Duplicate, expired or addressed to a different context.
        RpcResult result;
        if (Clock::now() >= entry.mapped().deadline) result = RpcResult::failure("Property inspector RPC timed out");
        else if (payload.contains("error") && !payload["error"].is_null()) {
            const auto& error = payload["error"];
            result = RpcResult::failure(error.is_string() ? error.get<std::string>() : error.dump());
        } else result = RpcResult::success(payload.value("result", Json(nullptr)));
        deliver(std::move(entry.mapped().callback), std::move(result));
        return true;
    }
    if (!payload.value("__rpc_call", false)) return false;
    if (!payload.contains("__callId")) return true;
    if (!rpc_) rpc_ = std::make_shared<detail::RpcChannel>();
    // No Action or Plugin pointers cross the worker boundary.
    RpcCallback reply = [channel = std::weak_ptr<detail::RpcChannel>(rpc_),
                         output = std::weak_ptr<detail::SendQueue>(plugin_->queue_),
                         once = std::make_shared<std::atomic<bool>>(false),
                         id = payload.at("__callId"), key = context, uuid = actionUuid](RpcResult result) {
        const auto state = channel.lock();
        const auto queue = output.lock();
        if (!state || !queue || once->exchange(true)) return;
        Json response = {{"__rpc_result", true}, {"__callId", id}};
        if (result.error) response["error"] = *result.error;
        else response["result"] = std::move(result.value);
        Json message = {{"event", "sendToPropertyInspector"}, {"action", uuid}, {"context", key},
                        {"payload", std::move(response)}};
        auto text = message.dump(-1, ' ', false, Json::error_handler_t::replace);
        if (!queue->push({false, std::move(text), {}}, &state->active) && state->active)
            std::fputs("MiraBox: RPC reply queue unavailable\n", stderr);
    };
    try {
        auto args = payload.value("args", Json::array());
        if (!args.is_array()) throw std::invalid_argument("RPC arguments must be an array");
        onRpcAsync(payload.at("method").get<std::string>(), args, reply);
    } catch (const std::exception& error) { reply(RpcResult::failure(error.what())); }
    catch (...) { reply(RpcResult::failure("RPC handler failed")); }
    return true;
}

void Action::onRpcAsync(const std::string& method, const Json& args, RpcCallback reply) {
    reply(RpcResult::success(onRpc(method, args)));
}
} // namespace mirabox
