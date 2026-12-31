// Apply identical probes only to test copies of the two HARs. No change to the release package.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../..');
const lab = path.resolve(process.argv[2]);
assert.equal(path.dirname(lab), path.join(root, '.ohswiftui-local'));
assert.match(path.basename(lab), /^layout-[a-f0-9]{8}$/);
const sdk = path.join(lab, 'probe-source');
const kit = 'kits/oh-swift-ui/src/main/cpp';
const folder = path.join(sdk, kit);
const version = require(path.join(sdk, 'package.json')).version;
assert(['0.2.0-preview.2', '0.2.0-preview.3'].includes(version));
assert.equal(require(path.join(lab, 'entry/oh-swift-ui/module.json')).version, version);
const candidate = version === '0.2.0-preview.3';
const read = file => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
function patch(file, changes) {
  let text = read(path.join(folder, file));
  for (const [from, to] of changes) {
    assert.equal(text.split(from).length, 2, file + ' expected one match for ' + from);
    text = text.replace(from, to);
  }
  fs.writeFileSync(path.join(folder, file), text);
}
// The baseline lacks the substage timers. Keep its own headers for the v3 page ABI.
if (!candidate) {
  // Add timers to the actual tagged sources. Copying the new renderer would
  // also backport the first-frame policy and image eviction to the baseline.
  patch('counter_surface.h', [['invalidated{};', 'invalidated{}, requested{};']]);
  patch('page_resources.h', [
    ['#include <cmath>', '#include <cmath>\n#include <chrono>'],
    ['struct PageResources {', 'struct PageResources {\n    uint64_t measureNS = 0;'],
    ['const float d = r.density;', 'auto start = std::chrono::steady_clock::now(); const float d = r.density;'],
    ['        }\n    }\n};', '        }\n        r.measureNS += std::chrono::duration_cast<std::chrono::nanoseconds>(std::chrono::steady_clock::now() - start).count();\n    }\n};']
  ]);
  patch('counter_surface.cpp', [
    ['pending = true;', 'pending = true; requested = Clock::now();'],
    ['    if (!surface || !visible) return;', '    if (!surface || !visible) return;\n    const auto waitUs = std::chrono::duration_cast<std::chrono::microseconds>(Clock::now() - requested).count();'],
    ['auto status = OH_Drawing_SurfaceFlush(surface);', 'const auto submitStart = Clock::now(); auto status = OH_Drawing_SurfaceFlush(surface);'],
    ['commands=%{public}zu"', 'commands=%{public}zu measureNs=%{public}llu waitUs=%{public}lld submitUs=%{public}lld"'],
    ['live, state.fills.size());', 'live, state.fills.size(), static_cast<unsigned long long>(resources.measureNS), static_cast<long long>(waitUs), elapsed(submitStart));']
  ]);
  patch('counter.cpp', [
    ['oh_page_flush(self->page);', 'self->display.resources.measureNS = 0; oh_page_flush(self->page);'],
    ['oh_counter_resize(self->page, w, h);', 'self->display.resources.measureNS = 0; oh_counter_resize(self->page, w, h);']
  ]);
}
patch('counter_surface.h', [
  ['#include <chrono>', '#include <chrono>\n#include <sched.h>\n#include <time.h>'],
  ['requested{};', `requested{}, ready{}, touchUp{};
    int mountCpu = sched_getcpu(), layoutStartCpu = -1, layoutEndCpu = -1;
    long long layoutCpuUs = 0, gpuCpuUs = 0, submitCpuUs = 0;
    static long long threadUs() {
        timespec ts{};
        clock_gettime(CLOCK_THREAD_CPUTIME_ID, &ts);
        return ts.tv_sec * 1000000LL + ts.tv_nsec / 1000;
    }`]
]);
patch('counter.cpp', [
  ['oh_counter_resize(self->page, w, h);', `self->display.layoutStartCpu = sched_getcpu();
            auto cpu = CounterSurface::threadUs();
            oh_counter_resize(self->page, w, h);
            self->display.layoutCpuUs = CounterSurface::threadUs() - cpu;
            self->display.layoutEndCpu = sched_getcpu();`],
  ['display.state = std::move(next);', 'display.ready = CounterSurface::Clock::now(); display.state = std::move(next);'],
  ['oh_counter_touch(self->page, OH_ArkUI_UIInputEvent_GetAction(touch),',
    'if (OH_ArkUI_UIInputEvent_GetAction(touch) == UI_TOUCH_EVENT_ACTION_UP) s.touchUp = CounterSurface::Clock::now();\n                oh_counter_touch(self->page, OH_ArkUI_UIInputEvent_GetAction(touch),']
]);
patch('counter_surface.cpp', [
  ['gpu = OH_Drawing_GpuContextCreate();', 'const auto gpuStart = threadUs(); gpu = OH_Drawing_GpuContextCreate();'],
  ['    width = w;', '    gpuCpuUs = threadUs() - gpuStart; width = w;'],
  ['auto status = OH_Drawing_SurfaceFlush(surface);', 'const auto submitCpu = threadUs(); auto status = OH_Drawing_SurfaceFlush(surface); submitCpuUs = threadUs() - submitCpu;'],
  ['const auto drawStart =', 'const int drawCpu = sched_getcpu(); const auto cpu = threadUs(); const auto drawStart ='],
  ['const auto end = Clock::now();', 'const auto end = Clock::now(); const auto drawCpuUs = threadUs() - cpu; const int endCpu = sched_getcpu();'],
  ['    first = false;', `    if (first) {
        OH_LOG_Print(LOG_APP, LOG_INFO, 0, "LabCpu",
            "startCpu=%{public}d layoutStartCpu=%{public}d layoutEndCpu=%{public}d drawStartCpu=%{public}d drawEndCpu=%{public}d layoutCpuUs=%{public}lld drawCpuUs=%{public}lld gpuCpuUs=%{public}lld submitCpuUs=%{public}lld fontsCpuUs=%{public}lld",
            mountCpu, layoutStartCpu, layoutEndCpu, drawCpu, endCpu, layoutCpuUs, drawCpuUs, gpuCpuUs, submitCpuUs, resources.fontsCpuUs);
    }
    first = false;`],
  ['submitUs=%{public}lld"', 'submitUs=%{public}lld sinceReadyUs=%{public}lld upUs=%{public}lld endNs=%{public}lld"'],
  ['elapsed(submitStart));', 'elapsed(submitStart), elapsed(ready), elapsed(touchUp), static_cast<long long>(std::chrono::duration_cast<std::chrono::nanoseconds>(end.time_since_epoch()).count()));']
]);
patch('page_resources.h', [
  ['#include <chrono>', '#include <chrono>\n#include <time.h>'],
  ['uint64_t measureNS = 0;', 'uint64_t measureNS = 0; long long fontsCpuUs = 0;'],
  ['fonts = OH_Drawing_CreateSharedFontCollection();', `timespec start{}, end{};
            clock_gettime(CLOCK_THREAD_CPUTIME_ID, &start);
            fonts = OH_Drawing_CreateSharedFontCollection();
            clock_gettime(CLOCK_THREAD_CPUTIME_ID, &end);
            fontsCpuUs = (end.tv_sec - start.tv_sec) * 1000000LL + (end.tv_nsec - start.tv_nsec) / 1000;`]
]);
let page = read(path.join(__dirname, 'Index.ets'));
const main = path.join(lab, 'entry/src/main');
const views = path.join(main, 'swift/Views');
fs.mkdirSync(views, {recursive:true});
fs.copyFileSync(path.join(root, 'tests/fixtures/layout/LayoutLab.swift'), path.join(views, 'LayoutLab.swift'));
if (candidate) {
  // Sample after destruction, when libuv has actually freed this mount's handle.
  patch('page_queue.h', [
    ['#include <uv.h>', '#include <uv.h>\n#include <malloc.h>\n#include <hilog/log.h>'],
    ['delete static_cast<PageQueue *>(handle->data);', `delete static_cast<PageQueue *>(handle->data);
        static unsigned polls = 0;
        if (++polls % 50 == 1) OH_LOG_Print(LOG_APP, LOG_INFO, 0, "LabHeap", "polls=%{public}u", polls);`],
    ['delete reinterpret_cast<uv_async_t *>(h);', `delete reinterpret_cast<uv_async_t *>(h);
            static unsigned closed = 0;
            if (++closed % 50 == 1) {
                const auto info = mallinfo2();
                OH_LOG_Print(LOG_APP, LOG_INFO, 0, "LabHeap",
                    "closed=%{public}u allocated=%{public}zu free=%{public}zu mapped=%{public}zu",
                    closed, info.uordblks, info.fordblks, info.hblkhd);
            }`]
  ]);
  patch('counter.cpp', [
    ['bool needsRender = false;', 'bool needsRender = false; unsigned shortcuts = 0, reads = 0;'],
    ['if (pressed >= -1) {', 'if (pressed >= -1) { ++self->shortcuts;'],
    ['next.version = oh_page_read', '++reads; next.version = oh_page_read'],
    ['        pending.clear();', `        if (reads > 1) OH_LOG_Print(LOG_APP, LOG_INFO, 0, "LabReads",
            "reads=%{public}u shortcuts=%{public}u", reads, shortcuts);
        pending.clear();`],
    ['napi_ref listener = nullptr;', 'inline static int listeners = 0; napi_ref listener = nullptr;'],
    ['oh_page_listen(page,', '++listeners; oh_page_listen(page,'],
    ['if (listener) napi_delete_reference(environment, listener);',
     'if (listener && napi_delete_reference(environment, listener) == napi_ok) --listeners;\n        OH_LOG_Print(LOG_APP, LOG_INFO, 0, "LabRefs", "remaining=%{public}d", listeners);']
  ]);
  fs.copyFileSync(path.join(__dirname, 'ProfileProbe.swift'), path.join(views, 'ProfileProbe.swift'));
  page = page.replace('// EVENT_IMPORT', "import { SwiftNodeEvent } from '@codelably/oh-swift-ui';")
    .replace('Text("No probe") // EVENT_VIEW', `SwiftNode({ name: 'ProfileProbe', onEvent: (event: SwiftNodeEvent) => {
            const end = now();
            console.info('LabEvent seq=' + event.data['seq'] + ' eventNs=' + (end - Number(event.data['start'])));
          } }).width(240).height(196)`);
}
if (process.argv[3] === 'heap') {
  assert(candidate && page.includes('@Entry'));
  page = page.slice(0, page.indexOf('@Entry')) + read(path.join(__dirname, 'HeapWindow.ets'));
}
fs.writeFileSync(path.join(main, 'ets/pages/Index.ets'), page);
