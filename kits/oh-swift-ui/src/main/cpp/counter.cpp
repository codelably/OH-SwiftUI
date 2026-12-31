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
#include <list>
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
#ifdef OH_SWIFT_PAGE
struct NodeInput {
    std::string json;
    bool dark = false;
    double scale = 1;
    napi_value receiver = nullptr;

    bool parse(napi_env env, napi_callback_info info, bool initial) {
        size_t count = 8, bytes = 0;
        napi_value args[8]{};
        const int start = initial ? 4 : 1;
        if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok ||
            count != (initial ? 8 : 4) ||
            napi_get_value_string_utf8(env, args[start], nullptr, 0, &bytes) != napi_ok ||
            napi_get_value_bool(env, args[start+1], &dark) != napi_ok ||
            napi_get_value_double(env, args[start+2], &scale) != napi_ok) return false;
        json.resize(bytes);
        if (initial) {
            napi_valuetype type;
            receiver = args[7];
            if (napi_typeof(env, receiver, &type) != napi_ok || type != napi_function) return false;
        }
        return napi_get_value_string_utf8(env, args[start], json.data(), bytes+1, &bytes) == napi_ok &&
               json.find('\0') == std::string::npos;
    }
};
#endif

class CounterHost {
    ArkUI_NativeNodeAPI_1 *api = static_cast<ArkUI_NativeNodeAPI_1 *>(
        OH_ArkUI_QueryModuleInterfaceByName(ARKUI_NATIVE_NODE, "ArkUI_NativeNodeAPI_1"));
    ArkUI_NodeHandle root = nullptr, title = nullptr, button = nullptr, input = nullptr, view = nullptr;
    ArkUI_NodeContentHandle content = nullptr;
    void *page = nullptr;
    CounterSurface display;
#ifdef OH_SWIFT_PAGE
    PageWake wake;
    bool needsRender = false;
    napi_env environment = nullptr;
    napi_ref listener = nullptr;
    std::list<std::string> pending;

    // Invoke ArkTS only after leaving Swift. The callback may destroy the host.
    void deliver() {
        if (pending.empty()) return;
        auto env = environment;
        auto message = std::move(pending.front());
        pending.pop_front();
        if (!pending.empty()) wake.signal();
        napi_handle_scope scope;
        if (napi_open_handle_scope(env, &scope) != napi_ok) return;
        napi_value fn, receiver, arg;
        if (napi_get_reference_value(env, listener, &fn) == napi_ok &&
            napi_get_undefined(env, &receiver) == napi_ok &&
            napi_create_string_utf8(env, message.data(), message.size(), &arg) == napi_ok) {
            napi_call_function(env, receiver, fn, 1, &arg, nullptr);
        }
        napi_close_handle_scope(env, scope);
    }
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
#ifdef OH_SWIFT_PAGE
        auto &display = self->display;
        const auto pressed = oh_page_pressed(self->page, display.state.version);
        if (pressed >= -1) {
            if (pressed != display.state.pressedIndex) {
                display.state.pressedIndex = pressed;
                display.requestFrame();
            }
            return;
        }
#endif
        self->refresh();
    }

    void refresh()
    {
#ifdef OH_OPEN_SWIFTUI
        Snapshot next{};
#ifdef OH_SWIFT_PAGE
        auto start = CounterSurface::Clock::now();
        // Bound speculative capacity if a large list is replaced by a small one.
        next.fills.reserve(std::min<size_t>(display.state.fills.size(), 256));
        next.version = oh_page_read(page, &next, collectPaint, &display.layoutNS, &display.live);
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
#ifdef OH_SWIFT_PAGE
    bool update(const NodeInput &input) {
        if (oh_page_update(page, input.json.c_str(), input.dark, input.scale) < 0) return false;
        display.dark = input.dark;
        return true;
    }
    std::string id() const { return std::to_string(display.mountID); }
#endif

    bool mount(napi_env env, napi_callback_info info, ArkUI_NodeContentHandle slot, bool reference, float density, const char *name)
    {
#ifdef OH_OPEN_SWIFTUI
#ifdef OH_SWIFT_PAGE
        NodeInput initial;
        if (!initial.parse(env, info, true)) return false;
        page = oh_swift_node_create(name);
        if (!page) return false;
        uv_loop_t *loop = nullptr;
        if (napi_get_uv_event_loop(env, &loop) != napi_ok ||
            !wake.bind(loop, this, [](uv_async_t *event) {
                auto self = static_cast<CounterHost *>(event->data);
                if (!self) return;
                if (self->needsRender) {
                    self->needsRender = false;
                    self->display.resources.measureNS = 0;
                    oh_page_flush(self->page);
                    self->refresh();
                }
                self->deliver(); // Last: ArkTS may unmount this node.
            })) {
            OH_LOG_Print(LOG_APP, LOG_ERROR, 0, "OHSwiftUI", "Cannot attach Swift main queue to ArkUI loop");
            return false;
        }
        environment = env;
        if (napi_create_reference(env, initial.receiver, 1, &listener) != napi_ok) return false;
        oh_page_listen(page, this, [](void *context, const char *json) {
            auto host = static_cast<CounterHost *>(context);
            host->pending.emplace_back(json);
            host->wake.signal();
        });
        // A fresh page already has these defaults. Later empty updates must still clear previous input.
        if ((initial.json != "{}" || initial.dark || initial.scale != 1) && !update(initial)) return false;
        display.mountID = oh_page_observe(page, this, [](void *context) {
            auto host = static_cast<CounterHost *>(context);
            host->needsRender = true;
            host->display.invalidated = CounterSurface::Clock::now();
            host->wake.signal();
        }, &display.resources, PageResources::measure);
#else
        page = oh_counter_create(reference);
#endif
        if (!page) return false;
        display.density = density;
#ifdef OH_SWIFT_PAGE
        display.resources.density = density;
#endif
        display.layout = [](void *owner, float w, float h) {
            auto self = static_cast<CounterHost *>(owner);
#ifdef OH_SWIFT_PAGE
            self->display.resources.measureNS = 0;
#endif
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
        pending.clear();
        if (listener) napi_delete_reference(environment, listener);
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
    if (OH_ArkUI_NodeContent_GetUserData(slot) || !host->mount(env, info, slot, reference, static_cast<float>(density), name.c_str())) {
        napi_throw_error(env, nullptr, "Cannot mount Swift content");
        return nullptr;
    }
    napi_value result;
#ifdef OH_SWIFT_PAGE
    if (napi_create_string_utf8(env, host->id().c_str(), NAPI_AUTO_LENGTH, &result) != napi_ok) return nullptr;
#else
    napi_get_undefined(env, &result);
#endif
    host.release(); // Owned by this NodeContent until UnmountCounter.
    return result;
}

#ifdef OH_SWIFT_PAGE
napi_value UpdateCounter(napi_env env, napi_callback_info info)
{
    auto slot = getSlot(env, info);
    if (!slot) return nullptr;
    auto host = static_cast<CounterHost *>(OH_ArkUI_NodeContent_GetUserData(slot));
    NodeInput next;
    if (!host || !next.parse(env, info, false) || !host->update(next)) {
        napi_throw_type_error(env, "OH_SWIFT_INPUT", "Cannot update SwiftNode input");
        return nullptr;
    }
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}
#endif

napi_value UnmountCounter(napi_env env, napi_callback_info info)
{
    auto slot = getSlot(env, info);
    if (!slot) return nullptr;
    delete static_cast<CounterHost *>(OH_ArkUI_NodeContent_GetUserData(slot));
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}
