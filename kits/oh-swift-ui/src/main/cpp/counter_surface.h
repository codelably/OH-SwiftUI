#pragma once
#include <ace/xcomponent/native_interface_xcomponent.h>
#include <native_drawing/drawing_gpu_context.h>
#include <native_drawing/drawing_surface.h>
#include <string>
#ifdef OH_SWIFT_PAGE
#include <EGL/egl.h>
#endif
#ifdef OH_OPEN_SWIFTUI
#include <vector>
struct Fill {
    float x, y, width, height;
    uint32_t color;
    std::string label;
    bool isButton;
    int lineLimit;
};
#endif

struct Snapshot {
    std::string title, button;
    bool pressed = false;
    float left, top, right, bottom;
#ifdef OH_OPEN_SWIFTUI
    int64_t version = 0;
    int pressedIndex = -1;
    std::vector<Fill> fills;
#endif
};

class CounterSurface {
public:
    bool attach(ArkUI_NodeHandle node);
    void detach();
    void requestFrame();
    void (*cancelTouch)(void *) = nullptr;
#ifdef OH_OPEN_SWIFTUI
    void (*layout)(void *, float, float) = nullptr;
    float density = 1;
#endif
    void *owner = nullptr;
    Snapshot state;
    float width = 0, height = 0;

private:
    static CounterSurface *from(OH_ArkUI_SurfaceHolder *holder);
    void resize(uint64_t w, uint64_t h);
    void reset();
    void draw();
    ArkUI_NodeHandle node = nullptr;
    OH_ArkUI_SurfaceHolder *holder = nullptr;
    OH_ArkUI_SurfaceCallback *callbacks = nullptr;
    OH_Drawing_GpuContext *gpu = nullptr;
    OH_Drawing_Surface *surface = nullptr;
#ifdef OH_SWIFT_PAGE
    EGLDisplay display = EGL_NO_DISPLAY;
    EGLContext context = EGL_NO_CONTEXT;
    EGLSurface drawable = EGL_NO_SURFACE;
#endif
    bool pending = false;
    bool visible = true;
};
