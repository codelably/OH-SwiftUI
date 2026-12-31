#pragma once
#include "counter_frame.h"
#include "page_queue.h"
#include "page_paint.h"
#include <native_drawing/drawing_bitmap.h>
#include <cassert>
#include <cmath>
#include <cstdio>
#include <unistd.h>

using Clock = std::chrono::steady_clock;
static int callbacks;
static void rect(const Fill &f, float x, float y, float w, float h, int scale) {
    for (float d : {f.x - x, f.y - y, f.x + f.width - x - w, f.y + f.height - y - h})
        assert(fabs(d) * scale <= 1);
}
static auto loop = uv_default_loop();
static void drain() {
    for (int i = 0; i < 6; ++i)
        uv_run(loop, UV_RUN_NOWAIT);
}
static long long us(Clock::time_point start) {
    return std::chrono::duration_cast<std::chrono::microseconds>(Clock::now() - start).count();
}

struct Mount {
    Clock::time_point start = Clock::now();
    void *page;
    PageWake event;
    PageResources resources;
    Snapshot state;
    uint64_t id = 0, layout = 0;
    int live = 0, wakes = 0, deliveries = 0;
    float width = 0, height = 0;
    long long transfer = 0;

    explicit Mount(const char *name) : page(oh_swift_node_create(name)) {
        assert(page && event.bind(loop, this, [](uv_async_t *e) {
            auto m = static_cast<Mount *>(e->data);
            ++callbacks;
            ++m->deliveries;
            oh_page_flush(m->page);
            m->read();
        }));
        id = oh_page_observe(page, this, [](void *ctx) {
            auto m = static_cast<Mount *>(ctx);
            ++m->wakes;
            m->event.signal();
        }, &resources, PageResources::measure);
    }
    ~Mount() { close(); }
    void close() {
        if (!page) return;
        event.close();
        oh_counter_destroy(page);
        page = nullptr;
        resources.clear();
    }
    void read() {
        auto begin = Clock::now();
        state = {};
        state.version = oh_page_read(page, &state, collectPaint, &layout, &live);
        transfer = us(begin);
    }
    void resize(float w, float h, bool log = true) {
        width = w;
        height = h;
        oh_counter_resize(page, w, h);
        read();
        if (log)
            dump();
    }
    void dump() {
        printf("mount=%llu seq=%lld live=%d ", (unsigned long long)id, (long long)state.version, live);
        for (auto &f : state.fills)
            printf("%s#%u[%g,%g %gx%g] ", f.label.c_str(), f.identity, f.x, f.y, f.width, f.height);
        puts("");
    }
    void tap(float x, float y) {
        start = Clock::now();
        for (int action : {1, 3})
            oh_counter_touch(page, action, x / width, y / height);
    }
    void wait() {
        auto before = deliveries;
        for (int i = 0; i < 1000 && deliveries == before; i++) {
            uv_run(loop, UV_RUN_NOWAIT);
            if (deliveries == before)
                usleep(1000);
        }
        assert(deliveries > before);
    }
    std::vector<uint32_t> draw(int scale, bool log = true, size_t expectedLines = 2) {
        int w = width * scale, h = height * scale;
        std::vector<uint32_t> pixels(w * h);
        OH_Drawing_Image_Info info{w, h, COLOR_FORMAT_RGBA_8888, ALPHA_FORMAT_PREMUL};
        auto bitmap = OH_Drawing_BitmapCreateFromPixels(&info, pixels.data(), w * 4);
        auto canvas = OH_Drawing_CanvasCreate();
        OH_Drawing_CanvasBind(canvas, bitmap);
        auto begin = Clock::now();
        OH_Drawing_CanvasClear(canvas, 0xffffffff);
        auto result = paintSnapshot(canvas, state, scale, resources);
        if (state.fills.empty()) {
            for (auto pixel : pixels)
                assert(pixel == 0xffffffff);
        } else
            assert(result.second == expectedLines);
        if (log)
            printf("density=%d elapsedUs=%lld layoutNs=%llu transferUs=%lld drawUs=%lld lines=%zu\n", scale,
                   us(start), (unsigned long long)layout, transfer, us(begin), result.second);
        OH_Drawing_CanvasDestroy(canvas);
        OH_Drawing_BitmapDestroy(bitmap);
        return pixels;
    }
};
