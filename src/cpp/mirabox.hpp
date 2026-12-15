#pragma once
#include "frame_buffer.hpp"
#include <nlohmann/json.hpp>
#include <chrono>
#include <cstdint>
#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

namespace mirabox {
using Json = nlohmann::json;
using Bytes = std::vector<unsigned char>;
class Plugin;
namespace detail { class SendQueue; class RenderLoop; struct RpcChannel; }

struct RpcResult {
    Json value;
    std::optional<std::string> error;
    explicit operator bool() const { return !error; }
    static RpcResult success(Json value = nullptr) { return {std::move(value), std::nullopt}; }
    static RpcResult failure(std::string message) { return {nullptr, std::move(message)}; }
};
using RpcCallback = std::function<void(RpcResult)>;

struct SendStats {
    std::size_t queuedBytes, queuedMessages, replaced, rejected, evicted;
};

// Copy on the host thread, then submit frames from any thread. A hidden
// action's old sink remains revoked even if its context is reused.
class FrameSink {
    friend class Action;
    struct State;
    std::shared_ptr<State> state_;
    void revoke();
    FrameBuffer prepareRGBA(unsigned width, unsigned height, const FrameStorage* storage) const;
    FrameBuffer prepareBlob(std::size_t capacity, const std::string& mime, const FrameStorage* storage) const;
public:
    bool setImage(const std::string& dataUrl) const;
    bool setSvg(const std::string& svg) const;
    bool setImageRGBA(const Bytes& pixels, unsigned width, unsigned height) const;
    bool setImageBlob(const Bytes& bytes, const std::string& mime) const;
    // Fill the returned payload directly, then transfer ownership to submit().
    FrameBuffer acquireRGBA(unsigned width, unsigned height) const;
    FrameBuffer acquireBlob(std::size_t capacity, const std::string& mime) const;
    // Attach existing writable memory. Keep the payload immutable from submit
    // until the last shared owner releases it, possibly on another thread.
    FrameBuffer wrapRGBA(unsigned width, unsigned height, const FrameStorage& storage) const;
    FrameBuffer wrapBlob(const std::string& mime, const FrameStorage& storage) const;
    bool submit(FrameBuffer frame) const;
};

using RenderCallback = std::function<void(const FrameSink&, std::uint64_t)>;

class Action {
    friend class Plugin;
    Plugin* plugin_ = nullptr;
    FrameSink sink_;
    std::unique_ptr<detail::RenderLoop> renderer_;
    std::shared_ptr<detail::RpcChannel> rpc_;
    bool cancelling_ = false;
    void cancelRpc(const char* reason);
    bool handleRpc(const Json& payload);
    void activate();
    void deactivate();
public:
    Action();
    virtual ~Action();
    FrameSink frameSink() const { return sink_; }
    // Start and stop on the host thread. Capture immutable settings by value.
    void startRendering(unsigned fps, RenderCallback render);
    void stopRendering();
    std::string context, actionUuid, device, actionType;
    Json settings = Json::object();
    bool isCraft() const;
    Plugin& plugin() const { return *plugin_; }
    void setTitle(const std::string& title) const;
    void setState(unsigned state) const;
    void showOk() const;
    void showAlert() const;
    void setImage(const std::string& dataUrl) const;
    void setSvg(const std::string& svg) const;
    void setImageRGBA(const Bytes& pixels, unsigned width, unsigned height) const;
    void setImageBlob(const Bytes& bytes, const std::string& mime) const;
    void setSettings(const Json& value);
    void getSettings() const;
    void saveSettings() const;
    void registrationScreenSaverEvent() const;
    void triggerKey(const Json& keyList) const;
    void sendToPropertyInspector(const Json& payload) const;
    void send(const std::string& event, const Json& payload) const;

    virtual void willAppear(const Json&) {}
    virtual void didReceiveSettings(const Json&) {}
    virtual void willDisappear(const Json&) {}
    virtual void deleteAction(const Json&) {}
    virtual void sendToPlugin(const Json&) {}
    virtual void keyDown(const Json&) {}
    virtual void keyUp(const Json&) {}
    virtual void dialDown(const Json&) {}
    virtual void dialUp(const Json&) {}
    virtual void dialRotate(const Json&) {}
    virtual void touchTap(const Json&) {}
    virtual void touchEvent(const Json&) {}
    virtual void titleParametersDidChange(const Json&) {}
    virtual void propertyInspectorDidAppear(const Json&) {}
    virtual void propertyInspectorDidDisappear(const Json&) {}
    // Preserve onEvent for existing actions that handled broadcasts there.
    virtual void deviceDidConnect(const Json& event) { onEvent(event); }
    virtual void deviceDidDisconnect(const Json& event) { onEvent(event); }
    virtual void applicationDidLaunch(const Json& event) { onEvent(event); }
    virtual void applicationDidTerminate(const Json& event) { onEvent(event); }
    virtual void systemDidWakeUp(const Json& event) { onEvent(event); }
    virtual void didReceiveGlobalSettings(const Json& event) { onEvent(event); }
    virtual void stopBackground(const Json& event) { onEvent(event); }
    virtual void keyDownCord(const Json& event) { onEvent(event); }
    virtual void keyUpCord(const Json& event) { onEvent(event); }
    virtual void lockScreen(const Json& event) { onEvent(event); }
    virtual void unLockScreen(const Json& event) { onEvent(event); }
    virtual void unRegistrationScreenSaverEvent(const Json& event) { onEvent(event); }
    virtual void onEvent(const Json&) {}
    virtual Json onRpc(const std::string& method, const Json& args);
    // Override to reply later. The one-shot reply may be moved to a worker.
    virtual void onRpcAsync(const std::string& method, const Json& args, RpcCallback reply);
    void callPropertyInspector(const std::string& method, Json args, RpcCallback callback,
                               std::chrono::milliseconds timeout = std::chrono::seconds(10));
};

class Plugin {
    friend class Action;
    std::unordered_map<std::string, std::function<std::unique_ptr<Action>()>> factories_;
    std::unordered_map<std::string, std::unique_ptr<Action>> instances_;
    std::shared_ptr<detail::SendQueue> queue_;
    void dispatch(const Json& message);
    void stopActions();
    std::chrono::steady_clock::time_point nextRpc_ = std::chrono::steady_clock::time_point::max();
    int pollRpc();
public:
    bool isCraft = false;
    std::string uuid;
    Json info, globalSettings = Json::object();
    std::unordered_map<std::string, bool> devices;
    using EventHandler = std::function<void(const Json&)>;
    EventHandler onEvent;
    EventHandler deviceDidConnect, deviceDidDisconnect;
    EventHandler applicationDidLaunch, applicationDidTerminate, systemDidWakeUp;
    EventHandler didReceiveGlobalSettings, stopBackground;
    EventHandler keyDownCord, keyUpCord, lockScreen, unLockScreen;
    template<class T> void regActionClass(const std::string& name) {
        factories_[name] = [] { return std::make_unique<T>(); };
    }
    void send(const Json& message) const;
    SendStats sendStats() const;
    void getGlobalSettings() const;
    void getSettings(const std::string& context = {}) const;
    void logMessage(const std::string& text) const;
    void openUrl(const std::string& url) const;
    void switchToProfile(const std::string& device, std::optional<std::string> profile = {},
                         std::optional<int> page = {}) const;
    void lightControl(const Json& options) const;
    void setBackground(const std::string& device, const std::string& image, bool clearIcon = false) const;
    void sendStopBackground(const std::string& device) const;
    void registrationScreenSaverEvent(const std::string& context, const std::string& device) const;
    void setGlobalSettings(const Json& settings);
#ifdef _WIN32
    int run();
#endif
    int run(int argc, const char* const* argv);
};
} // namespace mirabox
