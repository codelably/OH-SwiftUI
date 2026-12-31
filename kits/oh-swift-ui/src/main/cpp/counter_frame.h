#pragma once
#include <cstdint>

// v4: all calls and callbacks run on the UI thread. Each mount owns its graph;
// leaf IDs are scoped to that graph, sequence numbers to a single frame stream.
// Rectangles are logical vp. Touch inputs are fractions of the surface size.
// Copy UTF-8 labels before returning. Wake only schedules work, never re-enters Swift.
constexpr uint32_t OH_PAGE_ABI = 4;
using Measure = void (*)(void *, const char *, int32_t kind, float size, int32_t bold, int32_t lines,
                         float width, float *measuredWidth, float *measuredHeight);
// Each borrowed clip is five floats: x, y, width, height, corner radius in vp.
using Paint = void (*)(void *, uint32_t identity, int32_t role, int32_t pressed,
                       float x, float y, float width, float height, uint32_t color,
                       const char *label, int32_t lineLimit, int32_t kind, uint32_t ink, float size,
                       int32_t bold, float opacity, int32_t clipCount, const float *clips);

// PageHost.swift lends label bytes for the duration of a frame callback.
enum ControlRole : int32_t { Label = 0, NativeTitle = 1, Action = 2 };
using EmitControl = void (*)(void *, int64_t version, int32_t role, int32_t pressed, int32_t index,
                            float x, float y, float width, float height, uint32_t color,
                            const char *label, int32_t lineLimit);
extern "C" {
#ifdef OH_SWIFT_PAGE
uint32_t oh_page_abi();
const uint8_t *oh_page_asset(const char *, uint32_t *);
uint64_t oh_page_observe(void *, void *, void (*)(void *), void *, Measure);
using NodeEvent = void (*)(void *, const char *);
void oh_page_listen(void *, void *, NodeEvent);
int32_t oh_page_update(void *, const char *, int32_t dark, double scale);
void oh_page_flush(void *);
// Optional v4 shortcut. -2 means absent or stale, -1 means no pressed control.
int32_t oh_page_pressed(void *, int64_t version);
int64_t oh_page_read(void *, void *, Paint, uint64_t *layoutNS, int32_t *live);
void *oh_swift_node_create(const char *name);
#endif
void *oh_counter_create(int32_t reference);
void oh_counter_destroy(void *);
void oh_counter_click(void *);
void oh_counter_touch(void *, int32_t, float, float);
void oh_counter_resize(void *, float, float);
void oh_counter_frame(void *, void *, EmitControl);
}
