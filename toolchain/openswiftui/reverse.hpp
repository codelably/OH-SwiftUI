#pragma once
#include <iterator>

// API 23 libc++ lacks reverse_view. Compute only iterates over existing containers.
namespace ohswiftui {
template<class Iterator> struct Reverse {
    Iterator first, last;
    auto begin() const { return std::make_reverse_iterator(last); }
    auto end() const { return std::make_reverse_iterator(first); }
};
template<class Container> auto reversed(Container &values) {
    return Reverse<decltype(values.begin())>{values.begin(), values.end()};
}
}
