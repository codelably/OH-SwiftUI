#include "counter_frame.h"
#include <dlfcn.h>
#include <hilog/log.h>

// The host is shared by all applications. The HAP supplies the page compiled
// from its own Swift sources. Keep its Swift metadata loaded for process life.
namespace {
struct Runtime {
    void *handle = dlopen("libanswer.so", RTLD_NOW | RTLD_LOCAL);
    template<typename F> F symbol(const char *name) const {
        return handle ? reinterpret_cast<F>(dlsym(handle, name)) : nullptr;
    }
    const decltype(&oh_swift_node_create) create = symbol<decltype(create)>("oh_swift_node_create");
    const decltype(&oh_counter_destroy) destroy = symbol<decltype(destroy)>("oh_counter_destroy");
    const decltype(&oh_counter_click) click = symbol<decltype(click)>("oh_counter_click");
    const decltype(&oh_counter_resize) resize = symbol<decltype(resize)>("oh_counter_resize");
    const decltype(&oh_counter_touch) touch = symbol<decltype(touch)>("oh_counter_touch");
    const decltype(&oh_counter_frame) frame = symbol<decltype(frame)>("oh_counter_frame");
    bool ready() const { return create && destroy && click && resize && touch && frame; }
};
const Runtime &runtime() {
    static const Runtime api;
    return api;
}
}

void *oh_swift_node_create(const char *name) {
    if (!runtime().ready()) {
        OH_LOG_Print(LOG_APP, LOG_ERROR, 0, "OHSwiftUI", "Missing page runtime or incompatible Swift page ABI");
        return nullptr;
    }
    return runtime().create(name);
}
void oh_counter_destroy(void *page) { runtime().destroy(page); }
void oh_counter_click(void *page) { runtime().click(page); }
void oh_counter_resize(void *page, float w, float h) { runtime().resize(page, w, h); }
void oh_counter_touch(void *page, int32_t action, float x, float y) { runtime().touch(page, action, x, y); }
void oh_counter_frame(void *page, void *context, EmitControl emit) { runtime().frame(page, context, emit); }
