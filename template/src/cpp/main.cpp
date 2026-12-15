#include <mirabox.hpp>
#ifdef _WIN32
#include <windows.h>
#endif
#include <algorithm>
#include <cctype>
#include <cmath>

using mirabox::Json;

class ColorAction final : public mirabox::Action {
    int width = 144, height = 144;
    std::string animatedColor;

    std::string color() const {
        const auto value = settings.find("color");
        if (value != settings.end() && value->is_string()) {
            const auto text = value->get<std::string>();
            if (text.size() == 7 && text[0] == '#' &&
                std::all_of(text.begin() + 1, text.end(), [](unsigned char c) { return std::isxdigit(c); }))
                return text;
        }
        return "#36a5e1";
    }

    void draw(const Json& size) {
        if (size.is_object()) {
            const auto w = size.value("width", 0);
            const auto h = size.value("height", 0);
            if (w > 0 && h > 0) {
                width = w;
                height = h;
            }
        }
        const auto rgb = std::stoul(color().substr(1), nullptr, 16);
        const auto background = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"" + std::to_string(width) +
               "\" height=\"" + std::to_string(height) + "\"><rect width=\"100%\" height=\"100%\" fill=\"rgb(" +
               std::to_string(rgb >> 16) + "," + std::to_string((rgb >> 8) & 255) + "," +
               std::to_string(rgb & 255) + ")\"/>";

        // The PI's existing "enabled" switch opts into a 30 FPS preview.
        // Capture the prepared SVG by value. The worker never reads this Action.
        if (settings.contains("enabled") && settings["enabled"] == true) {
            if (animatedColor == background) return;
            startRendering(30, [background](const mirabox::FrameSink& output, std::uint64_t frame) {
                const auto x = 45.0 - 45.0 * std::cos((frame % 90) * 6.283185307 / 90.0);
                output.setSvg(background + "<rect x=\"" + std::to_string(x) +
                    "%\" y=\"40%\" width=\"10%\" height=\"20%\" fill=\"white\"/></svg>");
            });
            animatedColor = background;
        } else {
            stopRendering();
            animatedColor.clear();
            setSvg(background + "</svg>");
        }
    }

    void willAppear(const Json& event) override {
        animatedColor.clear();
        didReceiveSettings(event);
    }
    void didReceiveSettings(const Json& event) override {
        draw(isCraft() ? settings.value("ActionGeometry", Json::object()) : event.at("payload"));
    }

    void sendToPlugin(const Json& event) override {
        const auto& payload = event.at("payload");
        if (isCraft() && payload.contains("size")) draw(payload.at("size"));
    }

    Json onRpc(const std::string& method, const Json& args) override {
        if (method == "getColor") return color();
        return Action::onRpc(method, args);
    }

    void onRpcAsync(const std::string& method, const Json& args, mirabox::RpcCallback reply) override {
        // PI -> Action -> PI. A deferred reply keeps the host event loop free.
        if (method == "readInspectorColor")
            callPropertyInspector("readColor", Json::array(), std::move(reply), std::chrono::seconds(2));
        else Action::onRpcAsync(method, args, std::move(reply));
    }
};

#ifdef _WIN32
int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
#else
int main(int argc, char** argv) {
#endif
    mirabox::Plugin plugin;
    plugin.regActionClass<ColorAction>("action1");
#ifdef _WIN32
    return plugin.run();
#else
    return plugin.run(argc, argv);
#endif
}
