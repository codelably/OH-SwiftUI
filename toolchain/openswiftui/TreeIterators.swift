import ComputeCxx

// Swift 6.0 does not import the nested swift_name methods as iterator witnesses.
extension TreeElement.Children {
    public mutating func next() -> TreeElement? { __IAGTreeElementGetNextChild(&self) }
    public mutating func next(includeChildSubgraphs: Bool) -> TreeElement? {
        __IAGTreeElementGetNextChild2(&self, includeChildSubgraphs)
    }
}
extension TreeElement.Values {
    public mutating func next() -> TreeValue? { __IAGTreeElementGetNextValue(&self) }
}
