#pragma once
// Compute's existing non-Darwin type signature uses SHA-1. Delegate to the OHOS SDK.
#include <CryptoArchitectureKit/crypto_digest.h>
#include <cstdlib>
#include <cstring>

constexpr size_t PLATFORM_SHA1_DIGEST_LENGTH = 20;
struct PLATFORM_SHA1_CTX {
    OH_CryptoDigest *digest = nullptr;
    PLATFORM_SHA1_CTX() = default;
    PLATFORM_SHA1_CTX(const PLATFORM_SHA1_CTX &) = delete;
    PLATFORM_SHA1_CTX &operator=(const PLATFORM_SHA1_CTX &) = delete;
    ~PLATFORM_SHA1_CTX() { if (digest) OH_DigestCrypto_Destroy(digest); }
};

inline void PLATFORM_SHA1_Init(PLATFORM_SHA1_CTX *ctx) {
    if (OH_CryptoDigest_Create("SHA1", &ctx->digest) != CRYPTO_SUCCESS) std::abort();
}
inline void PLATFORM_SHA1_Update(PLATFORM_SHA1_CTX *ctx, const void *data, size_t size) {
    Crypto_DataBlob input{const_cast<uint8_t *>(static_cast<const uint8_t *>(data)), size};
    if (OH_CryptoDigest_Update(ctx->digest, &input) != CRYPTO_SUCCESS) std::abort();
}
inline void PLATFORM_SHA1_Final(unsigned char *dst, PLATFORM_SHA1_CTX *ctx) {
    Crypto_DataBlob output{};
    if (OH_CryptoDigest_Final(ctx->digest, &output) != CRYPTO_SUCCESS ||
        output.len != PLATFORM_SHA1_DIGEST_LENGTH) std::abort();
    std::memcpy(dst, output.data, output.len);
    OH_Crypto_FreeDataBlob(&output);
}
