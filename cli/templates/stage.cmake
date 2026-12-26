# Resolve the exact runtime set after Hvigor finishes compiling Swift.
file(STRINGS "${swift}/libraries.txt" libraries)
list(TRANSFORM libraries PREPEND "${swift}/")
execute_process(COMMAND "${CMAKE_COMMAND}" -E copy_if_different ${libraries} "${out}/"
  RESULT_VARIABLE status)
if(NOT status EQUAL 0)
  message(FATAL_ERROR "Cannot stage Swift libraries from ${swift}")
endif()
