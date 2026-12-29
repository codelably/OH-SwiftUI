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
        });
    }
    ~Mount() {
        event.close();
        oh_counter_destroy(page);
    }
    void read() {
        auto begin = Clock::now();
        state = {};
        state.version = oh_page_read(
            page, &state,
            [](void *ptr, uint32_t identity, int role, int, float x, float y, float w, float h,
               uint32_t color, const char *title, int lines) {
                static_cast<Snapshot *>(ptr)->fills.push_back(
                    {x, y, w, h, color, title, role == Action, lines, identity});
            },
            &layout, &live);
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
    void draw(int scale, bool log = true) {
        int w = width * scale, h = height * scale;
        std::vector<uint32_t> pixels(w * h);
        OH_Drawing_Image_Info info{w, h, COLOR_FORMAT_RGBA_8888, ALPHA_FORMAT_PREMUL};
        auto bitmap = OH_Drawing_BitmapCreateFromPixels(&info, pixels.data(), w * 4);
        auto canvas = OH_Drawing_CanvasCreate();
        OH_Drawing_CanvasBind(canvas, bitmap);
        auto begin = Clock::now();
        OH_Drawing_CanvasClear(canvas, 0xffffffff);
        auto result = paintSnapshot(canvas, state, scale);
        if (state.fills.empty()) {
            for (auto pixel : pixels)
                assert(pixel == 0xffffffff);
        } else
            assert(result.second == 2);
        if (log)
            printf("density=%d elapsedUs=%lld layoutNs=%llu transferUs=%lld drawUs=%lld lines=%zu\n", scale,
                   us(start), (unsigned long long)layout, transfer, us(begin), result.second);
        OH_Drawing_CanvasDestroy(canvas);
        OH_Drawing_BitmapDestroy(bitmap);
    }
};
int main(int argc, char **) {
    setbuf(stdout, nullptr);
    if (argc > 1) {
        assert(oh_page_abi() != OH_PAGE_ABI && !oh_swift_node_create("Index"));
        printf("PASS incompatible ABI expected=%u actual=%u\n", OH_PAGE_ABI, oh_page_abi());
        return 0;
    }
    assert(oh_page_abi() == OH_PAGE_ABI);
    for (int scale : {1, 2}) {
        Mount a("LayoutLab");
        a.resize(240, 196, false);
        assert(a.live == 1);
        a.draw(scale);
        a.dump();
        Mount b("LayoutLab");
        assert(a.id != b.id);
        b.resize(240, 196);
        assert(b.live == 2);
        Mount order("OrderLab");
        uint32_t identity = 0;
        for (int w : {240, 360}) {
            if (w != 240) {
                oh_counter_touch(a.page, 1, 184.f / 240, 36.f / 196);
                a.resize(w, 196);
                oh_counter_touch(a.page, 3, 304.f / 360, 36.f / 196);
                a.tap(184, 36); // the previous center must miss
                drain();
                assert(a.state.fills.at(0).label == "Count 1" && a.wakes == 1);
            }
            order.resize(w, 196);
            assert(order.state.fills.size() == 2);
            rect(order.state.fills[0], w / 2 - 54, 50, 92, 32, scale);
            rect(order.state.fills[1], w / 2 - 54, 98, 108, 48, scale);
            const auto &f = a.state.fills;
            assert(f.size() == 5 && f[4].lineLimit == 2);
            rect(f[0], 12, 12, 116, 48, scale);
            rect(f[1], w - 100, 12, 88, 48, scale);
            rect(f[2], w - 88, 16, 64, 40, scale);
            rect(f[3], w / 2 - 60, 72, 120, 44, scale);
            rect(f[4], 12, 128, w - 24, 56, scale);
            if (!identity)
                identity = f[2].identity;
            assert(identity && f[2].identity == identity && f[1].identity != identity);
            a.tap(w - 56, 36); // top button wins over Under
            a.wait();
            assert(a.state.fills[2].identity == identity);
            a.draw(scale);
        }
        assert(a.state.fills[0].label == "Count 2");
        int previous = a.wakes;
        auto seq = a.state.version;
        a.tap(180, 94);
        a.wait();
        drain();
        assert(a.wakes == previous + 1 && a.state.version == seq + 1 && a.state.fills[0].label == "Count 4");
        std::vector<long long> latency;
        for (int i = 1; i <= 100; i++) {
            b.tap(184, 36);
            b.wait();
            assert(b.state.fills[0].label == "Count " + std::to_string(i));
            b.draw(scale, false);
            latency.push_back(us(b.start));
        }
        std::sort(latency.begin(), latency.end());
        printf("100 taps density=%d p50Us=%lld p95Us=%lld\n", scale, latency[49], latency[94]);
        assert(a.state.fills[0].label == "Count 4");
        a.tap(264, 36); // exposed edge of the lower button
        a.wait();
        assert(a.state.fills[0].label == "Count -1");
        for (int width : {240, 360}) {
            Mount c("EmptyLab");
            c.resize(width, 196);
            assert(c.state.fills.size() == 1);
            rect(c.state.fills[0], width / 2 - 40, 78, 80, 40, scale);
            c.tap(width / 2, 98);
            c.wait();
            c.dump();
            assert(c.state.fills.empty());
            c.draw(scale);
            c.tap(width / 2, 98);
            drain();
            assert(c.wakes == 1);
        }
    }
    drain();
    assert(!uv_loop_alive(loop));
    int before = callbacks;
    for (int i = 0; i < 50; ++i) {
        {
            Mount m("LayoutLab");
            m.resize(240, 196, false);
            assert(m.live == 1);
            m.tap(120, 94); // main queue work can outlive a view
            m.tap(184, 36); // a pending uv_async_t must be cancelled
            assert(m.wakes == 1);
        }
        drain();
        assert(!uv_loop_alive(loop) && callbacks == before);
    }
    {
        Mount m("Index");
        m.resize(320, 100);
        assert(m.live == 1 && m.state.fills.at(0).label == "Hello World");
        m.tap(160, 50);
        m.wait();
        assert(m.state.fills.at(0).label == "Welcome");
    }
    drain();
    assert(!uv_loop_alive(loop));
    puts("PASS resize, layout, hit testing, async coalescing, isolation, empty content, 50 unmounts");
}
