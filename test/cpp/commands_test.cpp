#include <mirabox.hpp>
#include <stdexcept>

using mirabox::Json;

class Commands final : public mirabox::Action {
    void sendToPlugin(const Json&) override {
        settings["count"] = 2;
        saveSettings();
        if (isCraft()) {
            plugin().lightControl({{"active", true}, {"effectStyle", "glow"}, {"effectOpacity", 0.6}});
            plugin().lightControl({{"active", false}});
            try { plugin().lightControl({{"active", "invalid"}}); }
            catch (const std::invalid_argument&) { showOk(); }
            return;
        }
        getSettings();
        plugin().getSettings();
        plugin().logMessage("日志");
        plugin().openUrl("https://example.com/");
        plugin().switchToProfile(device, "Demo", 1);
        plugin().switchToProfile(device);
        plugin().setBackground(device, "demo", true);
        plugin().sendStopBackground(device);
        registrationScreenSaverEvent();
        triggerKey(Json::array({{{"key", 179}, {"downUp", 1}}}));
        try { triggerKey(Json::array({{{"key", 179}, {"downUp", 2}}})); }
        catch (const std::invalid_argument&) { setTitle("invalid-key"); }
        try { plugin().switchToProfile(device, "Demo", 0); }
        catch (const std::invalid_argument&) { showOk(); }
    }

    void deviceDidConnect(const Json&) override { setTitle("connected"); }
    void deviceDidDisconnect(const Json&) override { setTitle("disconnected"); }
    void didReceiveGlobalSettings(const Json&) override { setTitle(plugin().globalSettings.at("label")); }
    void unRegistrationScreenSaverEvent(const Json&) override { setTitle("screensaver"); }
    void propertyInspectorDidDisappear(const Json&) override { setTitle("pi-hidden"); }
    void stopBackground(const Json&) override { setTitle("stop"); }
    void onEvent(const Json& msg) override { setTitle(msg.at("event")); }
};

int main(int argc, char** argv) {
    mirabox::Plugin plugin;
    plugin.regActionClass<Commands>("commands");
    plugin.deviceDidConnect = plugin.deviceDidDisconnect = [&](const Json& msg) {
        plugin.logMessage(plugin.devices.at(msg.at("device")) ? "online" : "offline");
    };
    plugin.didReceiveGlobalSettings = [&](const Json&) { plugin.logMessage(plugin.globalSettings.at("label")); };
    plugin.stopBackground = [&](const Json&) { plugin.logMessage("stopped"); };
    const auto report = [&](const Json& msg) { plugin.logMessage(msg.at("event")); };
    plugin.applicationDidLaunch = plugin.applicationDidTerminate = report;
    plugin.keyDownCord = plugin.keyUpCord = report;
    plugin.lockScreen = plugin.unLockScreen = report;
    plugin.systemDidWakeUp = [](const Json&) { throw std::runtime_error("observer failed"); };
#ifdef _WIN32
    (void)argc;
    (void)argv;
    return plugin.run();
#else
    return plugin.run(argc, argv);
#endif
}
