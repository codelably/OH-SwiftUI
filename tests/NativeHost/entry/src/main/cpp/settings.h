#pragma once
#include <cstddef>
#include <cstdint>

extern "C" {
void *oh_settings_create();
void oh_settings_update(void *handle, const char *command, const uint8_t *bytes, size_t length,
                        void *context, void (*emit)(void *, const char *));
void oh_settings_destroy(void *handle);
}
