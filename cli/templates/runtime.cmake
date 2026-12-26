cmake_minimum_required(VERSION 3.16)
project(swift_page_runtime LANGUAGES CXX)
if(NOT OHOS_ARCH STREQUAL "arm64-v8a")
  message(FATAL_ERROR "OH-SwiftUI requires arm64-v8a")
endif()
string(TOLOWER "${CMAKE_BUILD_TYPE}" variant)
set(swift "${CMAKE_CURRENT_LIST_DIR}/../../../../build/swift/source/${variant}/${OHOS_ARCH}")
set(out "${CMAKE_LIBRARY_OUTPUT_DIRECTORY}")
add_custom_target(swift_page_runtime ALL
  COMMAND "${CMAKE_COMMAND}" -E make_directory "${out}"
  COMMAND "${CMAKE_COMMAND}" -Dswift=${swift} -Dout=${out} -P "${CMAKE_CURRENT_LIST_DIR}/stage.cmake"
  BYPRODUCTS "${out}/libanswer.so" "${out}/libswiftCore.so"
  VERBATIM)
