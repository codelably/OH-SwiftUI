#include "counter_surface.h"
#include <chrono>
#include <algorithm>
#include <arkui/native_interface.h>
#include <arkui/native_node.h>
#include <hilog/log.h>
#include "page_paint.h"

namespace {
#ifdef OH_SWIFT_PAGE
// Native Drawing's GL surface leaves its context current on the UI thread.
// Every XComponent must draw and release resources with its own context.
struct CurrentGL {
    EGLDisplay display = eglGetCurrentDisplay();
    EGLContext context = eglGetCurrentContext();
    EGLSurface draw = eglGetCurrentSurface(EGL_DRAW);
    EGLSurface read = eglGetCurrentSurface(EGL_READ);
    void restore() const {
        if (context != EGL_NO_CONTEXT) {
            if (eglGetCurrentContext() == context && eglGetCurrentSurface(EGL_DRAW) == draw &&
                eglGetCurrentSurface(EGL_READ) == read) return;
            eglMakeCurrent(display, draw, read, context);
        } else if (eglGetCurrentContext() != EGL_NO_CONTEXT) {
            eglMakeCurrent(eglGetCurrentDisplay(), EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
        }
    }
    ~CurrentGL() { restore(); }
};
#endif
ArkUI_NativeNodeAPI_1 *nodes()
{
    return static_cast<ArkUI_NativeNodeAPI_1 *>(
        OH_ArkUI_QueryModuleInterfaceByName(ARKUI_NATIVE_NODE, "ArkUI_NativeNodeAPI_1"));
}

}

CounterSurface *CounterSurface::from(OH_ArkUI_SurfaceHolder *holder)
{
    return static_cast<CounterSurface *>(OH_ArkUI_SurfaceHolder_GetUserData(holder));
}

bool CounterSurface::attach(ArkUI_NodeHandle target)
{
    node = target;
    holder = OH_ArkUI_SurfaceHolder_Create(node);
    callbacks = OH_ArkUI_SurfaceCallback_Create();
    if (!holder || !callbacks || nodes()->setUserData(node, this) ||
        OH_ArkUI_SurfaceHolder_SetUserData(holder, this)) return false;
    OH_ArkUI_SurfaceCallback_SetSurfaceChangedEvent(callbacks,
        [](auto h, uint64_t w, uint64_t height) { from(h)->resize(w, height); });
    OH_ArkUI_SurfaceCallback_SetSurfaceDestroyedEvent(callbacks, [](auto h) { from(h)->reset(); });
    OH_ArkUI_SurfaceCallback_SetSurfaceHideEvent(callbacks, [](auto h) {
        auto self = from(h);
        self->visible = false;
        self->cancelTouch(self->owner);
    });
    OH_ArkUI_SurfaceCallback_SetSurfaceShowEvent(callbacks, [](auto h) {
        auto self = from(h);
        self->visible = true;
        self->requestFrame();
    });
    return OH_ArkUI_SurfaceHolder_AddSurfaceCallback(holder, callbacks) == 0;
}

void CounterSurface::reset()
{
    if (pending) OH_ArkUI_XComponent_UnregisterOnFrameCallback(node);
    pending = false;
    width = height = 0;
#ifdef OH_SWIFT_PAGE
    CurrentGL previous;
    if (context != EGL_NO_CONTEXT) {
        eglMakeCurrent(display, drawable, drawable, context);
        if (previous.context == context) previous.context = EGL_NO_CONTEXT;
        context = EGL_NO_CONTEXT;
    }
#endif
    if (surface) OH_Drawing_SurfaceDestroy(surface);
    surface = nullptr;
    if (gpu) OH_Drawing_GpuContextDestroy(gpu);
    gpu = nullptr;
    cancelTouch(owner);
}

void CounterSurface::detach()
{
    if (!node) return;
    reset();
    nodes()->setUserData(node, nullptr);
    if (holder && callbacks) OH_ArkUI_SurfaceHolder_RemoveSurfaceCallback(holder, callbacks);
    if (callbacks) OH_ArkUI_SurfaceCallback_Dispose(callbacks);
    if (holder) OH_ArkUI_SurfaceHolder_Dispose(holder);
    node = nullptr;
}

void CounterSurface::resize(uint64_t w, uint64_t h)
{
    reset();
    if (!w || !h || w > INT32_MAX || h > INT32_MAX) return;
    auto window = OH_ArkUI_XComponent_GetNativeWindow(holder);
#ifdef OH_SWIFT_PAGE
    CurrentGL previous;
#endif
    gpu = OH_Drawing_GpuContextCreate();
    OH_Drawing_Image_Info info = {int(w), int(h), COLOR_FORMAT_RGBA_8888, ALPHA_FORMAT_PREMUL};
    auto created = gpu && window ? OH_Drawing_SurfaceCreateOnScreen(gpu, info, window) : nullptr;
    if (!created) {
        OH_LOG_Print(LOG_APP, LOG_ERROR, 0, "OHCounter", "Drawing surface unavailable");
        return;
    }
    width = w;
    height = h;
#ifdef OH_SWIFT_PAGE
    display = eglGetCurrentDisplay();
    context = eglGetCurrentContext();
    drawable = eglGetCurrentSurface(EGL_DRAW);
#endif
#ifdef OH_OPEN_SWIFTUI
    layout(owner, width / density, height / density);
#endif
    surface = created;
#ifdef OH_SWIFT_PAGE
    // The new EGL surface is already current. Finish the initial layout before
    // exposing it to requestFrame(), then submit once without a second vsync.
    if (first && visible) {
        requested = Clock::now();
        draw();
        return;
    }
#endif
    requestFrame();
}

void CounterSurface::requestFrame()
{
    if (!surface || !visible || pending) return;
    pending = true;
#ifdef OH_SWIFT_PAGE
    requested = Clock::now();
#endif
    int result = OH_ArkUI_XComponent_RegisterOnFrameCallback(node, [](ArkUI_NodeHandle target, uint64_t, uint64_t) {
        auto self = static_cast<CounterSurface *>(nodes()->getUserData(target));
        if (!self || !self->pending) return;
        OH_ArkUI_XComponent_UnregisterOnFrameCallback(target);
        self->pending = false;
        self->draw();
    });
    if (result != 0) {
        pending = false;
        draw();
    }
}

void CounterSurface::draw()
{
    if (!surface || !visible) return;
#ifdef OH_SWIFT_PAGE
    const auto waitUs = std::chrono::duration_cast<std::chrono::microseconds>(Clock::now() - requested).count();
    CurrentGL previous;
    if (context != EGL_NO_CONTEXT &&
        (previous.context != context || previous.draw != drawable || previous.read != drawable) &&
        !eglMakeCurrent(display, drawable, drawable, context)) {
        OH_LOG_Print(LOG_APP, LOG_ERROR, 0, "OHSwiftUI", "Cannot activate SwiftNode surface");
        return;
    }
#endif
#ifdef OH_OPEN_SWIFTUI
    const auto drawStart = std::chrono::steady_clock::now();
#endif
    auto canvas = OH_Drawing_SurfaceGetCanvas(surface);
    if (!canvas) return;
    OH_Drawing_CanvasClear(canvas, dark ? 0xFF16191C : 0xFFFFFFFF);
#ifdef OH_OPEN_SWIFTUI
#ifdef OH_SWIFT_PAGE
    const auto [button, maxLines] = paintSnapshot(canvas, state, density, resources);
#else
    const auto [button, maxLines] = paintSnapshot(canvas, state, density);
#endif
#else
    label(canvas, state.title, width, height * 0.28f, height * 0.14f, 0xFF153A38);
    auto rect = OH_Drawing_RectCreate(width * state.left, height * state.top,
        width * state.right, height * state.bottom);
    auto brush = OH_Drawing_BrushCreate();
    OH_Drawing_BrushSetColor(brush, state.pressed ? 0xFF0A483B : 0xFF146452);
    OH_Drawing_CanvasAttachBrush(canvas, brush);
    OH_Drawing_CanvasDrawRect(canvas, rect);
    OH_Drawing_CanvasDetachBrush(canvas);
    OH_Drawing_BrushDestroy(brush);
    OH_Drawing_RectDestroy(rect);
    label(canvas, state.button, width, height * (state.top + state.bottom) / 2,
          height * 0.10f, 0xFFFFFFFF);
#endif
#ifdef OH_SWIFT_PAGE
    const auto submitStart = Clock::now();
#endif
    auto status = OH_Drawing_SurfaceFlush(surface);
#ifdef OH_OPEN_SWIFTUI
    const auto drawUs = std::chrono::duration_cast<std::chrono::microseconds>(
        std::chrono::steady_clock::now() - drawStart).count();
#ifdef OH_SWIFT_PAGE
    const auto end = Clock::now();
    auto elapsed = [end](Clock::time_point t) -> long long {
        return t == Clock::time_point{} ? -1 :
            std::chrono::duration_cast<std::chrono::microseconds>(end - t).count();
    };
    OH_LOG_Print(LOG_APP, LOG_INFO, 0, "OHSwiftUI",
        "mount=%{public}llu seq=%{public}lld firstUs=%{public}lld updateUs=%{public}lld layoutNs=%{public}llu transferNs=%{public}llu drawUs=%{public}lld live=%{public}d commands=%{public}zu measureNs=%{public}llu waitUs=%{public}lld submitUs=%{public}lld",
        static_cast<unsigned long long>(mountID), static_cast<long long>(state.version),
        first ? elapsed(started) : -1, elapsed(invalidated), static_cast<unsigned long long>(layoutNS),
        static_cast<unsigned long long>(transferNS), static_cast<long long>(drawUs), live, state.fills.size(),
        static_cast<unsigned long long>(resources.measureNS), static_cast<long long>(waitUs), elapsed(submitStart));
    first = false;
    invalidated = {};
#endif
    OH_LOG_Print(LOG_APP, LOG_INFO, 0, "OHViewGraph",
        "drawUs=%{public}lld v=%{public}lld y=%{public}d h=%{public}d w=%{public}d lines=%{public}d argb=%{public}08x pressed=%{public}d flush=%{public}d %{public}s",
        static_cast<long long>(drawUs), static_cast<long long>(state.version), button ? int(button->y) : 0,
        button ? int(button->height) : 0, button ? int(button->width) : 0, int(maxLines),
        button ? button->color : 0, int(state.pressedIndex >= 0), status, state.title.c_str());
#endif
    OH_LOG_Print(LOG_APP, LOG_INFO, 0, "OHCounter", "frame=%{public}d %{public}s", status, state.title.c_str());
}
