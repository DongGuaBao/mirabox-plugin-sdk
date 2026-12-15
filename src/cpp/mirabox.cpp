#include "mirabox.hpp"
#include "send_queue.hpp"
#include "transport.hpp"
#ifdef _WIN32
#include <windows.h>
#include <shellapi.h>
#endif
#include <cstdio>
#include <string_view>
#include <algorithm>
#include <cctype>
#include <charconv>
#include <system_error>

namespace mirabox {
namespace {
constexpr size_t maxBytes = 16 * 1024 * 1024;

#ifdef _WIN32
void check(DWORD code) {
    if (code != ERROR_SUCCESS) throw std::system_error(code, std::system_category());
}

std::string utf8(const wchar_t* value) {
    const int length = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, value, -1, nullptr, 0, nullptr, nullptr);
    if (!length) check(GetLastError());
    std::string result(length, '\0');
    if (!WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, value, -1, result.data(), length, nullptr, nullptr))
        check(GetLastError());
    result.pop_back();
    return result;
}
#endif

void logFailure(const std::exception& error) {
#ifdef _WIN32
    OutputDebugStringA((std::string("MiraBox: ") + error.what() + "\n").c_str());
#else
    std::fprintf(stderr, "MiraBox: %s\n", error.what());
#endif
}

std::string actionType(const Json& payload) {
    auto type = payload.value("controller", "");
    std::transform(type.begin(), type.end(), type.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    if (type == "encoder" || type == "knob") return "Knob";
    if (type == "card") return "Card";
    const auto coordinates = payload.value("coordinates", Json::object());
    if (type == "keypad" && coordinates.is_object() && coordinates.value("row", 0) == -1 && coordinates.value("column", 0) == -1)
        return "touchBar";
    return "Keypad";
}
} // namespace

#ifdef _WIN32
int Plugin::run() {
    try {
        int count = 0;
        auto argv = CommandLineToArgvW(GetCommandLineW(), &count);
        if (!argv) check(GetLastError());
        std::unique_ptr<void, decltype(&LocalFree)> arguments(argv, LocalFree);
        std::vector<std::string> args;
        std::vector<const char*> pointers;
        for (int i = 0; i < count; ++i) args.push_back(utf8(argv[i]));
        for (const auto& arg : args) pointers.push_back(arg.c_str());
        return run(count, pointers.data());
    } catch (const std::exception& error) {
        logFailure(error);
        return 1;
    }
}
#endif

int Plugin::run(int count, const char* const* argv) {
    if (queue_) throw std::logic_error("Plugin is already running");
    try {
        auto option = [&](std::string_view key) -> std::string {
            for (int i = 1; i + 1 < count; ++i) {
                const std::string_view arg(argv[i]);
                if (std::equal(arg.begin(), arg.end(), key.begin(), key.end(), [](unsigned char a, unsigned char b) {
                    return std::tolower(a) == std::tolower(b);
                })) return argv[i + 1];
            }
            return {};
        };
        const auto portText = option("-port");
        unsigned short port = 0;
        const auto end = portText.data() + portText.size();
        const auto parsed = std::from_chars(portText.data(), end, port);
        uuid = option("-pluginUUID");
        const auto registration = option("-registerEvent");
        if (parsed.ec != std::errc() || parsed.ptr != end || !port || uuid.empty() || registration.empty())
            throw std::invalid_argument("Missing or invalid host arguments");
        const auto rawInfo = option("-info");
        info = rawInfo.empty() ? Json::object() : Json::parse(rawInfo);
        const auto version = info.value("application", Json::object()).value("version", "");
        int major = 0;
        std::from_chars(version.data(), version.data() + version.size(), major);
        isCraft = major >= 5;

        queue_ = std::make_shared<detail::SendQueue>();
        send({{"event", registration}, {"uuid", uuid}});
        getGlobalSettings();
        detail::runTransport(port, *queue_, [this](const std::string& message) {
            try { dispatch(Json::parse(message)); }
            catch (const std::exception& error) { logFailure(error); }
        }, [this] { return pollRpc(); });
        stopActions();
        return 0;
    } catch (const std::exception& error) {
        stopActions();
        logFailure(error);
        return 1;
    }
}

void Plugin::stopActions() {
    if (queue_) queue_->close();
    for (auto& item : instances_) {
        item.second->cancelRpc("Plugin connection closed");
        item.second->deactivate();
    }
    instances_.clear();
    queue_.reset();
}

void Plugin::dispatch(const Json& message) {
    const auto event = message.value("event", "");
    const auto empty = Json::object();
    const auto& payload = message.contains("payload") && message["payload"].is_object() ? message["payload"] : empty;
    if (event == "didReceiveGlobalSettings") {
        globalSettings = payload.contains("settings") && !payload["settings"].is_null() ? payload["settings"] : payload;
    } else if ((event == "deviceDidConnect" || event == "deviceDidDisconnect") &&
               message.contains("device") && message["device"].is_string()) {
        devices[message["device"].get<std::string>()] = event == "deviceDidConnect";
    }

    // Adapt one host event to both the plugin observer and its Action callback.
    struct HostEvent {
        const char* name;
        EventHandler Plugin::*observer;
        void (Action::*hook)(const Json&);
    };
    static constexpr HostEvent hooks[] = {
        {"deviceDidConnect", &Plugin::deviceDidConnect, &Action::deviceDidConnect},
        {"deviceDidDisconnect", &Plugin::deviceDidDisconnect, &Action::deviceDidDisconnect},
        {"applicationDidLaunch", &Plugin::applicationDidLaunch, &Action::applicationDidLaunch},
        {"applicationDidTerminate", &Plugin::applicationDidTerminate, &Action::applicationDidTerminate},
        {"systemDidWakeUp", &Plugin::systemDidWakeUp, &Action::systemDidWakeUp},
        {"didReceiveGlobalSettings", &Plugin::didReceiveGlobalSettings, &Action::didReceiveGlobalSettings},
        {"stopBackground", &Plugin::stopBackground, &Action::stopBackground},
        {"keyDownCord", &Plugin::keyDownCord, &Action::keyDownCord},
        {"keyUpCord", &Plugin::keyUpCord, &Action::keyUpCord},
        {"lockScreen", &Plugin::lockScreen, &Action::lockScreen},
        {"unLockScreen", &Plugin::unLockScreen, &Action::unLockScreen},
    };
    auto hook = &Action::onEvent;
    auto observe = [&](const EventHandler& callback) {
        if (!callback) return;
        try { callback(message); }
        catch (const std::exception& error) { logFailure(error); }
    };
    observe(onEvent);
    for (const auto& entry : hooks) {
        if (event != entry.name) continue;
        observe(this->*entry.observer);
        hook = entry.hook;
        break;
    }
    if (!message.contains("context") || message["context"].is_null() ||
        (event == "didReceiveGlobalSettings" && message["context"] == uuid)) {
        for (auto& entry : instances_) {
            try { ((*entry.second).*hook)(message); }
            catch (const std::exception& error) { logFailure(error); }
        }
        return;
    }
    const auto context = message.at("context").get<std::string>();
    if (context.empty()) return;
    const auto uuidValue = message.contains("action") && message["action"].is_string()
        ? message["action"].get<std::string>() : std::string{};
    if (event == "willAppear") {
        const auto factory = factories_.find(uuidValue.substr(uuidValue.rfind('.') + 1));
        if (factory == factories_.end()) return;
        auto found = instances_.find(context);
        if (found == instances_.end() || found->second->actionUuid != uuidValue) {
            auto next = factory->second();
            if (found != instances_.end()) {
                found->second->cancelRpc("Action replaced");
                found->second->deactivate();
            }
            found = instances_.insert_or_assign(context, std::move(next)).first;
        }
        auto& instance = found->second;
        instance->cancelRpc("Action reappeared");
        instance->plugin_ = this;
        instance->context = context;
        instance->device = message.value("device", "");
        instance->actionUuid = uuidValue;
        instance->actionType = actionType(payload);
        instance->activate();
    }
    auto found = instances_.find(context);
    if (found == instances_.end()) return;
    auto& action = *found->second;
    if (!uuidValue.empty() && action.actionUuid != uuidValue) return;
    if (event == "willAppear" || event == "didReceiveSettings") {
        action.settings = payload.contains("settings") && payload["settings"].is_object() ? payload["settings"] : empty;
        if (event == "willAppear") action.willAppear(message);
        else action.didReceiveSettings(message);
    } else if (event == "deleteAction" || (isCraft && event == "willDisappear")) {
        action.cancelRpc("Action removed");
        action.deactivate();
        auto removed = std::move(found->second);
        instances_.erase(found);
        if (event == "deleteAction") removed->deleteAction(message);
        else removed->willDisappear(message);
    } else if (event == "willDisappear") {
        action.cancelRpc("Action hidden");
        action.deactivate();
        action.willDisappear(message);
    } else if (event == "sendToPlugin") {
        if (!action.handleRpc(payload)) action.sendToPlugin(message);
    }
    else if (event == "keyDown") action.keyDown(message);
    else if (event == "keyUp") action.keyUp(message);
    else if (event == "dialDown") action.dialDown(message);
    else if (event == "dialUp") action.dialUp(message);
    else if (event == "dialRotate") action.dialRotate(message);
    else if (event == "touchTap") action.touchTap(message);
    else if (event == "touchEvent") action.touchEvent(message);
    else if (event == "titleParametersDidChange") action.titleParametersDidChange(message);
    else if (event == "propertyInspectorDidAppear") action.propertyInspectorDidAppear(message);
    else if (event == "propertyInspectorDidDisappear" || event == "propertyInspectorDisappear") {
        action.cancelRpc("Property inspector closed");
        action.propertyInspectorDidDisappear(message);
    }
    else if (event == "unRegistrationScreenSaver" || event == "unRegistrationScreenSaverEvent")
        action.unRegistrationScreenSaverEvent(message);
    else (action.*hook)(message);
}

void Plugin::send(const Json& message) const {
    auto text = message.dump();
    if (text.size() > maxBytes) throw std::length_error("Message exceeds 16 MiB");
    if (!queue_ || !queue_->push({false, std::move(text), {}}))
        throw std::runtime_error("MiraBox connection closed or command queue full");
}

SendStats Plugin::sendStats() const {
    if (!queue_) return {};
    const auto s = queue_->stats();
    return {s.queuedBytes, s.queuedMessages, s.replaced, s.rejected, s.evicted};
}

void Plugin::getGlobalSettings() const {
    Json message = {{"event", "getGlobalSettings"}};
    if (!isCraft) message["context"] = uuid;
    send(message);
}

void Plugin::setGlobalSettings(const Json& value) {
    Json message = {{"event", "setGlobalSettings"}, {"payload", value}};
    if (!isCraft) message["context"] = uuid;
    send(message);
    globalSettings = value;
}

bool Action::isCraft() const { return plugin_->isCraft; }

void Action::send(const std::string& event, const Json& payload) const {
    plugin_->send({{"event", event}, {"context", context}, {"payload", payload}});
}

void Action::setTitle(const std::string& title) const { send("setTitle", {{"target", 0}, {"title", title}}); }
void Action::showOk() const { plugin_->send({{"event", "showOk"}, {"context", context}}); }
void Action::showAlert() const { plugin_->send({{"event", "showAlert"}, {"context", context}}); }
void Action::setState(unsigned state) const {
    // Clearing the previous image is part of setState and must never be coalesced.
    send("setImage", {{"target", 0}, {"image", ""}});
    send("setState", {{"state", state}});
}

void Action::setSettings(const Json& value) {
    send("setSettings", value);
    settings = value;
}

void Action::sendToPropertyInspector(const Json& payload) const {
    plugin_->send({{"event", "sendToPropertyInspector"}, {"context", context}, {"action", actionUuid}, {"payload", payload}});
}

Json Action::onRpc(const std::string& method, const Json&) {
    throw std::invalid_argument("Unknown RPC method: " + method);
}
} // namespace mirabox
