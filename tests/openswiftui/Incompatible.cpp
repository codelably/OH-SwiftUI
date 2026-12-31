#include "counter_frame.h"

// Resolve every symbol, but advertise an incompatible ABI. Calling create is a bug.
uint32_t oh_page_abi() { return 3; }
void *oh_swift_node_create(const char *) { __builtin_trap(); }
const uint8_t *oh_page_asset(const char *, uint32_t *) { return nullptr; }
uint64_t oh_page_observe(void *, void *, void (*)(void *), void *, Measure) { return 0; }
void oh_page_listen(void *, void *, NodeEvent) {}
int32_t oh_page_update(void *, const char *, int32_t, double) { return -1; }
void oh_page_flush(void *) {}
int64_t oh_page_read(void *, void *, Paint, uint64_t *, int32_t *) { return 0; }
void oh_counter_destroy(void *) {}
void oh_counter_click(void *) {}
void oh_counter_touch(void *, int32_t, float, float) {}
void oh_counter_resize(void *, float, float) {}
void oh_counter_frame(void *, void *, EmitControl) {}
