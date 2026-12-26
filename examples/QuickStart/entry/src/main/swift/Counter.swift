// One instance per mounted page. Both controls update this same value.
struct Counter {
    private(set) var count = 0
    private(set) var pressed = false

    var title: String { "点击次数：\(count)" }
    var button: String { "自绘按钮 +1" }

    // Normalized surface coordinates. The renderer reads these same bounds.
    static let left: Float = 0.08
    static let top: Float = 0.56
    static let right: Float = 0.92
    static let bottom: Float = 0.86

    mutating func increment() {
        count += 1
    }

    mutating func touch(_ action: Int32, x: Float, y: Float) {
        let inside = (Self.left...Self.right).contains(x) && (Self.top...Self.bottom).contains(y)
        switch action {
        case 1: pressed = inside
        case 2: pressed = pressed && inside
        case 3:
            if pressed && inside { increment() }
            pressed = false
        default: pressed = false
        }
    }
}
