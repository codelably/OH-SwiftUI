#include "counter_surface.h"
#include <chrono>
#include <algorithm>
#include <arkui/native_interface.h>
#include <arkui/native_node.h>
#include <hilog/log.h>
#include <native_drawing/drawing_brush.h>
#include <native_drawing/drawing_canvas.h>
#include <native_drawing/drawing_font_collection.h>
#include <native_drawing/drawing_rect.h>
#include <native_drawing/drawing_text_typography.h>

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

size_t label(OH_Drawing_Canvas *canvas, const std::string &text, float width, float centerY,
             float size, uint32_t color, float left = 0, int lines = 1)
{
    auto fonts = OH_Drawing_CreateFontCollection();
    auto style = OH_Drawing_CreateTypographyStyle();
    OH_Drawing_SetTypographyTextAlign(style, TEXT_ALIGN_CENTER);
    OH_Drawing_SetTypographyTextMaxLines(style, lines);
    OH_Drawing_SetTypographyTextWordBreakType(style, WORD_BREAK_TYPE_BREAK_WORD);
    OH_Drawing_SetTypographyTextEllipsis(style, "…");
    auto run = OH_Drawing_CreateTextStyle();
    OH_Drawing_SetTextStyleFontSize(run, size);
    OH_Drawing_SetTextStyleFontWeight(run, FONT_WEIGHT_600);
    OH_Drawing_SetTextStyleColor(run, color);
    auto builder = OH_Drawing_CreateTypographyHandler(style, fonts);
    OH_Drawing_TypographyHandlerPushTextStyle(builder, run);
    OH_Drawing_TypographyHandlerAddText(builder, text.c_str());
    OH_Drawing_TypographyHandlerPopTextStyle(builder);
    auto paragraph = OH_Drawing_CreateTypography(builder);
    OH_Drawing_TypographyLayout(paragraph, width);
    const auto count = OH_Drawing_TypographyGetLineCount(paragraph);
    OH_Drawing_TypographyPaint(paragraph, canvas, left,
        centerY - OH_Drawing_TypographyGetHeight(paragraph) / 2);
    OH_Drawing_DestroyTypography(paragraph);
    OH_Drawing_DestroyTypographyHandler(builder);
    OH_Drawing_DestroyTextStyle(run);
    OH_Drawing_DestroyTypographyStyle(style);
    OH_Drawing_DestroyFontCollection(fonts);
    return count;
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
    if (gpu && window) surface = OH_Drawing_SurfaceCreateOnScreen(gpu, info, window);
    if (!surface) {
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
    requestFrame();
}

void CounterSurface::requestFrame()
{
    if (!surface || !visible || pending) return;
    pending = true;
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
    CurrentGL previous;
    if (context != EGL_NO_CONTEXT && !eglMakeCurrent(display, drawable, drawable, context)) {
        OH_LOG_Print(LOG_APP, LOG_ERROR, 0, "OHSwiftUI", "Cannot activate SwiftNode surface");
        return;
    }
#endif
#ifdef OH_OPEN_SWIFTUI
    const auto drawStart = std::chrono::steady_clock::now();
#endif
    auto canvas = OH_Drawing_SurfaceGetCanvas(surface);
    if (!canvas) return;
    OH_Drawing_CanvasClear(canvas, 0xFFFFFFFF);
#ifdef OH_OPEN_SWIFTUI
    if (state.fills.empty()) return;
    const Fill *button = nullptr;
    size_t maxLines = 0;
    for (size_t i = 0; i < state.fills.size(); ++i) {
        const auto &fill = state.fills[i];
        if (fill.width <= 0 || fill.height <= 0) continue;
        auto rect = OH_Drawing_RectCreate(density * fill.x, density * fill.y,
            density * (fill.x + fill.width), density * (fill.y + fill.height));
        auto brush = OH_Drawing_BrushCreate();
        OH_Drawing_BrushSetColor(brush, fill.color);
        OH_Drawing_CanvasAttachBrush(canvas, brush);
        OH_Drawing_CanvasDrawRect(canvas, rect);
        OH_Drawing_CanvasDetachBrush(canvas);
        OH_Drawing_BrushDestroy(brush);
        if (!button && fill.isButton) button = &fill;
        if (!fill.label.empty()) {
            const bool pressed = static_cast<int>(i) == state.pressedIndex;
            const bool textAction = fill.isButton && fill.color == 0;
            const auto ink = textAction ? (pressed ? 0xFF666666 : 0xFF181819)
                : fill.isButton ? (pressed ? 0xFFB1EBD7 : 0xFFFFFFFF) : 0xFF153A38;
            const float inset = std::min(8.f, fill.width / 4);
            OH_Drawing_CanvasSave(canvas);
            OH_Drawing_CanvasClipRect(canvas, rect, INTERSECT, false);
            const auto lines = label(canvas, fill.label, (fill.width - 2 * inset) * density,
                (fill.y + fill.height / 2) * density, (textAction ? 30 : 17) * density, ink,
                (fill.x + inset) * density, fill.lineLimit);
            maxLines = std::max(lines, maxLines);
            OH_Drawing_CanvasRestore(canvas);
        }
        OH_Drawing_RectDestroy(rect);
    }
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
    auto status = OH_Drawing_SurfaceFlush(surface);
#ifdef OH_OPEN_SWIFTUI
    const auto drawUs = std::chrono::duration_cast<std::chrono::microseconds>(
        std::chrono::steady_clock::now() - drawStart).count();
    OH_LOG_Print(LOG_APP, LOG_INFO, 0, "OHViewGraph",
        "drawUs=%{public}lld v=%{public}lld y=%{public}d h=%{public}d w=%{public}d lines=%{public}d argb=%{public}08x pressed=%{public}d flush=%{public}d %{public}s",
        static_cast<long long>(drawUs), static_cast<long long>(state.version), button ? int(button->y) : 0,
        button ? int(button->height) : 0, button ? int(button->width) : 0, int(maxLines),
        button ? button->color : 0, int(state.pressedIndex >= 0), status, state.title.c_str());
#endif
    OH_LOG_Print(LOG_APP, LOG_INFO, 0, "OHCounter", "frame=%{public}d %{public}s", status, state.title.c_str());
}
