#pragma once
#include <functional>
#include <string>

namespace mirabox::detail {
class SendQueue;
// tick expires pending RPC calls and returns the next deadline in ms, or -1.
void runTransport(unsigned short port, SendQueue& queue, const std::function<void(const std::string&)>& receive,
                  const std::function<int()>& tick);
}
