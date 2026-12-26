// Compiled with the two upstream OpenSwiftUICore files, never with NativeHost.
@_cdecl("check_swift_state")
public func checkSwiftState(_ id: UInt32, _ next: UInt32) -> Int32 {
    let initial = VersionSeed(nodeId: id, viewSeed: 0)
    let changed = VersionSeed(nodeId: id, viewSeed: 1)
    guard initial.matches(initial), !initial.matches(changed),
          !VersionSeed.invalid.matches(.invalid) else { return 1 }
    var aggregate = VersionSeed.empty
    aggregate.merge(initial)
    guard aggregate.matches(initial) else { return 2 }
    aggregate.merge(changed)
    guard !aggregate.matches(initial) else { return 3 }
    let a = BloomFilter(value: id)
    let b = BloomFilter(value: next)
    let both = a.union(b)
    guard both.mayContain(a), both.mayContain(b) else { return 4 }
    return 0
}
