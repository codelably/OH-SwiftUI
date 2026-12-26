// The ArkUI host serializes calls on the UI thread and owns the handle.
@_cdecl("oh_counter_create")
public func createCounter() -> UnsafeMutableRawPointer {
    let page = UnsafeMutablePointer<Counter>.allocate(capacity: 1)
    page.initialize(to: Counter())
    return UnsafeMutableRawPointer(page)
}

@_cdecl("oh_counter_destroy")
public func destroyCounter(_ handle: UnsafeMutableRawPointer) {
    let page = handle.assumingMemoryBound(to: Counter.self)
    page.deinitialize(count: 1)
    page.deallocate()
}

@_cdecl("oh_counter_click")
public func clickCounter(_ handle: UnsafeMutableRawPointer) {
    handle.assumingMemoryBound(to: Counter.self).pointee.increment()
}

@_cdecl("oh_counter_touch")
public func touchCounter(_ handle: UnsafeMutableRawPointer, _ action: Int32, _ x: Float, _ y: Float) {
    handle.assumingMemoryBound(to: Counter.self).pointee.touch(action, x: x, y: y)
}

public typealias CounterSnapshot = @convention(c) (
    UnsafeMutableRawPointer, UnsafePointer<CChar>, UnsafePointer<CChar>, Int32,
    Float, Float, Float, Float
) -> Void

// The two UTF-8 strings are borrowed only for the duration of the callback.
@_cdecl("oh_counter_read")
public func readCounter(_ handle: UnsafeMutableRawPointer, _ context: UnsafeMutableRawPointer,
                        _ emit: CounterSnapshot) {
    let page = handle.assumingMemoryBound(to: Counter.self).pointee
    page.title.withCString { title in
        page.button.withCString { button in
            emit(context, title, button, page.pressed ? 1 : 0,
                 Counter.left, Counter.top, Counter.right, Counter.bottom)
        }
    }
}
