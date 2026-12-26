#include "../../kits/oh-swift-ui/src/main/cpp/counter_frame.h"
#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include "../../examples/QuickStart/entry/src/main/cpp/trails.h"
#include "../../examples/QuickStart/entry/src/main/cpp/settings.h"

static void settings() {
    auto *page = oh_settings_create();
    auto send = [page](const char *command, const std::string &text = "") {
        std::string json;
        oh_settings_update(page, command, reinterpret_cast<const uint8_t *>(text.data()), text.size(),
                           &json, [](void *ctx, const char *bytes) { *static_cast<std::string *>(ctx) = bytes; });
        assert(!json.empty());
        return json;
    };
    assert(send("begin").find("\"valid\":false") != std::string::npos);
    assert(send("name", "  ").find("\"valid\":false") != std::string::npos);
    assert(send("name", "江南👩‍💻").find("\"nameLength\":3") != std::string::npos);
    assert(send("city", "杭州").find("江南👩‍💻 · 杭州") != std::string::npos);
    send("largeText", "1");
    assert(send("save").find("\"dirty\":false") != std::string::npos);
    assert(send("name", std::string(25, 'x')).find("\"valid\":false") != std::string::npos);
    send("save");
    send("largeText", "0");
    auto restored = send("cancel");
    assert(restored.find("江南👩‍💻 · 杭州") != std::string::npos && restored.find("\"largeText\":true") != std::string::npos);
    assert(send("name", std::string(24, 'a')).find("\"valid\":true") != std::string::npos);
    assert(send("city", std::string(25, 'a')).find("\"valid\":false") != std::string::npos);
    oh_settings_destroy(page);
    puts("PASS Swift settings Unicode validation, preview, save and cancel");
}

static void trails(bool empty) {
    puts("creating trail list");
    void *session = oh_trails_create();
    auto send = [session](const char *command, int id = 0) {
        std::string json;
        oh_trails_update(session, command, id, &json, [](void *ctx, const char *s) {
            *static_cast<std::string *>(ctx) = s;
        });
        assert(!json.empty());
        return json;
    };
    auto initial = send("read");
    assert(initial.find("\"rowHeight\":76") != std::string::npos);
    send("save", 2);
    send("filter");
    assert(send("open", 3).find("\"detail\"") == std::string::npos);
    send("add");
    assert(send("open", 37).find("\"detail\"") != std::string::npos);
    assert(send("delete").find("\"id\":37") == std::string::npos);
    assert(send("open", 37).find("\"detail\"") == std::string::npos);
    send("open", 2);
    if (!empty) {
        send("save", 2);
        send("back");
        send("filter");
        send("theme");
        send("open", 23);
        send("back");
        oh_trails_destroy(session);
        return;
    }
    send("back");
    for (int id = 1; id <= 36; ++id) {
        if (id % 4 == 1 || id == 2) send("save", id);
    }
    assert(send("read").find("\"rows\":[]") != std::string::npos);
    send("add");
    send("open", 38);
    oh_trails_destroy(session);
    puts("PASS OpenSwiftUI ForEach list");
}

struct Item {
    int role, lines;
    float x, y, w, h;
    char text[128];
};
struct Frame {
    int64_t version = 0;
    int size = 0, pressed = -1;
    Item items[4]{};
};

static Frame read(void *page) {
    Frame frame;
    oh_counter_frame(page, &frame, [](void *ctx, int64_t version, int role, int pressed, int index,
                                      float x, float y, float w, float h, uint32_t, const char *title, int lines) {
        auto &f = *static_cast<Frame *>(ctx);
        assert(index == f.size && index < 4 && version > 0);
        if (pressed) {
            assert(f.pressed == -1 && role == Action);
            f.pressed = index;
        }
        f.version = version;
        auto &item = f.items[f.size++];
        item = {role, lines, x, y, w, h, {}};
        snprintf(item.text, sizeof(item.text), "%s", title);
    });
    return frame;
}

static Frame check(void *page, int count, float width, float height, bool reference = false) {
    auto f = read(page);
    printf("v=%lld count=%d size=%gx%g ", (long long)f.version, count, width, height);
    for (int i = 0; i < f.size; i++) {
        auto &v = f.items[i];
        printf("[%g %g %g %g %s]", v.x, v.y, v.w, v.h, v.text);
    }
    puts("");
    assert(f.pressed == -1 && f.size == (reference ? 3 : 4));
    char title[64];
    snprintf(title, sizeof(title), "点击次数：%d", count);
    const auto &[first, second, increase, reset] = f.items;
    assert(!strcmp(title, second.text) && !strcmp(increase.text, "增加"));
    assert(first.role == Label && increase.role == Action);
    if (reference) {
        assert(!strcmp(first.text, "你好，鸿蒙") && second.role == Label);
        assert(first.x == 0 && second.x == 0 && increase.x == 0 && increase.w == width);
        assert(fabs(second.y - first.h - 20) <= 1 && fabs(increase.y - second.y - second.h - 20) <= 1);
    } else {
        assert(first.lines == 2 && second.role == NativeTitle && reset.role == Action && !strcmp(reset.text, "归零"));
        assert(first.x == 0 && first.y == 0 && first.h == 80 && second.x == first.w + 8);
        assert(second.x + second.w == width && increase.x == 0 && increase.w == first.w);
        assert(increase.y == (count % 2 ? 100 : 90) && increase.h + increase.y == height);
        assert(reset.x == second.x && reset.w == second.w && reset.y == increase.y);
    }
    return f;
}

static void tap(void *page, float x, float y = .8f) {
    oh_counter_touch(page, 1, x, y);
    oh_counter_touch(page, 3, x, y);
}

int main() {
    setbuf(stdout, nullptr);
    settings();
    trails(true);
    for (int i = 0; i < 20; ++i) trails(false);
    puts("PASS 20 trail list mounts");
    auto *page = oh_counter_create(0);
    oh_counter_resize(page, 472, 180);
    auto first = check(page, 0, 472, 180);
    tap(page, .25f);
    assert(check(page, 1, 472, 180).version > first.version);
    oh_counter_touch(page, 1, .75f, .8f);
    assert(read(page).pressed == 3);
    oh_counter_touch(page, 2, .25f, .8f);
    oh_counter_touch(page, 3, .75f, .8f);
    tap(page, .5f); // gap
    oh_counter_touch(page, 1, .25f, .8f);
    assert(read(page).pressed == 2);
    oh_counter_resize(page, 240, 220);
    oh_counter_touch(page, 3, .25f, .8f);
    check(page, 1, 240, 220);
    oh_counter_click(page);
    check(page, 2, 240, 220);
    tap(page, .75f);
    check(page, 0, 240, 220);
    oh_counter_destroy(page);

    for (int i = 0; i < 2; ++i) {
        page = oh_counter_create(1);
        oh_counter_resize(page, 320, 220);
        check(page, 0, 320, 220, true);
        tap(page, .5f, .9f);
        check(page, 1, 320, 220, true);
        oh_counter_destroy(page);
    }
    puts("PASS OpenSwiftUI ViewGraph State DisplayList");
}
