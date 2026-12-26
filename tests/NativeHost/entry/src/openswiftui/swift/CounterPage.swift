import OpenSwiftUICore

struct CounterPage: View {
    @State private var count = 0

    var body: some View {
        VStack(spacing: count.isMultiple(of: 2) ? 10 : 20) {
            HStack(spacing: 8) {
                Text("你好，鸿蒙！一起用 Swift 编写应用界面。").lineLimit(2)
                Text("点击次数：\(count)").nativeTitle()
            }
            .frame(height: 80)
            HStack(spacing: 8) {
                Button("增加") { count += 1 }
                Button("归零") { count = 0 }
            }
        }
    }
}
