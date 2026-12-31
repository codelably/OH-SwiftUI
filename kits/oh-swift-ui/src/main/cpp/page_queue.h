#pragma once
#include <dlfcn.h>
#include <uv.h>
#include <memory>

// Swift 6.0.3 OHOS ships the Linux libdispatch eventfd integration used by
// CoreFoundation. ArkUI owns the UI loop, so service it from that loop only.
// The fd belongs to libdispatch. Never close it or read it ourselves.
class PageQueue {
    using Drain = void (*)(void *);
    uv_poll_t poll{};
    Drain drain = nullptr;
    unsigned mounts = 0;
    inline static PageQueue *active = nullptr;

    static void dispose(uv_handle_t *handle) {
        delete static_cast<PageQueue *>(handle->data);
    }
public:
    static bool acquire(uv_loop_t *loop) {
        if (!loop) return false;
        if (!active) {
            static void *dispatch = dlopen("libdispatch.so", RTLD_NOW | RTLD_LOCAL);
            if (!dispatch) return false;
            auto descriptor = reinterpret_cast<int (*)()>(dlsym(dispatch, "_dispatch_get_main_queue_handle_4CF"));
            auto queue = std::make_unique<PageQueue>();
            queue->drain = reinterpret_cast<Drain>(dlsym(dispatch, "_dispatch_main_queue_callback_4CF"));
            if (!descriptor || !queue->drain || uv_poll_init(loop, &queue->poll, descriptor())) return false;
            queue->poll.data = queue.get();
            if (uv_poll_start(&queue->poll, UV_READABLE, [](uv_poll_t *p, int status, int events) {
                if (!status && (events & UV_READABLE)) static_cast<PageQueue *>(p->data)->drain(nullptr);
            })) {
                uv_close(reinterpret_cast<uv_handle_t *>(&queue.release()->poll), dispose);
                return false;
            }
            active = queue.release();
        }
        if (active->poll.loop != loop) return false;
        ++active->mounts;
        return true;
    }

    static void release() {
        if (--active->mounts) return;
        uv_poll_stop(&active->poll);
        uv_close(reinterpret_cast<uv_handle_t *>(&active->poll), dispose);
        active = nullptr;
    }
};

// One coalescing notification per mount. A queued notification must not retain
// the host or access it after detach. uv_close cancels outstanding callbacks.
class PageWake {
    uv_async_t *event = nullptr;
public:
    PageWake() = default;
    PageWake(const PageWake &) = delete;
    PageWake &operator=(const PageWake &) = delete;
    bool bind(uv_loop_t *loop, void *owner, uv_async_cb callback) {
        if (event || !PageQueue::acquire(loop)) return false;
        auto handle = std::make_unique<uv_async_t>();
        if (uv_async_init(loop, handle.get(), callback)) {
            PageQueue::release();
            return false;
        }
        event = handle.release();
        event->data = owner;
        return true;
    }
    void signal() { if (event) uv_async_send(event); }
    void close() {
        if (!event) return;
        event->data = nullptr;
        // ArkUI can detach outside uv_run. Wake the loop so its close callbacks
        // run even when no further Swift work arrives. The owner is already gone.
        uv_async_send(event);
        uv_close(reinterpret_cast<uv_handle_t *>(event), [](uv_handle_t *h) {
            delete reinterpret_cast<uv_async_t *>(h);
        });
        event = nullptr;
        PageQueue::release();
    }
    ~PageWake() { close(); }
};
