#pragma once
#include <mirabox.hpp>
#include <utility>

// PI -> Action -> PI. Pass the one-shot reply along instead of blocking the host thread.
class InspectorRelay final : public mirabox::Action {
public:
    void onRpcAsync(const std::string& method, const mirabox::Json& args, mirabox::RpcCallback reply) override {
        if (method == "readInspectorColor") {
            callPropertyInspector("readColor", mirabox::Json::array(), std::move(reply), std::chrono::seconds(2));
            return;
        }
        Action::onRpcAsync(method, args, std::move(reply));
    }
};
