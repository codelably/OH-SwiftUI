#include "counter.h"
#include "counter_surface.h"
#include <arkui/native_interface.h>
#include <arkui/native_node.h>
#include <arkui/native_node_napi.h>
#include <arkui/ui_input_event.h>
#include <hilog/log.h>
#include <memory>
#include <cmath>
#ifdef OH_SWIFT_PAGE
#include "page_queue.h"
#endif

#ifdef OH_OPEN_SWIFTUI
#include "counter_frame.h"
#else
extern "C" {
void *oh_counter_create();
void oh_counter_destroy(void *);
void oh_counter_click(void *);
void oh_counter_touch(void *, int32_t, float, float);
void oh_counter_read(void *, void *, void (*)(void *, const char *, const char *, int32_t,
                                              float, float, float, float));
}
#endif

namespace {
class CounterHost {
    ArkUI_NativeNodeAPI_1 *api = static_cast<ArkUI_NativeNodeAPI_1 *>(
        OH_ArkUI_QueryModuleInterfaceByName(ARKUI_NATIVE_NODE, "ArkUI_NativeNodeAPI_1"));
    ArkUI_NodeHandle root = nullptr, title = nullptr, button = nullptr, input = nullptr, view = nullptr;
    ArkUI_NodeContentHandle content = nullptr;
    void *page = nullptr;
    CounterSurface display;
#ifdef OH_SWIFT_PAGE
    PageWake wake;
#endif

    bool text(ArkUI_NodeHandle node, ArkUI_NodeAttributeType key, const char *value)
    {
        ArkUI_AttributeItem item{};
        item.string = value;
        return api->setAttribute(node, key, &item) == 0;
    }

    bool number(ArkUI_NodeHandle node, ArkUI_NodeAttributeType key, float value)
    {
        ArkUI_NumberValue n{};
        n.f32 = value;
        ArkUI_AttributeItem item{&n, 1};
        return api->setAttribute(node, key, &item) == 0;
    }

    bool styleControls()
    {
        ArkUI_NumberValue align{}, ink{}, fill{}, margin[4]{};
        align.i32 = ARKUI_TEXT_ALIGNMENT_CENTER;
        ink.u32 = 0xFF153A38;
        fill.u32 = 0xFF255663;
        margin[0].f32 = 14;
        ArkUI_AttributeItem centered{&align, 1}, color{&ink, 1}, background{&fill, 1}, spacing{margin, 4};
        return !api->setAttribute(title, NODE_TEXT_ALIGN, &centered) &&
            !api->setAttribute(title, NODE_FONT_COLOR, &color) &&
            !api->setAttribute(button, NODE_BACKGROUND_COLOR, &background) &&
            !api->setAttribute(input, NODE_MARGIN, &spacing);
    }

    bool child(ArkUI_NodeHandle &node, ArkUI_NodeType type, float height, const char *id)
    {
        node = api->createNode(type);
        return node && text(node, NODE_ID, id) && number(node, NODE_WIDTH_PERCENT, 1) &&
            number(node, NODE_HEIGHT, height) && api->addChild(root, node) == 0;
    }

    static void receive(ArkUI_NodeEvent *event)
    {
        auto self = static_cast<CounterHost *>(OH_ArkUI_NodeEvent_GetUserData(event));
        if (!self) return;
        if (OH_ArkUI_NodeEvent_GetEventType(event) == NODE_ON_CLICK) {
            oh_counter_click(self->page);
        } else {
            auto touch = OH_ArkUI_NodeEvent_GetInputEvent(event);
            auto &s = self->display;
            if (!touch || !s.width || !s.height || OH_ArkUI_PointerEvent_GetPointerCount(touch) > 1) {
                oh_counter_touch(self->page, UI_TOUCH_EVENT_ACTION_CANCEL, 0, 0);
            } else {
                oh_counter_touch(self->page, OH_ArkUI_UIInputEvent_GetAction(touch),
                    OH_ArkUI_PointerEvent_GetX(touch) / s.width, OH_ArkUI_PointerEvent_GetY(touch) / s.height);
            }
        }
        self->refresh();
    }

    void refresh()
    {
#ifdef OH_OPEN_SWIFTUI
        Snapshot next{};
#ifdef OH_SWIFT_PAGE
        auto start = CounterSurface::Clock::now();
        next.version = oh_page_read(page, &next, [](void *context, uint32_t identity, int role,
                int pressed, float x, float y, float w, float h, uint32_t color, const char *label, int lines) {
            auto &snapshot = *static_cast<Snapshot *>(context);
            if (pressed) snapshot.pressedIndex = static_cast<int>(snapshot.fills.size());
            snapshot.fills.push_back({x, y, w, h, color, label, role == Action, lines, identity});
        }, &display.layoutNS, &display.live);
        display.transferNS = std::chrono::duration_cast<std::chrono::nanoseconds>(
            CounterSurface::Clock::now() - start).count();
#else
        oh_counter_frame(page, &next, [](void *context, int64_t version, int role, int pressed,
                                         int index, float x, float y, float w, float h, uint32_t color,
                                         const char *label, int lineLimit) {
            auto &snapshot = *static_cast<Snapshot *>(context);
            if (index != static_cast<int>(snapshot.fills.size())) return;
            snapshot.version = version;
            // Swift lends the UTF-8 bytes only for this callback.
            if (role == NativeTitle) snapshot.title = label;
            if (pressed) snapshot.pressedIndex = index;
            snapshot.fills.push_back({x, y, w, h, color, label, role == Action, lineLimit});
        });
        if (next.fills.empty() || next.version <= 0) {
            OH_LOG_Print(LOG_APP, LOG_ERROR, 0, "OHViewGraph", "Missing display list");
            return;
        }
        if (title && next.title != display.state.title) text(title, NODE_TEXT_CONTENT, next.title.c_str());
#endif
        if (next.version != display.state.version || next.pressedIndex != display.state.pressedIndex) {
            display.state = std::move(next);
            display.requestFrame();
        }
#else
        oh_counter_read(page, this, [](void *context, const char *title, const char *label,
                                      int32_t pressed, float l, float t, float r, float b) {
            auto self = static_cast<CounterHost *>(context);
            auto &state = self->display.state;
            bool changed = state.title != title;
            if (changed) self->text(self->title, NODE_TEXT_CONTENT, title);
            if (changed || state.pressed != bool(pressed)) {
                state = {title, label, bool(pressed), l, t, r, b};
                self->display.requestFrame();
            }
        });
#endif
    }

public:
    bool mount(napi_env env, ArkUI_NodeContentHandle slot, bool reference, float density, const char *name)
    {
#ifdef OH_OPEN_SWIFTUI
#ifdef OH_SWIFT_PAGE
        page = oh_swift_node_create(name);
        if (!page) return false;
        uv_loop_t *loop = nullptr;
        if (napi_get_uv_event_loop(env, &loop) != napi_ok ||
            !wake.bind(loop, this, [](uv_async_t *event) {
                auto self = static_cast<CounterHost *>(event->data);
                if (!self) return;
                oh_page_flush(self->page);
                self->refresh();
            })) {
            OH_LOG_Print(LOG_APP, LOG_ERROR, 0, "OHSwiftUI", "Cannot attach Swift main queue to ArkUI loop");
            return false;
        }
        display.mountID = oh_page_observe(page, this, [](void *context) {
            auto host = static_cast<CounterHost *>(context);
            host->display.invalidated = CounterSurface::Clock::now();
            host->wake.signal();
        });
#else
        page = oh_counter_create(reference);
#endif
        if (!page) return false;
        display.density = density;
        display.layout = [](void *owner, float w, float h) {
            auto self = static_cast<CounterHost *>(owner);
            oh_counter_resize(self->page, w, h);
            self->refresh();
        };
#else
        if (reference) return false;
        page = oh_counter_create();
#endif
        if (!api || !(root = api->createNode(ARKUI_NODE_COLUMN))) return false;
#ifdef OH_SWIFT_PAGE
        if (!number(root, NODE_WIDTH_PERCENT, 1) || !number(root, NODE_HEIGHT_PERCENT, 1) ||
            !child(view, ARKUI_NODE_XCOMPONENT, 0, name) ||
            !number(view, NODE_HEIGHT_PERCENT, 1)) return false;
#else
        if (!number(root, NODE_WIDTH_PERCENT, 1) ||
            !child(view, ARKUI_NODE_XCOMPONENT, reference ? 220 : 180, "counterCanvas")) return false;
#endif
        if (!reference && (!child(title, ARKUI_NODE_TEXT, 60, "counterValue") ||
            !number(title, NODE_FONT_SIZE, 20) ||
            !child(button, ARKUI_NODE_BUTTON, 48, "counterButton") ||
            !text(button, NODE_BUTTON_LABEL, "原生按钮 +1") ||
            !child(input, ARKUI_NODE_TEXT_INPUT, 48, "counterInput") ||
            !text(input, NODE_TEXT_INPUT_PLACEHOLDER, "试试输入文字，计数时保留内容") ||
            !styleControls())) return false;
        display.owner = this;
        display.cancelTouch = [](void *owner) {
            auto self = static_cast<CounterHost *>(owner);
            oh_counter_touch(self->page, UI_TOUCH_EVENT_ACTION_CANCEL, 0, 0);
#ifdef OH_OPEN_SWIFTUI
            self->display.state.pressedIndex = -1;
#else
            self->display.state.pressed = false;
#endif
        };
#ifndef OH_OPEN_SWIFTUI
        refresh();
#endif
        if (!display.attach(view) ||
            (button && (api->registerNodeEvent(button, NODE_ON_CLICK, 1, this) || api->addNodeEventReceiver(button, receive))) ||
            api->registerNodeEvent(view, NODE_TOUCH_EVENT, 2, this) || api->addNodeEventReceiver(view, receive) ||
            OH_ArkUI_NodeContent_AddNode(slot, root)) return false;
        content = slot;
        return OH_ArkUI_NodeContent_SetUserData(slot, this) == 0;
    }

    ~CounterHost()
    {
#ifdef OH_SWIFT_PAGE
        wake.close();
#endif
        if (content) OH_ArkUI_NodeContent_SetUserData(content, nullptr);
        display.detach();
        if (view) {
            api->unregisterNodeEvent(view, NODE_TOUCH_EVENT);
            api->removeNodeEventReceiver(view, receive);
        }
        if (button) {
            api->unregisterNodeEvent(button, NODE_ON_CLICK);
            api->removeNodeEventReceiver(button, receive);
        }
        if (content) OH_ArkUI_NodeContent_RemoveNode(content, root);
        for (auto node : {input, button, title, view, root}) {
            if (node) api->disposeNode(node);
        }
        if (page) oh_counter_destroy(page);
        OH_LOG_Print(LOG_APP, LOG_INFO, 0, "OHCounter", "released");
    }
};

ArkUI_NodeContentHandle getSlot(napi_env env, napi_callback_info info, bool *reference = nullptr,
                                double *density = nullptr, std::string *name = nullptr)
{
    size_t count = 4;
    napi_value args[4]{};
    ArkUI_NodeContentHandle slot = nullptr;
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || !count ||
        OH_ArkUI_GetNodeContentFromNapiValue(env, args[0], &slot) || !slot) {
        napi_throw_type_error(env, nullptr, "Expected NodeContent");
        return nullptr;
    }
    if (reference && density && ((count > 1 && napi_get_value_bool(env, args[1], reference) != napi_ok) ||
        (count > 2 && napi_get_value_double(env, args[2], density) != napi_ok) ||
        !std::isfinite(*density) || *density <= 0)) {
        napi_throw_type_error(env, nullptr, "Expected a page flag and positive pixel density");
        return nullptr;
    }
#ifdef OH_SWIFT_PAGE
    if (name && count > 3) {
        char buffer[129]{};
        size_t bytes = 0;
        if (napi_get_value_string_utf8(env, args[3], nullptr, 0, &bytes) != napi_ok ||
            !bytes || bytes >= sizeof(buffer) ||
            napi_get_value_string_utf8(env, args[3], buffer, sizeof(buffer), &bytes) != napi_ok ||
            std::char_traits<char>::length(buffer) != bytes) {
            napi_throw_type_error(env, nullptr, "Invalid SwiftNode name");
            return nullptr;
        }
        name->assign(buffer, bytes);
    }
#endif
    return slot;
}
}

napi_value MountCounter(napi_env env, napi_callback_info info)
{
    bool reference = false;
    double density = 1;
    std::string name = "Index";
    auto slot = getSlot(env, info, &reference, &density, &name);
    if (!slot) return nullptr;
#ifdef OH_SWIFT_PAGE
    const auto abi = oh_page_abi();
    if (abi != OH_PAGE_ABI) {
        const auto message = "libanswer.so ABI mismatch, expected " + std::to_string(OH_PAGE_ABI) +
            ", actual " + std::to_string(abi) + ". Run oh-swift-ui setup and upgrade the module.";
        OH_LOG_Print(LOG_APP, LOG_ERROR, 0, "OHSwiftUI", "%{public}s", message.c_str());
        napi_throw_error(env, "OH_SWIFT_ABI", message.c_str());
        return nullptr;
    }
#endif
    auto host = std::make_unique<CounterHost>();
    if (OH_ArkUI_NodeContent_GetUserData(slot) || !host->mount(env, slot, reference, static_cast<float>(density), name.c_str())) {
        napi_throw_error(env, nullptr, "Cannot mount Swift content");
        return nullptr;
    }
    host.release(); // Owned by this NodeContent until UnmountCounter.
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}

napi_value UnmountCounter(napi_env env, napi_callback_info info)
{
    auto slot = getSlot(env, info);
    if (!slot) return nullptr;
    delete static_cast<CounterHost *>(OH_ArkUI_NodeContent_GetUserData(slot));
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}
