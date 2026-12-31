#include "LayoutMount.h"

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
    const auto updated = shop.draw(scale);
    assert(!r.images.empty());
    r.finishFrame(); // The next frame no longer uses the card image.
    assert(r.images.empty());
    assert(shop.draw(scale) == updated && r.imageCreates == 2);
    shop.close();
    assert(!r.fonts && r.images.empty() && r.paragraphs.empty());
    printf("PASS graphics density=%d creates/hits fonts=%u/%u paragraphs=%u/%u images=%u/%u released\n",
           scale, r.fontCreates, r.fontHits, r.paragraphCreates, r.paragraphHits, r.imageCreates, r.imageHits);
}
static void interop() {
    Mount a("Profile"), b("Profile");
    std::vector<std::string> events[2];
    auto receive = [](void *ctx, const char *message) {
        static_cast<std::vector<std::string> *>(ctx)->emplace_back(message);
    };
    oh_page_listen(a.page, &events[0], receive);
    oh_page_listen(b.page, &events[1], receive);
    assert(oh_page_update(a.page, R"({"user":"Ann","note":null,"score":1.5})", 0, 1) == 1);
    assert(oh_page_update(b.page, R"({"user":"Ben"})", 0, 1) == 1);
    a.resize(300, 190);
    b.resize(300, 190);
    auto find = [](Mount &m, std::string label) {
        for (auto &f : m.state.fills) if (f.label == label) return f;
        m.dump();
        assert(false && "Missing profile control");
        return Fill{};
    };
    auto tap = [&](Mount &m, std::string label) {
        auto f = find(m, label);
        m.tap(f.x + f.width/2, f.y + f.height/2);
    };
    find(a, "Ann 0 light");
    find(b, "Ben 0 light");
    assert(a.id != b.id && events[0].empty() && events[1].empty());
    tap(a, "Edit 0");
    a.wait();
    find(a, "Ann 1 light");
    auto before = a.deliveries;
    auto size = find(a, "Later").size;
    assert(oh_page_update(a.page, R"({"user":"Ignored"})", 0, 1) == 1);
    auto locked = R"({"user":"Ana","locked":true})";
    assert(oh_page_update(a.page, locked, 1, 1.5) == 1);
    assert(oh_page_update(a.page, locked, 1, 1.5) == 0);
    assert(oh_page_update(a.page, R"({"user":[]})", 0, 1) == -1);
    assert(oh_page_update(a.page, "{}", 0, 0) == -1);
    drain();
    a.dump();
    assert(a.deliveries == before+1);
    auto label = find(a, "Ana 1 dark");
    assert(label.size == 24 && label.ink == 0xFFFFFFFF && find(a, "Later").size == size);
    assert(!find(a, "Edit 1").isButton && !find(a, "Submit").isButton);
    tap(a, "Edit 1");
    tap(a, "Submit");
    drain();
    assert(events[0].size() == 1 && events[0][0].find("change") != std::string::npos &&
           events[0][0].find("Ann") != std::string::npos && events[0][0].find("Ana") != std::string::npos);
    assert(oh_page_update(a.page, R"({"user":"Ana"})", 0, 1) == 1);
    a.wait();
    tap(a, "Edit 1");
    a.wait();
    find(a, "Ana 2 light");
    tap(a, "Submit");
    assert(events[0].size() == 2 && events[0][1].find("submit") != std::string::npos &&
           events[0][1].find("\"count\":2") != std::string::npos &&
           events[0][1].find("\"instanceId\":\"" + std::to_string(a.id) + "\"") != std::string::npos);
    assert(b.deliveries == 0 && events[1].empty());
    find(b, "Ben 0 light");
    tap(b, "Submit");
    assert(events[1].size() == 1 && events[1][0].find("Ben") != std::string::npos);
    auto start = Clock::now();
    for (int i = 0; i < 100; ++i) {
        auto data = "{\"user\":\"Test" + std::to_string(i) + "\"}";
        auto t = Clock::now();
        assert(oh_page_update(a.page, data.c_str(), 0, 1) == 1);
        auto update = us(t);
        auto n = a.deliveries;
        drain();
        assert(a.deliveries == n+1 && events[0].size() == i+3);
        printf("inputUs=%lld roundTripUs=%lld\n", update, us(t));
    }
    const auto duration = us(start);
    tap(b, "Later");
    drain();
    assert(events[1].size() == 2 && events[1][1].find("later") != std::string::npos);
    tap(a, "Later");
    a.close();
    drain();
    assert(events[0].size() == 102 && events[1].size() == 2);
    b.close();
    drain();
    printf("PASS interop 100 updates elapsedUs=%lld stale=0\n", duration);
}

int main(int argc, char **) {
    setbuf(stdout, nullptr);
    if (argc > 1) {
        assert(oh_page_abi() != OH_PAGE_ABI && !oh_swift_node_create("Index"));
        printf("PASS incompatible ABI expected=%u actual=%u\n", OH_PAGE_ABI, oh_page_abi());
        return 0;
    }
    assert(oh_page_abi() == OH_PAGE_ABI);
    interop();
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
                const auto oldVersion = a.state.version;
                Snapshot pressed{};
                oh_page_read(a.page, &pressed, collectPaint, &a.layout, &a.live);
                assert(pressed.pressedIndex >= 0 && oh_page_pressed(a.page, oldVersion) == pressed.pressedIndex);
                assert(oh_page_pressed(b.page, b.state.version) == -1);
                a.resize(w, 196);
                assert(oh_page_pressed(a.page, oldVersion) == -2);
                assert(oh_page_pressed(a.page, a.state.version) == -1);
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
