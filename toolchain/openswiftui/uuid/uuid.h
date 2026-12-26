#pragma once
#include <string.h>
// Only the two libuuid operations used by Compute's non-Darwin trace key table.
typedef unsigned char uuid_t[16];
static inline int uuid_compare(const uuid_t a, const uuid_t b) { return memcmp(a, b, sizeof(uuid_t)); }
