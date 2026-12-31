// Test executable only. Forward to the device allocator unchanged. No process
// injection, system configuration or shipping SDK changes are required.
#include <dlfcn.h>
#include <execinfo.h>
#include <pthread.h>
#include <cstdlib>
#include <cstdio>
#include <cstdint>
#include <cassert>
#include <atomic>
#include <cstring>

namespace {
struct Record {
    void *ptr;
    void *caller;
    size_t size;
    int step;
    unsigned trace;
};
constexpr unsigned limit = 1 << 17;
Record records[limit];
std::atomic_flag locked = ATOMIC_FLAG_INIT;
struct Lock {
    Lock() { while (locked.test_and_set(std::memory_order_acquire)) {} }
    ~Lock() { locked.clear(std::memory_order_release); }
};
std::atomic<int> epoch{0};
std::atomic<bool> tracing{false};
pthread_t owner;
void *samples[2048][16];
unsigned sampled;
size_t reused, calls, frees, bytes, missing, peak;
unsigned slot(void *ptr) {
    return (uintptr_t(ptr) >> 4) * 2654435761u & (limit - 1);
}
void remember(void *ptr, size_t size, void *caller) {
    auto step = epoch.load();
    if (!step || !ptr) return;
    unsigned trace = 0;
    if (tracing && pthread_equal(owner, pthread_self()) && sampled < 2047) {
        tracing = false;
        trace = ++sampled;
        backtrace(samples[trace],16);
        tracing = true;
    }
    Lock lock;
    if (!epoch) return;
    unsigned i = slot(ptr);
    while (records[i].ptr) {
        if (records[i].ptr == ptr) {
            bytes -= records[i].size;
            ++frees;
            ++reused;
            break;
        }
        i = (i+1) % limit;
    }
    records[i] = {ptr, caller, size, step, trace};
    bytes += size;
    ++calls;
    if (calls - frees >= limit / 2) abort();
    if (calls - frees > peak) peak = calls - frees;
}
size_t forget(void *ptr) {
    if (!epoch || !ptr) return 0;
    Lock lock;
    if (!epoch) return 0;
    unsigned i = slot(ptr);
    while (records[i].ptr && records[i].ptr != ptr) i = (i+1) % limit;
    if (!records[i].ptr) { ++missing; return 0; }
    size_t size = records[i].size;
    bytes -= size;
    ++frees;
    // Shift displaced entries back to keep subsequent lookups valid.
    for (unsigned j = (i+1)%limit; records[j].ptr; j = (j+1)%limit) {
        unsigned home = slot(records[j].ptr);
        if ((i + limit - home)%limit < (j + limit - home)%limit) {
            records[i] = records[j];
            i = j;
        }
    }
    records[i] = {};
    return size;
}
template<typename T> T next(const char *name) {
    auto fn = reinterpret_cast<T>(dlsym(RTLD_NEXT, name));
    if (!fn) abort();
    return fn;
}
}
extern "C" void *malloc(size_t n) {
    static auto real = next<decltype(&malloc)>("malloc");
    auto ptr = real(n);
    remember(ptr,n,__builtin_return_address(0));
    return ptr;
}
extern "C" void free(void *ptr) {
    static auto real = next<decltype(&free)>("free");
    forget(ptr);
    real(ptr);
}
extern "C" void *calloc(size_t count, size_t n) {
    static auto real = next<decltype(&calloc)>("calloc");
    auto ptr = real(count,n);
    remember(ptr,n*count,__builtin_return_address(0));
    return ptr;
}
extern "C" void *realloc(void *ptr, size_t n) {
    static auto real = next<decltype(&realloc)>("realloc");
    auto old = forget(ptr);
    auto out = real(ptr,n);
    if (out) remember(out,n,__builtin_return_address(0));
    else if (n && old) remember(ptr,old,__builtin_return_address(0));
    return out;
}
extern "C" void *aligned_alloc(size_t alignment, size_t n) {
    // Keep aligned_alloc paired with the forwarded musl malloc. Count the
    // public posix_memalign request only, to avoid counting its delegate twice.
    static auto real = next<decltype(&aligned_alloc)>("aligned_alloc");
    return real(alignment,n);
}
extern "C" int posix_memalign(void **out, size_t alignment, size_t n) {
    static auto real = next<decltype(&posix_memalign)>("posix_memalign");
    auto result = real(out,alignment,n);
    if (!result) remember(*out,n,__builtin_return_address(0));
    return result;
}

void beginLedger() {
    // Calibration is outside the six measurement intervals.
    epoch = 1;
    void *ptr = malloc(123456);
    {
        Lock lock;
        assert(bytes == 123456 && calls == 1);
    }
    free(ptr);
    {
        Lock lock;
        assert(bytes == 0 && frees == 1);
        calls = frees = missing = peak = 0;
    }
}
void snapshot(int step) {
    size_t a, f, b, m, p, duplicates, older = 0;
    {
        Lock lock;
        a = calls; f = frees; b = bytes; m = missing; p = peak; duplicates = reused;
        for (const auto &r : records) if (r.ptr && r.step < epoch) older += r.size;
    }
    printf("reused=%zu older=%zu ",duplicates,older);
    printf("step=%d allocated=%zu freed=%zu unmatched=%zu live=%zu bytes=%zu peak=%zu\n",step,a,f,m,a-f,b,p);
    if (step > 0) epoch = step + 1;
}
void traceNext() {
    owner = pthread_self();
    void *warmup[16];
    backtrace(warmup,16);
    tracing = true;
}
void traceEnd() {
    tracing = false;
    Record live[2048];
    size_t count = 0;
    {
        Lock lock;
        for (auto &r : records) if (r.ptr && r.trace) live[count++] = r;
    }
    for (size_t i = 0; i < count; ++i) {
        const auto &r = live[i];
        printf("stack size=%zu",r.size);
        for (auto pc : samples[r.trace]) {
            if (!pc) break;
            Dl_info info{};
            if (!dladdr(pc,&info) || !info.dli_fname) continue;
            auto name = strrchr(info.dli_fname,'/');
            printf(" %s+%zx",name ? name+1 : info.dli_fname,uintptr_t(pc)-uintptr_t(info.dli_fbase));
        }
        puts("");
    }
}
void report() {
    epoch = 0;
    // Copy under the lock, then symbolize outside it. Limit diagnostics if
    // there is a regression. The snapshot always counts the complete table.
    Record outstanding[64];
    size_t count = 0;
    {
        Lock lock;
        for (auto &r : records) if (r.ptr && count < 64) outstanding[count++] = r;
    }
    for (size_t i=0; i<count; ++i) {
        auto &r = outstanding[i];
        Dl_info info{};
        dladdr(r.caller,&info);
        printf("live step=%d size=%zu %s+0x%zx %s\n", r.step, r.size,
            info.dli_fname ? info.dli_fname : "?", uintptr_t(r.caller) - uintptr_t(info.dli_fbase),
            info.dli_sname ? info.dli_sname : "?");
    }
}
