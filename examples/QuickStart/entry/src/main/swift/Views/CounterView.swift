import OpenSwiftUICore

struct CounterView: View {
    @State private var count = 0

    var body: some View {
        Button("点击次数：\(count)") { count += 1 }
            .frame(width: 220, height: 48)
    }
}
