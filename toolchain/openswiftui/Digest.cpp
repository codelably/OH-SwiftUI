#include "platform/sha.h"

// Same target SDK provider as Compute. StrongHash expects a fixed 20-byte result.
extern "C" void oh_ui_digest(const void *data, size_t count, unsigned char *out) {
    PLATFORM_SHA1_CTX ctx;
    PLATFORM_SHA1_Init(&ctx);
    if (count) PLATFORM_SHA1_Update(&ctx, data, count);
    PLATFORM_SHA1_Final(out, &ctx);
}
