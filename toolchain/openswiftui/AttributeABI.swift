import ComputeCxx

// The OHOS C importer presents these numeric identifiers as single-field structs.
// Swift 6.0 otherwise synthesizes an unusable Objective-C bridge on non-Darwin.
extension AnyAttribute: @retroactive @unchecked Sendable {
    public typealias RawValue = UInt32
    public static var `nil`: Self { IAGAttributeNil }
    public static func == (lhs: Self, rhs: Self) -> Bool { lhs.rawValue == rhs.rawValue }
    public func hash(into hasher: inout Hasher) { hasher.combine(rawValue) }
}
extension Graph.NamedTraceEventID: @retroactive Hashable, @retroactive @unchecked Sendable {
    public static func == (lhs: Self, rhs: Self) -> Bool { lhs.rawValue == rhs.rawValue }
    public func hash(into hasher: inout Hasher) { hasher.combine(rawValue) }
}
