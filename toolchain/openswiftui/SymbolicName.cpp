#include <swift/Demangling/Demangle.h>

// The OHOS SDK lacks libswiftDemangle. Only used on trusted compiler metadata
// from the running binary. Embedded reference payloads may include zero bytes.
// https://github.com/swiftlang/swift/blob/main/docs/ABI/Mangling.rst#symbolic-references
llvm::StringRef swift::Demangle::makeSymbolicMangledNameStringRef(const char *base) {
    size_t length = 0;
    while (auto tag = static_cast<unsigned char>(base[length])) {
        ++length;
        if (tag <= 0x17) length += 4;
        else if (tag <= 0x1f) length += sizeof(void *);
    }
    return {base, length};
}
