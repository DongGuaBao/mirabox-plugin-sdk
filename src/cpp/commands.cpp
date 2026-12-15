#include "mirabox.hpp"
#include <stdexcept>

namespace mirabox {

void Action::getSettings() const {
    plugin().getSettings(context);
}

void Action::saveSettings() const {
    send("setSettings", settings);
}

void Action::registrationScreenSaverEvent() const {
    plugin().registrationScreenSaverEvent(context, device);
}

void Action::triggerKey(const Json& keyList) const {
    if (isCraft() || !keyList.is_array())
        throw std::invalid_argument("Expected a StreamDock key list");
    for (const auto& item : keyList) {
        if (!item.contains("key") || !item.at("key").is_number_integer() ||
            !item.contains("downUp") || !item.at("downUp").is_number_integer() ||
            (item.at("downUp") != 0 && item.at("downUp") != 1))
            throw std::invalid_argument("Expected integer key and downUp of 0 or 1");
    }
    send("triggerKey", {{"keyList", keyList}});
}

void Plugin::getSettings(const std::string& context) const {
    send({{"event", "getSettings"}, {"context", context.empty() ? uuid : context}});
}

void Plugin::logMessage(const std::string& text) const {
    send({{"event", "logMessage"}, {"payload", {{"message", text}}}});
}

void Plugin::openUrl(const std::string& url) const {
    send({{"event", "openUrl"}, {"payload", {{"url", url}}}});
}

void Plugin::switchToProfile(const std::string& device, std::optional<std::string> profile,
                             std::optional<int> page) const {
    if (page && *page < 1) throw std::invalid_argument("Profile pages start at 1");
    Json payload = Json::object();
    if (profile) payload["profile"] = *profile;
    if (page) payload["page"] = *page;
    send({{"event", "switchToProfile"}, {"context", uuid}, {"device", device}, {"payload", payload}});
}

void Plugin::lightControl(const Json& options) const {
    if (!isCraft || !options.contains("active") || !options.at("active").is_boolean())
        throw std::invalid_argument("Expected Craft lightControl options with boolean active");
    send({{"event", "lightControl"}, {"payload", options}});
}

void Plugin::setBackground(const std::string& device, const std::string& image, bool clearIcon) const {
    send({{"event", "setBackground"}, {"device", device}, {"payload", {{"image", image}, {"clearIcon", clearIcon}}}});
}

void Plugin::sendStopBackground(const std::string& device) const {
    send({{"event", "stopBackground"}, {"device", device}, {"payload", {{"clearIcon", true}}}});
}

void Plugin::registrationScreenSaverEvent(const std::string& context, const std::string& device) const {
    send({{"event", "registrationScreenSaverEvent"}, {"device", device}, {"context", context}});
}

} // namespace mirabox
