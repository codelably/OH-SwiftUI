#if canImport(SwiftUI)
import SwiftUI
#else
import OpenSwiftUICore

@MainActor
func quickStartRoot(_ reference: Int32) -> AnyView {
    reference != 0 ? AnyView(ContentView()) : AnyView(CounterPage())
}
#endif

struct ContentView: View {
    @State private var count = 0

    var body: some View {
        VStack(spacing: 20) {
            Text("你好，鸿蒙")
            Text("点击次数：\(count)")
            Button("增加") { count += 1 }
        }
    }
}
