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
static void graphics(int scale) {
    Mount shop("Shop"), pictures("PictureLab");
    shop.resources.density = pictures.resources.density = scale;
    shop.resize(240, 320);
    pictures.resize(160, 260);
    auto card = shop.draw(scale);
    auto grid = pictures.draw(scale, true, 1);
    const auto &s = shop.state.fills;
    const auto &g = pictures.state.fills;
    assert(s.size() == 10 && g.size() == 9);
    auto rgb = [scale](const auto &data, int stride, int x, int y) {
        auto value = data.at((y * scale * stride + x) * scale);
        return ((value & 255) << 16) | (value & 0xff00) | ((value >> 16) & 255);
    };
    auto hasInk = [&](const auto &data, int stride, const Fill &f, int color = 0) {
        for (int y = f.y; y < f.y + f.height; ++y)
            for (int x = f.x; x < f.x + f.width; ++x) {
                auto c = rgb(data, stride, x, y);
                if (color == 1 ? (c >> 16) > (c & 255) + 80 :
                    color == 2 ? (c & 255) > (c >> 16) + 80 : c != 0xffffff) return true;
            }
        return false;
    };
    auto pixel = [&](int i, int x, int y) { return rgb(grid, 160, g[i].x + x, g[i].y + y); };
    assert(pixel(0,40,8) == 0xffffff && pixel(0,8,40) == 0xff0000 && pixel(0,40,40) == 0xff00);
    assert(pixel(2,8,40) == 0xffffff && pixel(2,40,8) == 0xff0000 && pixel(2,40,40) == 0xff00);
    assert(pixel(1,2,2) == 0xffffff && pixel(1,8,40) == 0xff00);
    assert(pixel(3,1,1) == 0xffffff && pixel(3,40,8) == 0xff00);
    auto mix = pixel(3,40,40);
    assert(g[4].opacity == 0.5f && (mix >> 16) >= 120 && (mix >> 16) <= 135 && (mix & 0xff00) >= 0x7000);
    assert(g[5].kind == OriginalImage && !pictures.resources.image("missing").pixels && hasInk(grid,160,g[5]));
    assert(g[6].kind == Symbol && std::string(symbolGlyph(g[6].label)) == "?" && hasInk(grid,160,g[6]));
    assert(g[7].size == 12 && g[8].size == 24 && g[8].width > 1.8 * g[7].width && g[8].height > g[7].height);
    for (int i : {7, 8}) {
        auto &f = g[i];
        auto p = pictures.resources.paragraph(f.label.c_str(), f.size*scale, f.width*scale, 1, false, f.ink);
        assert(fabs(OH_Drawing_TypographyGetHeight(p) - f.height*scale) <= 2 && hasInk(grid,160,f));
        assert(fabs(OH_Drawing_TypographyGetMaxIntrinsicWidth(p) - f.width*scale) <= 2);
    }
    assert(s[0].kind == FillImage && rgb(card,240,s[0].x+1,s[0].y+1) == 0xffffff);
    assert(s[1].size == 20 && s[1].bold && hasInk(card,240,s[1],1));
    assert(s[2].kind == Symbol && std::string(symbolGlyph(s[2].label)) == "★" && hasInk(card,240,s[2],2));
    auto &desc = s[3];
    auto p = shop.resources.paragraph(desc.label.c_str(), desc.size*scale, desc.width*scale, 2, false, desc.ink);
    assert(desc.lineLimit == 2 && OH_Drawing_TypographyDidExceedMaxLines(p) && hasInk(card,240,desc));
    assert(s[4].kind == Line && s[4].height == 1 && hasInk(card,240,s[4]));
    rect(s[5], s[6].x, s[6].y, 60, 24, scale);
    rect(s[7], s[8].x-8, s[8].y-8, 76, 40, scale);
    assert(rgb(card,240,s[6].x-4,s[6].y) == 0xffffff && rgb(card,240,s[8].x-4,s[8].y) != 0xffffff);
    auto &r = shop.resources;
    auto hits = r.paragraphHits, creates = r.paragraphCreates, images = r.imageHits;
    assert(shop.draw(scale) == card);
    assert(r.fontCreates == 1 && r.fontHits && r.imageCreates == 1 && r.imageHits > images);
    assert(r.paragraphCreates == creates && r.paragraphHits > hits);
    shop.tap(s[9].x + 80, s[9].y + 20);
    shop.wait();
    drain();
    assert(shop.wakes == 1 && shop.state.fills.at(9).label == "加入购物车 1");
    shop.draw(scale);
    shop.close();
    assert(!r.fonts && r.images.empty() && r.paragraphs.empty());
    printf("PASS graphics density=%d creates/hits fonts=%u/%u paragraphs=%u/%u images=%u/%u released\n",
           scale, r.fontCreates, r.fontHits, r.paragraphCreates, r.paragraphHits, r.imageCreates, r.imageHits);
}
int main(int argc, char **) {
    setbuf(stdout, nullptr);
    if (argc > 1) {
        assert(oh_page_abi() != OH_PAGE_ABI && !oh_swift_node_create("Index"));
        printf("PASS incompatible ABI expected=%u actual=%u\n", OH_PAGE_ABI, oh_page_abi());
        return 0;
    }
    assert(oh_page_abi() == OH_PAGE_ABI);
    for (int scale : {1, 2}) {
        graphics(scale);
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
            // Padding proposes a 92 x 32 box. The label now reports its measured glyph bounds.
            const auto &outer = order.state.fills[0];
            assert(outer.width > 0 && outer.width <= 92 && outer.height > 0 && outer.height <= 32);
            rect(outer, w / 2 - 8 - outer.width / 2, 66 - outer.height / 2, outer.width, outer.height, scale);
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
            // Four stable labels and one changing counter. Retired titles
            // must not build up, even when the frame includes a measure pass.
            assert(b.resources.paragraphs.size() <= 10);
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
            assert(c.resources.paragraphs.empty());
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
