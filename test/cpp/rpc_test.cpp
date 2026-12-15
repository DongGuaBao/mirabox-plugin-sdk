#include <mirabox.hpp>
#include <algorithm>
#include <cstdio>
using namespace mirabox;

namespace {
FrameBuffer retained;
RpcCallback late;
class TestAction final : public Action {
    void sendToPlugin(const Json& event) override {
        const auto& payload = event.at("payload");
        const auto label = payload.at("label").get<std::string>();
        callPropertyInspector("readValue", Json::array({label}), [this, label](RpcResult result) {
            if (label == "disconnect") {
                if (result || result.error->find("closed") == std::string::npos) std::abort();
                std::puts("cancelled-on-close");
                return;
            }
            sendToPropertyInspector({{"label", label}, {"answer", result.value},
                {"error", result.error.value_or("")}});
        }, std::chrono::milliseconds(payload.value("timeout", 5000)));
    }

    void onRpcAsync(const std::string& method, const Json& args, RpcCallback reply) override {
        if (method == "defer") late = std::move(reply);
        else if (method == "release") {
            late(RpcResult::success(1));
            late(RpcResult::success(2));
            reply(RpcResult::success("done"));
        } else if (method == "nested") {
            callPropertyInspector("readValue", args, std::move(reply));
        } else if (method == "retain") {
            retained = frameSink().acquireRGBA(2, 1);
            if (retained) std::fill_n(retained.data(), retained.size(), 42);
            reply(RpcResult::success(bool(retained)));
        } else if (method == "submit") {
            reply(RpcResult::success(frameSink().submit(std::move(retained))));
        } else if (method == "blob") {
            auto frame = frameSink().acquireBlob(4096, "image/webp");
            if (!frame || !frame.resize(4)) throw std::runtime_error("blob allocation");
            std::fill_n(frame.data(), 4, 0x52);
            reply(RpcResult::success(frameSink().submit(std::move(frame))));
        } else Action::onRpcAsync(method, args, std::move(reply));
    }
};
}

int main(int argc, char** argv) {
    Plugin plugin;
    plugin.regActionClass<TestAction>("rpc");
    return plugin.run(argc, argv);
}
