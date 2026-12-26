import OpenAttributeGraphShims

private struct Twice: Rule {
    @Attribute var input: Int
    var value: Int { input * 2 }
}

private struct Revision: Rule {
    let node: UInt32
    @Attribute var valueToTrack: Int
    var value: VersionSeed { VersionSeed(nodeId: node, viewSeed: UInt32(valueToTrack)) }
}

@main
struct GraphProbe {
    static func main() {
        precondition(attributeGraphVendor == .compute)
        for _ in 0..<20 {
            let graph = Graph()
            let subgraph = Subgraph(graph: graph)
            subgraph.apply {
                let input = Attribute(value: 0)
                let output = Attribute(Twice(input: input))
                let node = UInt32(UniqueID().value)
                let revision = Attribute(Revision(node: node, valueToTrack: output))
                var previous = revision.value
                precondition(output.value == 0)
                for count in 1...100 {
                    input.value = count
                    precondition(output.value == count * 2)
                    let expected = VersionSeed(nodeId: node, viewSeed: UInt32(count * 2))
                    precondition(revision.value.matches(expected) && !revision.value.matches(previous))
                    previous = revision.value
                }
            }
            subgraph.invalidate()
            graph.invalidate()
        }
        print("PASS Compute Graph 20 cycles x 100 derived updates with OpenSwiftUICore VersionSeed")
    }
}
