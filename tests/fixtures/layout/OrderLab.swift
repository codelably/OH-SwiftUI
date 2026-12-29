import OpenSwiftUICore

struct OrderLab: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            EmptyView()
            Text("Outer").padding(8).frame(width: 108, height: 48)
            Text("Inner").frame(width: 108, height: 48).padding(8)
        }
    }
}
