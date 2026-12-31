import Dispatch
import OpenSwiftUICore

struct ProfileProbe: View {
    @Environment(\.swiftNode) private var node
    @State private var seq = 0

    var body: some View {
        Button("Send \(seq)") {
            seq += 1
            node.send("sample", [
                "seq": .number(Double(seq)),
                "start": .number(Double(DispatchTime.now().uptimeNanoseconds))
            ])
        }.frame(width: 180, height: 60)
    }
}
