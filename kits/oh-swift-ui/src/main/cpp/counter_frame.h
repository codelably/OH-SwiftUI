#pragma once
#include <cstdint>

// PageHost.swift lends label bytes for the duration of a frame callback.
enum ControlRole : int32_t { Label = 0, NativeTitle = 1, Action = 2 };
using EmitControl = void (*)(void *, int64_t version, int32_t role, int32_t pressed, int32_t index,
                            float x, float y, float width, float height, uint32_t color,
                            const char *label, int32_t lineLimit);
extern "C" {
#ifdef OH_SWIFT_PAGE
void *oh_swift_node_create(const char *name);
#endif
void *oh_counter_create(int32_t reference);
void oh_counter_destroy(void *);
void oh_counter_click(void *);
void oh_counter_touch(void *, int32_t, float, float);
void oh_counter_resize(void *, float, float);
void oh_counter_frame(void *, void *, EmitControl);
}
