import Dispatch
import OpenSwiftUICore

private struct Editor: View {
    @Binding var count: Int
    @Environment(\.swiftNode) private var node

    var body: some View {
        HStack(spacing: 8) {
            Button("Edit \(count)") { count += 1 }
                .frame(width: 92, height: 40)
            Button("Submit") {
                node.send("submit", ["count": .number(Double(count)), "user": node.input["user"] ?? .null])
            }.frame(width: 92, height: 40)
        }
    }
}

struct Profile: View {
    @Environment(\.swiftNode) private var node
    @Environment(\.colorScheme) private var scheme
    @State private var count = 0

    private var user: String {
        if case .string(let name) = node.input["user"] { return name }
        return "Guest"
    }

    var body: some View {
        VStack(spacing: 8) {
            Text("\(user) \(count) \(scheme == .dark ? "dark" : "light")")
                .font(.system(size: 16))
            Editor(count: $count)
                .disabled(node.input["locked"] == .bool(true))
            Button("Later") {
                let source = node
                DispatchQueue.main.async { source.send("later") }
            }.frame(width: 100, height: 36)
            .environment(\.swiftNodeFontScale, 1)
        }
        .onChange(of: user) { before, after in
            node.send("change", ["from": .string(before), "to": .string(after)])
        }
        .onAppear { print("Profile appeared \(node.instanceId)") }
        .onDisappear { print("Profile disappeared \(node.instanceId)") }
    }
}
