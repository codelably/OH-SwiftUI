// Replay the same five commands without the ArkUI frame callback or GPU submission.
#include "counter_surface.h"
#include "counter_frame.h"
#include <algorithm>
#include <cassert>
#include <chrono>
#include <cstdio>
#include <unistd.h>

using Clock = std::chrono::steady_clock;

static void sample(void *page, int interval, bool highlight = false) {
    std::vector<long long> times;
    for (int i = -10; i < 300; ++i) {
        if (interval) usleep(interval);
        Snapshot next{};
        uint64_t layout = 0;
        int live = 0;
        auto start = Clock::now();
        int64_t frame;
#ifdef TEST_PRESSED
        if (highlight) {
            frame = oh_page_pressed(page, 1);
        } else {
            next.fills.reserve(5);
            frame = oh_page_read(page, &next, collectPaint, &layout, &live);
        }
#else
        frame = oh_page_read(page, &next, collectPaint, &layout, &live);
#endif
        auto elapsed = Clock::now() - start;
        if (highlight) assert(frame == -1 && next.fills.empty());
        else assert(live == 1 && frame == 1 && next.fills.size() == 5 && next.fills.at(0).label == "Count 0");
        if (i >= 0) times.push_back(std::chrono::duration_cast<std::chrono::nanoseconds>(elapsed).count());
    }
    std::sort(times.begin(), times.end());
    printf("mode=%s intervalUs=%d medianNs=%.1f p95Ns=%lld\n", highlight ? "pressed" : "full", interval, (times[149]+times[150])/2.0, times[284]);
}

int main() {
    PageResources resources;
    void *page = oh_swift_node_create("LayoutLab");
    assert(page && oh_page_abi() == OH_PAGE_ABI);
    oh_page_observe(page, &resources, [](void *) {}, &resources, PageResources::measure);
    oh_counter_resize(page, 240, 196);
#ifdef TEST_LEGACY_PAGE
    assert(oh_page_pressed(page, 1) == -2);
    puts("PASS ABI 4 fallback");
#endif
    sample(page, 0);
    sample(page, 16667);
#ifdef TEST_PRESSED
    sample(page, 0, true);
    sample(page, 16667, true);
#endif
    oh_counter_destroy(page);
    puts("PASS snapshot replay");
}
