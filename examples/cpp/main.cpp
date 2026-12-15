#include "async-rpc.hpp"
#include "external-buffer.hpp"
#include "rgba-stream.hpp"

int main(int argc, char** argv) {
    mirabox::Plugin plugin;
    plugin.regActionClass<RgbaStream>("stream");
    plugin.regActionClass<ExternalCapture>("capture");
    plugin.regActionClass<InspectorRelay>("relay");
    return plugin.run(argc, argv);
}
