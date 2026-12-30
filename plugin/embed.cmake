# Turn a file into a C++ array: cmake -DIN=<file> -DOUT=<file.cpp> -DNAME=<name> -P embed.cmake
# Eight bytes at a time (little-endian, like every machine this runs on), because compilers are slow with hundreds of thousands of single bytes.
file(SIZE "${IN}" size)
file(READ "${IN}" hex HEX)
math(EXPR odd "${size} % 8")
if(odd)
  math(EXPR missing "8 - ${odd}")
  string(REPEAT "00" ${missing} zeros)
  string(APPEND hex "${zeros}")
endif()
set(b "([0-9a-f][0-9a-f])")
string(REGEX REPLACE "${b}${b}${b}${b}${b}${b}${b}${b}" "0x\\8\\7\\6\\5\\4\\3\\2\\1,\n" hex "${hex}")
file(WRITE "${OUT}" "#include <cstddef>\n#include <cstdint>\nnamespace sinegrand {\nstatic const uint64_t data[] = {\n${hex}0};\nextern const unsigned char* const k${NAME};\nextern const size_t k${NAME}Size;\nconst unsigned char* const k${NAME} = reinterpret_cast<const unsigned char*>(data);\nconst size_t k${NAME}Size = ${size};\n}\n")
