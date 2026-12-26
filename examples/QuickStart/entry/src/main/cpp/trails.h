#pragma once
#include <cstdint>

extern "C" {
void *oh_trails_create();
void oh_trails_update(void *handle, const char *command, int32_t id, void *context,
                      void (*emit)(void *, const char *));
void oh_trails_destroy(void *handle);
}
