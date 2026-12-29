
// Appended to DisplayListStdoutRenderer.swift so the OHOS adapter can consume
// the same private visitor as upstream without parsing formatted console text.
// A platform leaf participates in the same layout and transform traversal as ColorView.
// OHOS draws into one XComponent, so no per-leaf native view is allocated.
package struct OHControl: RendererLeafView, PlatformViewFactory {
    package let title: String
    package let background: UInt32
    package let mirrorsTitle: Bool
    package let lineLimit: Int32
    package let rowID: Int?
    package let action: (() -> Void)?

    package init(_ title: String, background: UInt32, mirrorsTitle: Bool = false,
                 lineLimit: Int32 = 1, rowID: Int? = nil, action: (() -> Void)? = nil) {
        self.title = title
        self.background = background
        self.mirrorsTitle = mirrorsTitle
        self.lineLimit = lineLimit
        self.rowID = rowID
        self.action = action
    }

    nonisolated package static func _makeView(view: _GraphValue<Self>, inputs: _ViewInputs) -> _ViewOutputs {
        makeLeafView(view: view, inputs: inputs)
    }

    package func makePlatformView() -> AnyObject? { nil }
    package func updatePlatformView(_ view: inout AnyObject) {}
}

package struct OHFill {
    package var frame: CGRect
    package var argb: UInt32
    package var control: OHControl? = nil
    // DisplayList identity is scoped to the mounted graph. Zero denotes anonymous paint.
    package var identity: UInt32 = 0
}
extension DisplayList {
    package func ohFills() -> [OHFill] {
        func channel(_ value: Float) -> UInt32 {
            UInt32((min(1, max(0, value)) * 255).rounded())
        }
        return stdoutRenderCommands().compactMap { command in
            if case let .ohControl(frame, control, identity) = command {
                return OHFill(frame: frame, argb: control.background, control: control, identity: identity)
            }
            guard case let .fill(frame, c) = command else { return nil }
            let color = (channel(c.opacity) << 24) | (channel(c.red) << 16)
                | (channel(c.green) << 8) | channel(c.blue)
            return OHFill(frame: frame, argb: color)
        }
    }
}
