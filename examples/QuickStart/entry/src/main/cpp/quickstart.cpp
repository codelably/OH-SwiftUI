#include <cstdint>
#include "counter.h"
#include <napi/native_api.h>
#ifdef OH_OPEN_SWIFTUI
#include "settings.h"
#include "trails.h"
#include <string>
#endif

extern "C" int32_t ohswiftui_answer();

namespace {
napi_value Answer(napi_env env, napi_callback_info)
{
    napi_value result;
    if (napi_create_int32(env, ohswiftui_answer(), &result) != napi_ok) {
        napi_throw_error(env, nullptr, "Cannot return the Swift result");
        return nullptr;
    }
    return result;
}

#ifdef OH_OPEN_SWIFTUI
// The JS wrapper outlives a closed page. Release the graph exactly once, even
// if lifecycle teardown and finalization happen in the same event loop turn.
enum class PageKind { Trails, Settings };
struct PageSession {
    PageKind kind;
    void *handle;
    explicit PageSession(PageKind type)
        : kind(type), handle(type == PageKind::Trails ? oh_trails_create() : oh_settings_create()) {}
    void close() {
        auto owned = handle;
        handle = nullptr;
        if (!owned) return;
        if (kind == PageKind::Trails) oh_trails_destroy(owned);
        else oh_settings_destroy(owned);
    }
    ~PageSession() { close(); }
};

napi_value UpdatePage(napi_env env, napi_callback_info info)
{
    size_t count = 2, length = 0;
    napi_value args[2]{}, self, result;
    char command[24]{};
    int32_t id = 0;
    void *session = nullptr;
    if (napi_get_cb_info(env, info, &count, args, &self, nullptr) != napi_ok || count != 2 ||
        napi_get_value_string_utf8(env, args[0], command, sizeof(command), &length) != napi_ok ||
        napi_unwrap(env, self, &session) != napi_ok || !session || !static_cast<PageSession *>(session)->handle) {
        napi_throw_type_error(env, nullptr, "Expected a live page, action and value");
        return nullptr;
    }
    std::string json;
    auto *page = static_cast<PageSession *>(session);
    auto emit = [](void *context, const char *bytes) {
        *static_cast<std::string *>(context) = bytes;
    };
    if (page->kind == PageKind::Trails) {
        if (napi_get_value_int32(env, args[1], &id) != napi_ok) {
            napi_throw_type_error(env, nullptr, "Expected a route ID");
            return nullptr;
        }
        oh_trails_update(page->handle, command, id, &json, emit);
    } else {
        if (napi_get_value_string_utf8(env, args[1], nullptr, 0, &length) != napi_ok) {
            napi_throw_type_error(env, nullptr, "Expected field text");
            return nullptr;
        }
        std::string value(length + 1, '\0');
        if (napi_get_value_string_utf8(env, args[1], value.data(), value.size(), &length) != napi_ok) {
            napi_throw_error(env, nullptr, "Cannot read field text");
            return nullptr;
        }
        oh_settings_update(page->handle, command, reinterpret_cast<const uint8_t *>(value.data()), length, &json, emit);
    }
    if (json.empty() || napi_create_string_utf8(env, json.data(), json.size(), &result) != napi_ok) {
        napi_throw_error(env, nullptr, "Cannot update Swift page");
        return nullptr;
    }
    return result;
}

napi_value ClosePage(napi_env env, napi_callback_info info)
{
    napi_value self, result;
    void *session = nullptr;
    size_t count = 0;
    if (napi_get_cb_info(env, info, &count, nullptr, &self, nullptr) == napi_ok &&
        napi_unwrap(env, self, &session) == napi_ok && session) static_cast<PageSession *>(session)->close();
    napi_get_undefined(env, &result);
    return result;
}

template<PageKind Kind>
napi_value CreatePage(napi_env env, napi_callback_info)
{
    napi_value result;
    napi_property_descriptor methods[] = {
        {"update", nullptr, UpdatePage, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"close", nullptr, ClosePage, nullptr, nullptr, nullptr, napi_default, nullptr}
    };
    auto session = new PageSession(Kind);
    if (napi_create_object(env, &result) != napi_ok ||
        napi_define_properties(env, result, 2, methods) != napi_ok ||
        napi_wrap(env, result, session, [](napi_env, void *p, void *) { delete static_cast<PageSession *>(p); },
                  nullptr, nullptr) != napi_ok) {
        delete session;
        napi_throw_error(env, nullptr, "Cannot create Swift page");
        return nullptr;
    }
    return result;
}
#endif

napi_value Init(napi_env env, napi_value exports)
{
    napi_property_descriptor properties[] = {
#ifdef OH_OPEN_SWIFTUI
        {"createTrails", nullptr, CreatePage<PageKind::Trails>, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"createSettings", nullptr, CreatePage<PageKind::Settings>, nullptr, nullptr, nullptr, napi_default, nullptr},
#endif
        {"answer", nullptr, Answer, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"mountCounter", nullptr, MountCounter, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"unmountCounter", nullptr, UnmountCounter, nullptr, nullptr, nullptr, napi_default, nullptr}
    };
    if (napi_define_properties(env, exports, sizeof(properties) / sizeof(properties[0]), properties) != napi_ok) {
        napi_throw_error(env, nullptr, "Cannot register QuickStart");
        return nullptr;
    }
    return exports;
}

napi_module module = {1, 0, nullptr, Init, "quickstart", nullptr, {nullptr}};
}

extern "C" __attribute__((constructor)) void RegisterQuickStart()
{
    napi_module_register(&module);
}
