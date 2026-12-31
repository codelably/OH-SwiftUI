#pragma once
#include <ace/xcomponent/native_interface_xcomponent.h>
#include <native_drawing/drawing_gpu_context.h>
#include <native_drawing/drawing_surface.h>
#include <string>
#ifdef OH_SWIFT_PAGE
#include <EGL/egl.h>
#include <chrono>
#include "page_resources.h"
#endif
#ifdef OH_OPEN_SWIFTUI
#include <vector>
struct Fill {
    float x, y, width, height;
    uint32_t color;
    std::string label;
    bool isButton;
    int lineLimit;
    uint32_t identity = 0;
#ifdef OH_SWIFT_PAGE
    int kind = 0;
    uint32_t ink = 0;
    float size = 17;
    bool bold = false;
    float opacity = 1;
    std::vector<float> clips;
#endif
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

#ifdef OH_SWIFT_PAGE
inline void collectPaint(void *context, uint32_t identity, int role, int pressed,
        float x, float y, float w, float h, uint32_t color, const char *title, int lines,
        int kind, uint32_t ink, float size, int bold, float opacity, int count, const float *clips) {
    auto &snapshot = *static_cast<Snapshot *>(context);
    if (pressed) snapshot.pressedIndex = static_cast<int>(snapshot.fills.size());
    snapshot.fills.push_back({x,y,w,h,color,title,role == Action,lines,identity,kind,ink,size,bold != 0,opacity,{}});
    if (count > 0) snapshot.fills.back().clips.assign(clips, clips + count * 5);
}
#endif

class CounterSurface {
public:
    bool dark = false;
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
#ifdef OH_SWIFT_PAGE
    using Clock = std::chrono::steady_clock;
    Clock::time_point started = Clock::now(), invalidated{}, requested{};
    uint64_t mountID = 0, layoutNS = 0, transferNS = 0;
    int32_t live = 0;
    bool first = true;
    PageResources resources;
#endif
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
