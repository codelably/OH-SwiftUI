#include "ComputeCxx/IAGUniqueID.h"
#include "Graph/KeyTable.h"
#include <platform/sha.h>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>

extern "C" int32_t check_swift_state(uint32_t, uint32_t);

// The standalone probe has no graph tracing service. Allocation failures remain fatal.
[[noreturn]] void IAG::precondition_failure(const char *format, ...) {
    va_list args;
    va_start(args, format);
    vfprintf(stderr, format, args);
    va_end(args);
    abort();
}

int main() {
    PLATFORM_SHA1_CTX ctx;
    PLATFORM_SHA1_Init(&ctx);
    PLATFORM_SHA1_Update(&ctx, "a", 1);
    PLATFORM_SHA1_Update(&ctx, "bc", 2);
    unsigned char result[PLATFORM_SHA1_DIGEST_LENGTH];
    PLATFORM_SHA1_Final(result, &ctx);
    constexpr unsigned char expected[] = {0xa9,0x99,0x3e,0x36,0x47,0x06,0x81,0x6a,0xba,0x3e,
                                          0x25,0x71,0x78,0x50,0xc2,0x6c,0x9c,0xd0,0xd8,0x9d};
    if (memcmp(result, expected, sizeof(expected))) return 14;
    IAG::Graph::KeyTable table(nullptr);
    auto first = IAGMakeUniqueID();
    auto second = IAGMakeUniqueID();
    if (first <= 0 || second != first + 1) return 10;
    for (unsigned i = 0; i < 256; ++i) {
        char name[32];
        snprintf(name, sizeof(name), "counter.%u", i);
        if (table.insert(name) != i) return 11;
    }
    if (table.size() != 256) return 12;
    for (unsigned i = 0; i < table.size(); ++i) {
        char name[32];
        snprintf(name, sizeof(name), "counter.%u", i);
        const char *found = nullptr;
        if (table.lookup(name, &found) != i || !found || strcmp(name, found) ||
            strcmp(name, table.get(i))) return 13;
    }
    if (int status = check_swift_state(first, second)) return status;
    puts("PASS Compute KeyTable=256 UniqueID OpenSwiftUICore VersionSeed BloomFilter");
    return 0;
}
