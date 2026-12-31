#include <cstdint>
#include "counter.h"

namespace {
#ifndef OH_SWIFT_PAGE
extern "C" int32_t ohswiftui_answer();
napi_value Answer(napi_env env, napi_callback_info)
{
    napi_value result;
    if (napi_create_int32(env, ohswiftui_answer(), &result) != napi_ok) {
        napi_throw_error(env, nullptr, "Cannot return the Swift result");
        return nullptr;
    }
    return result;
}
#endif

napi_value Init(napi_env env, napi_value exports)
{
    napi_property_descriptor methods[] = {
#ifdef OH_SWIFT_PAGE
        {"update", nullptr, UpdateCounter, nullptr, nullptr, nullptr, napi_default, nullptr},
#else
        {"answer", nullptr, Answer, nullptr, nullptr, nullptr, napi_default, nullptr},
#endif
        {"mount", nullptr, MountCounter, nullptr, nullptr, nullptr, napi_default, nullptr},
        {"unmount", nullptr, UnmountCounter, nullptr, nullptr, nullptr, napi_default, nullptr}
    };
    if (napi_define_properties(env, exports, sizeof(methods) / sizeof(methods[0]), methods) != napi_ok) {
        napi_throw_error(env, nullptr, "Cannot register OH-SwiftUI");
        return nullptr;
    }
    return exports;
}

#ifndef OH_SWIFT_LEGACY
napi_module module = {1, 0, nullptr, Init, "oh_swift_ui", nullptr, {nullptr}};
#else
napi_module module = {1, 0, nullptr, Init, "ohswiftui", nullptr, {nullptr}};
#endif
}

extern "C" __attribute__((constructor)) void RegisterSwiftUI()
{
    napi_module_register(&module);
}
