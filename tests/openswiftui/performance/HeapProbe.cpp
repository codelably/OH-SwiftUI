// Use the same Swift pages and offscreen paint path as LayoutProbe.
#include "../LayoutMount.h"
#include <cstdlib>
#include <cstring>

#ifdef HEAP_LEDGER
void beginLedger();
void snapshot(int step);
void report();
void traceNext();
void traceEnd();
#else
static void beginLedger() {}
static void snapshot(int) {}
static void report() {}
static void traceNext() {}
static void traceEnd() {}
#endif

static void stats(int at) {
    FILE *stat = fopen("/proc/self/statm", "r");
    long total = 0, rss = 0;
    assert(stat && fscanf(stat, "%ld %ld", &total, &rss) == 2);
    fclose(stat);
    printf("step=%d rssKB=%ld\n", at, rss * sysconf(_SC_PAGESIZE) / 1024);
    snapshot(at);
}

int main(int argc, char **argv) {
    setbuf(stdout, nullptr);
    assert(argc == 3);
    const bool replay = !strcmp(argv[1], "replay");
    const bool churn = !strcmp(argv[1], "churn");
    const bool click = !strncmp(argv[1], "click", 5);
    const bool paint = strcmp(argv[1], "layout") && strcmp(argv[1], "clickOnly");
    const int batch = atoi(argv[2]);
    assert(batch > 0 && batch <= 2000);
    std::unique_ptr<Mount> page;
    int count = 0;
    // One warm-up batch followed by six equal measurement intervals. Only the
    // last click is sampled for stacks, so the other intervals avoid unwinding.
    for (int i = 1; i <= batch * 7; ++i) {
        if (i == batch + 1) beginLedger();
        if (!page) {
            page = std::make_unique<Mount>("LayoutLab");
            page->resize(240, 196, false);
            assert(page->live == 1 && page->state.fills.size() == 5);
            count = 0;
        }
        const bool trace = click && i == batch * 7;
        if (trace) traceNext();
        if (click || churn) {
            page->tap(184, 36);
            page->wait();
            ++count;
            assert(page->state.fills.at(0).label == "Count " + std::to_string(count));
        }
        if (paint) page->draw(1, false);
        if (!click && !replay && (!churn || i % batch == 0)) page.reset();
        drain();
        if (trace) traceEnd();
        if (i % batch == 0 && i > batch) stats(i - batch);
    }
    if (page) {
        auto &resources = page->resources;
        printf("paragraphs=%zu creates=%u hits=%u\n", resources.paragraphs.size(),
               resources.paragraphCreates, resources.paragraphHits);
        // Separate our paragraph list from the native font collection.
        resources.paragraphs.clear();
        stats(-2);
        resources.clear();
        stats(-3);
        page.reset();
    }
    drain();
    assert(!uv_loop_alive(loop));
    stats(-1);
    report();
    puts("PASS heap");
}
