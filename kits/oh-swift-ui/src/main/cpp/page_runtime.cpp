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
    const decltype(&oh_page_asset) asset = symbol<decltype(asset)>("oh_page_asset");
    const decltype(&oh_page_abi) abi = symbol<decltype(abi)>("oh_page_abi");
    const decltype(&oh_page_observe) observe = symbol<decltype(observe)>("oh_page_observe");
    const decltype(&oh_page_listen) listen = symbol<decltype(listen)>("oh_page_listen");
    const decltype(&oh_page_update) update = symbol<decltype(update)>("oh_page_update");
    const decltype(&oh_page_flush) flush = symbol<decltype(flush)>("oh_page_flush");
    const decltype(&oh_page_pressed) pressed = symbol<decltype(pressed)>("oh_page_pressed");
    const decltype(&oh_page_read) read = symbol<decltype(read)>("oh_page_read");
    const decltype(&oh_counter_destroy) destroy = symbol<decltype(destroy)>("oh_counter_destroy");
    const decltype(&oh_counter_click) click = symbol<decltype(click)>("oh_counter_click");
    const decltype(&oh_counter_resize) resize = symbol<decltype(resize)>("oh_counter_resize");
    const decltype(&oh_counter_touch) touch = symbol<decltype(touch)>("oh_counter_touch");
    const decltype(&oh_counter_frame) frame = symbol<decltype(frame)>("oh_counter_frame");
    bool ready() const { return create && destroy && click && resize && touch && frame &&
                                asset && observe && listen && update && flush && read && abi && abi() == OH_PAGE_ABI; }
};
const Runtime &runtime() {
    static const Runtime api;
    return api;
}
}

uint32_t oh_page_abi() { return runtime().abi ? runtime().abi() : 0; }
uint64_t oh_page_observe(void *page, void *ctx, void (*wake)(void *), void *cache, Measure measure) {
    return runtime().observe(page, ctx, wake, cache, measure);
}
const uint8_t *oh_page_asset(const char *name, uint32_t *size) { return runtime().asset(name, size); }
void oh_page_listen(void *page, void *ctx, NodeEvent send) { runtime().listen(page, ctx, send); }
int32_t oh_page_update(void *page, const char *input, int32_t dark, double scale) {
    return runtime().update(page, input, dark, scale);
}
void oh_page_flush(void *page) { runtime().flush(page); }
int32_t oh_page_pressed(void *page, int64_t version) {
    auto pressed = runtime().pressed;
    return pressed ? pressed(page, version) : -2;
}
int64_t oh_page_read(void *page, void *ctx, Paint paint, uint64_t *layoutNS, int32_t *live) {
    return runtime().read(page, ctx, paint, layoutNS, live);
}
void *oh_swift_node_create(const char *name) {
    if (!runtime().ready()) {
        OH_LOG_Print(LOG_APP, LOG_ERROR, 0, "OHSwiftUI",
            "libanswer.so missing symbols or ABI mismatch: expected %{public}u, actual %{public}u. Run setup and upgrade your module.",
            OH_PAGE_ABI, oh_page_abi());
        return nullptr;
    }
    return runtime().create(name);
}
void oh_counter_destroy(void *page) { runtime().destroy(page); }
void oh_counter_click(void *page) { runtime().click(page); }
void oh_counter_resize(void *page, float w, float h) { runtime().resize(page, w, h); }
void oh_counter_touch(void *page, int32_t action, float x, float y) { runtime().touch(page, action, x, y); }
void oh_counter_frame(void *page, void *context, EmitControl emit) { runtime().frame(page, context, emit); }
